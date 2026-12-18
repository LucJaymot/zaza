import { md5 } from './md5.js';
import { sceneFor, sceneByKey, SCENE_NAMES } from './scenes.js';
import { drawRecap } from './recap.js';

const $ = s => document.querySelector(s);
const view = $('#view'), audio = $('#audio'), bar = $('#bar');

// ---------- API Subsonic ----------
// On stocke le jeton (md5(mdp+sel)) et le sel, jamais le mot de passe.
let auth = JSON.parse(localStorage.getItem('zaza.auth') || 'null');

function apiUrl(method, params = {}) {
  const q = new URLSearchParams({ u: auth.u, t: auth.t, s: auth.s, v: '1.16.1', c: 'zaza', f: 'json', ...params });
  return `${auth.server}/rest/${method}?${q}`;
}

async function api(method, params) {
  const res = await fetch(apiUrl(method, params));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const r = (await res.json())['subsonic-response'];
  if (r.status !== 'ok') throw Object.assign(new Error(r.error?.message || 'Erreur serveur'), { code: r.error?.code });
  return r;
}

// Navidrome renvoie une image par défaut si l'élément n'a pas de pochette : on passe l'id en secours.
// Playlist (seule à avoir un owner) avec une adresse d'image en commentaire : on l'affiche telle quelle.
// Les titres ont aussi un commentaire (lien YouTube) : d'où le test sur owner.
const cover = (item, size) => item.owner && /^https:\/\/\S+$/.test(item.comment ?? '') ? item.comment
  : apiUrl('getCoverArt', { id: item.coverArt || item.id, size });

let mp3 = JSON.parse(localStorage.getItem('zaza.mobile') ?? String(matchMedia('(pointer: coarse)').matches));
// Mode mobile : on ne convertit que ce qui vaut la peine. Un titre déjà compressé et léger (Opus/AAC/MP3 ≤ 320 kbit/s)
// part tel quel si le navigateur sait le lire : le recompresser en MP3 perdrait encore en qualité, pour un débit plus gros.
const LOSSY = { opus: 'audio/ogg; codecs=opus', ogg: 'audio/ogg; codecs=vorbis', mp3: 'audio/mpeg', m4a: 'audio/mp4; codecs=mp4a.40.2', aac: 'audio/aac' };
const playsRaw = s => LOSSY[s.suffix] && (s.bitRate || 0) <= 320 && audio.canPlayType(LOSSY[s.suffix]) !== '';
// Format que ce navigateur ne sait pas lire (ex. Opus dans Safari / l'app Mac avant macOS 15.4) : converti en MP3 320 par Navidrome
const cantPlay = s => LOSSY[s.suffix] && audio.canPlayType(LOSSY[s.suffix]) === '';
// Flux converti à la volée par Navidrome : le navigateur ne peut pas y sauter (pas de plages d'octets),
// on redemande donc le flux à partir de la position voulue (timeOffset, en secondes)
const converted = s => !!s && ((mp3 && !playsRaw(s)) || cantPlay(s));
const streamUrl = (s, from = 0) => apiUrl('stream', {
  ...(mp3 && !playsRaw(s) ? { id: s.id, format: 'mp3', maxBitRate: 192 } : cantPlay(s) ? { id: s.id, format: 'mp3', maxBitRate: 320 } : { id: s.id }),
  ...(from > 0 && converted(s) && { timeOffset: Math.floor(from) }) });
// Position dans le titre : décalage du flux converti + position dans ce flux
let offset = 0;
const now = () => offset + (audio.currentTime || 0);
// Qualité réelle du fichier : « FLAC 24/96 » (sans perte) ou « OPUS 124 » (kbit/s)
const LOSSLESS = new Set(['flac', 'wav', 'aiff', 'aif', 'alac', 'ape', 'wv', 'dsf', 'dff']);
const quality = s => {
  if (!s?.suffix) return null;
  const fmtName = s.suffix.toUpperCase(), lossless = LOSSLESS.has(s.suffix) || (s.suffix === 'm4a' && (s.bitDepth || 0) > 0);
  const khz = s.samplingRate ? +(s.samplingRate / 1000).toFixed(1) : null;
  return { lossless, text: lossless ? `${fmtName}${s.bitDepth ? ` ${s.bitDepth}` : ''}${khz ? `${s.bitDepth ? '/' : ' '}${khz}` : ''}` : `${fmtName}${s.bitRate ? ` ${s.bitRate}` : ''}`,
    title: [lossless ? 'Sans perte' : 'Compressé avec perte', s.bitRate && `${s.bitRate} kbit/s`, s.bitDepth && `${s.bitDepth} bits`, khz && `${khz} kHz`].filter(Boolean).join(' · ') };
};
const qBadge = s => { const q = quality(s); return q ? h('span', { className: `q-badge${q.lossless ? ' lossless' : ''}`, textContent: q.text, title: q.title }) : ''; };

// ---------- Mini helper DOM (textContent partout : les tags des fichiers ne sont jamais interprétés en HTML) ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el[k] = v;
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false)); // listes imbriquées (ex. lignes × cases)
  return el;
}
// Icône du sprite SVG de index.html (décorative : le bouton porte son propre libellé)
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<use href="#i-${name}"/>`;
  return svg;
}

// Petit message de confirmation en bas de l'écran
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
const fmt = s => { s = Math.floor(s || 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
// Durée totale d'une playlist : « 29 h 58 min », ou « 42 min » sous l'heure
const fmtTotal = s => { const m = Math.round((s || 0) / 60), hh = Math.floor(m / 60); return hh ? `${hh} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };

// ---------- Connexion ----------
// Navidrome tourne sur la même machine que l'app (port 4533) : adresse pré-remplie, à partir de celle de la page
{ const f = $('#login'); if (!f.server.value && location.hostname) f.server.value = f.server.placeholder = `${location.protocol}//${location.hostname}:4533`; }
$('#login').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, err = f.querySelector('.error');
  const s = [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
  auth = { server: f.server.value.replace(/\/+$/, ''), u: f.user.value, s, t: md5(f.pass.value + s) };
  err.textContent = '';
  try {
    await api('ping');
    localStorage.setItem('zaza.auth', JSON.stringify(auth));
    f.reset();
    start();
  } catch (x) {
    auth = null;
    err.textContent = x.code === 40 ? 'Identifiant ou mot de passe incorrect.'
      : x instanceof TypeError ? 'Serveur injoignable. Vérifie l’adresse et que Navidrome tourne.'
      : `Connexion impossible : ${x.message}`;
  }
});

function logout() {
  localStorage.removeItem('zaza.auth');
  audio.pause(); audio.removeAttribute('src');
  queue = []; ordered = []; pos = -1;
  localStorage.removeItem('zaza.session');
  auth = null; start();
}

// Exécute une action serveur ; en cas d'échec, l'utilisateur le voit au lieu d'un silence.
async function attempt(fn) {
  try { await fn(); } catch (e) { toast(`Échec : ${e.message}. Réessaie.`); }
}

// ytdl_server.py (import, tags, images, journal d'écoute) : adresse à changer lors du passage au VPS
// Adresse du serveur d'outils : réglable ; par défaut, la même machine que l'app, port 8001 (marche aussi depuis l'iPhone)
const ytDefault = () => `${location.protocol}//${['localhost', ''].includes(location.hostname) ? '127.0.0.1' : location.hostname}:8001`;
const YTDL = (localStorage.getItem('zaza.ytUrl') || ytDefault()).replace(/\/+$/, '');
// Clé du serveur d'outils (affichée au démarrage de ytdl_server.py), ajoutée à chaque appel vers lui
const ytKey = () => localStorage.getItem('zaza.ytKey') ?? '';
const ytImg = url => `${url}${url.includes('?') ? '&' : '?'}t=${encodeURIComponent(ytKey())}`; // une <img> ne peut pas envoyer d'en-tête
const nativeFetch = window.fetch.bind(window);
window.fetch = (url, opts = {}) => String(url).startsWith(YTDL)
  ? nativeFetch(url, { ...opts, headers: { ...opts.headers, 'X-Zaza-Token': ytKey() } })
  : nativeFetch(url, opts);

// ---------- Lecteur + file d'attente ----------
let queue = [], pos = -1;
// Aléatoire : on mélange la file (le titre en cours reste en tête) et on garde l'ordre d'origine pour le rétablir.
let shuffle = localStorage.getItem('zaza.shuffle') === 'true', ordered = [];
const mix = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Mood en cours (roulette de l'accueil) : son icône dans la barre, à droite, tant qu'on écoute sa sélection
let mood = localStorage.getItem('zaza.mood');
function showMood() {
  const chip = $('#np-mood');
  chip.hidden = !mood || !MOOD_ICONS[mood];
  if (chip.hidden) return;
  chip.title = chip.ariaLabel = `Mood en cours : ${mood}. Modifier le mood`;
  chip.innerHTML = `<svg viewBox="0 0 30 30" aria-hidden="true" shape-rendering="crispEdges">${pixIcon(mood, 15, 15, 3)}</svg>`; // icône de nos constantes
  $('.mood-btn')?.classList.add('active');
}
function setMood(name) {
  if (mood && !name) renCheer(mood, true); // on quitte un mood (bouton « Sans mood » ou autre liste lancée)
  mood = name;
  name ? localStorage.setItem('zaza.mood', name) : localStorage.removeItem('zaza.mood');
  if (queue[pos]) setDance(danceFor(queue[pos])); // « Sans mood » : retour à la danse du genre du titre
  $('.mood-btn')?.classList.toggle('active', !!name);
  showMood();
}
// Toute autre liste lancée quitte le mood ; la roulette repasse son nom juste après
function playList(list, i = 0, { mood: m = null } = {}) {
  setMood(m);
  ordered = [...list];
  if (shuffle) { queue = [list[i], ...mix(list.filter((_, j) => j !== i))]; pos = 0; }
  else { queue = [...list]; pos = i; }
  load(); renderQueue();
}
function setShuffle(on) {
  shuffle = on;
  localStorage.setItem('zaza.shuffle', on);
  const b = $('#shuffle-btn');
  b.classList.toggle('on', on); b.ariaPressed = String(on);
  b.title = on ? 'Lecture aléatoire : activée' : 'Lecture aléatoire : désactivée';
  const cur = queue[pos];
  if (!cur) return;
  if (on) { queue = [cur, ...mix(queue.filter((_, j) => j !== pos))]; pos = 0; }
  else { queue = ordered.length ? [...ordered] : queue; pos = Math.max(0, queue.findIndex(s => s.id === cur.id)); }
  renderQueue();
}
function enqueue(song) {
  if (queue.some(s => s.id === song.id)) return toast(`Déjà dans la file : ${song.title}`);
  queue.push(song); ordered.push(song);
  toast(`Ajouté à la file : ${song.title}`);
  if (pos < 0) { pos = 0; load(); } else renderQueue();
}

// ---------- File d'attente (popover au-dessus du bouton) ----------
const queuePop = $('#queue-pop'), queueBtn = $('#queue-btn');
function renderQueue() {
  saveSession();
  if (!queuePop.matches(':popover-open')) return;
  queuePop.replaceChildren(h('h2', { textContent: 'File d’attente' }), queue.length
    ? songList(queue, {
        numbered: false, minimal: true,
        onPlay: i => { pos = i; load(); },
        onMove: (from, to) => {
          const cur = queue[pos], [moved] = queue.splice(from, 1);
          queue.splice(to, 0, moved);
          pos = queue.indexOf(cur);
          if (!shuffle) ordered = [...queue];
          renderQueue();
        },
        onRemove: i => {
          ordered = ordered.filter(o => o.id !== queue[i].id);
          queue.splice(i, 1);
          if (i < pos) pos--;
          else if (i === pos) { audio.pause(); pos = Math.min(pos, queue.length - 1); if (pos >= 0) load(); }
          renderQueue();
        },
      })
    : h('p', { className: 'empty', textContent: 'La file est vide. Lance un artiste ou ajoute des titres avec le bouton +.' }));
  markPlaying();
  queuePop.querySelector('li.cur')?.scrollIntoView({ block: 'nearest' });
}
queuePop.addEventListener('toggle', e => {
  const open = e.newState === 'open';
  queueBtn.classList.toggle('open', open);
  if (!open) return;
  // Ancré au bouton : bord droit aligné, juste au-dessus de la barre de lecture
  const r = queueBtn.getBoundingClientRect();
  queuePop.style.right = `${Math.max(8, innerWidth - r.right)}px`;
  queuePop.style.bottom = `${innerHeight - r.top + 8}px`;
  renderQueue();
});

// Met en évidence le titre en cours dans toutes les listes affichées
function markPlaying() {
  const id = queue[pos]?.id;
  for (const li of document.querySelectorAll('.tracks li[data-id]')) li.classList.toggle('cur', li.dataset.id === id);
}

// Journal d'écoute daté (Subsonic ne garde que le nombre d'écoutes) : [horodatage, id, durée], sur cet appareil
// Copie locale du journal ; ytdl_server.py garde le journal commun à tous les appareils (synchronisé quand il répond)
const plays = () => JSON.parse(localStorage.getItem('zaza.plays') || '[]');
const savePlays = list => localStorage.setItem('zaza.plays', JSON.stringify(list.slice(-20000)));
const logPlay = s => { savePlays([...plays(), [Date.now(), s.id, Math.round(s.duration || 0)]]); syncPlays(); };
// Envoie les écoutes pas encore confirmées par le serveur, puis récupère le journal commun et le fusionne
async function syncPlays() {
  const sent = Number(localStorage.getItem('zaza.playsSent') || 0), local = plays();
  const pending = local.filter(([t]) => t > sent);
  try {
    if (pending.length) {
      const res = await fetch(`${YTDL}/plays`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plays: pending }), signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      localStorage.setItem('zaza.playsSent', Math.max(...pending.map(([t]) => t)));
    }
    const res = await fetch(`${YTDL}/plays`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const all = new Map([...plays(), ...(await res.json()).plays].map(p => [`${p[0]}|${p[1]}`, p]));
    savePlays([...all.values()].sort((a, b) => a[0] - b[0]));
    return true;
  } catch { return false; } // serveur absent (ex. iPhone hors réseau) : les écoutes restent en attente
}

// Historique d'écoute (Subsonic n'en fournit pas pour les titres) : 20 derniers titres lancés, sur cet appareil
const recent = () => JSON.parse(localStorage.getItem('zaza.recent') || '[]');
const remember = s => localStorage.setItem('zaza.recent', JSON.stringify([s, ...recent().filter(r => r.id !== s.id)].slice(0, 20)));

// Enchaînement presque sans blanc : 30 s avant la fin, le titre suivant est téléchargé en mémoire
// shortcut: reste un blanc de quelques dizaines de ms (démarrage du décodage) ; le vrai gapless demanderait Web Audio.
let pre = null, blobUrl = null, prefetching = false;
audio.addEventListener('timeupdate', () => {
  const nxt = queue[pos + 1];
  if (!nxt || prefetching || pre?.id === nxt.id || !(dur() - now() < 30)) return;
  prefetching = true;
  fetch(streamUrl(nxt)).then(r => r.ok ? r.blob() : null).then(b => {
    if (!b) return;
    if (pre) URL.revokeObjectURL(pre.url);
    pre = { id: nxt.id, url: URL.createObjectURL(b) };
  }).catch(() => {}).finally(() => { prefetching = false; });
});
function load({ play = true, at = 0 } = {}) {
  const s = queue[pos];
  if (!s) return;
  if (play) remember(s);
  scrobbled = null;
  // Titre suivant déjà téléchargé en mémoire (voir prefetch) : il démarre sans attendre le réseau
  if (blobUrl && blobUrl !== pre?.url) URL.revokeObjectURL(blobUrl);
  blobUrl = pre?.id === s.id ? pre.url : null;
  if (blobUrl) pre = null;
  offset = !blobUrl && converted(s) ? Math.floor(at) : 0;
  audio.src = blobUrl ?? streamUrl(s, offset);
  showQuality(s);
  replayGain(s);
  if (at && !offset) audio.addEventListener('loadedmetadata', () => { audio.currentTime = at; }, { once: true });
  if (play) audio.play().catch(() => {}); // iOS peut refuser l'autoplay : l'utilisateur relance avec ▶
  $('#np-title').textContent = s.title;
  resetTempo(); // nouveau titre, nouveau tempo
  setDance(danceFor(s));
  // La file (reprise de session, listes déjà affichées) peut garder un ancien genre : on relit le titre chez Navidrome
  api('getSong', { id: s.id }).then(({ song }) => {
    if (queue[pos] === s) { Object.assign(s, song); replayGain(s); showQuality(s); } // valeurs à jour (ReplayGain calculé depuis)
    Object.assign(s, song);
    if (queue[pos] === s) setDance(danceFor(s));
  }).catch(() => {});
  // Pochette et artiste mènent à la page de l'artiste (ses albums y sont listés)
  const toArtist = s.artistId ? `#/artist/${s.artistId}` : null;
  Object.assign($('#np-artist'), { textContent: s.artist ?? '' });
  for (const a of [$('#np-artist'), $('#np-cover-link')]) {
    if (toArtist) { a.href = toArtist; a.title = `Voir ${s.artist ?? 'l’artiste'}`; } else { a.removeAttribute('href'); a.removeAttribute('title'); }
  }
  $('#np-cover-link').ariaLabel = `Voir ${s.artist ?? 'l’artiste'}`;
  $('#np-cover-link').hidden = false;
  $('#np-cover').src = cover(s, matchMedia('(max-width: 700px)').matches ? 600 : 104); // téléphone : grande pochette nette dans le lecteur plein écran
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: s.title, artist: s.artist,
      artwork: [{ src: cover(s, 512), sizes: '512x512' }],
    });
  }
  markPlaying();
  saveSession();
  loadLyrics();
}

// Reprise : file, place dans la file et position dans le titre, gardées sur cet appareil
let lastSave = 0;
function saveSession() {
  lastSave = Date.now();
  if (pos < 0) return localStorage.removeItem('zaza.session');
  localStorage.setItem('zaza.session', JSON.stringify({ queue, ordered, pos, t: Math.floor(now()) }));
}
function restoreSession() {
  if (queue.length) return; // reconnexion pendant une écoute : on garde la file en cours
  let saved;
  try { saved = JSON.parse(localStorage.getItem('zaza.session')); } catch { return; }
  if (!saved?.queue?.[saved.pos]) return;
  ({ queue, ordered, pos } = saved);
  load({ play: false, at: saved.t }); // pas de lecture auto au chargement : ▶ reprend là où on s'était arrêté
  // Titre repris après sa moitié : l'écoute a déjà été comptée avant le rechargement
  const s = queue[pos];
  if (saved.t >= Math.min((s.duration || 0) / 2, 240)) scrobbled = s.id;
}
audio.addEventListener('timeupdate', () => { if (Date.now() - lastSave > 5000) saveSession(); });
audio.addEventListener('pause', saveSession);
addEventListener('pagehide', saveSession);
const next = () => { if (pos < queue.length - 1) { pos++; load(); } };
const prev = () => { if (now() > 3 || pos <= 0) seekTo(0); else { pos--; load(); } };
const toggle = () => { if (!audio.src) { if (queue.length) { pos = Math.max(pos, 0); load(); } } else if (audio.paused) audio.play(); else audio.pause(); };

audio.addEventListener('ended', next);
// Flux converti à la volée (app Mac, Safari) : sa durée est « infinie » et Safari ne signale pas toujours la fin.
// On passe donc au suivant quand la durée connue de Navidrome est atteinte.
audio.addEventListener('timeupdate', () => {
  const s = queue[pos];
  if (!Number.isFinite(audio.duration) && s?.duration && !audio.paused && now() >= s.duration - .4 && audio.dataset.endedFor !== s.id) {
    audio.dataset.endedFor = s.id; next();
  }
});

