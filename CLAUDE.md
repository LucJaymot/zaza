# Zaza

Application personnelle de streaming musical de Luc. Réponds en français.

## Architecture (décidée, voir le plan : Zaza : plan d'architecture)

- **Serveur** : Navidrome (pas de serveur maison). L'app ne parle qu'à l'API Subsonic/OpenSubsonic de Navidrome, jamais aux fichiers.
- **App** : web app installable (PWA), un seul code pour le PC Windows et l'iPhone.
- **Musique** : fichiers FLAC (~1 000 titres pour commencer). Pour le mobile, demander à Navidrome un format transcodé (paramètre `format`/`maxBitRate` de `stream`).
- **Accès distant** : Tailscale uniquement, aucun port public.

## Étapes

1. **Maintenant** : dev en local sur le PC Windows, avec Navidrome local pointé sur un dossier de musique.
   - En place : Debian sous WSL2, Navidrome 0.65 installé via le `.deb` officiel (service systemd `navidrome`, config `/etc/navidrome/navidrome.toml`, données `/var/lib/navidrome`), ffmpeg installé.
   - Musique : `C:\Zaza` (= `/mnt/c/Zaza`), rescan toutes les heures (`[Scanner] Schedule = "1h"` ; l'ancienne clé `ScanSchedule` est ignorée par Navidrome 0.65, et le watcher ne voit pas les changements côté Windows).
   - Navidrome : http://localhost:4533 (compte `ZazaAdmin`). App : `python3 serve.py 8000` dans ce dossier (comme `http.server`, sans cache périmé) → http://localhost:8000.
2. **Plus tard** : Navidrome installé directement sur le VPS OVH sous Ubuntu (binaire + service systemd, **pas de Docker**) (40 Go, Canada), dossiers musique et données séparés.
3. **Plus tard** : migration vers un NAS (copie des deux dossiers, nouvelle adresse serveur dans l'app).

## Périmètre V1

- Connexion au serveur Navidrome (adresse configurable).
- Parcourir artistes / albums / titres, recherche.
- Lecteur avec file d'attente, playlists.
- Installable sur PC et iPhone.

**Hors V1** : hors ligne, radio infinie, stats, partage public, multi-utilisateur, app iOS native.

## Points d'attention

- iPhone : en PWA, la lecture écran verrouillé et le hors ligne sont limités. Si ça gêne, prévoir une app iOS native plus tard.
