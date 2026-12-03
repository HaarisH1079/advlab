"""Vercel entry point: runs the WSGI app defined in ../server.py (vercel.json sends every /api/* request here)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from server import app  # noqa: E402,F401
