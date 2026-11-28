"""Vercel entry point: Vercel runs the WSGI app defined in ../server.py (all URLs are rewritten here by vercel.json)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from server import app  # noqa: E402,F401
