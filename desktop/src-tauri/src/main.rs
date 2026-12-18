// Zaza pour Windows et Mac : une fenêtre sur l'app web, une icône près de l'horloge,
// les touches multimédia, le lancement au démarrage, et les serveurs locaux démarrés avec l'app.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs::{self, OpenOptions};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

/// Réglages de l'app de bureau, dans zaza.json (menu « Modifier la configuration »).
#[derive(Serialize, Deserialize)]
#[serde(default)]
struct Config {
    /// Adresse de l'app web : le PC aujourd'hui, le VPS (https://….ts.net) plus tard.
    url: String,
    /// Commandes lancées au démarrage et arrêtées en quittant (mots séparés par des espaces, sans guillemets).
    commands: Vec<String>,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            url: "http://localhost:8000".into(),
            commands: if cfg!(windows) {
                vec![
                    "wsl.exe -d Debian --cd /home/lucho/ZAZA -- python3 serve.py 8000".into(),
                    "wsl.exe -d Debian --cd /home/lucho/ZAZA -- env ZAZA_HOST=0.0.0.0 python3 -u ytdl_server.py".into(),
                ]
            } else {
                vec![]
            },
        }
    }
}

struct Servers(Mutex<Vec<Child>>);

fn config_path(app: &AppHandle) -> PathBuf {
    app.path().app_config_dir().expect("dossier de configuration").join("zaza.json")
}

fn log_path(app: &AppHandle) -> PathBuf {
    app.path().app_log_dir().expect("dossier des journaux").join("serveurs.log")
}

fn load_config(app: &AppHandle) -> Config {
    let path = config_path(app);
    match fs::read_to_string(&path) {
        // Fichier abîmé : on démarre avec les valeurs par défaut, sans écraser ce que l'utilisateur a écrit
        Ok(text) => serde_json::from_str(&text).unwrap_or_else(|e| {
            eprintln!("{} illisible ({e}) : valeurs par défaut", path.display());
            Config::default()
        }),
        Err(_) => {
            let cfg = Config::default();
            let _ = fs::create_dir_all(path.parent().unwrap());
            let _ = fs::write(&path, serde_json::to_string_pretty(&cfg).unwrap());
            cfg
        }
    }
}

fn start_servers(app: &AppHandle, commands: &[String]) -> Vec<Child> {
    let path = log_path(app);
    let _ = fs::create_dir_all(path.parent().unwrap());
    // Journal repris à zéro au-delà de 5 Mo : il ne grossit pas sans fin
    if fs::metadata(&path).map(|m| m.len() > 5_000_000).unwrap_or(false) {
        let _ = fs::remove_file(&path);
    }
    let Ok(log) = OpenOptions::new().create(true).append(true).open(&path) else {
        return vec![];
    };
    commands
        .iter()
        .filter_map(|line| {
            let mut words = line.split_whitespace();
            let mut cmd = Command::new(words.next()?);
            cmd.args(words).stdout(log.try_clone().ok()?).stderr(log.try_clone().ok()?);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW : pas de console qui s'ouvre
            }
            cmd.spawn().map_err(|e| eprintln!("{line} : {e}")).ok()
        })
        .collect()
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// Clique sur un bouton du lecteur de l'app web (#play, #next, #prev).
fn control(app: &AppHandle, id: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.eval(&format!("document.getElementById('{id}')?.click()"));
    }
}

fn open_file(path: &PathBuf) {
    if !path.exists() {
        let _ = fs::write(path, "");
    }
    #[cfg(windows)]
    let opened = Command::new("notepad").arg(path).spawn();
    #[cfg(target_os = "macos")]
    let opened = Command::new("open").arg("-t").arg(path).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let opened = Command::new("xdg-open").arg(path).spawn();
    if let Err(e) = opened {
        eprintln!("{} : {e}", path.display());
    }
}

/// Ouvre une adresse dans le navigateur habituel (lien externe, image à enregistrer…).
fn open_in_browser(url: &str) {
    #[cfg(windows)]
    let opened = Command::new("explorer").arg(url).spawn();
    #[cfg(target_os = "macos")]
    let opened = Command::new("open").arg(url).spawn();
    #[cfg(all(unix, not(target_os = "macos")))]
    let opened = Command::new("xdg-open").arg(url).spawn();
    if let Err(e) = opened {
        eprintln!("{url} : {e}");
    }
}