// Écoute comptée par Navidrome (playCount) : règle usuelle, à la moitié du titre ou après 4 min, une fois par lancement.
let scrobbled = null;
audio.addEventListener('timeupdate', () => {
  const s = queue[pos];
  if (!s || scrobbled === s.id || !dur() || audio.paused) return; // en pause (ex. position restaurée) : pas d'écoute
  if (now() >= Math.min(dur() / 2, 240)) {
    scrobbled = s.id;
    logPlay(s);
    api('scrobble', { id: s.id, submission: true }).catch(() => {}); // une écoute non comptée ne doit pas gêner la lecture
  }
});
// .playing sur la barre : bouton pause, et Ren passe du repos à la danse (style.css)
// Téléphone : le mini-lecteur s'ouvre en plein écran au toucher (pochette, titre ou artiste)
const phone = matchMedia('(max-width: 700px)');
const setOpen = open => { bar.classList.toggle('open', open); $('#np-close').hidden = !open; };
$('.np').addEventListener('click', e => {
  if (!phone.matches || bar.classList.contains('open')) return; // ouvert : les liens vers l'artiste marchent
  e.preventDefault(); setOpen(true);
}, true);
$('#np-close').onclick = () => setOpen(false);
$('#np-close').hidden = true;
addEventListener('hashchange', () => setOpen(false));
addEventListener('keydown', e => { if (e.key === 'Escape' && bar.classList.contains('open')) setOpen(false); });
$('#zen-btn').addEventListener('click', () => setOpen(false));
phone.addEventListener('change', () => setOpen(false));
audio.addEventListener('play', () => { bar.classList.add('playing'); $('#play').ariaLabel = 'Pause'; });
audio.addEventListener('pause', () => {
  bar.classList.remove('playing'); $('#play').ariaLabel = 'Lecture';
});
// ---------- Sortie audio : nom et type de l'appareil (PC), AirPlay (iPhone) ----------
// Icônes pixel art (# : ton principal, o : corail) ; le type est deviné d'après le nom donné par le système
const OUT_ICONS = {
  airpods: ['.##....##.', '#oo#..#oo#', '#oo#..#oo#', '.##....##.', '.##....##.', '.##....##.', '.##....##.', '.oo....oo.'],
  casque: ['..######..', '.#......#.', '#........#', '#........#', 'oo......oo', 'oo......oo', 'oo......oo', '.o......o.'],
  enceinte: ['.######.', '#......#', '#..oo..#', '#.o..o.#', '#..oo..#', '#......#', '#.oooo.#', '#.o..o.#', '#.oooo.#', '.######.'],
  ecran: ['##########', '#oooooooo#', '#oooooooo#', '#oooooooo#', '#oooooooo#', '##########', '....##....', '..######..'],
  airplay: ['##########', '#........#', '#........#', '#........#', '##..oo..##', '...oooo...', '..oooooo..', '.oooooooo.'],
  pc: ['....#......', '...##...o..', '..#.#.o..o.', '###.#..o..o', '###.#..o..o', '..#.#.o..o.', '...##...o..', '....#......'],
};
const outKind = label => {
  const l = label.toLowerCase();
  if (/airpods|buds|earbud|écouteur|ecouteur|earphone/.test(l)) return 'airpods';
  if (/casque|headphone|headset|wh-|xm\d|beats|arctis|hyperx/.test(l)) return 'casque';
  if (/hdmi|display|écran|ecran|monitor|tv|nvidia|amd high definition/.test(l)) return 'ecran';
  if (/enceinte|speaker(?!s \()|jbl|bose|sonos|marshall|ue boom|soundlink|bluetooth/.test(l)) return 'enceinte';
  return 'pc';
};
const outBtn = $('#out-btn');
let sinkId = localStorage.getItem('zaza.sink') || 'default', outName = '';
const showOut = (kind, label) => {
  outBtn.hidden = false;
  outBtn.dataset.kind = kind;
  outBtn.title = outBtn.ariaLabel = label;
  outBtn.innerHTML = `<svg viewBox="0 0 12 12" aria-hidden="true" shape-rendering="crispEdges">${pixIcon(OUT_ICONS[kind], 6, 6, 1)}</svg>`; // icônes de nos constantes
};
// Chrome/Edge : la liste des sorties n'a ses noms qu'après une autorisation micro (rien n'est enregistré)
const outputs = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput');
const cleanName = d => d.label.replace(/^(Par défaut|Default|Communications) - /, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '');
async function refreshOut() {
  const list = await outputs();
  const cur = list.find(d => d.deviceId === sinkId) ?? list.find(d => d.deviceId === 'default') ?? list[0];
  if (!cur?.label) return showOut('pc', 'Sortie audio : clique pour voir et choisir l’appareil');
  showOut(outKind(cleanName(cur)), `Sortie audio : ${cleanName(cur)}`);
  outName = cleanName(cur); showQuality(queue[pos]);
}
async function setSink(id) {
  sinkId = id;
  id === 'default' ? localStorage.removeItem('zaza.sink') : localStorage.setItem('zaza.sink', id);
  await audio.setSinkId(id === 'default' ? '' : id);
  refreshOut();
}
// Lancé en fin de chargement (pixIcon est défini plus bas)
function initOutput() {
if (navigator.mediaDevices?.enumerateDevices && 'setSinkId' in HTMLMediaElement.prototype) {
  refreshOut();
  navigator.mediaDevices.addEventListener('devicechange', () => {
    // Appareil débranché ou éteint : retour à la sortie par défaut
    outputs().then(list => { if (sinkId !== 'default' && !list.some(d => d.deviceId === sinkId)) setSink('default').catch(() => {}); else refreshOut(); });
  });
  if (sinkId !== 'default') audio.setSinkId(sinkId).catch(() => { sinkId = 'default'; localStorage.removeItem('zaza.sink'); });
  toggleMenu(outBtn, async () => {
    let list = await outputs();
    if (!list.some(d => d.label)) {
      try { (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop()); } // juste pour les noms
      catch { return toast('Sans l’autorisation, le navigateur ne donne pas le nom des appareils'); }
      list = await outputs(); refreshOut();
    }
    // « default » est un alias de l'appareil par défaut : on le garde, sans répéter son appareil
    const def = list.find(d => d.deviceId === 'default');
    const items = list.filter(d => d.deviceId !== 'communications' && !(def && d.deviceId !== 'default' && d.groupId === def.groupId && cleanName(d) === cleanName(def)));
    const menu = h('div', { className: 'edit-menu out-menu', popover: 'auto', role: 'menu' },
      items.map(d => h('button', { type: 'button', role: 'menuitemradio', ariaChecked: d.deviceId === sinkId, className: d.deviceId === sinkId ? 'on' : '',
        onclick: () => { menu.hidePopover(); setSink(d.deviceId).then(() => toast(`Son sur ${cleanName(d)}`), e => toast(`Échec : ${e.message}`)); } },
        h('span', { className: 'out-ico', innerHTML: `<svg viewBox="0 0 12 12" aria-hidden="true" shape-rendering="crispEdges">${pixIcon(OUT_ICONS[outKind(cleanName(d))], 6, 6, 1)}</svg>` }),
        d.deviceId === 'default' ? `Par défaut (${cleanName(d)})` : cleanName(d))));
    menu.addEventListener('toggle', e => { outBtn.ariaExpanded = e.newState === 'open'; if (e.newState === 'closed') menu.remove(); });
    document.body.append(menu);
    menu.showPopover();
    const r = outBtn.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${r.top - menu.offsetHeight - 8}px`; // au-dessus de la barre
  });
} else if (window.WebKitPlaybackTargetAvailabilityEvent) {
  // iPhone / Safari : bouton AirPlay (sélecteur d'Apple), allumé quand le son part en AirPlay ; Safari ne donne pas le nom
  showOut('airplay', 'AirPlay');
  outBtn.hidden = true;
  audio.addEventListener('webkitplaybacktargetavailabilitychanged', e => { outBtn.hidden = e.availability !== 'available'; });
  audio.addEventListener('webkitcurrentplaybacktargetiswirelesschanged', () => {
    const on = audio.webkitCurrentPlaybackTargetIsWireless;
    outName = on ? 'AirPlay' : ''; showQuality(queue[pos]);
    outBtn.classList.toggle('active', on);
    outBtn.title = outBtn.ariaLabel = on ? 'AirPlay : en cours' : 'AirPlay';
  });
  outBtn.onclick = () => audio.webkitShowPlaybackTargetPicker();
}
}

// ---------- App de bureau (Tauri) : barre de titre dessinée par Zaza ----------
// La fenêtre n'a plus de barre système : une bande pour la déplacer (double-clic : agrandir) et les trois boutons.
if (window.__TAURI__?.window) {
  const win = window.__TAURI__.window.getCurrentWindow(), mac = /Mac/.test(navigator.platform);
  document.documentElement.classList.add('desktop', mac ? 'desktop-mac' : 'desktop-win');
  const btn = (label, cls, run, svg) => h('button', { type: 'button', className: `tb-btn ${cls}`, ariaLabel: label, title: label, onclick: run, innerHTML: svg });
  document.body.prepend(h('div', { id: 'titlebar' },
    mac ? '' : h('div', { className: 'tb-btns' },
      btn('Réduire', '', () => win.minimize(), '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1 5h8" /></svg>'),
      btn('Agrandir', '', () => win.toggleMaximize(), '<svg viewBox="0 0 10 10" aria-hidden="true"><rect x="1.5" y="1.5" width="7" height="7" /></svg>'),
      btn('Fermer (la musique continue)', 'tb-close', () => win.close(), '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>'))));
  document.getElementById('titlebar').setAttribute('data-tauri-drag-region', ''); // h() pose les propriétés, pas les attributs
}

// ---------- Audiophile : trajet du son, fiche technique, forme d'onde, spectre ----------
const analyses = new Map(); // id → promesse de l'analyse (ytdl_server.py la calcule une fois et la garde)
const getAnalysis = s => {
  if (!s?.path) return Promise.reject(new Error('Chemin du fichier inconnu'));
  if (!analyses.has(s.id)) {
    const p = fetch(`${YTDL}/analysis?path=${encodeURIComponent(s.path)}`).then(async r => {
      const j = await r.json().catch(() => ({ error: OLD_SERVER(r) }));
      if (!r.ok) throw new Error(j.error);
      return j;
    });
    p.catch(() => analyses.delete(s.id)); // échec : on réessaiera plus tard
    analyses.set(s.id, p);
  }
  return analyses.get(s.id);
};
// Trajet du son, du fichier jusqu'à la sortie ; ok : rien n'y dégrade le signal
function signalPath(s) {
  const q = quality(s), raw = !mp3 || playsRaw(s);
  const steps = [
    { label: q?.text ?? 'Format inconnu', ok: !!q?.lossless, hint: q?.title ?? '' },
    { label: raw ? 'tel quel' : 'converti en MP3 192', ok: raw, hint: raw ? 'Le fichier arrive sans conversion' : 'Navidrome le convertit (mode mobile) : perte de qualité' },
    { label: rgDb != null ? `ReplayGain ${rgDb >= 0 ? '+' : ''}${rgDb.toFixed(1)} dB` : 'volume d’origine', ok: true, hint: 'Correction de volume pour homogénéiser les titres' },
  ];
  if (userVol < 1) steps.push({ label: `volume ${Math.round(userVol * 100)} %`, ok: false, hint: 'Baisser le volume dans l’app réduit un peu la précision : laisse 100 % et règle sur l’ampli' });
  steps.push({ label: outName || 'sortie par défaut', ok: true, hint: 'Appareil de sortie' });
  return { steps, ok: !!q?.lossless && raw, text: steps.map(x => x.label).join(' → ') };
}
function showQuality(s) {
  const b = $('#np-quality');
  b.hidden = !s;
  if (!s) return;
  const sp = signalPath(s);
  b.replaceChildren(h('span', { className: `sig-dot${sp.ok ? ' ok' : ''}` }), qBadge(s));
  b.title = `${sp.ok ? 'Trajet sans perte' : 'Trajet avec perte'} : ${sp.text}\nClic : fiche technique`;
  b.ariaLabel = `Fiche technique. ${b.title}`;
}
$('#np-quality').onclick = () => techSheet(queue[pos]);
const drLabel = dr => dr == null ? 'inconnue' : dr <= 7 ? 'compressée (loudness war)' : dr <= 11 ? 'correcte' : 'aérée';
async function techSheet(s) {
  if (!s) return;
  const dlg = h('dialog', { className: 'tech-dlg' });
  const sp = signalPath(s), body = h('div', { className: 'tech-body' }, h('p', { className: 'empty', textContent: 'Analyse du titre… (quelques secondes la première fois)' }));
  dlg.append(
    h('h2', { textContent: s.title }), h('p', { className: 'tech-sub', textContent: [s.artist, s.album && !unknownAlbum(s.album) ? s.album : ''].filter(Boolean).join(' · ') }),
    h('div', { className: 'sig-path', role: 'list', ariaLabel: `Trajet du son : ${sp.text}` },
      sp.steps.map((x, i) => [i ? h('span', { className: 'sig-arrow', ariaHidden: 'true', textContent: '→' }) : '',
        h('span', { className: `sig-step${x.ok ? ' ok' : ''}`, role: 'listitem', title: x.hint, textContent: x.label })])),
    body, h('div', { className: 'mood-acts' }, h('button', { textContent: 'Fermer', onclick: () => dlg.close() })));
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
  try {
    const a = await getAnalysis(s), nyq = a.sampleRate / 2;
    const ticks = [0, 5000, 10000, 15000, 20000].filter(f => f < nyq).concat(nyq > 20000 ? [nyq] : []);
    body.replaceChildren(
      h('figure', { className: 'spectro' },
        h('div', { className: 'spectro-img' },
          h('img', { src: ytImg(`${YTDL}/spectrum?path=${encodeURIComponent(s.path)}`), alt: `Spectrogramme : contenu jusqu’à ${(a.cutoff / 1000).toFixed(1)} kHz` }),
          h('span', { className: 'spectro-cut', style: `bottom:${(a.cutoff / nyq * 100).toFixed(1)}%`, textContent: `${(a.cutoff / 1000).toFixed(1)} kHz` }),
          h('div', { className: 'spectro-axis', ariaHidden: 'true' }, ticks.map(f => h('span', { style: `bottom:${(f / nyq * 100).toFixed(1)}%`, textContent: f ? `${Math.round(f / 1000)}k` : '0' })))),
        h('figcaption', { textContent: a.verdict ? `⚠ ${a.verdict}` : a.lossless ? 'Spectre complet : le fichier semble authentiquement sans perte.'
          : `Compressé : aigus coupés vers ${(a.cutoff / 1000).toFixed(1)} kHz, normal pour ce format.` })),
      h('dl', { className: 'tech-grid' },
        h('dt', { textContent: 'Format' }), h('dd', { textContent: quality(s)?.title ?? '—' }),
        h('dt', { textContent: 'Plage dynamique' }), h('dd', { textContent: a.dr == null ? '—' : `DR ${a.dr} · ${drLabel(a.dr)}` }),
        h('dt', { textContent: 'ReplayGain' }), h('dd', { textContent: s.replayGain?.trackGain != null ? `${s.replayGain.trackGain > 0 ? '+' : ''}${s.replayGain.trackGain.toFixed(2)} dB · crête ${(s.replayGain.trackPeak ?? 0).toFixed(3)}` : 'non mesuré (Réglages → Mesurer le volume)' }),
        h('dt', { textContent: 'Fichier' }), h('dd', { className: 'tech-path', textContent: s.path ?? '—' })));
  } catch (e) { body.replaceChildren(h('p', { className: 'error', textContent: `Analyse impossible : ${e.message}` })); }
}
// Spectre en direct du mode Zen (PC) : 28 bandes en échelle logarithmique, en blocs de pixels
const zenSpec = $('#zen-spectrum');
let specPeaks = [];
function drawSpectrum() {
  const B = 28, rows = 14, cell = 6, gap = 2, W = B * (cell + gap), H = rows * (cell + gap);
  if (zenSpec.width !== W) { zenSpec.width = W; zenSpec.height = H; zenSpec.classList.add('live'); } // affiché seulement une fois dessiné (pas sur iPhone)
  specAnalyser.getByteFrequencyData(specData);
  const g = zenSpec.getContext('2d'), nyq = specAnalyser.context.sampleRate / 2, bins = specData.length;
  g.clearRect(0, 0, W, H);
  for (let b = 0; b < B; b++) {
    // Bandes logarithmiques de 50 Hz à 14 kHz ; moyenne des cases (la crête seule fait tout plafonner)
    const f0 = 50 * (14000 / 50) ** (b / B), f1 = 50 * (14000 / 50) ** ((b + 1) / B);
    const i0 = Math.floor(f0 / nyq * bins), i1 = Math.max(i0 + 1, Math.ceil(f1 / nyq * bins));
    let v = 0; for (let i = i0; i < i1; i++) v += specData[i];
    v /= i1 - i0;
    if (v) v = Math.min(255, v + b * 5); // pente ~4 dB/octave : la musique a bien moins d'énergie dans les aigus
    const lv = Math.round((v / 255) ** 1.3 * rows); // courbe : les niveaux moyens restent lisibles, le haut se mérite
    specPeaks[b] = Math.max(lv, (specPeaks[b] ?? 0) - .12); // crête qui retombe doucement
    for (let r = 0; r < lv; r++) { g.fillStyle = `rgba(255,255,255,${.3 + r / rows * .55})`; g.fillRect(b * (cell + gap), H - (r + 1) * (cell + gap), cell, cell); }
    const pk = Math.round(specPeaks[b]);
    if (pk > 0) { g.fillStyle = '#FF8FA3'; g.fillRect(b * (cell + gap), H - pk * (cell + gap), cell, cell); }
  }
}

// Ren au rythme (PC seulement) : on suit l'énergie des basses ; à chaque battement il sautille.
// Sur iPhone, faire passer le son par Web Audio couperait la lecture écran verrouillé : on s'abstient.
const beatOK = !matchMedia('(pointer: coarse)').matches && 'AudioContext' in window;
if (beatOK) audio.crossOrigin = 'anonymous'; // Navidrome autorise (CORS *) : sans cela l'analyse rendrait le son muet
let analyser, beatData, beatAvg = 0, lastBeat = 0, specAnalyser, specData;
const renEl = document.querySelector('.ren');
function startBeat() {
  if (!beatOK || analyser) return;
  const ctx = new AudioContext();
  analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  // Analyse à part pour le spectre du mode Zen : plus fine dans les basses, plage de volume qui ne sature pas
  specAnalyser = Object.assign(ctx.createAnalyser(), { fftSize: 8192, smoothingTimeConstant: .78, minDecibels: -78, maxDecibels: -22 });
  specData = new Uint8Array(specAnalyser.frequencyBinCount);
  if (audio.captureStream) {
    // On écoute une copie du son : le lecteur joue lui-même sur la sortie choisie (setSinkId fiable, Bluetooth compris)
    const stream = audio.captureStream();
    let src;
    const hook = () => { // chaque nouveau titre ajoute une nouvelle piste au flux
      const t = stream.getAudioTracks().at(-1);
      if (!t) return;
      src?.disconnect();
      src = ctx.createMediaStreamSource(new MediaStream([t]));
      src.connect(analyser); // pas vers ctx.destination : le son sortirait deux fois
      src.connect(specAnalyser);
    };
    stream.addEventListener('addtrack', hook);
    hook();
  } else { // navigateur sans captureStream : le son passe par l'analyse
    const el = ctx.createMediaElementSource(audio);
    el.connect(analyser); el.connect(specAnalyser);
    analyser.connect(ctx.destination);
  }
  beatData = new Uint8Array(analyser.frequencyBinCount);
  audio.addEventListener('play', () => ctx.resume());
  ctx.resume();
  requestAnimationFrame(beatLoop);
}
function beatLoop(now) {
  requestAnimationFrame(beatLoop);
  if (audio.paused || !renEl) return;
  analyser.getByteFrequencyData(beatData);
  if (zenSpec.isConnected && $('#app').classList.contains('zen')) drawSpectrum();
  const e = (beatData[1] + beatData[2] + beatData[3] + beatData[4]) / 4; // ~50–200 Hz : grosse caisse et basse
  beatAvg = beatAvg * .95 + e * .05;
  if (e < 60 || e < beatAvg * 1.15 || now - lastBeat < 280) return;
  lastBeat = now;
  onBeat(now);
  renEl.classList.remove('beat'); void renEl.getBoundingClientRect(); renEl.classList.add('beat');
}
audio.addEventListener('play', startBeat);
audio.addEventListener('pause', () => { lastBeat = 0; onsets = []; }); // les battements d'avant la pause ne comptent plus
$('#next').onclick = next;
$('#np-mood').onclick = () => moodWheel(); // la pastille du mood en cours rouvre le cercle
$('#shuffle-btn').onclick = () => { setShuffle(!shuffle); toast(shuffle ? 'Lecture aléatoire activée' : 'Lecture aléatoire désactivée'); };
setShuffle(shuffle);
$('#prev').onclick = prev;
$('#play').onclick = toggle;
if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('nexttrack', next);
  navigator.mediaSession.setActionHandler('previoustrack', prev);
}

// Barre de progression : on ne la met pas à jour pendant que l'utilisateur la fait glisser.
// Durée du titre : celle du fichier, sinon celle de Navidrome (un flux converti à la volée annonce une durée infinie)
const dur = () => Number.isFinite(audio.duration) && !offset ? audio.duration : queue[pos]?.duration || 0;
// Aller à t secondes : flux converti (hors copie en mémoire) → redemandé à partir de t ; sinon saut classique
function seekTo(t) {
  const s = queue[pos];
  if (!converted(s) || blobUrl) { audio.currentTime = t; return; }
  const playing = !audio.paused;
  offset = Math.floor(t); audio.src = streamUrl(s, offset);
  if (playing) audio.play().catch(() => {});
}
const seek = $('#seek');
// Partie rose des curseurs (lecture, volume) : dessinée par le CSS d'après --fill, car Safari n'en affiche pas
const fill = el => el.style.setProperty('--fill', `${(el.value - el.min) / ((el.max - el.min) || 1) * 100}%`);
addEventListener('input', e => { if (e.target.type === 'range') fill(e.target); });
let dragging = false;
const seekText = t => { seek.ariaValueText = `${fmt(t)} sur ${fmt(dur())}`; };
seek.addEventListener('input', () => { dragging = true; $('#t-cur').textContent = fmt(seek.value); seekText(seek.value); });
seek.addEventListener('change', () => { seekTo(+seek.value); dragging = false; });
audio.addEventListener('loadedmetadata', () => { seek.max = Math.floor(dur()) || 0; fill(seek); $('#t-dur').textContent = fmt(dur()); });
audio.addEventListener('timeupdate', () => {
  bar.style.setProperty('--p', dur() ? now() / dur() : 0); // trait de progression du mini-lecteur
  if (dragging) return;
  seek.value = Math.floor(now()); fill(seek);
  seekText(now());
  $('#t-cur').textContent = fmt(now());
});

const vol = $('#vol');
// Volume réglé par l'utilisateur × correction ReplayGain du titre en cours
// shortcut: le lecteur ne peut qu'atténuer (volume ≤ 1) : un titre plus faible que la référence n'est pas remonté.
// Pour le remonter, il faudrait repasser le son par Web Audio (GainNode), ce qu'on évite pour le changement de sortie.
let userVol = Number(localStorage.getItem('zaza.vol') ?? 1), rgFactor = 1, rgDb = null;
const applyVol = () => { audio.volume = Math.min(1, userVol * rgFactor); fill(vol); };
// Mode : 'track' (par titre, défaut), 'album' (garde les écarts voulus dans un album), 'off'
function replayGain(s) {
  const mode = localStorage.getItem('zaza.rg') ?? 'track', rg = s?.replayGain;
  const gain = mode === 'off' || !rg ? null : mode === 'album' ? rg.albumGain ?? rg.trackGain : rg.trackGain ?? rg.albumGain;
  const peak = mode === 'album' ? rg?.albumPeak || rg?.trackPeak : rg?.trackPeak || rg?.albumPeak;
  rgFactor = gain == null ? 1 : Math.min(10 ** (gain / 20), peak ? 1 / peak : Infinity); // jamais au-delà de la crête : pas de saturation
  rgDb = gain == null ? null : 20 * Math.log10(rgFactor);
  applyVol();
}
vol.value = userVol; applyVol();
vol.oninput = () => { userVol = +vol.value; applyVol(); localStorage.setItem('zaza.vol', vol.value); showQuality(queue[pos]); };

// Raccourcis (PC) : Espace lecture/pause, ← → titre précédent/suivant, ↑ ↓ volume, Z mode Zen.
// Ignorés quand on tape dans un champ, qu'une boîte de dialogue est ouverte, ou avec Ctrl/Alt/Cmd.
const setVol = v => { vol.value = userVol = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100; applyVol(); localStorage.setItem('zaza.vol', vol.value); showQuality(queue[pos]); };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
  switch (e.code) {
    case 'Space': if (e.target.closest('button, [role=button]')) return; toggle(); break;
    case 'ArrowRight': next(); break;
    case 'ArrowLeft': prev(); break;
    case 'ArrowUp': setVol(userVol + .05); toast(`Volume ${Math.round(userVol * 100)} %`); break;
    case 'ArrowDown': setVol(userVol - .05); toast(`Volume ${Math.round(userVol * 100)} %`); break;
    case 'KeyZ': zenBtn.click(); break;
    default: return;
  }
  e.preventDefault();
});

// ---------- Playlists : choisir où ajouter ----------
async function addToPlaylist(song) {
  let playlists;
  try { ({ playlists } = await api('getPlaylists')); } catch (e) { return toast(`Échec : ${e.message}. Réessaie.`); }
  const list = $('#pick-list');
  const all = playlists.playlist ?? [];
  list.replaceChildren(...all.map(p => h('button', { value: p.id }, icon('playlist'), p.name)));
  // Nouvelle playlist créée avec ce titre dedans (Entrée = « Créer », pas le premier bouton du formulaire)
  const create = h('button', { value: '__new__', className: 'primary' }, icon('plus'), 'Créer');
  const name = h('input', { name: 'new', placeholder: 'Nouvelle playlist', autocomplete: 'off', ariaLabel: 'Nom de la nouvelle playlist',
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); create.click(); } } });
  list.append(h('div', { className: 'pick-new' }, name, create));
  $('#pick-title').textContent = 'Ajouter à la playlist :';
  const dlg = $('#pick');
  dlg.returnValue = '';
  dlg.showModal();
  dlg.onclose = async () => {
    if (!dlg.returnValue) return;
    try {
      if (dlg.returnValue === '__new__') {
        const n = name.value.trim();
        if (!n) return toast('Donne un nom à la playlist');
        await api('createPlaylist', { name: n, songId: song.id });
        return toast(`Playlist « ${n} » créée avec ce titre`);
      }
      await api('updatePlaylist', { playlistId: dlg.returnValue, songIdToAdd: song.id });
      toast(`Ajouté à « ${all.find(p => p.id === dlg.returnValue)?.name} »`);
    } catch (e) { toast(`Échec : ${e.message}`); }
  };
}

// Lance un scan Navidrome et attend sa fin ; renvoie le nombre de titres de la bibliothèque.
async function scan(full = false) {
  await api('startScan', full ? { fullScan: true } : {}); // complet : relit les tags des fichiers modifiés sur place
  // shortcut: attend 2 min max, au-delà le scan continue côté serveur sans nous
  for (let i = 0; i < 120; i++) {
    const { scanStatus } = await api('getScanStatus');
    if (!scanStatus.scanning) return scanStatus.count;
    await new Promise(r => setTimeout(r, 1000));
  }
}

// Bouton qui ouvre un menu popover : un 2e appui le referme. Le clic hors du menu (sur le bouton) le ferme déjà
// avant notre onclick, qui le rouvrirait : on note à l'appui s'il était ouvert.
const toggleMenu = (btn, open) => {
  let wasOpen = false;
  btn.addEventListener('pointerdown', () => { wasOpen = !!document.querySelector('.edit-menu:popover-open') && btn.ariaExpanded === 'true'; });
  btn.onclick = e => {
    const menu = document.querySelector('.edit-menu:popover-open');
    if (wasOpen || (menu && btn.ariaExpanded === 'true')) { wasOpen = false; menu?.hidePopover(); return; } // clavier : Entrée referme aussi
    open(e);
  };
};
// Un seul bouton « Modifier » qui ouvre un menu (popover natif : Échap et clic extérieur le ferment)
// items : [icône, libellé, action, désactivé?, classe ('danger' : action destructrice)] ; label : nom accessible si le bouton n'est qu'une icône (lignes de titres)
function editMenu(items, { label, iconName = 'settings', tip = 'Modifier…' } = {}) {
  const btn = h('button', { type: 'button', ariaHasPopup: 'menu', ariaExpanded: 'false', ...(label && { className: 'icon', title: tip, ariaLabel: label }) },
    icon(iconName), label ? '' : 'Modifier…');
  toggleMenu(btn, () => {
    // Menu créé à l'ouverture et retiré à la fermeture : rien de plus dans le DOM pour chaque ligne de la liste
    const menu = h('div', { className: 'edit-menu', popover: 'auto', role: 'menu' },
      ...items.map(([ic, text, run, off, cls = '']) => h('button', { type: 'button', role: 'menuitem', disabled: !!off, className: cls,
        onclick: () => { menu.hidePopover(); run(); } }, icon(ic), text)));
    const close = () => menu.hidePopover();
    menu.addEventListener('toggle', e => {
      btn.ariaExpanded = e.newState === 'open';
      if (e.newState === 'closed') { menu.remove(); removeEventListener('scroll', close, true); }
    });
    document.body.append(menu);
    menu.showPopover();
    const r = btn.getBoundingClientRect(), w = menu.offsetWidth, hh = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    menu.style.top = `${r.bottom + 6 + hh > innerHeight ? r.top - hh - 6 : r.bottom + 6}px`; // au-dessus si pas la place dessous
    menu.querySelector('button:not(:disabled)')?.focus();
    addEventListener('scroll', close, true); // le menu est fixe : on le ferme si la page défile
  });
  return btn;
}
// Tâche longue de ytdl_server.py suivie en direct dans les Réglages, puis scan complet (tags modifiés sur place)
function serverTask(label, busy, path, { rescan = true } = {}) {
  const log = h('pre', { className: 'ytlog', hidden: true });
  const b = h('button', { textContent: label, onclick: async () => {
    b.disabled = true; b.textContent = busy;
    log.hidden = false; log.textContent = '';
    const line = t => { log.append(t + '\n'); log.scrollTop = log.scrollHeight; };
    try {
      const res = await fetch(`${YTDL}${path}`, { method: 'POST' });
      if (!res.ok) throw new Error(OLD_SERVER(res));
      let ok = false;
      await readSSE(res, (event, data) => { line(data); ok ||= event === 'done'; });
      if (ok && rescan) { line('Mise à jour de la bibliothèque…'); const n = await scan(true); line(n == null ? 'Scan lancé, il continue en arrière-plan.' : 'Terminé ✓'); }
    } catch (err) { line(`Erreur : ${err.message}${err.message.includes('ytdl_server') ? '' : ' — ytdl_server.py tourne sur le port 8001 ?'}`); }
    b.disabled = false; b.textContent = label;
  } });
  return [b, log];
}
// ---------- Changer l'artiste : l'API Subsonic ne modifie pas les tags, ytdl_server.py s'en charge ----------
const NEW = '\0';
const fold = t => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();  // « héctor » trouve « Héctor »
// Choisir un nom dans une liste avec recherche, ou en saisir un nouveau ; résout le nom choisi ou null
function pickName({ title, names, what, iconName, newLabel }) {
  $('#pick-title').textContent = title;
  const btns = names.map(n => h('button', { value: n }, icon(iconName), n));
  const q = h('input', { type: 'search', placeholder: `Rechercher un ${what}…`, ariaLabel: `Rechercher un ${what}`,
    oninput: () => { const v = fold(q.value.trim()); for (const b of btns) b.hidden = !fold(b.value).includes(v); },
    // Entrée : choisit le premier nom affiché (sinon le formulaire déclencherait « Nouveau… »)
    onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); const b = btns.find(b => !b.hidden); if (b) dlg.close(b.value); } } });
  $('#pick-list').replaceChildren(q, h('button', { value: NEW }, icon('plus'), `${newLabel}…`), ...btns);
  const dlg = $('#pick');
  dlg.returnValue = '';
  dlg.showModal();
  q.focus();
  return new Promise(ok => {
    dlg.onclose = () => ok((dlg.returnValue === NEW ? prompt(`${newLabel} :`, q.value.trim()) : dlg.returnValue)?.trim() || null);
  });
}

async function changeArtist(songs) {
  let artists;
  try { ({ artists } = await api('getArtists')); } catch (e) { return toast(`Échec : ${e.message}. Réessaie.`); }
  const current = new Set(songs.map(s => s.artist));
  const artist = await pickName({ what: 'artiste', iconName: 'artist', newLabel: 'Nouvel artiste',
    title: songs.length > 1 ? `Ranger ces ${songs.length} titres chez :` : `Ranger « ${songs[0].title} » chez :`,
    names: (artists.index ?? []).flatMap(i => i.artist).map(a => a.name).filter(n => !current.has(n)) });
  if (!artist) return;
  try {
    const res = await fetch(`${YTDL}/retag`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ artist, items: songs.map(s => ({ path: s.path, title: s.title })) }) });
    const r = await res.json();
    if (!res.ok) throw new Error(r.error);
  } catch (e) { return toast(`Échec : ${e.message}`); }
  toast(`Rangé chez « ${artist} », mise à jour de la bibliothèque…`);
  try { await scan(); } catch {}
  toast(`Rangé chez « ${artist} »`);
  // Sur la page d'un artiste vidé, il n'y a plus rien à montrer : retour à la liste.
  if (location.hash.startsWith('#/artist/') && songs.length > 1) location.hash = '#/artists'; else route();
}

// ---------- Genres : détectés sur Deezer par ytdl_server.py, corrigeables à la main ----------
// Réponse sans JSON : ytdl_server.py lancé avant l'ajout de cette action
const OLD_SERVER = res => res.status === 401 ? 'Clé du serveur d’outils absente ou fausse : colle-la dans Réglages'
  : res.status === 403 ? 'Serveur d’outils : cette adresse de l’app n’est pas autorisée (ZAZA_ORIGINS)'
  : `ytdl_server.py ne connaît pas encore cette action (HTTP ${res.status}) : redémarre-le (Ctrl+C puis python3 ytdl_server.py)`;
const COMMON_GENRES = ['Rap', 'Pop', 'Electro', 'Techno', 'Dance', 'Rock', 'Metal', 'R&B', 'Soul & Funk', 'Disco', 'Jazz', 'Blues', 'Reggae', 'Latino', 'Reggaeton', 'Classique', 'Chill', 'BO & Jeux vidéo', 'Variété'];
// Supprimer un titre : ytdl_server.py déplace le fichier dans sa corbeille (récupérable), puis Navidrome rescanne
async function deleteSong(s) {
  if (!confirm(`Supprimer « ${s.title} »${s.artist ? ` de ${s.artist}` : ''} de la bibliothèque ?\nLe fichier part dans la corbeille du serveur.`)) return;
  try {
    const res = await fetch(`${YTDL}/delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: s.path }) });
    const r = await res.json().catch(() => ({ error: OLD_SERVER(res) }));
    if (!res.ok) throw new Error(r.error);
  } catch (e) { return toast(`Échec : ${e.message}`); }
  // Retiré de la file d'attente aussi (sauf s'il est en cours de lecture : il finit)
  const cur = queue[pos];
  queue = queue.filter((x, i) => x.id !== s.id || x === cur);
  ordered = ordered.filter(x => x.id !== s.id || x === cur);
  pos = queue.indexOf(cur);
  renderQueue(); saveSession();
  toast(`« ${s.title} » supprimé, mise à jour de la bibliothèque…`);
  try { await scan(); } catch {}
  toast(`« ${s.title} » supprimé`);
  route();
}
async function changeGenre(songs) {
  let known = [];
  try { known = ((await api('getGenres')).genres?.genre ?? []).map(g => g.value); } catch {}
  const current = new Set(songs.map(s => s.genre));
  const genre = await pickName({ what: 'genre', iconName: 'genre', newLabel: 'Nouveau genre',
    title: songs.length > 1 ? `Genre de ces ${songs.length} titres :` : `Genre de « ${songs[0].title} » :`,
    names: [...new Set([...known, ...COMMON_GENRES])].filter(g => g && g.toLowerCase() !== 'music' && !current.has(g)).sort((a, b) => a.localeCompare(b)) });
  if (!genre) return;
  try {
    const res = await fetch(`${YTDL}/genre`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ genre, items: songs.map(s => ({ path: s.path })) }) });
    const r = await res.json().catch(() => ({ error: OLD_SERVER(res) }));
    if (!res.ok) throw new Error(r.error);
  } catch (e) { return toast(`Échec : ${e.message}`); }
  toast(`Genre « ${genre} » enregistré, mise à jour de la bibliothèque…`);
  try { await scan(true); } catch {}
  for (const s of songs) s.genre = genre;
  if (queue[pos] && songs.some(s => s.id === queue[pos].id)) setDance(mood ? danceFor(queue[pos]) : danceOf(genre));
  toast(`Genre « ${genre} » enregistré`);
  route();
}

