# Sert l'app (comme `python3 -m http.server 8000`) en demandant au navigateur de toujours revérifier les fichiers :
# après une modification, l'app de bureau et l'iPhone prennent la nouvelle version au lieu d'une copie en cache.
import functools, http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # copie gardée, mais revérifiée (réponse 304 si rien n'a changé)
        super().end_headers()

port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
handler = functools.partial(NoCache, directory=os.path.dirname(os.path.abspath(__file__)))
http.server.ThreadingHTTPServer(("", port), handler).serve_forever()
