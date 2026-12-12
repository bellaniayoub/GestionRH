"""WSGI entrypoint for PythonAnywhere deployment."""
import os
import sys
from pathlib import Path

from a2wsgi import ASGIMiddleware

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Load .env before importing app modules if not already loaded
from dotenv import load_dotenv

load_dotenv(BACKEND_DIR / ".env")

from app.main import app, init_db  # noqa: E402

init_db()
application = ASGIMiddleware(app)