fn main() {
    tauri::Builder::default()
        // Deuxième lancement : on ramène la fenêtre existante au lieu d'ouvrir un second Zaza
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let id = match shortcut.key {
                        Code::MediaPlayPause => "play",
                        Code::MediaTrackNext => "next",
                        Code::MediaTrackPrevious => "prev",
                        _ => return,
                    };
                    control(app, id);
                })
                .build(),
        )
        .setup(|app| {
            let handle = app.handle();
            let cfg = load_config(handle);
            app.manage(Servers(Mutex::new(start_servers(handle, &cfg.commands))));

            // Lancé avec la session (--hidden) : Zaza attend près de l'horloge, sans ouvrir de fenêtre
            let hidden = std::env::args().any(|a| a == "--hidden");
            // Seules l'app (son adresse) et la page de chargement s'ouvrent dans la fenêtre ; le reste part dans le navigateur
            let app_origin = tauri::Url::parse(&cfg.url).map(|u| u.origin()).ok();
            let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Zaza")
                .inner_size(1280.0, 820.0)
                .min_inner_size(420.0, 600.0)
                .visible(!hidden)
                .theme(Some(tauri::Theme::Dark))
                .on_navigation(move |u| {
                    let inside = matches!(u.scheme(), "tauri" | "blob" | "data" | "about")
                        || u.host_str() == Some("tauri.localhost")
                        || app_origin.as_ref() == Some(&u.origin());
                    if !inside { open_in_browser(u.as_str()); }
                    inside
                })
                // Lien « nouvel onglet » : ouvert dans le navigateur
                .on_new_window(|u, _| { open_in_browser(u.as_str()); tauri::webview::NewWindowResponse::Deny })
                // Téléchargements (visuel du mois…) acceptés, rangés dans Téléchargements ; sans ce gestionnaire, le Mac les annule
                .on_download(|_, _| true);
            // Pas de barre de titre système : l'app web dessine la sienne (Windows) ;
            // sur Mac on garde les trois boutons de couleur, posés sur le contenu
            #[cfg(not(target_os = "macos"))]
            let builder = builder.decorations(false);
            #[cfg(target_os = "macos")]
            let builder = builder.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
            let window = builder.build()?;

            // Attend que l'adresse réponde, puis l'ouvre. Vérifié ici et non dans la page : sur Mac la page de
            // chargement est en tauri://, qui n'a pas le droit d'interroger une adresse http:// autre que localhost.
            let url = cfg.url.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(1)); // laisse la page de chargement s'afficher
                let Ok(target) = tauri::Url::parse(&url) else {
                    let _ = window.eval(&format!("zazaSlow({}, true)", serde_json::to_string(&url).unwrap_or_default()));
                    return;
                };
                let addr = format!("{}:{}", target.host_str().unwrap_or("localhost"), target.port_or_known_default().unwrap_or(80));
                for i in 0.. {
                    let up = std::net::ToSocketAddrs::to_socket_addrs(&addr).map(|mut a| a.any(|a|
                        std::net::TcpStream::connect_timeout(&a, std::time::Duration::from_secs(2)).is_ok())).unwrap_or(false);
                    if up { let _ = window.navigate(target); return; }
                    if i == 30 { let _ = window.eval(&format!("zazaSlow({}, false)", serde_json::to_string(&url).unwrap_or_default())); }
                    std::thread::sleep(std::time::Duration::from_secs(1));
                }
            });

            // Touches multimédia du clavier, même quand Zaza n'est pas au premier plan
            for key in [Code::MediaPlayPause, Code::MediaTrackNext, Code::MediaTrackPrevious] {
                if let Err(e) = app.global_shortcut().register(Shortcut::new(None, key)) {
                    eprintln!("touche {key:?} indisponible : {e}");
                }
            }

            let autostart = CheckMenuItem::with_id(
                app,
                "autostart",
                "Lancer Zaza au démarrage",
                true,
                app.autolaunch().is_enabled().unwrap_or(false),
                None::<&str>,
            )?;
            let menu = Menu::with_items(
                app,
                &[
                    &MenuItem::with_id(app, "show", "Ouvrir Zaza", true, None::<&str>)?,
                    &PredefinedMenuItem::separator(app)?,
                    &MenuItem::with_id(app, "play", "Lecture / pause", true, None::<&str>)?,
                    &MenuItem::with_id(app, "next", "Titre suivant", true, None::<&str>)?,
                    &MenuItem::with_id(app, "prev", "Titre précédent", true, None::<&str>)?,
                    &PredefinedMenuItem::separator(app)?,
                    &autostart,
                    &MenuItem::with_id(app, "config", "Modifier la configuration", true, None::<&str>)?,
                    &MenuItem::with_id(app, "log", "Journal des serveurs", true, None::<&str>)?,
                    &PredefinedMenuItem::separator(app)?,
                    &MenuItem::with_id(app, "quit", "Quitter Zaza", true, None::<&str>)?,
                ],
            )?;
            TrayIconBuilder::with_id("zaza")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Zaza")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(move |app, event| match event.id().as_ref() {
                    "show" => show_main(app),
                    "play" | "next" | "prev" => control(app, event.id().as_ref()),
                    "autostart" => {
                        let launcher = app.autolaunch();
                        let on = launcher.is_enabled().unwrap_or(false);
                        let _ = if on { launcher.disable() } else { launcher.enable() };
                        let _ = autostart.set_checked(launcher.is_enabled().unwrap_or(on));
                    }
                    "config" => open_file(&config_path(app)),
                    "log" => open_file(&log_path(app)),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        // Fermer la fenêtre la cache : la musique continue, Zaza reste près de l'horloge
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("démarrage de Zaza")
        .run(|app, event| match event {
            RunEvent::Exit => {
                if let Some(servers) = app.try_state::<Servers>() {
                    for child in servers.0.lock().unwrap().iter_mut() {
                        let _ = child.kill();
                    }
                }
            }
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => show_main(app), // clic sur l'icône du Dock
            _ => {}
        });
}
