"""Production entry point: the only module-level app.

Railway (Linux):  gunicorn -w 1 --threads 32 -b 0.0.0.0:$PORT wsgi:app
Windows/local:    python run.py   (waitress)

One worker: Socket.IO keeps its rooms in memory. Threads handle concurrency.
"""

from dotenv import load_dotenv

load_dotenv()

from cavvie import create_app  # noqa: E402

app = create_app()
