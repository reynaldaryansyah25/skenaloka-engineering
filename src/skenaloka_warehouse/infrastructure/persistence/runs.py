"""Immutable replay records stored in SQLite."""

import sqlite3
from .library import migrate
from contextlib import closing
from pathlib import Path

from ...contracts.replay import ReplayBundle, RunSummary


class RunNotFound(LookupError):
    """A run does not exist in this engineering workspace."""


class RunStore:
    def __init__(self, path: Path) -> None:
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self._connect()) as connection, connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.execute("""
                CREATE TABLE IF NOT EXISTS runs (
                    id TEXT PRIMARY KEY, summary TEXT NOT NULL, replay TEXT NOT NULL
                )
            """)
            migrate(connection, "runs")

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.path, timeout=10)

    def save(self, replay: ReplayBundle) -> None:
        with closing(self._connect()) as connection, connection:
            connection.execute(
                "INSERT INTO runs (id, summary, replay) VALUES (?, ?, ?)",
                (replay.summary.run_id, replay.summary.model_dump_json(), replay.model_dump_json()),
            )

    def get(self, run_id: str) -> ReplayBundle:
        with closing(self._connect()) as connection:
            row = connection.execute("SELECT replay FROM runs WHERE id = ? AND archived=0", (run_id,)).fetchone()
        if row is None:
            raise RunNotFound(f"Run {run_id!r} tidak ditemukan.")
        return ReplayBundle.model_validate_json(row[0])

    def recent(self, limit: int = 30) -> list[RunSummary]:
        with closing(self._connect()) as connection:
            rows = connection.execute("SELECT summary FROM runs WHERE archived=0 ORDER BY rowid DESC LIMIT ?", (limit,)).fetchall()
        return [RunSummary.model_validate_json(row[0]) for row in rows]
