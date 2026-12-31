"""Run Cavvie Challenge locally with one command.

    python run.py            set up on first run, then serve http://127.0.0.1:5000
    python run.py setup      (re)write .env, migrate the database, load the library
    python run.py build      rebuild the frontend (needs Node.js)
    python run.py serve      serve without the first-run checks

Only the standard library is used until the virtual environment exists: the first
run creates backend/.venv, installs requirements.txt into it, and re-runs itself there.
"""

from __future__ import annotations

import os
import secrets
import shutil
import subprocess
import sys
import threading
import time
import venv
from pathlib import Path

HERE = Path(__file__).resolve().parent
FRONTEND = HERE.parent / "frontend"
VENV = HERE / ".venv"
VENV_PY = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
ENV_FILE = HERE / ".env"


def say(msg: str) -> None:
    print(f"\n› {msg}", flush=True)


def in_venv() -> bool:
    return Path(sys.prefix).resolve() == VENV.resolve()


def ensure_venv() -> None:
    if in_venv():
        return
    if not VENV_PY.exists():
        say("Creating backend/.venv (first run only)")
        venv.create(VENV, with_pip=True)
    stamp = VENV / ".requirements"
    reqs = (HERE / "requirements.txt").read_text()
    if not stamp.exists() or stamp.read_text() != reqs:
        say("Installing Python packages")
        subprocess.check_call([str(VENV_PY), "-m", "pip", "install", "-q", "--upgrade", "pip"])
        subprocess.check_call([str(VENV_PY), "-m", "pip", "install", "-q", "-r", str(HERE / "requirements.txt")])
        stamp.write_text(reqs)
    sys.exit(subprocess.call([str(VENV_PY), str(Path(__file__).resolve()), *sys.argv[1:]]))


def flask(*args: str) -> None:
    subprocess.check_call([sys.executable, "-m", "flask", "--app", "cavvie", *args], cwd=HERE)


def write_env() -> None:
    if ENV_FILE.exists():
        return
    say("Writing backend/.env with a new secret key")
    text = (HERE / ".env.example").read_text()
    text = text.replace("replace-with-64-random-hex-characters", secrets.token_hex(32))
    ENV_FILE.write_text(text, encoding="utf-8")


def build_frontend(force: bool = False) -> None:
    dist = FRONTEND / "dist" / "index.html"
    if dist.exists() and not force:
        return
    npm = shutil.which("npm")
    if npm is None:
        say("Node.js isn't installed, so the frontend can't be built. Install it from nodejs.org, then run: python run.py build")
        return
    say("Building the frontend")
    if not (FRONTEND / "node_modules").exists():
        subprocess.check_call([npm, "ci"], cwd=FRONTEND)
    subprocess.check_call([npm, "run", "build"], cwd=FRONTEND)


def setup(first_run: bool) -> None:
    write_env()
    say("Updating the database")
    flask("db", "upgrade")
    flask("seed-library")
    if not first_run:
        return
    from dotenv import load_dotenv

    load_dotenv(ENV_FILE)
    from cavvie import create_app
    from cavvie.extensions import db
    from cavvie.models import User
    from sqlalchemy import func, select

    with create_app().app_context():
        empty = not db.session.scalar(select(func.count(User.id)))
    if not empty:
        return
    answer = input("\nLoad the demo group (fictional family with months of history)? [Y/n] ").strip().lower()
    if answer in ("", "y", "yes"):
        flask("seed-demo")
    else:
        name = input("Choose your admin username: ").strip().lower()
        flask("create-admin", name)


def remind(app) -> None:
    """Every minute, announce plans whose start time has come. On other hosts, cron runs `flask send-reminders`."""
    from cavvie.progress import remind_everyone

    while True:
        time.sleep(60)
        try:
            with app.app_context():
                remind_everyone()
        except Exception:  # the next round tries again; the server must not stop for a reminder
            app.logger.exception("Reminders failed")


def serve() -> None:
    from dotenv import load_dotenv

    load_dotenv(ENV_FILE)
    # waitress speaks plain HTTP only, so live updates use long-polling here.
    os.environ.setdefault("FLASK_SOCKETIO_ALLOW_UPGRADES", "false")
    from waitress import serve as waitress_serve

    from cavvie import create_app

    app = create_app()
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "5000"))
    threading.Thread(target=remind, args=(app,), name="reminders", daemon=True).start()
    say(f"Cavvie Challenge is running at http://{host}:{port}  (Ctrl+C to stop)")
    # Socket.IO falls back to long-polling under waitress; each open tab holds a thread.
    waitress_serve(app, host=host, port=port, threads=32, channel_timeout=60, ident=None)


def main() -> None:
    ensure_venv()
    os.chdir(HERE)
    command = sys.argv[1] if len(sys.argv) > 1 else "start"
    if command == "setup":
        setup(first_run=not (HERE / "instance").exists() or not ENV_FILE.exists())
    elif command == "build":
        build_frontend(force=True)
    elif command == "serve":
        serve()
    elif command == "start":
        first_run = not ENV_FILE.exists()
        setup(first_run=first_run)
        build_frontend()
        serve()
    else:
        print(__doc__)
        sys.exit(2)


if __name__ == "__main__":
    main()
