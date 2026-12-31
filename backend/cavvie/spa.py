"""Serve the built React app (frontend/dist) from Flask, so one process runs the whole site."""

from __future__ import annotations

from pathlib import Path

from flask import Flask, abort, request, send_from_directory

_PLACEHOLDER = """<!doctype html><html lang="en"><meta charset="utf-8"><title>Cavvie Challenge</title>
<body style="font-family:system-ui;background:#0c0c0c;color:#eee;padding:2rem;max-width:40rem">
<h1>The frontend hasn't been built yet</h1>
<p>Run <code>python run.py build</code> from the <code>backend</code> folder, then reload.</p>
</body></html>"""


def register(app: Flask) -> None:
    dist = Path(app.config["FRONTEND_DIST"])

    @app.get("/", defaults={"path": ""})
    @app.get("/<path:path>")
    def spa(path: str):
        if path.startswith(("api/", "socket.io")):
            abort(404)
        if path:
            candidate = (dist / path).resolve()
            # send_from_directory refuses traversal; the is_file check keeps
            # unknown paths falling through to the client-side router.
            if candidate.is_file() and dist.resolve() in candidate.parents:
                response = send_from_directory(dist, path)
                if path.startswith("assets/"):
                    # Vite fingerprints everything in assets/: cache it for a year.
                    response.cache_control.public = True
                    response.cache_control.max_age = 31536000
                    response.cache_control.immutable = True
                elif path in ("sw.js", "manifest.webmanifest"):
                    response.cache_control.no_cache = True
                return response
            if "." in path.rsplit("/", 1)[-1] and not request.accept_mimetypes.accept_html:
                abort(404)
        index = dist / "index.html"
        if not index.is_file():
            return _PLACEHOLDER, 503
        response = send_from_directory(dist, "index.html")
        response.cache_control.no_cache = True
        return response
