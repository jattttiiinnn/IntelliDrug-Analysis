"""Compatibility entrypoint for the IntelliDrug web application.

Run with: ``uvicorn app:app --reload``
"""

from server import app

__all__ = ["app"]