// Famille de danse de Ren pour un genre (l'ordre compte : « Rock & Pop » danse rock)
const DANCES = [['rap', /rap|hip|trap|drill|grime/], ['techno', /techno|tekno|acid|industrial|minimal|hardstyle|rave/],
  ['metal', /metal|hardcore|thrash|death|black|grind|doom/],
  ['electro', /electro|dance(?!hall)|house|edm|trance|dubstep|drum|club|phonk|synth/],
  ['rock', /rock|punk|grunge|alternati/],
  ['latino', /latin|reggaeton|salsa|bachata|cumbia|kizomba|zouk|bossa|samba|tango|flamenco/],  // avant reggae (reggaeton)
  ['reggae', /reggae|dancehall|ska|\bdub\b/],
  ['funk', /funk|disco|soul|groove|boogie/],
  ['jazz', /jazz|swing|blues|bebop/],
  ['classique', /classi|opera|orchest|baroque|symphon|piano/],
  ['chill', /r&b|rnb|lo-?fi|chill|ambient|jeux|film|bo |acousti|new age/],
  ['pop', /pop|vari|chanson|afro|afri|asiat|country|folk|indie/]];
const danceOf = g => (DANCES.find(([, re]) => re.test(fold(g ?? ''))) ?? ['autre'])[0];
// sprites/ren-dance-<famille>.svg s'il existe, sinon la danse de base, variée en CSS (style.css, data-dance).
// Le SVG est inséré dans la page (racine fantôme : ses styles restent chez lui) pour que l'app règle son tempo.
const danceSvg = {};
const svgText = url => danceSvg[url] ??= fetch(url).then(r => r.ok ? r.text() : null).catch(() => null);
let danceTempo = { bpm: 120, beat: 0 };
async function setDance(fam) {
  const ren = $('.ren');
  if (!ren) return;
  ren.dataset.want = fam;
  const own = await svgText(`sprites/ren-dance-${fam}.svg`), custom = !!own?.trimStart().startsWith('<svg');
  const text = custom ? own : await svgText('sprites/ren-dance.svg');
  if (ren.dataset.want !== fam || !text) return; // titre déjà changé pendant le chargement
  ren.dataset.dance = custom ? 'custom' : fam;
  const host = ren.querySelector('.ren-dance');
  const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>svg { display: block; width: 100%; height: 100%; }</style>${text}`;
  // Tempo d'origine de la danse (data-bpm, data-beat en s) ; ta danse de base : 120 BPM, temps au début du cycle
  const svg = root.querySelector('svg');
  danceTempo = { bpm: svg?.hasAttribute('data-bpm') ? +svg.dataset.bpm : 120, beat: (+svg?.dataset.beat || 0) * 1000 };
  applyTempo();
}

// ---------- Ren au tempo du titre ----------
// Le tempo est estimé sur les battements détectés (PC) : écarts entre battements ramenés entre 80 et 180 BPM,
// puis l'écart le plus fréquent. La danse est accélérée / ralentie à ce tempo et recalée sur les temps.
let onsets = [], songBpm = 0;
const danceAnims = () => $('.ren .ren-dance')?.shadowRoot?.getAnimations() ?? [];
function applyTempo() {
  // Jamais beaucoup plus vite que son tempo de confort : sur un titre rapide, Ren danse à mi-temps (ou au quart),
  // toujours sur les battements. Vitesse finale entre ×0,6 et ×1,2.
  let rate = songBpm && danceTempo.bpm ? songBpm / danceTempo.bpm : 1;
  while (rate > 1.2) rate /= 2;
  while (rate < .6) rate *= 2;
  // + l'animation CSS de repli (danse de base variée), sur l'élément lui-même
  for (const a of [...danceAnims(), ...($('.ren .ren-dance')?.getAnimations() ?? [])]) a.playbackRate = rate;
}
function estimateBpm(times) {
  const iois = [];
  for (let i = 1; i < times.length; i++) for (let k = 1; k <= 3 && k <= i; k++) {
    let d = times[i] - times[i - k];
    while (d >= 750) d /= 2;          // < 80 BPM : on compte en temps plus courts
    while (d < 333) d *= 2;           // > 180 BPM : deux battements par temps (charleston, caisse claire)
    iois.push(d);
  }
  if (iois.length < 8) return 0;
  // L'écart qui a le plus de voisins à ±12 ms, puis la moyenne de ces voisins
  let best = 0, bestN = 0;
  for (const d of iois) { const n = iois.filter(x => Math.abs(x - d) <= 12).length; if (n > bestN) { best = d; bestN = n; } }
  if (bestN < 5 || bestN < iois.length * .25) return 0; // battements sans régularité (aléatoire : ~17 %)
  const near = iois.filter(x => Math.abs(x - best) <= 12);
  return 60000 / (near.reduce((a, b) => a + b, 0) / near.length);
}
function onBeat(now) {
  onsets = [...onsets.filter(t => now - t < 8000), now];
  const bpm = estimateBpm(onsets);
  if (!bpm) return;
  songBpm = songBpm && Math.abs(bpm - songBpm) < 6 ? songBpm * .8 + bpm * .2 : bpm;
  applyTempo();
  // Recalage : un battement proche d'un temps de la danse ramène la danse dessus (à moitié, sans à-coup).
  // Loin d'un temps (contretemps, caisse claire), on ne touche à rien.
  const anims = danceAnims(), t = anims[0]?.currentTime;
  if (!danceTempo.bpm || t == null) return;
  const period = 60000 / danceTempo.bpm;
  let e = ((t - danceTempo.beat) % period + period) % period;
  if (e > period / 2) e -= period;
  if (Math.abs(e) < period * .3) for (const a of anims) a.currentTime -= e * .5;
}
function resetTempo() { onsets = []; songBpm = 0; applyTempo(); }
setDance('autre');

// ---------- Roulette des moods : un mood = des familles de styles (celles des danses de Ren), en aléatoire ----------
// dance : la danse de Ren pendant ce mood, quel que soit le genre du titre (une différente par mood)
const MOODS = [
  { name: 'Énergie', fams: ['techno', 'electro', 'metal', 'rock'], dance: 'techno' },
  { name: 'Fête', fams: ['pop', 'latino', 'funk', 'electro'], dance: 'latino' },
  { name: 'Street', fams: ['rap'], dance: 'rap' },
  { name: 'Chill', fams: ['chill', 'reggae', 'jazz'], dance: 'chill' },
  { name: 'Focus', fams: ['classique', 'chill'], dance: 'classique' },
  { name: 'Groove', fams: ['funk', 'jazz', 'latino', 'reggae'], dance: 'funk' },
];
const danceFor = s => MOODS.find(m => m.name === mood)?.dance ?? danceOf(s.genre);
// Icônes des moods en pixel art (# : ton principal, o : corail), dessinées en <rect> nets
const MOOD_ICONS = {
  'Énergie': ['....oooo', '...oooo.', '..oooo..', '.ooooooo', '....ooo.', '...ooo..', '..ooo...', '.oo.....', 'oo......'],
  'Fête': ['....#....', '....#....', '..#####..', '.#o#o#o#.', '#o#o#o#o#', '#o#o#o#o#', '.#o#o#o#.', '..#####..'],
  'Street': ['..oooo..', '.oooooo.', '.oooooo.', '.######.', '..####..', '#......#', '.#....#.', '..####..', '...##...', '..####..'],
  'Chill': ['...###....', '..##....o.', '.##....ooo', '.##.....o.', '.##.......', '.###......', '..####..#.', '....####..'],
  'Focus': ['..######..', '.#......#.', '#........#', '#........#', 'oo......oo', 'oo......oo', 'oo......oo', '.o......o.'],
  'Groove': ['..####..', '.#....#.', '#.####.#', '#.#oo#.#', '#.#oo#.#', '#.####.#', '.#....#.', '..####..'],
};
const pixIcon = (name, cx, cy, s) => {
  const g = Array.isArray(name) ? name : MOOD_ICONS[name], w = Math.max(...g.map(r => r.length)), x0 = cx - w * s / 2, y0 = cy - g.length * s / 2;
  return g.flatMap((row, y) => [...row].map((c, x) => c === '.' ? '' :
    `<rect x="${(x0 + x * s).toFixed(1)}" y="${(y0 + y * s).toFixed(1)}" width="${s}" height="${s}" class="${c === 'o' ? 'p2' : 'p1'}"/>`)).join('');
};
// Ren saute de joie, une bulle en pixel art montre l'icône du mood lancé ;
// bye : il quitte le mood (soupir, icône éteinte et barrée)
function renCheer(name, bye = false) {
  const ren = $('.ren');
  if (!ren) return;
  ren.querySelector('.ren-bubble')?.remove();
  // Bulle : coins coupés et petite pointe vers Ren, en pixels de 2
  const frame = [[4, 0, 36, 2], [4, 32, 36, 2], [0, 4, 2, 26], [42, 4, 2, 26], [2, 2, 2, 2], [40, 2, 2, 2], [2, 30, 2, 2], [40, 30, 2, 2], [8, 34, 6, 2], [6, 36, 4, 2], [4, 38, 2, 2]]
    .map(([x, y, w, hh]) => `<rect x="${x}" y="${y}" width="${w}" height="${hh}" class="bf"/>`).join('');
  const b = h('span', { className: 'ren-bubble', ariaHidden: 'true' });
  const cross = bye ? [...Array(9)].map((_, k) => `<rect x="${12 + k * 2.4}" y="${6 + k * 2.4}" width="2.4" height="2.4" class="bx"/>`).join('') : '';
  b.innerHTML = `<svg viewBox="0 0 44 40" shape-rendering="crispEdges"><rect x="2" y="2" width="40" height="30" class="bb"/>${frame}<g${bye ? ' class="off"' : ''}>${pixIcon(name, 22, 17, 2.4)}</g>${cross}</svg>`;
  ren.append(b);
  const cls = bye ? 'bye' : 'cheer';
  ren.classList.remove('cheer', 'bye'); void ren.offsetWidth; ren.classList.add(cls);
  setTimeout(() => { b.remove(); ren.classList.remove(cls); }, 2000);
}
const shuffled = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// Anneau fixe : un secteur par mood, le mood choisi s'affiche au centre
function ringSvg() {
  const C = 150, R = 146, r0 = 74, n = MOODS.length, gap = 1.6;
  const pt = (a, rad) => [C + rad * Math.sin(a * Math.PI / 180), C - rad * Math.cos(a * Math.PI / 180)].map(v => v.toFixed(2)).join(' ');
  const segs = MOODS.map((m, i) => {
    const a0 = i * 360 / n + gap, a1 = (i + 1) * 360 / n - gap, mid = (a0 + a1) / 2, [lx, ly] = pt(mid, (R + r0) / 2).split(' ');
    return `<g class="seg" data-i="${i}" role="radio" aria-checked="false" tabindex="0" aria-label="${m.name}">
      <path d="M ${pt(a0, R)} A ${R} ${R} 0 0 1 ${pt(a1, R)} L ${pt(a1, r0)} A ${r0} ${r0} 0 0 0 ${pt(a0, r0)} Z"/>
      <g class="ico">${pixIcon(m.name, +lx, +ly - 15, 2.8)}</g>
      <text x="${lx}" y="${+ly + 14}" class="lbl">${m.name}</text><text x="${lx}" y="${+ly + 29}" class="cnt"></text></g>`;
  }).join('');
  return `<svg viewBox="0 0 300 300" role="radiogroup" aria-label="Moods" shape-rendering="crispEdges">${segs}
    <g class="hub-ico"></g><text x="150" y="160" class="hub-name">Ton mood</text><text x="150" y="180" class="hub-sub">au choix</text></svg>`;
}
async function moodWheel() {
  const dlg = h('dialog', { className: 'mood-dlg' });
  const wheel = h('div', { className: 'wheel' });
  wheel.innerHTML = ringSvg(); // SVG construit ici, à partir des constantes MOODS
  const segs = [...wheel.querySelectorAll('.seg')], hubName = wheel.querySelector('.hub-name'), hubSub = wheel.querySelector('.hub-sub');
  const result = h('p', { className: 'mood-result', ariaLive: 'polite', textContent: 'Chargement de ta bibliothèque…' });
  // Quitter le mood en cours : la musique continue, seul l'indicateur disparaît
  const none = h('button', { textContent: 'Sans mood', hidden: !mood, onclick: () => { setMood(null); toast('Plus de mood en cours'); dlg.close(); } });
  dlg.append(h('h2', { textContent: 'Ton mood' }), wheel, result,
    h('div', { className: 'mood-acts' }, none, h('button', { textContent: 'Fermer', onclick: () => dlg.close() })));
  document.body.append(dlg);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();

  let songs = [], chosen = null;
  const pool = i => songs.filter(s => MOODS[i].fams.includes(danceOf(s.genre)));
  try { songs = (await api('search3', { query: '', songCount: 5000, albumCount: 0, artistCount: 0 })).searchResult3?.song ?? []; }
  catch (e) { result.textContent = `Échec : ${e.message}`; return; }
  const counts = MOODS.map((_, i) => pool(i).length);
  segs.forEach((g, i) => {
    g.querySelector('.cnt').textContent = counts[i];
    if (!counts[i]) { g.classList.add('empty'); g.setAttribute('aria-disabled', 'true'); }
  });
  if (!counts.some(Boolean)) { result.textContent = 'Aucun titre n’a encore de genre : lance « Détecter les genres » dans les Réglages.'; return; }
  result.textContent = 'Touche un mood pour le lancer.';

  // Un clic sur un mood le lance tout de suite ; launch = false : simple affichage du mood en cours à l'ouverture
  const select = (i, launch = true) => {
    if (!counts[i]) return toast(`Pas encore de titre ${MOODS[i].name}`);
    chosen = i;
    segs.forEach((g, k) => { g.classList.toggle('on', k === i); g.setAttribute('aria-checked', k === i); });
    hubName.textContent = MOODS[i].name;
    wheel.querySelector('.hub-ico').innerHTML = pixIcon(MOODS[i].name, 150, 128, 3); // icône de nos constantes
    hubSub.textContent = plural(counts[i], 'titre');
    // À l'écran, nom et nombre de titres sont au centre ; les lecteurs d'écran les entendent ici (aria-live)
    result.replaceChildren(h('span', { className: 'sr-only', textContent: `${MOODS[i].name}, ${plural(counts[i], 'titre')}. ` }), 'Lecture en aléatoire');
    if (launch) play();
  };
  segs.forEach((g, i) => {
    g.addEventListener('click', () => select(i));
    g.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i); }
      // flèches : mood voisin sur le cercle
      if (['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
        e.preventDefault(); segs[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + segs.length) % segs.length].focus();
      }
    });
  });
  const cur = MOODS.findIndex(m => m.name === mood);
  if (cur >= 0 && counts[cur]) select(cur, false); // mood en cours déjà sélectionné
  function play() {
    const list = shuffled(pool(chosen));
    playList(list, 0, { mood: MOODS[chosen].name });
    renCheer(MOODS[chosen].name);
    toast(`Mood ${MOODS[chosen].name} : ${plural(list.length, 'titre')} en aléatoire`);
    dlg.close();
  }
}

// Lit un flux SSE de ytdl_server.py : onEvent(event, data) pour chaque message
async function readSSE(res, onEvent) {
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const parts = buf.split('\n\n'); buf = parts.pop();
    for (const block of parts) {
      let event = 'progress', data = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('event: ')) event = line.slice(7);
        if (line.startsWith('data: '))  data  = JSON.parse(line.slice(6));
      }
      if (data) await onEvent(event, data);
    }
  }
}

// ---------- Image d'artiste : artist.jpg écrit par ytdl_server.py, prioritaire sur Deezer ----------
const readFile = f => new Promise((ok, ko) => {
  const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = () => ko(fr.error); fr.readAsDataURL(f);
});
// Image glissée ou collée depuis un autre onglet : fichier, sinon <img src> du HTML (Google Images), sinon lien.
async function imageFrom(dt) {
  const f = [...dt.files].find(f => f.type.startsWith('image/'));
  if (f) return { data: await readFile(f) };
  const html = dt.getData('text/html');
  const u = ((html && new DOMParser().parseFromString(html, 'text/html').querySelector('img')?.getAttribute('src'))
    || dt.getData('text/uri-list').split('\n').find(l => l && !l.startsWith('#')) || '').trim();
  return u.startsWith('data:image/') ? { data: u } : /^https?:\/\//.test(u) ? { url: u } : null;
}

// Image d'artiste : artist.jpg via ytdl_server.py, relu par Navidrome au scan
async function saveArtistImage(name, img) {
  const res = await fetch(`${YTDL}/artist-image`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ artist: name, ...img }) });
  const r = await res.json();
  if (!res.ok) throw new Error(r.error);
  toast('Image enregistrée, mise à jour de la bibliothèque…');
  try { await scan(); } catch {}
}
// Image de playlist : son adresse dans le commentaire de la playlist (Subsonic n'a pas d'image de playlist),
// donc visible aussi sur l'iPhone. Un fichier n'a pas d'adresse : il faut une image en ligne.
async function savePlaylistImage(id, img) {
  if (!img.url) throw new Error('pour une playlist, il faut une image en ligne (épingle Pinterest ou adresse), pas un fichier');
  await api('updatePlaylist', { playlistId: id, comment: img.url });
}

// Image d'un titre : intégrée dans le fichier audio par ytdl_server.py, relue par Navidrome au scan
async function saveSongImage(song, img) {
  const res = await fetch(`${YTDL}/song-image`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: song.path, ...img }) });
  const r = await res.json();
  if (!res.ok) throw new Error(r.error);
  toast('Image enregistrée, mise à jour de la bibliothèque…');
  try { await scan(); } catch {}
}

// Fenêtre de choix d'image ; store(img) enregistre { url } ou { data } (fichier en data URL).
function changeImage(name, store = img => saveArtistImage(name, img), { files = true } = {}) {
  const url = h('input', { type: 'url', placeholder: 'Adresse de l’image (https://…)', ariaLabel: 'Adresse de l’image' });
  const file = h('input', { type: 'file', accept: 'image/*', ariaLabel: 'Image sur ton ordinateur' });
  const save = h('button', { className: 'primary', type: 'submit' }, 'Enregistrer');
  const send = async img => {
    if (!img) return toast('Pas d’image reconnue : essaie « Copier l’adresse de l’image »');
    save.disabled = true; save.textContent = 'Enregistrement…';
    try {
      await store(img);
      dlg.close();
      toast('Image changée');
      route();
    } catch (err) {
      toast(`Échec : ${err.message}`);
      save.disabled = false; save.textContent = 'Enregistrer';
    }
  };
  // Tableau Pinterest réglé dans Réglages : ses dernières épingles, un clic = image choisie
  const board = localStorage.getItem('zaza.pinterest');
  const pins = h('div', { className: 'pin-grid', hidden: !board, textContent: 'Chargement de ton tableau Pinterest…' });
  if (board) fetch(`${YTDL}/pinterest?board=${encodeURIComponent(board)}`)
    .then(async res => { const r = await res.json(); if (!res.ok) throw new Error(r.error); return r; })
    .then(list => pins.replaceChildren(...(list.length ? list.map(p => h('button', { type: 'button', title: p.title, ariaLabel: p.title || 'Épingle Pinterest',
        onclick: () => send({ url: p.img }) }, h('img', { src: p.thumb, alt: '', loading: 'lazy' })))
      : [h('span', { textContent: 'Ton tableau Pinterest est vide.' })])))
    .catch(e => { pins.textContent = `Pinterest : ${e.message}`; });
  const drop = h('div', { className: 'img-drop', textContent: 'Glisse ici l’image depuis Google Images, ou copie-la et fais Ctrl+V' });
  const dlg = h('dialog', {
      ondragover: e => { e.preventDefault(); drop.classList.add('over'); },
      ondragleave: () => drop.classList.remove('over'),
      ondrop: async e => { e.preventDefault(); drop.classList.remove('over'); send(await imageFrom(e.dataTransfer)); },
      // Ctrl+V d'une image copiée ; le collage d'un texte dans le champ adresse reste normal
      onpaste: async e => { if ([...e.clipboardData.files].some(f => f.type.startsWith('image/'))) { e.preventDefault(); send(await imageFrom(e.clipboardData)); } },
    },
    h('form', { className: 'img-form', onsubmit: async e => {
      e.preventDefault();
      if (file.files[0]) send({ data: await readFile(file.files[0]) });
      else if (url.value.trim()) send({ url: url.value.trim() });
      else toast('Glisse une image, colle une adresse ou choisis un fichier');
    } },
      h('p', { textContent: `Image de ${name}` }),
      pins,
      h('a', { href: `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(name)}`, target: '_blank', rel: 'noopener',
        textContent: 'Chercher sur Google Images ↗' }),
      drop,
      h('label', {}, 'ou colle l’adresse de l’image :', url),
      files && h('label', {}, 'ou choisis un fichier :', file),
      h('div', { className: 'img-acts' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Annuler'), save)));
  dlg.onclose = () => dlg.remove();
  document.body.append(dlg);
  dlg.showModal();
}

// ---------- Briques d'interface ----------
// Carte (artiste, playlist) dans une grille
const card = (href, item, title, sub, round = false) =>
  h('a', { className: `card${round ? ' round' : ''}`, href },
    h('img', { src: cover(item, 300), alt: '', loading: 'lazy' }),
    h('strong', { textContent: title }),
    h('span', { textContent: sub ?? '' }));
const grid = (cards, emptyText = 'Rien ici pour l’instant.') =>
  cards.length ? h('div', { className: 'grid' }, cards) : h('p', { className: 'empty', textContent: emptyText });

// En-tête de page : grande image + titre + infos + boutons
const hero = ({ item, title, sub, round, actions = [] }) =>
  h('header', { className: `hero${round ? ' round' : ''}` },
    item && h('img', { src: cover(item, 400), alt: '' }),
    h('div', {}, h('h1', { textContent: title }), h('p', {}, sub ?? ''),
      h('div', { className: 'actions' }, actions)));

// Liste de titres réutilisée partout (artiste, playlist, recherche, file)
// minimal : seulement « Retirer » (file d'attente)
// onMove(de, vers) : rend les lignes déplaçables à la souris (file d'attente)
const dropSide = e => { const r = e.currentTarget.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
const dragProps = (i, onMove) => ({
  draggable: true,
  ondragstart: e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); e.currentTarget.classList.add('dragging'); },
  ondragend: e => e.currentTarget.classList.remove('dragging'),
  ondragover: e => { e.preventDefault(); const after = dropSide(e); e.currentTarget.classList.toggle('drop-after', after); e.currentTarget.classList.toggle('drop-before', !after); },
  ondragleave: e => e.currentTarget.classList.remove('drop-before', 'drop-after'),
  ondrop: e => {
    e.preventDefault();
    e.currentTarget.classList.remove('drop-before', 'drop-after');
    const from = Number(e.dataTransfer.getData('text/plain'));
    let to = i + (dropSide(e) ? 1 : 0);
    if (from < to) to--;
    if (Number.isInteger(from) && from !== to) onMove(from, to);
  },
});
function songList(songs, { onPlay = i => playList(songs, i), onRemove, onMove, onAdd, isIn, numbered = true, minimal = false } = {}) {
  if (!songs.length) return h('p', { className: 'empty', textContent: 'Aucun titre.' });
  return h('ul', { className: 'tracks' }, songs.map((s, i) => h('li', { dataset: { id: s.id }, ...(onMove && dragProps(i, onMove)) },
    h('span', { className: 'n', textContent: numbered ? (s.track ?? i + 1) : i + 1 }),
    h('img', { className: 'art', src: cover(s, 96), alt: '', loading: 'lazy', width: 44, height: 44, draggable: false }),
    h('button', { className: 't', type: 'button', onclick: () => onPlay(i) },
      h('span', { textContent: s.title }),
      h('span', { className: 'sub', textContent: s.artist ?? '' })),
    h('span', { className: 'd' }, qBadge(s), fmt(s.duration)),
    h('span', { className: 'acts' }, !minimal && [
      h('button', { className: 'icon row-add', title: 'Ajouter à la file', ariaLabel: `Ajouter ${s.title} à la file`, onclick: () => enqueue(s) }, icon('plus')),
      h('button', { className: 'icon row-add', title: 'Ajouter à une playlist', ariaLabel: `Ajouter ${s.title} à une playlist`, onclick: () => addToPlaylist(s) }, icon('playlist-add')),
      editMenu([
        // Sur téléphone, les deux boutons d'ajout sont masqués (place du titre) : on les retrouve ici
        ...(matchMedia('(max-width: 700px)').matches ? [
          ['plus', 'Ajouter à la file', () => enqueue(s)],
          ['playlist-add', 'Ajouter à une playlist', () => addToPlaylist(s)],
          ...(onRemove ? [['close', 'Retirer de la playlist', () => onRemove(i)]] : [])] : []),
        ['artist', 'Modifier l’artiste', () => changeArtist([s])],
        ['genre', s.genre ? `Modifier le genre (${s.genre})` : 'Modifier le genre', () => changeGenre([s])],
        ['image', 'Modifier l’image', () => changeImage([s.title, s.artist].filter(Boolean).join(" – "), img => saveSongImage(s, img))],
        ['close', 'Supprimer le titre', () => deleteSong(s), false, 'danger']],
        { label: `Actions pour ${s.title}`, iconName: 'more', tip: 'Plus d’actions' })],
      // Monter / descendre : sur écran tactile, où le glisser-déposer ne fonctionne pas bien (affichés par style.css)
      onMove && i > 0 && h('button', { className: 'icon mv', title: 'Monter', ariaLabel: `Monter ${s.title}`, onclick: () => onMove(i, i - 1) }, icon('up')),
      onMove && i < songs.length - 1 && h('button', { className: 'icon mv', title: 'Descendre', ariaLabel: `Descendre ${s.title}`, onclick: () => onMove(i, i + 1) }, icon('down')),
      onRemove && h('button', { className: 'icon row-remove', title: 'Retirer', ariaLabel: `Retirer ${s.title}`, onclick: () => onRemove(i) }, icon('close')),
      // Recherche depuis une playlist : + ajoute le titre, grisé s'il y est déjà
      onAdd && h('button', { className: 'icon add-to', disabled: isIn?.(s), title: isIn?.(s) ? 'Déjà dans la playlist' : 'Ajouter à la playlist',
        ariaLabel: `Ajouter ${s.title} à la playlist`, onclick: e => onAdd(s, e.currentTarget) }, icon('plus'))),
  )));
}
// Bouton play rond, partout où l'on lance une liste ; play() renvoie la liste à jouer
const playBtn = (songs, play = () => songs) => h('button', { className: 'primary play-round', title: 'Lire', ariaLabel: 'Lire',
  disabled: !songs.length, onclick: () => playList(play()) }, icon('play'));

// Liste déroulante d'un réglage mémorisé ('' = valeur par défaut, non stockée)
const pick = (label, key, options, then) => h('label', { className: 'scene-pick' }, label,
  h('select', { onchange: e => { e.target.value ? localStorage.setItem(key, e.target.value) : localStorage.removeItem(key); then(); } },
    options.map(([v, text]) => h('option', { value: v, textContent: text, selected: (localStorage.getItem(key) ?? '') === v }))));

// ---------- Statistiques : briques de graphiques (HTML, une seule série en corail, infobulle au survol) ----------
const DAY = 864e5;
const dayKey = t => new Date(t).toLocaleDateString('fr-CA'); // AAAA-MM-JJ, heure locale
const fmtHours = s => { const hh = s / 3600; return hh >= 10 ? `${Math.round(hh)} h` : fmtTotal(s); };
const statTile = (value, label, sub) => h('div', { className: 'stat-tile' },
  h('div', { className: 'stat-v', textContent: value }), h('div', { className: 'stat-l', textContent: label }), sub && h('div', { className: 'stat-s', textContent: sub }));
// Tableau équivalent, pour lire les valeurs exactes et pour les lecteurs d'écran
const dataTable = (head, rows) => h('details', { className: 'stat-table' }, h('summary', { textContent: 'Voir en tableau' }),
  h('table', {}, h('thead', {}, h('tr', {}, head.map(x => h('th', { textContent: x })))),
    h('tbody', {}, rows.map(r => h('tr', {}, r.map(x => h('td', { textContent: x })))))));
// Barres horizontales classées : libellé, barre, valeur écrite (pas besoin de légende)
function hbars(rows, head) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return [h('ol', { className: 'hbars' }, rows.map(r => h('li', {},
    h(r.onclick ? 'button' : 'span', { className: 'hb-label', type: 'button', onclick: r.onclick, title: r.onclick ? 'Écouter' : '' },
      h('span', { textContent: r.label }), r.sub && h('span', { className: 'sub', textContent: r.sub })),
    h('span', { className: 'hb-track' }, h('span', { className: 'hb-bar', style: `width:${(r.value / max * 100).toFixed(1)}%` })),
    h('span', { className: 'hb-v', textContent: r.text ?? r.value })))),
    dataTable(head, rows.map(r => [r.sub ? `${r.label} — ${r.sub}` : r.label, r.text ?? r.value]))];
}
// Colonnes verticales sur une ligne de base ; libellés d'axe espacés (every), infobulle sur chaque colonne
function columns(rows, { every = 1, head }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return [h('div', { className: 'cols', role: 'img', ariaLabel: `${head[1]} : maximum ${max}` },
    h('div', { className: 'cols-max', textContent: max }),
    h('div', { className: 'cols-plot' }, rows.map(r => h('div', { className: 'col', dataset: { tip: r.tip } },
      h('span', { className: 'col-bar', style: `height:${(r.value / max * 100).toFixed(1)}%` })))),
    h('div', { className: 'cols-axis' }, rows.map((r, i) => h('span', { textContent: i % every === 0 || i === rows.length - 1 ? r.label : '' })))),
    dataTable(head, rows.map(r => [r.full ?? r.label, r.value]))];
}
// Carte de chaleur jour × heure : une teinte, du fond vers le corail
function heatmap(grid) {
  const max = Math.max(1, ...grid.flat()), days = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  return [h('div', { className: 'heat', role: 'img', ariaLabel: 'Écoutes par jour de la semaine et par heure' },
    h('span'), Array.from({ length: 24 }, (_, hr) => h('span', { className: 'heat-x', textContent: hr % 3 === 0 ? `${hr}h` : '' })),
    grid.map((row, d) => [h('span', { className: 'heat-y', textContent: days[d] }),
      row.map((n, hr) => h('span', { className: 'heat-c', dataset: { tip: `${days[d]} ${hr}h–${hr + 1}h : ${plural(n, 'écoute')}` },
        style: `--k:${n ? Math.round(15 + n / max * 85) : 0}%` }))])),
    h('div', { className: 'heat-legend' }, 'Moins', h('span', { className: 'heat-ramp' }), 'Plus'),
    dataTable(['Jour', ...Array.from({ length: 24 }, (_, i) => `${i}h`)], grid.map((row, d) => [days[d], ...row]))];
}
// Bilan d'un mois (AAAA-MM) tiré du journal : écoutes, temps, titres, artistes et top 10 des artistes
const mainArtistName = s => (s.artist || 'Inconnu').split(/\s+(?:feat\.|ft\.)\s+/i)[0];
function monthStats(log, byId, m) {
  const songsN = new Map(), arts = new Map();
  let n = 0, time = 0;
  for (const [t, id, d] of log) {
    const so = byId.get(id);
    if (!so || !dayKey(t).startsWith(m)) continue; // titre supprimé depuis : ignoré
    n++; time += d;
    songsN.set(id, (songsN.get(id) ?? 0) + 1);
    const a = arts.get(mainArtistName(so)) ?? { name: mainArtistName(so), id: so.artistId, plays: 0, time: 0 };
    a.plays++; a.time += d;
    arts.set(a.name, a);
  }
  const topA = [...arts.values()].sort((a, b) => b.plays - a.plays || b.time - a.time).slice(0, 10).map(a => ({ label: a.name, sub: fmtHours(a.time), id: a.id,
    value: a.plays, text: plural(a.plays, 'écoute'), onclick: a.id ? () => { location.hash = `#/artist/${a.id}`; } : null }));
  return { n, time, songsN, arts, topA, footer: `${plural(n, 'écoute')} · ${fmtHours(time)} d’écoute` };
}
const monthLabel = m => new Date(`${m}-01T12:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const recapCanvas = (m, st) => drawRecap({ month: monthLabel(m), footer: st.footer,
  artists: st.topA.map(a => ({ name: a.label, stat: a.text, image: a.id ? apiUrl('getCoverArt', { id: `ar-${a.id}`, size: 300 }) : null })) });

// Fin de mois : à la première ouverture qui suit, le visuel de chaque mois écoulé est généré et conservé sur le serveur
async function autoRecaps() {
  try {
    if (!(await syncPlays())) return; // serveur injoignable : on réessaiera à la prochaine ouverture
    const current = dayKey(Date.now()).slice(0, 7);
    const months = [...new Set(plays().map(([t]) => dayKey(t).slice(0, 7)))].filter(m => m < current);
    const res = await fetch(`${YTDL}/recaps`, { signal: AbortSignal.timeout(4000) });
    const have = new Set((await res.json()).months);
    const todo = months.filter(m => !have.has(m));
    if (!todo.length) return;
    const { searchResult3: r } = await api('search3', { query: '', songCount: 5000, albumCount: 0, artistCount: 0 });
    const byId = new Map((r?.song ?? []).map(s => [s.id, s]));
    for (const m of todo) {
      const st = monthStats(plays(), byId, m);
      if (!st.topA.length) continue;
      const blob = await new Promise(ok => recapCanvas(m, st).then(c => c.toBlob(ok, 'image/png')));
      const up = await fetch(`${YTDL}/recaps/${m}.png`, { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: blob });
      if (up.ok) toast(`Ton top 10 de ${monthLabel(m)} est prêt : Statistiques`);
    }
  } catch {} // en arrière-plan : un échec ne doit pas gêner l'écoute
}

// Visuel du mois (recap.js) : aperçu dans une fenêtre, puis téléchargement en PNG
async function showRecap(month, st) {
  const name = monthLabel(month);
  toast('Création du visuel…');
  const canvas = await recapCanvas(month, st);
  const save = () => canvas.toBlob(b => {
    if (!b) return toast('Échec de l’export');
    const url = URL.createObjectURL(b);
    h('a', { href: url, download: `zaza-top10-${month}.png` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10e3);
  }, 'image/png');
  const dlg = h('dialog', { className: 'pantheon-dlg', ariaLabel: `Top 10 des artistes de ${name}` },
    canvas,
    h('div', { className: 'img-acts' },
      h('button', { className: 'primary', type: 'button', onclick: save }, 'Télécharger l’image'),
      h('button', { type: 'button', onclick: () => dlg.close() }, 'Fermer')));
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}
// Galerie des visuels conservés sur le serveur (se remplit quand la réponse arrive)
function recapGallery() {
  const box = h('div', { className: 'recap-gallery' }, h('p', { className: 'empty', textContent: 'Chargement…' }));
  fetch(`${YTDL}/recaps`, { signal: AbortSignal.timeout(4000) }).then(r => r.json()).then(({ months }) => {
    box.replaceChildren(...(months.length ? months.slice().reverse().map(m => h('a', { className: 'recap-item', href: ytImg(`${YTDL}/recaps/${m}.png`), download: `zaza-top10-${m}.png`, title: 'Télécharger' },
      h('img', { src: ytImg(`${YTDL}/recaps/${m}.png`), alt: `Top 10 des artistes de ${monthLabel(m)}`, loading: 'lazy', width: 216, height: 270 }),
      h('span', { textContent: monthLabel(m) })))
      : [h('p', { className: 'empty', textContent: 'Le premier visuel apparaîtra au début du mois prochain.' })]));
  }).catch(() => box.replaceChildren(h('p', { className: 'empty', textContent: 'Serveur injoignable (ytdl_server.py) : visuels indisponibles.' })));
  return box;
}
const section = (title, note, ...body) => h('section', { className: 'stat-section' }, h('h2', { textContent: title }), note && h('p', { className: 'stat-note', textContent: note }), ...body);

// ---------- Doublons : même titre (sans « clip officiel », « feat. »…) et même artiste ou même durée à 2 s près ----------
// Les mentions qui changent le morceau (Remix, Live, Mix…) sont gardées : ce ne sont pas des doublons.
const NOISE = /official|officiel|video|clip|audio|lyrics?|paroles|visuali[sz]er|\b(hd|hq|4k|mv|feat|ft)\b/;
const dupKey = t => fold(t).replace(/[([]([^)\]]*)[)\]]/g, (_, x) => NOISE.test(x) ? ' ' : ` ${x} `)
  .replace(/\b(feat|ft)\..*/, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const mainArtist = s => fold((s.artist ?? '').split(/\s+(?:feat\.|ft\.)\s+/i)[0]);
function duplicates(songs) {
  const by = new Map();
  for (const s of songs) { const k = dupKey(s.title ?? ''); if (k) by.set(k, [...(by.get(k) ?? []), s]); }
  return [...by.values()].filter(g => g.length > 1 && g.some((a, i) => g.slice(i + 1).some(b =>
    mainArtist(a) === mainArtist(b) || Math.abs((a.duration ?? 0) - (b.duration ?? 0)) <= 2)));
}

// ---------- Vues ----------
// ---------- Météo (Open-Meteo : gratuit, sans clé, appelable depuis le navigateur) ----------
// Codes météo WMO → libellé et symbole
const WMO = [[0, 'Ciel dégagé', '☀'], [2, 'Peu nuageux', '⛅'], [3, 'Couvert', '☁'], [48, 'Brouillard', '🌫'], [57, 'Bruine', '🌦'],
  [67, 'Pluie', '🌧'], [77, 'Neige', '❄'], [82, 'Averses', '🌦'], [86, 'Averses de neige', '🌨'], [99, 'Orage', '⛈']];
const wmo = code => WMO.find(([max]) => code <= max) ?? WMO[0];
const weatherPlace = () => JSON.parse(localStorage.getItem('zaza.place') || 'null');

async function geocode(name) {
  const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=fr&name=${encodeURIComponent(name)}`);
  const r = (await res.json()).results?.[0];
  if (!r) throw new Error(`lieu « ${name} » introuvable`);
  return { name: r.name, country: r.country_code, lat: r.latitude, lon: r.longitude };
}

