"""Local experiment library. Only two internal SQL table names are accepted."""
from hashlib import sha256
import json
import sqlite3
from contextlib import closing
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Kind = Literal["runs", "shifts"]


class Edit(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    ids: list[str] = Field(min_length=1, max_length=100)
    label: str | None = Field(default=None, max_length=80)
    notes: str | None = Field(default=None, max_length=500)
    favorite: bool | None = None
    archived: bool | None = None


BulkAction = Literal["archive_all", "empty_trash"]


class LibrarySelection(BaseModel):
    runs: int
    shifts: int
    favorites: int
    revision: str


class BulkConfirmation(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: str = Field(pattern=r"^[a-f0-9]{64}$")
    confirm: bool = Field(strict=True)


class LibraryChanged(Exception):
    """The selection no longer matches the records shown before confirmation."""


def _selection(db, action: BulkAction) -> LibrarySelection:
    # Include identities, not just counts. An archived run can be restored and
    # another one archived between preview and confirmation in a second tab.
    digest = sha256(action.encode())
    counts = {"runs": 0, "shifts": 0}
    favorites = 0
    for table in counts:
        for key, favorite in db.execute(
            f"SELECT id, favorite FROM {table} WHERE archived=? ORDER BY id",
            (action == "empty_trash",),
        ):
            counts[table] += 1
            favorites += favorite
            digest.update(json.dumps([table, key, favorite]).encode())
    return LibrarySelection(**counts, favorites=favorites, revision=digest.hexdigest())


def preview_bulk(path, action: BulkAction) -> LibrarySelection:
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("BEGIN")
        return _selection(db, action)


def apply_bulk(path, action: BulkAction, confirmation: BulkConfirmation) -> LibrarySelection:
    # Both tables belong to the local Engineering library. The static demo
    # files and source data are never opened by these operations.
    with closing(sqlite3.connect(path, timeout=10)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        snapshot = _selection(db, action)
        if not confirmation.confirm or snapshot.revision != confirmation.revision:
            raise LibraryChanged
        for table in ("runs", "shifts"):
            if action == "archive_all":
                sql = f"UPDATE {table} SET archived=1 WHERE archived=0"
            elif action == "empty_trash":
                sql = f"DELETE FROM {table} WHERE archived=1"
            else:
                raise ValueError("Unknown library action")
            if db.execute(sql).rowcount != getattr(snapshot, table):
                raise LibraryChanged
        return snapshot


def migrate(db, table: Kind):
    assert table in ("runs", "shifts")
    db.execute("BEGIN IMMEDIATE")
    existing = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
    for name, default in (("label", "''"), ("notes", "''"), ("favorite", "0"), ("archived", "0")):
        if name not in existing:
            kind = "TEXT" if name in ("label", "notes") else "INTEGER"
            db.execute(f"ALTER TABLE {table} ADD COLUMN {name} {kind} NOT NULL DEFAULT {default}")


def listing(path, table: Kind, archived: bool, offset: int, search: str):
    assert table in ("runs", "shifts")
    summary = "trial" if table == "shifts" else "summary"
    with closing(sqlite3.connect(path)) as db, db:
        db.execute("BEGIN")
        total = db.execute(f"SELECT COUNT(*) FROM {table} WHERE archived=?", (archived,)).fetchone()[0]
        rows = db.execute(f"""SELECT id,label,notes,favorite,{summary} FROM {table}
            WHERE archived=? AND instr(lower(id||' '||label||' '||notes),lower(?))>0
            ORDER BY favorite DESC,rowid DESC LIMIT 21 OFFSET ?""", (archived, search, offset)).fetchall()
    return dict(total=total, more=len(rows)>20, items=[
        dict(id=i, label=name, notes=notes, favorite=bool(fav), result=json.loads(summary))
        for i, name, notes, fav, summary in rows[:20]])


def update(path, table: Kind, edit: Edit):
    from .runs import RunNotFound
    assert table in ("runs", "shifts")
    values = edit.model_dump(exclude={"ids"}, exclude_none=True)
    if not values:
        return 0
    ids = list(dict.fromkeys(edit.ids))
    marks = ",".join("?" for _ in ids)
    fields = ",".join(f"{key}=?" for key in values)
    with closing(sqlite3.connect(path, timeout=10)) as db, db:
        count = db.execute(f"UPDATE {table} SET {fields} WHERE id IN ({marks})",
                           [*values.values(), *ids]).rowcount
        if count != len(ids):
            raise RunNotFound("Eksperimen tidak ditemukan. Tidak ada perubahan.")
    return count