const weatherOn = () => localStorage.getItem('zaza.weather') === 'true';
// Météo du lieu choisi, gardée 10 min : le widget et la scène de fond partagent la même réponse
let weatherCache = null;
function fetchWeather() {
  const place = weatherPlace();
  const key = place && `${place.lat},${place.lon}`;
  if (weatherCache?.key === key && Date.now() - weatherCache.at < 600e3) return weatherCache.p;
  const p = fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=auto&forecast_days=1`)
    .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)));
  weatherCache = { key, at: Date.now(), p };
  p.catch(() => { weatherCache = null; }); // un échec ne reste pas en cache
  return p;
}

// Fond de la page : paysage pixel art selon la météo et le jour / la nuit (scenes.js)
// Aube / crépuscule : 40 min autour du lever et du coucher du soleil, à l'heure du lieu choisi
function sunPhase(w) {
  if (!w.daily?.sunrise) return '';
  const now = Date.now() + w.utc_offset_seconds * 1000, at = s => Date.parse(`${s}Z`), win = 40 * 60e3;
  return Math.abs(now - at(w.daily.sunrise[0])) < win ? 'dawn' : Math.abs(now - at(w.daily.sunset[0])) < win ? 'dusk' : '';
}
let curSvg = null;
async function applyScene() {
  const box = $('#scene');
  // Scène et lumière forcées dans les Réglages (pour les essayer quel que soit le temps) : prioritaires sur la météo réelle
  // Plus large que 16:9 (ex. écran 32:9) : la scène est dessinée plus large, par paliers de 16 px
  const r = box.getBoundingClientRect(), aspect = r.height ? r.width / r.height : 16 / 9;
  const width = aspect > 16 / 9 * 1.04 ? Math.ceil(108 * aspect / 16) * 16 : 192;
  // Mode Zen : sa propre scène (Réglages), averse de nuit par défaut ; « auto » = comme l'accueil
  const zen = $('#app').classList.contains('zen'), zenScene = localStorage.getItem('zaza.zenScene') ?? 'rain-night';
  let svg = sceneByKey(zen && zenScene !== 'auto' ? zenScene : localStorage.getItem('zaza.scene'), width), light = localStorage.getItem('zaza.light') || '';
  if (!svg && weatherOn() && weatherPlace()) {
    try { const w = await fetchWeather(); svg = sceneFor(w.current.weather_code, w.current.is_day, width); light ||= sunPhase(w); } catch {}
  }
  // Mode Zen sans scène choisie : ciel clair selon l'heure, pour qu'il y ait toujours un décor
  if (!svg && zen) { const hr = new Date().getHours(); svg = sceneFor(0, hr >= 7 && hr < 20, width); }
  // Fondu enchaîné : la nouvelle scène apparaît par-dessus l'ancienne, retirée ensuite (SVG produit par notre code)
  if (svg !== curSvg) {
    curSvg = svg;
    const old = [...box.children];
    if (svg) {
      const layer = h('div', { className: 'scene-layer' });
      layer.innerHTML = svg;
      // Couleur du haut du ciel : remplit l'écran au-dessus du décor quand il n'occupe pas toute la hauteur (Zen sur téléphone)
      layer.style.background = layer.querySelector('rect')?.getAttribute('fill') ?? '';
      box.append(layer);
      requestAnimationFrame(() => requestAnimationFrame(() => layer.classList.add('in')));
    }
    old.forEach(l => { l.classList.remove('in'); setTimeout(() => l.remove(), 2500); });
  }
  box.dataset.light = svg ? light : '';
  $('#app').classList.toggle('has-scene', !!svg);
  $('#app').classList.toggle('scene-day', !!svg && /viewBox[^>]*data-day/.test(svg));
}
setInterval(applyScene, 15 * 60e3); // la météo et le jour / la nuit changent
// Changement de format (fenêtre redimensionnée, plein écran) : la largeur de la scène suit
let sceneResize;
new ResizeObserver(() => { clearTimeout(sceneResize); sceneResize = setTimeout(applyScene, 300); }).observe($('#scene'));

// Mode Zen : la scène en plein écran, Ren et un mini-lecteur, rien d'autre
const zenBtn = $('#zen-btn');
function setZen(on) {
  $('#app').classList.toggle('zen', on);
  zenBtn.ariaPressed = on;
  localStorage.setItem('zaza.zen', on);
  applyScene();
  loadLyrics();
}

// ---------- Paroles (mode Zen) : Navidrome d'abord (paroles du fichier ou .lrc), sinon LRCLIB (base libre, sans clé) ----------
const lyricsBox = $('#zen-lyrics'), lyricsBtn = $('#lyrics-btn');
const lyricsOn = () => localStorage.getItem('zaza.lyrics') === 'true';
let lyricsFor = null, lyricLines = [];
const parseLrc = txt => txt.split('\n').map(l => l.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s?(.*)/)).filter(Boolean).map(m => ({ t: m[1] * 60 + Number(m[2]), text: m[3] }));
async function fetchLyrics(s) {
  try {
    const r = await api('getLyricsBySongId', { id: s.id });
    const all = r.lyricsList?.structuredLyrics ?? [], l = all.find(x => x.synced) ?? all[0];
    if (l?.line?.length) return l.line.map(x => ({ t: l.synced ? x.start / 1000 : null, text: x.value }));
  } catch {}
  try {
    // shortcut: une seule requête exacte (artiste principal + titre + durée), passer à /api/search si trop de titres restent sans paroles
    const q = new URLSearchParams({ artist_name: (s.artist ?? '').split(/\s+(?:feat\.|ft\.|&)\s+/i)[0], track_name: s.title });
    if (s.duration) q.set('duration', s.duration);
    const res = await fetch(`https://lrclib.net/api/get?${q}`);
    if (res.ok) {
      const d = await res.json();
      if (d.syncedLyrics) return parseLrc(d.syncedLyrics);
      if (d.plainLyrics) return d.plainLyrics.split('\n').map(text => ({ t: null, text }));
    }
  } catch {}
  return [];
}
async function loadLyrics() {
  const s = queue[pos], show = $('#app').classList.contains('zen') && lyricsOn();
  lyricsBtn.ariaPressed = lyricsOn();
  lyricsBox.hidden = !show || !s;
  $('#zen-clock').classList.toggle('has-lyrics', !lyricsBox.hidden);
  if (lyricsBox.hidden || lyricsFor === s.id) return showLyricLine();
  lyricsFor = s.id; lyricLines = []; delete lyricsBox.dataset.cur;
  lyricsBox.replaceChildren(h('p', { className: 'ly-none', textContent: 'Recherche des paroles…' }));
  const lines = await fetchLyrics(s);
  if (lyricsFor !== s.id) return; // le titre a changé pendant la recherche
  lyricLines = lines;
  lyricsBox.classList.toggle('synced', lines[0]?.t != null);
  lyricsBox.replaceChildren(...(lines.length ? lines.map(l => h('p', { textContent: l.text || '♪' }))
    : [h('p', { className: 'ly-none', textContent: 'Pas de paroles trouvées pour ce titre.' })]));
  lyricsBox.scrollTop = 0;
  showLyricLine();
}
// Paroles synchronisées : la ligne en cours est mise en avant et centrée
function showLyricLine() {
  if (lyricsBox.hidden || lyricLines[0]?.t == null) return;
  const i = lyricLines.findLastIndex(l => l.t <= now() + .2);
  if (lyricsBox.dataset.cur === String(i)) return;
  lyricsBox.dataset.cur = i;
  [...lyricsBox.children].forEach((p, j) => { p.className = j === i ? 'cur' : Math.abs(j - i) === 1 ? 'near' : ''; });
  const p = lyricsBox.children[Math.max(i, 0)];
  lyricsBox.scrollTo({ top: p.offsetTop - lyricsBox.clientHeight / 2 + p.offsetHeight / 2, behavior: 'smooth' });
}
audio.addEventListener('timeupdate', showLyricLine);
audio.addEventListener('seeked', showLyricLine);
lyricsBtn.onclick = () => { localStorage.setItem('zaza.lyrics', !lyricsOn()); loadLyrics(); };
// Position de l'horloge et de Ren en mode Zen (Réglages)
function applyZenLayout() {
  $('#app').dataset.zenClock = localStorage.getItem('zaza.zenClock') ?? '';
  $('#app').dataset.zenCats = localStorage.getItem('zaza.zenCats') ?? '';
}
applyZenLayout();

// Horloge du mode Zen : mise à jour à chaque changement de minute
const zenClock = $('#zen-clock');
const tick = () => {
  const d = new Date(), t = zenClock.querySelector('.zc-time'), date = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  t.textContent = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  t.dateTime = d.toISOString();
  zenClock.querySelector('.zc-date').textContent = date[0].toUpperCase() + date.slice(1);
};
tick(); setInterval(tick, 10e3);
for (const a of document.querySelectorAll('.np-link')) a.addEventListener('click', () => { if (a.href && $('#app').classList.contains('zen')) setZen(false); });
zenBtn.onclick = () => setZen(!$('#app').classList.contains('zen'));
addEventListener('keydown', e => { if (e.key === 'Escape' && $('#app').classList.contains('zen') && !document.querySelector('dialog[open]') && !queueBtn.classList.contains('open')) setZen(false); });
if (localStorage.getItem('zaza.zen') === 'true') setZen(true);

// Widget de l'accueil : se remplit quand la réponse arrive, sans retarder la page
function weatherWidget() {
  const place = weatherPlace();
  if (!weatherOn()) return null;
  if (!place) return h('a', { className: 'weather', href: '#/settings', textContent: 'Météo : choisis un lieu dans les Réglages' });
  const box = h('div', { className: 'weather', ariaLive: 'polite', textContent: `Météo à ${place.name}…` });
  fetchWeather()
    .then(({ current: c, daily: d }) => {
      const [, label, sym] = wmo(c.weather_code);
      box.replaceChildren(
        h('span', { className: 'w-sym', ariaHidden: 'true', textContent: sym }),
        h('span', { className: 'w-temp', textContent: `${Math.round(c.temperature_2m)}°` }),
        h('span', { className: 'w-txt' }, h('strong', { textContent: place.name }),
          h('span', { textContent: `${label} · ${Math.round(d.temperature_2m_min[0])}° / ${Math.round(d.temperature_2m_max[0])}°` })));
    })
    .catch(() => { box.textContent = `Météo indisponible pour ${place.name}`; });
  return box;
}

// ---------- Accueil ----------
// Carte de titre : un clic lance la rangée à partir de ce titre
const songCard = (list, i) => h('button', { type: 'button', className: 'card song-card', onclick: () => playList(list, i) },
  h('img', { src: cover(list[i], 300), alt: '', loading: 'lazy' }),
  h('strong', { textContent: list[i].title }), h('span', { textContent: list[i].artist ?? '' }));
// Rangée horizontale avec titre ; rien si elle est vide
const shelf = (title, nodes) => nodes.length ? h('section', { className: 'shelf' },
  h('h2', { textContent: title }), h('div', { className: 'shelf-row' }, nodes)) : null;
const greeting = () => { const t = new Date().getHours(); return t < 5 ? 'Bonne nuit' : t < 12 ? 'Bonjour' : t < 18 ? 'Bon après-midi' : 'Bonsoir'; };

let importLog = null;
// « [Unknown Album] » : titres sans tag d'album, regroupés d'office par Navidrome
const unknownAlbum = name => !name?.trim() || /^\[?unknown album\]?$/i.test(name.trim());
const views = {
  async home() {
    // 300 titres au hasard, on garde ceux jamais écoutés (puis les moins écoutés si ça ne suffit pas)
    const [{ playlists }, { randomSongs }, { artists }] = await Promise.all([
      api('getPlaylists'), api('getRandomSongs', { size: 300 }), api('getArtists')]);
    const pls = (playlists.playlist ?? []).filter(p => p.name !== 'Titres likés');
    const mix = (randomSongs?.song ?? []).sort((a, b) => (a.playCount ?? 0) - (b.playCount ?? 0)).slice(0, 14);
    const again = recent();
    const arts = (artists.index ?? []).flatMap(i => i.artist).sort(() => Math.random() - .5).slice(0, 12);
    const tiles = pls.slice(0, 8).map(p => h('a', { className: 'tile', href: `#/playlist/${p.id}` },
      h('img', { src: cover(p, 120), alt: '' }), h('strong', { textContent: p.name })));
    return [
      h('header', { className: 'home-hero' }, h('div', {},
        h('h1', {}, greeting(), localStorage.getItem('zaza.name') ? ` ${localStorage.getItem('zaza.name')}` : '', h('span', { className: 'dot', textContent: '.' })),
        h('p', {},
          h('span', { className: 'hero-date', textContent: new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase()) }),
          // Reprendre là où on s'était arrêté : le dernier titre lancé, suivi du reste de l'historique
          again[0] && [h('span', { className: 'hero-sep', textContent: ' · ' }), h('button', { type: 'button', className: 'resume', onclick: () => playList(again, 0) },
            icon('play'), 'Reprendre ', h('strong', { textContent: again[0].title }), again[0].artist ? h('span', { className: 'resume-artist', textContent: ` — ${again[0].artist}` }) : '')],
          // Roulette des moods, sur la ligne de « Reprendre »
          h('button', { type: 'button', className: `mood-btn${mood ? ' active' : ''}`, title: mood ? `Mood en cours : ${mood}` : 'Choisir un mood', ariaLabel: mood ? `Mood en cours : ${mood}. Modifier le mood` : 'Choisir un mood', onclick: moodWheel }, icon('mood')))),
        weatherWidget()),
      tiles.length ? h('div', { className: 'tiles' }, tiles) : null,
      shelf('Écoutés récemment', again.map((_, i) => songCard(again, i))),
      shelf('À redécouvrir', mix.map((_, i) => songCard(mix, i))),
      shelf('Tes artistes', arts.map(a => card(`#/artist/${a.id}`, a, a.name, 'Artiste', true))),
    ].filter(Boolean); // une rangée vide renvoie null : sans ce filtre, « null » s'affiche en texte
  },

  async artists() {
    const { artists } = await api('getArtists');
    const all = (artists.index ?? []).flatMap(i => i.artist);
    const cards = all.map(a => card(`#/artist/${a.id}`, a, a.name, 'Artiste', true));
    const none = h('p', { className: 'empty', hidden: true, textContent: 'Aucun artiste ne correspond.' });
    const q = h('input', { type: 'search', className: 'searchbox', placeholder: 'Rechercher un artiste…', ariaLabel: 'Rechercher un artiste',
      oninput: () => {
        const v = fold(q.value.trim());
        cards.forEach((c, i) => { c.hidden = !fold(all[i].name).includes(v); });
        none.hidden = cards.some(c => !c.hidden);
      } });
    return [h('h1', { textContent: 'Artistes' }), q, none, grid(cards)];
  },
  async artist(id) {
    const { artist } = await api('getArtist', { id });
    // Subsonic n'a pas de « titres d'un artiste » : on réunit les titres de tous ses albums.
    const res = await Promise.all((artist.album ?? []).map(a => api('getAlbum', { id: a.id })));
    const songs = res.flatMap(r => r.album.song ?? []);
    // Albums : seulement ceux d'au moins 2 titres (un titre seul est un single, déjà dans la liste)
    const albums = (artist.album ?? []).filter(a => a.songCount > 1 && !unknownAlbum(a.name)).sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    return [hero({ item: artist, title: artist.name, round: true,
        sub: plural(songs.length, 'titre'), actions: [playBtn(songs),
          editMenu([
            ['artist', 'L’artiste', () => changeArtist(songs), !songs.length],
            ['genre', 'Le genre', () => changeGenre(songs), !songs.length],
            ['image', 'L’image', () => changeImage(artist.name)]])] }),
      albums.length && h('section', { className: 'shelf' }, h('h2', { textContent: 'Albums' }),
        grid(albums.map(a => card(`#/album/${a.id}`, a, a.name, [a.year, plural(a.songCount, 'titre')].filter(Boolean).join(' · '))))),
      albums.length && h('h2', { textContent: 'Tous les titres' }),
      songList(songs, { numbered: false })].filter(Boolean);
  },
  async album(id) {
    const { album } = await api('getAlbum', { id });
    if (unknownAlbum(album.name)) album.name = 'Titres sans album';
    const songs = (album.song ?? []).sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.track ?? 0) - (b.track ?? 0));
    return [hero({ item: album, title: album.name,
        sub: h('span', {}, album.artistId ? h('a', { href: `#/artist/${album.artistId}`, textContent: album.artist }) : album.artist ?? '',
          ` · ${[album.year, plural(songs.length, 'titre'), fmtTotal(album.duration)].filter(Boolean).join(' · ')}`),
        actions: [playBtn(songs),
          editMenu([
            ['artist', 'L’artiste des titres', () => changeArtist(songs), !songs.length],
            ['genre', 'Le genre des titres', () => changeGenre(songs), !songs.length]])] }),
      songList(songs)];
  },
  async playlists() {
    const { playlists } = await api('getPlaylists');
    return [h('h1', { textContent: 'Playlists' }),
      h('form', { className: 'inline-form', onsubmit: e => {
        e.preventDefault();
        const name = e.target.name.value.trim();
        if (!name) return;
        if ((playlists.playlist ?? []).some(p => p.name.toLowerCase() === name.toLowerCase())) return toast(`Une playlist « ${name} » existe déjà`);
        // Créée : on l'ouvre directement, recherche « Ajouter des titres » dépliée pour la remplir
        attempt(async () => {
          const r = await api('createPlaylist', { name });
          toast(`Playlist « ${name} » créée`);
          if (r.playlist?.id) { justCreated = r.playlist.id; location.hash = `#/playlist/${r.playlist.id}`; } else route();
        });
      } },
        h('label', { className: 'sr-only', htmlFor: 'new-pl', textContent: 'Nom de la nouvelle playlist' }),
        h('input', { id: 'new-pl', name: 'name', required: true, placeholder: 'Nom de la nouvelle playlist', autocomplete: 'off' }),
        h('button', { type: 'submit' }, icon('plus'), 'Créer')),
      h('h2', { className: 'pl-heading', textContent: 'Mes playlists' }),
      grid((playlists.playlist ?? []).map(p => card(`#/playlist/${p.id}`, p, p.name, plural(p.songCount, 'titre'))))];
  },
  async playlist(id) {
    let { playlist } = await api('getPlaylist', { id });
    let songs = playlist.entry ?? [];
    const sub = h('p', {}), listBox = h('div', {}), play = playBtn(songs, () => songs);
    // Liste et compteur redessinés sur place après un ajout ou un retrait : la recherche en cours reste affichée
    const draw = () => {
      sub.textContent = `${plural(songs.length, 'titre')} · ${fmtTotal(playlist.duration)}`;
      play.disabled = !songs.length;
      if (!songs.length) return listBox.replaceChildren(h('p', { className: 'empty', textContent: 'Playlist vide : cherche des titres ci-dessus pour la remplir.' }));
      listBox.replaceChildren(songList(songs, { numbered: false, onRemove: i => attempt(async () => {
        await api('updatePlaylist', { playlistId: id, songIndexToRemove: i });
        toast(`Retiré : ${songs[i].title}`);
        await refresh();
      }) }));
      markPlaying();
    };
    const refresh = async () => { ({ playlist } = await api('getPlaylist', { id })); songs = playlist.entry ?? []; draw(); };
    draw();

    // Ajouter des titres : recherche dans la bibliothèque, sans quitter la playlist
    const found = h('div', { ariaLive: 'polite' });
    let timer, seq = 0;
    const search = async v => {
      const my = ++seq;
      if (!v) return found.replaceChildren();
      try {
        const res = (await api('search3', { query: v, artistCount: 0, albumCount: 0, songCount: 30 })).searchResult3?.song ?? [];
        if (my !== seq) return; // une frappe plus récente a déjà relancé la recherche
        found.replaceChildren(res.length ? songList(res, { numbered: false, minimal: true, isIn: s => songs.some(x => x.id === s.id),
          onAdd: (s, btn) => attempt(async () => {
            btn.disabled = true;
            await api('updatePlaylist', { playlistId: id, songIdToAdd: s.id });
            btn.title = 'Déjà dans la playlist';
            toast(`Ajouté à « ${playlist.name} » : ${s.title}`);
            await refresh();
          }) }) : h('p', { className: 'empty', textContent: `Aucun titre pour « ${v} ».` }));
        markPlaying();
      } catch (e) { if (my === seq) found.replaceChildren(h('p', { className: 'error', textContent: `Erreur : ${e.message}` })); }
    };
    // Ouverte sur ordinateur ; repliée sur téléphone pour que la playlist passe en premier
    // Nouvelle ou vide : recherche dépliée (et curseur dedans si on vient de la créer)
    const fresh = justCreated === id; justCreated = null;
    if (fresh) setTimeout(() => addBox.querySelector('input').focus(), 300);
    const addBox = h('details', { className: 'pl-add', open: !matchMedia('(max-width: 700px)').matches || !songs.length,
        ontoggle: e => { if (e.target.open) e.target.querySelector('input').focus(); } },
      h('summary', {}, h('h2', { textContent: 'Ajouter des titres' })),
      h('input', { type: 'search', className: 'searchbox', placeholder: 'Rechercher un titre ou un artiste…', ariaLabel: 'Rechercher des titres à ajouter',
        autocomplete: 'off', oninput: e => { clearTimeout(timer); const v = e.target.value.trim(); timer = setTimeout(() => search(v), 250); } }),
      found);

    const head = hero({ item: playlist, title: playlist.name,
        actions: [play,
          editMenu([
            ['playlist', 'Le nom', () => {
              const name = prompt('Nouveau nom de la playlist', playlist.name)?.trim();
              if (name && name !== playlist.name) attempt(async () => { await api('updatePlaylist', { playlistId: id, name }); toast(`Playlist renommée : ${name}`); route(); });
            }],
            ['genre', 'Le genre des titres', () => changeGenre(songs), !songs.length],
            ['image', 'L’image', () => changeImage(playlist.name, img => savePlaylistImage(id, img), { files: false })],
            ['close', 'Supprimer la playlist', () => {
              if (!confirm(`Supprimer la playlist « ${playlist.name} » ? Les morceaux eux-mêmes ne sont pas supprimés.`)) return;
              attempt(async () => { await api('deletePlaylist', { id }); toast(`Playlist « ${playlist.name} » supprimée`); location.hash = '#/playlists'; });
            }, false, 'danger']])] });
    head.querySelector('p').replaceWith(sub);
    return [head, addBox, listBox];
  },
  async search(q) {
    const results = h('div', { ariaLive: 'polite' });
    let timer, seq = 0;
    const run = async v => {
      const my = ++seq;
      if (!v) return results.replaceChildren(h('p', { className: 'empty', textContent: 'Tape un nom d’artiste ou de titre.' }));
      results.ariaBusy = 'true';
      try {
        const { searchResult3: r } = await api('search3', { query: v, artistCount: 20, albumCount: 0, songCount: 50 });
        if (my !== seq) return; // une frappe plus récente a déjà relancé la recherche
        const songs = r.song ?? [], artists = r.artist ?? [];
        results.replaceChildren(...(songs.length + artists.length ? [
          songs.length && [h('h2', { textContent: 'Titres' }), songList(songs, { numbered: false })],
          artists.length && [h('h2', { textContent: 'Artistes' }), grid(artists.map(a => card(`#/artist/${a.id}`, a, a.name, 'Artiste', true)))],
        ].filter(Boolean).flat() : [h('p', { className: 'empty', textContent: `Aucun résultat pour « ${v} ».` })]));
        markPlaying();
      } catch (e) {
        if (my === seq) results.replaceChildren(h('p', { className: 'error', textContent: `Erreur : ${e.message}` }));
      } finally {
        if (my === seq) results.ariaBusy = 'false';
      }
    };
    const input = h('input', { name: 'q', type: 'search', className: 'searchbox', value: q, placeholder: 'Artiste, titre…',
      ariaLabel: 'Rechercher', autocomplete: 'off', enterKeyHint: 'search',
      oninput: e => {
        clearTimeout(timer);
        const v = e.target.value.trim();
        timer = setTimeout(() => {
          history.replaceState(null, '', v ? `#/search/${encodeURIComponent(v)}` : '#/search'); // garde l'URL à jour sans recharger la vue
          lastHash = location.hash;
          run(v);
        }, 300);
      } });
    await run(q);
    setTimeout(() => input.focus());
    return [h('h1', { textContent: 'Recherche' }), h('form', { role: 'search', onsubmit: e => e.preventDefault() }, input), results];
  },
  async stats() {
    const { searchResult3: r } = await api('search3', { query: '', songCount: 5000, albumCount: 0, artistCount: 0 });
    const songs = r?.song ?? [], byId = new Map(songs.map(s => [s.id, s]));
    const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
    const main = s => (s.artist || 'Inconnu').split(/\s+(?:feat\.|ft\.)\s+/i)[0];
    const pc = s => s.playCount ?? 0;
    const totalPlays = sum(songs, pc), listened = sum(songs, s => pc(s) * (s.duration ?? 0));
    const never = songs.filter(s => !pc(s)).length;
    const artists = new Map();
    for (const s of songs) {
      const a = artists.get(main(s)) ?? { name: main(s), id: s.artistId, n: 0, plays: 0, time: 0 };
      a.n++; a.plays += pc(s); a.time += pc(s) * (s.duration ?? 0);
      artists.set(a.name, a);
    }
    const A = [...artists.values()];
    const genres = new Map();
    for (const s of songs) {
      const g = genres.get(s.genre || 'Sans genre') ?? { name: s.genre || 'Sans genre', n: 0, plays: 0, time: 0 };
      g.n++; g.plays += pc(s); g.time += pc(s) * (s.duration ?? 0);
      genres.set(g.name, g);
    }
    const G = [...genres.values()];

    // Journal local : par jour, par jour × heure, séries
    const shared = await syncPlays();
    const log = plays(), now = Date.now();
    const perDay = new Map();
    for (const [t] of log) perDay.set(dayKey(t), (perDay.get(dayKey(t)) ?? 0) + 1);
    const days30 = Array.from({ length: 30 }, (_, i) => { const t = now - (29 - i) * DAY, d = new Date(t);
      return { label: d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }), full: d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
        value: perDay.get(dayKey(t)) ?? 0, tip: `${d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })} : ${plural(perDay.get(dayKey(t)) ?? 0, 'écoute')}` }; });
    const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const [t] of log) { const d = new Date(t); grid[(d.getDay() + 6) % 7][d.getHours()]++; }
    let streak = 0;
    for (let t = perDay.has(dayKey(now)) ? now : now - DAY; perDay.has(dayKey(t)); t -= DAY) streak++;
    const inRange = (a, b) => log.filter(([t]) => t > now - a * DAY && t <= now - b * DAY);
    const week = inRange(7, 0), prevWeek = inRange(14, 7);
    const delta = prevWeek.length ? Math.round((week.length - prevWeek.length) / prevWeek.length * 100) : null;
    const hours = grid.reduce((a, row) => a.map((n, i) => n + row[i]), Array(24).fill(0)), bestHour = hours.indexOf(Math.max(...hours));
    const since = log.length ? new Date(log[0][0]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;

    // Bibliothèque : ajouts par mois (12 derniers), durées
    const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11 + i); return d; });
    const added = months.map(d => { const k = d.toISOString().slice(0, 7), n = songs.filter(s => (s.created ?? '').startsWith(k)).length;
      return { label: d.toLocaleDateString('fr-FR', { month: 'short' }), full: d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), value: n,
        tip: `${d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })} : ${plural(n, 'titre')} ajouté${n > 1 ? 's' : ''}` }; });
    const buckets = [[0, 120, '< 2 min'], [120, 180, '2–3'], [180, 240, '3–4'], [240, 300, '4–5'], [300, 420, '5–7'], [420, Infinity, '> 7 min']]
      .map(([a, b, label]) => { const n = songs.filter(s => (s.duration ?? 0) >= a && (s.duration ?? 0) < b).length; return { label, value: n, tip: `${label} : ${plural(n, 'titre')}` }; });
    const forgotten = songs.filter(s => pc(s) >= 3 && s.played && now - Date.parse(s.played) > 60 * DAY).sort((a, b) => pc(b) - pc(a)).slice(0, 10);

    const empty = text => h('p', { className: 'empty', textContent: text });

    // Mois par mois : classements tirés du journal daté (le compteur de Navidrome n'a pas de date)
    const monthList = [...new Set(log.map(([t]) => dayKey(t).slice(0, 7)))].sort().reverse();
    const monthName = m => new Date(`${m}-01T12:00`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    const monthBox = h('div');
    const renderMonth = m => {
      const { n, time, songsN, arts, topA } = monthStats(log, byId, m);
      monthBox.replaceChildren(
        h('p', { className: 'stat-note', textContent: `${plural(n, 'écoute')} · ${fmtHours(time)} d’écoute · ${plural(songsN.size, 'titre')} différents · ${plural(arts.size, 'artiste')}` }),
        h('h3', { textContent: 'Titres' }),
        ...hbars([...songsN].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([id, k]) => { const so = byId.get(id);
          return { label: so.title, sub: so.artist, value: k, text: plural(k, 'écoute'), onclick: () => playList([so]) }; }), ['Titre', 'Écoutes']),
        h('h3', { textContent: 'Artistes' }),
        ...hbars(topA, ['Artiste', 'Écoutes']),
        topA.length ? h('button', { className: 'pantheon-btn', type: 'button', onclick: () => showRecap(m, monthStats(log, byId, m)) },
          icon('image'), 'Créer le visuel du top 10') : null);
    };
    if (monthList.length) renderMonth(monthList[0]);
    const monthPick = h('select', { ariaLabel: 'Choisir le mois', onchange: e => renderMonth(e.target.value) },
      monthList.map(m => h('option', { value: m, textContent: monthName(m)[0].toUpperCase() + monthName(m).slice(1) })));

    return [
      h('h1', { textContent: 'Statistiques' }),
      h('div', { className: 'stat-tiles' },
        statTile(songs.length, 'titres', `${plural(A.length, 'artiste')}`),
        statTile(fmtHours(sum(songs, s => s.duration ?? 0)), 'de musique', 'dans la bibliothèque'),
        statTile(totalPlays, 'écoutes', 'comptées par Navidrome'),
        statTile(fmtHours(listened), 'd’écoute', 'estimées (écoutes × durée)'),
        statTile(`${songs.length ? Math.round(never / songs.length * 100) : 0} %`, 'jamais écoutés', plural(never, 'titre'))),

      section('Ton rythme d’écoute', since ? `${shared ? 'Journal commun à tes appareils' : 'Journal de cet appareil (serveur injoignable)'}, depuis le ${since}.` : 'Le journal de cet appareil commence maintenant : une écoute compte à la moitié du titre (ou après 4 min).',
        h('div', { className: 'stat-tiles' },
          statTile(week.length, 'écoutes cette semaine', delta == null ? '7 derniers jours' : `${delta >= 0 ? '+' : ''}${delta} % par rapport à la précédente`),
          statTile(fmtHours(sum(week, ([, , d]) => d)), 'd’écoute cette semaine'),
          statTile(plural(streak, 'jour'), 'd’affilée', 'avec au moins une écoute'),
          statTile(log.length ? `${bestHour}h` : '—', 'ton heure préférée')),
        h('h3', { textContent: 'Écoutes par jour (30 derniers jours)' }),
        ...columns(days30, { every: 7, head: ['Jour', 'Écoutes'] }),
        h('h3', { textContent: 'Quand tu écoutes' }),
        ...heatmap(grid)),

      section('Qualité de ta bibliothèque', 'D’après le format de chaque fichier. Les titres à remplacer en priorité : ceux que tu écoutes le plus, dans la qualité la plus faible.',
        (() => {
          const qs = songs.map(s => ({ s, q: quality(s) })).filter(x => x.q), lossless = qs.filter(x => x.q.lossless);
          const formats = new Map();
          for (const { s } of qs) { const f = (s.suffix ?? '?').toUpperCase(); formats.set(f, (formats.get(f) ?? 0) + 1); }
          const lossy = qs.filter(x => !x.q.lossless && pc(x.s)).sort((a, b) => pc(b.s) - pc(a.s) || (a.s.bitRate ?? 0) - (b.s.bitRate ?? 0)).slice(0, 10);
          return [
            hbars([{ label: 'Sans perte', value: lossless.length, text: `${plural(lossless.length, 'titre')} · ${Math.round(lossless.length / (qs.length || 1) * 100)} %` },
                   { label: 'Compressé avec perte', value: qs.length - lossless.length, text: `${plural(qs.length - lossless.length, 'titre')} · ${Math.round((qs.length - lossless.length) / (qs.length || 1) * 100)} %` }], ['Qualité', 'Titres']),
            hbars([...formats].sort((a, b) => b[1] - a[1]).map(([f, n]) => ({ label: f, value: n, text: plural(n, 'titre') })), ['Format', 'Titres']),
            lossy.length ? [h('h3', { className: 'stat-sub', textContent: 'À remplacer en priorité' }),
              hbars(lossy.map(({ s, q }) => ({ label: s.title, sub: `${s.artist ?? ''} · ${q.text}`, value: pc(s), text: plural(pc(s), 'écoute'), onclick: () => playList([s]) })), ['Titre', 'Écoutes'])] : '',
          ];
        })()),
      section('Mois par mois', 'Tes titres et artistes les plus écoutés pour le mois choisi.',
        monthList.length ? [h('div', { className: 'list-filters' }, monthPick), monthBox] : empty('Rien encore : le classement du mois apparaîtra dès ta première écoute comptée.')),
      section('Tes visuels mensuels', 'Générés et conservés automatiquement à chaque fin de mois.', recapGallery()),
      section('Titres les plus écoutés', 'Depuis toujours (compteur de Navidrome).', totalPlays
        ? hbars(songs.filter(pc).sort((a, b) => pc(b) - pc(a)).slice(0, 10).map(s => ({ label: s.title, sub: s.artist, value: pc(s), text: plural(pc(s), 'écoute'), onclick: () => playList([s]) })), ['Titre', 'Écoutes'])
        : empty('Aucune écoute comptée pour l’instant.')),
      section('Artistes les plus écoutés', 'Depuis toujours, classés par temps d’écoute estimé.', totalPlays
        ? hbars(A.filter(a => a.plays).sort((a, b) => b.time - a.time).slice(0, 10).map(a => ({ label: a.name, sub: plural(a.plays, 'écoute'), value: a.time, text: fmtHours(a.time),
            onclick: a.id ? () => { location.hash = `#/artist/${a.id}`; } : null })), ['Artiste', 'Temps d’écoute'])
        : empty('Aucune écoute comptée pour l’instant.')),
      section('Genres les plus écoutés', 'Depuis toujours, classés par temps d’écoute estimé.', totalPlays
        ? hbars(G.filter(g => g.plays).sort((a, b) => b.time - a.time).slice(0, 10).map(g => ({ label: g.name, sub: plural(g.plays, 'écoute'), value: g.time, text: fmtHours(g.time) })), ['Genre', 'Temps d’écoute'])
        : empty('Aucune écoute comptée pour l’instant.')),
      forgotten.length ? section('Tes anciens favoris', 'Souvent écoutés, mais plus depuis 2 mois.', songList(forgotten, { numbered: false })) : null,

      section('Ta bibliothèque', null,
        h('h3', { textContent: 'Titres ajoutés par mois' }),
        ...columns(added, { every: 1, head: ['Mois', 'Titres ajoutés'] }),
        h('h3', { textContent: 'Durée des titres' }),
        ...columns(buckets, { every: 1, head: ['Durée', 'Titres'] }),
        h('h3', { textContent: 'Genres les plus présents' }),
        ...hbars(G.sort((a, b) => b.n - a.n).slice(0, 10).map(g => ({ label: g.name, value: g.n, text: plural(g.n, 'titre') })), ['Genre', 'Titres']),
        h('h3', { textContent: 'Artistes les plus présents' }),
        ...hbars(A.sort((a, b) => b.n - a.n).slice(0, 10).map(a => ({ label: a.name, value: a.n, text: plural(a.n, 'titre'),
          onclick: a.id ? () => { location.hash = `#/artist/${a.id}`; } : null })), ['Artiste', 'Titres'])),
    ].filter(Boolean);
  },

  async settings() {
    const place = weatherPlace();
    return [h('h1', { textContent: 'Réglages' }),
      h('p', {}, h('a', { href: '#/stats', textContent: 'Voir tes statistiques d’écoute →' })),
      h('form', { className: 'inline-form', onsubmit: async e => {
          e.preventDefault();
          const v = e.target.elements.place.value.trim();
          if (!v) { localStorage.removeItem('zaza.place'); return toast('Lieu de la météo retiré'); }
          try {
            const p = await geocode(v);
            localStorage.setItem('zaza.place', JSON.stringify(p));
            applyScene();
            e.target.elements.place.value = p.name;
            toast(`Météo réglée sur ${p.name} (${p.country})`);
          } catch (err) { toast(`Échec : ${err.message}`); }
        } },
        h('label', { className: 'switch' },
          h('input', { type: 'checkbox', role: 'switch', checked: localStorage.getItem('zaza.weather') === 'true',
            onchange: e => { localStorage.setItem('zaza.weather', e.target.checked); applyScene(); } }),
          h('span', { className: 'track', ariaHidden: 'true' }), 'Afficher la météo sur l’accueil'),
        h('label', { className: 'scene-pick' }, 'Scène de fond :',
          h('select', { onchange: e => { e.target.value ? localStorage.setItem('zaza.scene', e.target.value) : localStorage.removeItem('zaza.scene'); applyScene(); } },
            h('option', { value: '', textContent: 'Automatique (météo réelle)' }),
            Object.entries(SCENE_NAMES).map(([k, name]) => h('option', { value: k, textContent: `Forcer : ${name}`, selected: localStorage.getItem('zaza.scene') === k })))),
        pick('Lumière :', 'zaza.light', [['', 'Automatique (lever et coucher du soleil)'], ['dawn', 'Forcer : aube'], ['dusk', 'Forcer : crépuscule']], applyScene),
        h('label', { className: 'scene-pick' }, 'Scène du mode Zen :',
          h('select', { onchange: e => { localStorage.setItem('zaza.zenScene', e.target.value); applyScene(); } },
            h('option', { value: 'auto', textContent: 'Comme l’accueil (météo ou scène forcée)', selected: localStorage.getItem('zaza.zenScene') === 'auto' }),
            Object.entries(SCENE_NAMES).map(([k, name]) => h('option', { value: k, textContent: name, selected: (localStorage.getItem('zaza.zenScene') ?? 'rain-night') === k })))),
        pick('Horloge du mode Zen :', 'zaza.zenClock', [['', 'Au centre'], ['top', 'En haut'], ['off', 'Masquée']], applyZenLayout),
        pick('Ren en mode Zen :', 'zaza.zenCats', [['', 'En bas à gauche'], ['right', 'En bas à droite'], ['off', 'Masqué']], applyZenLayout),
        h('label', { htmlFor: 'place', textContent: 'Lieu de la météo :' }),
        h('input', { id: 'place', name: 'place', placeholder: 'Ville, ex. Lyon', autocomplete: 'address-level2', value: place?.name ?? '' }),
        h('button', { type: 'submit', textContent: 'Enregistrer' })),
      h('form', { className: 'inline-form', onsubmit: e => {
          e.preventDefault();
          const v = e.target.elements.firstname.value.trim();
          v ? localStorage.setItem('zaza.name', v) : localStorage.removeItem('zaza.name');
          toast(v ? `Enchanté, ${v} !` : 'Prénom retiré');
        } },
        h('label', { htmlFor: 'firstname', textContent: 'Prénom (pour la salutation de l’accueil) :' }),
        h('input', { id: 'firstname', name: 'firstname', autocomplete: 'given-name', maxLength: 40, value: localStorage.getItem('zaza.name') ?? '' }),
        h('button', { type: 'submit', textContent: 'Enregistrer' })),
      h('label', { className: 'field' },
        h('input', { type: 'checkbox', checked: mp3, onchange: e => { mp3 = e.target.checked; localStorage.setItem('zaza.mobile', mp3); } }),
        'Mode mobile : convertit en MP3 192k seulement les fichiers lourds (FLAC…) ; les titres déjà compressés partent tels quels'),
      h('button', { textContent: 'Scanner la bibliothèque', onclick: async e => {
        const b = e.currentTarget;
        b.disabled = true; b.textContent = 'Scan en cours…';
        try {
          const n = await scan(true); // complet : relit aussi les tags modifiés (genres, artistes)
          toast(n == null ? 'Scan lancé, il continue en arrière-plan' : `Scan terminé : ${plural(n, 'titre')}`);
        } catch (err) { toast(`Échec du scan : ${err.message}`); }
        b.disabled = false; b.textContent = 'Scanner la bibliothèque';
      } }),
      h('h2', { textContent: 'Serveur d’outils' }),
      h('form', { className: 'inline-form', onsubmit: async e => {
          e.preventDefault();
          localStorage.setItem('zaza.ytKey', e.target.elements.key.value.trim());
          const url = e.target.elements.url.value.trim().replace(/\/+$/, '');
          if (url !== (localStorage.getItem('zaza.ytUrl') ?? '')) { // l'adresse sert dès le chargement : on recharge l'app
            url ? localStorage.setItem('zaza.ytUrl', url) : localStorage.removeItem('zaza.ytUrl');
            return location.reload();
          }
          try {
            const res = await fetch(`${YTDL}/backups`, { signal: AbortSignal.timeout(4000) });
            const j = await res.json().catch(() => ({}));
            toast(res.ok ? 'Clé acceptée par le serveur d’outils' : j.error ?? OLD_SERVER(res));
            if (res.ok) route();
          } catch { toast('Serveur d’outils injoignable : lance python3 ytdl_server.py'); }
        } },
        h('label', { htmlFor: 'yt-url', textContent: 'Adresse' }),
        h('input', { id: 'yt-url', name: 'url', type: 'url', placeholder: ytDefault(), value: localStorage.getItem('zaza.ytUrl') ?? '' }),
        h('label', { htmlFor: 'yt-key', textContent: 'Clé d’accès (affichée au lancement de ytdl_server.py)' }),
        h('input', { id: 'yt-key', name: 'key', type: 'password', autocomplete: 'off', value: ytKey() }),
        h('button', { type: 'submit', textContent: 'Enregistrer' })),
      ...(() => { // déplié : la vue ne prend qu'un niveau de liste
        const info = h('p', { className: 'muted', textContent: 'Sauvegardes : …' });
        const show = ({ backups, dir }) => {
          const last = backups.at(-1)?.match(/(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/);
          info.textContent = last ? `Dernière sauvegarde : ${last[3]}/${last[2]}/${last[1]} à ${last[4]}h${last[5]} · ${plural(backups.length, 'archive')} dans ${dir}` : `Aucune sauvegarde encore (dossier ${dir})`;
        };
        fetch(`${YTDL}/backups`, { signal: AbortSignal.timeout(4000) }).then(r => r.ok ? r.json() : Promise.reject())
          .then(show).catch(() => { info.textContent = 'Sauvegardes : serveur d’outils injoignable ou clé manquante.'; });
        const btn = h('button', { type: 'button', textContent: 'Sauvegarder maintenant', onclick: async () => {
          btn.disabled = true;
          try {
            const res = await fetch(`${YTDL}/backup`, { method: 'POST' }), j = await res.json().catch(() => ({ error: OLD_SERVER(res) }));
            if (!res.ok) throw new Error(j.error);
            toast(`Sauvegarde faite : ${j.backup}`);
            show(await (await fetch(`${YTDL}/backups`)).json());
          } catch (e) { toast(e.message); } finally { btn.disabled = false; }
        } });
        return [h('p', { className: 'muted', textContent: 'Ton journal d’écoutes et tes visuels mensuels sont copiés chaque jour (14 dernières archives gardées). Le cache d’analyse et la corbeille n’y sont pas.' }), info, btn];
      })(),
      ...serverTask('Détecter les genres (Deezer)', 'Détection en cours…', '/genres'),
      pick('Volume homogène (ReplayGain) : ', 'zaza.rg', [['', 'par titre'], ['album', 'par album (garde les écarts voulus)'], ['off', 'désactivé']], () => replayGain(queue[pos])),
      ...serverTask('Mesurer le volume des titres (ReplayGain)', 'Mesure en cours…', '/replaygain'),
      ...serverTask('Vérifier les fichiers sans perte (faux FLAC)', 'Analyse du spectre…', '/lossless-check', { rescan: false }),
      h('button', { textContent: 'Chercher les doublons', onclick: async e => {
        const b = e.currentTarget, out = b.nextElementSibling;
        b.disabled = true; b.textContent = 'Recherche…';
        try {
          const { searchResult3: r } = await api('search3', { query: '', songCount: 5000, albumCount: 0, artistCount: 0 });
          const groups = duplicates(r?.song ?? []);
          out.replaceChildren(groups.length
            ? h('div', {}, h('p', { textContent: `${plural(groups.length, 'doublon')} probable${groups.length > 1 ? 's' : ''} : écoute-les pour comparer, puis supprime le fichier en trop dans C:\\Zaza.` }),
                ...groups.map(g => songList(g, { numbered: false })))
            : h('p', { className: 'empty', textContent: 'Aucun doublon trouvé.' }));
        } catch (err) { toast(`Échec : ${err.message}`); }
        b.disabled = false; b.textContent = 'Chercher les doublons';
      } }),
      h('div', { className: 'dupes' }),
      h('form', { className: 'inline-form', onsubmit: e => {
          e.preventDefault();
          const v = e.target.elements.pin.value.trim();
          v ? localStorage.setItem('zaza.pinterest', v) : localStorage.removeItem('zaza.pinterest');
          toast(v ? 'Tableau Pinterest enregistré' : 'Tableau Pinterest retiré');
        } },
        h('label', { htmlFor: 'pin', textContent: 'Tableau Pinterest pour les images de playlists et d’artistes (public) :' }),
        h('input', { id: 'pin', name: 'pin', type: 'url', placeholder: 'https://www.pinterest.fr/pseudo/tableau/', value: localStorage.getItem('zaza.pinterest') ?? '' }),
        h('button', { type: 'submit', textContent: 'Enregistrer' })),
      h('p', { className: 'empty', textContent: `Connecté à ${auth.server} en tant que ${auth.u}` }),
      h('button', { textContent: 'Déconnexion', onclick: logout })];
  },

  async library() {
    const { searchResult3: r } = await api('search3', { query: '', songCount: 5000, albumCount: 0, artistCount: 0 });
    const songs = (r?.song ?? []).slice().sort((a, b) =>
      (a.artist ?? '').localeCompare(b.artist ?? '') ||
      (a.title  ?? '').localeCompare(b.title  ?? ''));
    // Un clic sur un titre joue la liste affichée (triée et filtrée) à partir de lui
    const list = songList(songs, { numbered: false, onPlay: i => { const v = shown(); playList(v, v.indexOf(songs[i])); } });
    const rows = [...list.querySelectorAll('li')];
    const songOf = new Map(rows.map((li, i) => [li, songs[i]]));
    const shown = () => [...list.children].filter(li => !li.hidden).map(li => songOf.get(li));
    const keys = songs.map(s => fold(`${s.title} ${s.artist ?? ''}`));
    const none = h('p', { className: 'empty', hidden: true, textContent: 'Aucun titre ne correspond.' });
    // Tri : on réordonne les lignes existantes (pas de nouveau rendu), choix mémorisé
    const byText = k => (a, b) => (a[k] ?? '').localeCompare(b[k] ?? '');
    const SORTS = {
      artist: ['Artiste A → Z', (a, b) => byText('artist')(a, b) || byText('title')(a, b)],
      title: ['Titre A → Z', byText('title')],
      added: ['Ajoutés récemment', (a, b) => (b.created ?? '').localeCompare(a.created ?? '')],
      plays: ['Les plus écoutés', (a, b) => (b.playCount ?? 0) - (a.playCount ?? 0)],
      long: ['Durée : longs d’abord', (a, b) => (b.duration ?? 0) - (a.duration ?? 0)],
      short: ['Durée : courts d’abord', (a, b) => (a.duration ?? 0) - (b.duration ?? 0)],
    };
    const sort = h('select', { ariaLabel: 'Trier les titres', onchange: () => { localStorage.setItem('zaza.sort', sort.value); resort(); } },
      Object.entries(SORTS).map(([k, [label]]) => h('option', { value: k, textContent: label })));
    sort.value = SORTS[localStorage.getItem('zaza.sort')] ? localStorage.getItem('zaza.sort') : 'artist';
    const resort = () => list.append(...rows.slice().sort((x, y) => SORTS[sort.value][1](songOf.get(x), songOf.get(y))));
    // Filtres : recherche + « jamais écoutés » (compteur d'écoutes de Navidrome, rempli par l'app)
    const never = h('input', { type: 'checkbox', onchange: () => filter() });
    const counts = songs.reduce((m, s) => m.set(s.genre || '', (m.get(s.genre || '') ?? 0) + 1), new Map());
    const genre = h('select', { ariaLabel: 'Filtrer par genre', onchange: () => filter() },
      h('option', { value: '*', textContent: 'Tous les genres' }),
      [...counts].filter(([g]) => g).sort((a, b) => b[1] - a[1]).map(([g, n]) => h('option', { value: g, textContent: `${g} (${n})` })),
      counts.get('') && h('option', { value: '', textContent: `Sans genre (${counts.get('')})` }));
    const filter = () => {
      const v = fold(q.value.trim());
      rows.forEach((li, i) => { li.hidden = !keys[i].includes(v) || (never.checked && songs[i].playCount > 0) || (genre.value !== '*' && (songs[i].genre || '') !== genre.value); });
      const n = rows.filter(li => !li.hidden).length;
      none.hidden = n > 0;
      title.textContent = n === songs.length ? `Titres (${songs.length})` : `Titres (${n} sur ${songs.length})`;
    };
    const q = h('input', { type: 'search', className: 'searchbox', placeholder: 'Rechercher un titre ou un artiste…', ariaLabel: 'Rechercher dans les titres', oninput: () => filter() });
    const title = h('h1', { textContent: `Titres (${songs.length})` });
    resort();
    return [
      title,
      h('div', { className: 'list-tools' }, q,
        // « Lire » joue ce qui est affiché : toute la liste, ou le résultat de la recherche
        playBtn(songs, shown),
        // Lecture aléatoire : active le mode aléatoire et part d'un titre au hasard parmi ceux affichés
        h('button', { className: 'shuffle-round', title: 'Lecture aléatoire', ariaLabel: 'Lire les titres affichés en aléatoire', disabled: !songs.length,
          onclick: () => { const v = shown(); if (!v.length) return; setShuffle(true); playList(v, Math.floor(Math.random() * v.length)); } }, icon('shuffle'))),
      h('div', { className: 'list-filters' }, sort, genre, h('label', { className: 'check' }, never, 'Jamais écoutés')),
      none,
      list,
    ];
  },

  async import() {
    // Journal d'import gardé d'une visite à l'autre : un import en cours continue d'y écrire pendant qu'on navigue ailleurs
    const log = importLog ??= h('pre', { className: 'ytlog', hidden: true });
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; }); // de retour sur la page : dernières lignes visibles
    const results = h('div', { className: 'yt-results' });

    const append = (cls, txt) => {
      const s = document.createElement('span');
      s.className = cls; s.textContent = txt + '\n';
      log.appendChild(s); log.scrollTop = log.scrollHeight;
    };

    // Parse "Artiste - Titre (suffixe)" → {artist, title}
    const parseTitle = (raw, channel) => {
      const clean = raw
        .replace(/\s*[\[(]?(official\s*(music\s*)?video|official\s*audio|lyrics?\s*(video)?|audio|hd|hq|mv|4k|clip\s*officiel|visualizer|extended|remaster(ed)?|slowed|reverb|\bft\.\s+\S.*|\bfeat\.\s+\S.*|\bprod\.\s+\S.*|\d{4}\s*remaster)[\])]?\s*/gi, '')
        .trim();
      const sep = clean.match(/\s[-–—]\s/);
      if (sep) {
        const i = clean.search(/\s[-–—]\s/);
        return { artist: clean.slice(0, i).trim(), title: clean.slice(i + sep[0].length).trim() };
      }
      return { artist: channel || '', title: clean };
    };

    // Suivi en direct d'un import ; full : scan complet, pour que Navidrome relise les fichiers déjà là dont les tags ont changé
    const stream = async (path, body, full = false) => {
      log.textContent = ''; log.hidden = false;
      log.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      try {
        const res = await fetch(`${YTDL}${path}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (res.status === 404) throw new Error(OLD_SERVER(res));
        await readSSE(res, async (event, data) => {
          append(event === 'done' ? 'yt-done' : event === 'error' ? 'yt-err' : 'yt-line', data);
          if (event === 'done') {
            try { await scan(full); append('yt-done', 'Scan Navidrome déclenché ✓'); }
            catch { append('yt-line', '(scan auto indisponible)'); }
          }
        });
      } catch (e) {
        append('yt-err', 'Erreur : ' + e.message + ' — ytdl_server.py tourne sur le port 8001 ?');
      }
    };
    const download = (url, artist = '', title = '') => stream('/download', { url, artist, title });

    // Source toggle (logos en pixel art, aux couleurs des deux services)
    const pixLogo = (rows, colors) => {
      const svg = h('span', { className: 'yt-logo', ariaHidden: 'true' });
      svg.innerHTML = `<svg viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges">${rows.flatMap((row, y) =>
        [...row].map((c, x) => colors[c] ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${colors[c]}"/>` : '')).join('')}</svg>`;
      return svg;
    };
    const YT_LOGO = pixLogo(['.rrrrrrrrrrrrrr.', 'rrrrrrrrrrrrrrrr', 'rrrrrrwrrrrrrrrr', 'rrrrrrwwrrrrrrrr', 'rrrrrrwwwrrrrrrr', 'rrrrrrwwwwrrrrrr',
      'rrrrrrwwwrrrrrrr', 'rrrrrrwwrrrrrrrr', 'rrrrrrwrrrrrrrrr', 'rrrrrrrrrrrrrrrr', '.rrrrrrrrrrrrrr.'],
      { r: '#FF0000', w: '#FFFFFF' });
    const SC_LOGO = pixLogo(['.........oooo...', '.......oooooooo.', '....o.ooooooooo.', '..o.o.oooooooooo', 'o.o.o.oooooooooo', 'o.o.o.oooooooooo', 'o.o.o.oooooooooo', '..o.o..oooooooo.'],
      { o: '#FF5500' });
    let source = 'yt';
    // Aide affichée tant qu'aucune recherche n'a eu lieu (les résultats la remplacent)
    const tip = (strong, text) => h('li', {}, h('strong', { textContent: strong }), text);
    const HINTS = {
      yt: [tip('Un titre ou un artiste', ' : choisis les morceaux à importer un par un'),
        tip('Un lien de playlist YouTube', ' : importe toute la playlist'),
        tip('Un lien d’artiste YouTube Music', ' : toute sa discographie, album par album')],
      sc: [tip('Un titre ou un artiste', ' : choisis les morceaux à importer un par un'),
        tip('Un lien SoundCloud', ' : importe le titre ou la playlist')],
    };
    const hint = h('ul', { className: 'yt-hint' });
    const setSource = src => {
      source = src;
      tabYt.classList.toggle('active', src === 'yt'); tabSc.classList.toggle('active', src === 'sc');
      tabYt.ariaPressed = src === 'yt'; tabSc.ariaPressed = src === 'sc';
      searchInp.placeholder = src === 'yt' ? 'Titre, artiste ou lien YouTube…' : 'Titre, artiste ou lien SoundCloud…';
      hint.replaceChildren(...HINTS[src]);
    };
    const tabYt = h('button', { type: 'button', className: 'yt-tab active', textContent: 'YouTube', onclick: () => setSource('yt') });
    const tabSc = h('button', { type: 'button', className: 'yt-tab', textContent: 'SoundCloud', onclick: () => setSource('sc') });
    tabYt.prepend(YT_LOGO); tabSc.prepend(SC_LOGO);

    // Recherche
    const searchInp = h('input', { type: 'search', className: 'searchbox', ariaLabel: 'Titre, artiste ou lien à importer', enterKeyHint: 'search' });
    const searchBtn = h('button', { className: 'primary', ariaLabel: 'Rechercher' }, icon('search'), h('span', { textContent: 'Rechercher' }));
    setSource('yt');
    results.append(hint);
    // Cartes de résultats (recherche ou chaîne) ; title : en-tête de la liste d'une chaîne, avec retour
    let lastSearch = null;
    const showVideos = (all, title, { back: backBtn, all: allBtn } = {}) => {
      // Plus de 10 min : mix, live ou album entier, pas un titre (durée inconnue = gardé)
      const videos = all.filter(v => !(v.duration > 600)), hidden = all.length - videos.length;
      const head = title ? h('div', { className: 'yt-chan-head' },
        backBtn ?? (lastSearch && h('button', { type: 'button', onclick: () => showVideos(lastSearch) }, '← Résultats')),
        h('h2', { textContent: title }), allBtn) : '';
      if (!title) lastSearch = all;
      const note = hidden ? h('p', { className: 'empty', textContent: `${plural(hidden, 'résultat')} de plus de 10 min ${hidden > 1 ? 'masqués' : 'masqué'}.` }) : '';
      if (!videos.length) return results.replaceChildren(head, h('p', { className: 'empty', textContent: 'Aucun résultat de moins de 10 min.' }));
      results.replaceChildren(head, note, ...videos.map(v => {
        const thumb = v.thumb
          ? h('img', { src: v.thumb, alt: '', loading: 'lazy', width: 160, height: 90 })
          : h('div', { className: 'yt-thumb-placeholder', textContent: source === 'sc' ? '☁' : '▶' });
        const card = h('button', { className: 'yt-card', type: 'button', onclick: () => { const {artist, title} = v.artist ? { artist: v.artist, title: v.title } : parseTitle(v.title, v.channel); download(v.url, artist, title); } },
          thumb,
          h('div', { className: 'yt-card-info' },
            h('span', { className: 'yt-title', textContent: v.title }),
            h('span', { className: 'yt-meta', textContent: [v.channel, v.duration ? fmt(v.duration) : ''].filter(Boolean).join(' · ') })));
        // Depuis une recherche : ouvrir la chaîne pour importer d'autres titres
        return title || !v.channelUrl ? card : h('div', { className: 'yt-item' }, card,
          h('div', { className: 'yt-item-acts' },
            h('button', { type: 'button', className: 'yt-chan-btn', onclick: () => openChannel(v) }, icon('artist'), 'Chaîne'),
            // YouTube Music : toute la discographie de l'artiste (albums et singles), souvent bien plus que sa chaîne
            source === 'yt' && h('button', { type: 'button', className: 'yt-chan-btn', onclick: () => openArtist({ q: parseTitle(v.title, v.channel).artist || v.channel }) },
              icon('library'), 'Discographie')));
      }));
    };
    // ---------- Discographie YouTube Music ----------
    const back = (label, run) => h('button', { type: 'button', onclick: run }, `← ${label}`);
    const getJSON = async url => {
      const res = await fetch(url);
      const r = await res.json().catch(() => ({ error: OLD_SERVER(res) }));
      if (!res.ok) throw new Error(r.error);
      return r;
    };
    let lastArtist = null;
    const openArtist = async ({ q = '', id = '' }) => {
      results.replaceChildren(h('p', { className: 'empty', textContent: `Recherche de la discographie${q ? ` de ${q}` : ''} sur YouTube Music…` }));
      try {
        const a = lastArtist = await getJSON(`${YTDL}/ytm/artist?${id ? `id=${encodeURIComponent(id)}` : `q=${encodeURIComponent(q)}`}`);
        showArtist(a);
      } catch (e) {
        results.replaceChildren(h('div', { className: 'yt-chan-head' }, lastSearch && back('Résultats', () => showVideos(lastSearch))),
          h('p', { className: 'empty', textContent: 'Erreur : ' + e.message }));
      }
    };
    const showArtist = a => {
      results.replaceChildren(
        h('div', { className: 'yt-chan-head' },
          lastSearch && back('Résultats', () => showVideos(lastSearch)),
          a.thumb && h('img', { className: 'ytm-avatar', src: a.thumb, alt: '', width: 56, height: 56 }),
          h('h2', { textContent: `${a.name} · ${plural(a.releases.length, 'sortie')}` })),
        // Homonymes : si ce n'est pas le bon artiste
        a.others?.length ? h('div', { className: 'ytm-others' }, h('span', { textContent: 'Pas le bon ?' }),
          a.others.map(o => h('button', { type: 'button', onclick: () => openArtist({ id: o.id }) }, o.name))) : '',
        ...(a.releases.length ? a.releases.map(r => h('button', { type: 'button', className: 'yt-card ytm-release', onclick: () => openAlbum(r) },
          h('img', { src: r.thumb, alt: '', loading: 'lazy', width: 200, height: 200 }),
          h('div', { className: 'yt-card-info' },
            h('span', { className: 'yt-title', textContent: r.title }),
            h('span', { className: 'yt-meta', textContent: [r.type, r.year].filter(Boolean).join(' · ') }))))
          : [h('p', { className: 'empty', textContent: 'Aucun album ni single sur YouTube Music.' })]));
    };
    const openAlbum = async r => {
      results.replaceChildren(h('p', { className: 'empty', textContent: `Chargement de « ${r.title} »…` }));
      try {
        const al = await getJSON(`${YTDL}/ytm/album?id=${encodeURIComponent(r.id)}`);
        showVideos(al.tracks, `${al.title}${al.year ? ` (${al.year})` : ''} · ${plural(al.tracks.length, 'titre')}`, {
          back: lastArtist && back(lastArtist.name, () => showArtist(lastArtist)),
          all: al.tracks.length && h('button', { type: 'button', className: 'primary', onclick: () => stream('/album', { id: r.id }, true) },
            icon('import'), al.tracks.length > 1 ? `Importer l’album (${al.tracks.length} titres)` : 'Importer le single') });
      } catch (e) {
        results.replaceChildren(h('div', { className: 'yt-chan-head' }, lastArtist && back(lastArtist.name, () => showArtist(lastArtist))),
          h('p', { className: 'empty', textContent: 'Erreur : ' + e.message }));
      }
    };
    const openChannel = async v => {
      results.replaceChildren(h('p', { className: 'empty', textContent: `Chargement de la chaîne ${v.channel || ''}…` }));
      try {
        const res = await fetch(`${YTDL}/channel?url=${encodeURIComponent(v.channelUrl)}&source=${source}`);
        const list = await res.json().catch(() => ({ error: OLD_SERVER(res) }));
        if (!res.ok) throw new Error(list.error);
        showVideos(list, `Chaîne ${v.channel || ''} · ${plural(list.length, 'titre')} récents`);
      } catch (e) {
        results.replaceChildren(h('div', { className: 'yt-chan-head' }, h('button', { type: 'button', onclick: () => showVideos(lastSearch) }, '← Résultats')),
          h('p', { className: 'empty', textContent: 'Erreur : ' + e.message }));
      }
    };
    const doSearch = async () => {
      const q = searchInp.value.trim(); if (!q) return;
      // Lien d'artiste YouTube Music : sa discographie
      const ytmArtist = q.match(/music\.youtube\.com\/channel\/([\w-]+)/);
      if (ytmArtist) return openArtist({ id: ytmArtist[1] });
      // Lien de playlist (YouTube / YouTube Music) : on importe tout au lieu de chercher.
      if (/[?&]list=/.test(q) && !/watch\?/.test(q)) {
        results.replaceChildren(h('p', { className: 'empty', textContent: 'Import de la playlist en cours. Tu peux relancer le même lien plus tard : les titres déjà importés sont sautés.' }));
        return download(q);
      }
      searchBtn.disabled = true;
      results.replaceChildren(h('p', { className: 'empty', textContent: 'Recherche…' }));
      try {
        const res = await fetch(`${YTDL}/search?q=${encodeURIComponent(q)}&source=${source}`);
        const all = await res.json();
        if (!res.ok) throw new Error(all.error);
        showVideos(all);
      } catch (e) {
        results.replaceChildren(h('p', { className: 'empty', textContent: 'Erreur : ' + e.message }));
      } finally { searchBtn.disabled = false; }
    };
    searchBtn.onclick = doSearch;
    searchInp.addEventListener('keydown', e => e.key === 'Enter' && doSearch());

    return [
      h('h1', { textContent: 'Importer' }),
      h('div', { className: 'yt-tabs' }, tabYt, tabSc),
      h('div', { className: 'yt-form' }, searchInp, searchBtn),
      results,
      log,
    ];
  },
};

let routeSeq = 0, lastHash = '', justCreated = null;
async function route() {
  const [name, ...rest] = location.hash.replace(/^#\//, '').split('/');
  const fn = views[name];
  if (!fn) { location.hash = '#/home'; return; }
  for (const a of document.querySelectorAll('#nav a')) a.removeAttribute('aria-current');
  document.querySelector(`#nav a[href="#/${name}"]`)?.setAttribute('aria-current', 'page');
  const seq = ++routeSeq, newPage = location.hash !== lastHash, cameFromApp = !!lastHash;
  lastHash = location.hash;
  // Squelette seulement si le chargement dure : évite un clignotement quand la réponse est immédiate.
  const slow = newPage && setTimeout(() => seq === routeSeq && view.replaceChildren(
    h('div', { className: 'loading', role: 'status', ariaLabel: 'Chargement…' }, Array.from({ length: 8 }, () => h('div')))), 200);
  view.ariaBusy = 'true';
  try {
    const nodes = await fn(decodeURIComponent(rest.join('/')));
    if (seq === routeSeq) {
      // Sous-page (artiste, album, playlist… : pas d'onglet) : bouton retour, affiché sur téléphone seulement
      const tab = document.querySelector(`#nav a[href="#/${name}"]`);
      const up = { artist: 'artists', album: 'artists', playlist: 'playlists' }[name] ?? 'home';
      if (!tab) nodes.unshift(h('button', { type: 'button', className: 'icon back-btn', ariaLabel: 'Retour', title: 'Retour',
        onclick: () => cameFromApp ? history.back() : (location.hash = `#/${up}`) }, icon('back')));
      view.replaceChildren(...nodes);
      markPlaying();
      if (newPage) {
        view.scrollTop = 0;
        // Le lien cliqué a disparu : on place le focus sur le titre de la page (la recherche garde le sien).
        const h1 = view.querySelector('h1');
        if (h1 && name !== 'search') { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
      }
    }
  } catch (e) {
    if (seq === routeSeq) view.replaceChildren(h('div', { className: 'state' },
      h('p', { className: 'error', textContent: `Impossible de charger cette page : ${e.message}` }),
      h('button', { onclick: route }, 'Réessayer')));
  } finally {
    clearTimeout(slow);
    if (seq === routeSeq) view.ariaBusy = 'false';
  }
}
addEventListener('hashchange', route);

function start() {
  $('#login').hidden = !!auth;
  $('#app').hidden = !auth;
  if (auth) { route(); applyScene(); restoreSession(); showMood(); setTimeout(autoRecaps, 5000); }
}
initOutput();
start();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
