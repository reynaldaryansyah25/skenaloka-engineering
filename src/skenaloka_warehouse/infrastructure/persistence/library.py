"""Local experiment library. Only two internal SQL table names are accepted."""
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
    with closing(sqlite3.connect(path)) as db:
        rows = db.execute(f"""SELECT id,label,notes,favorite,{summary} FROM {table}
            WHERE archived=? AND instr(lower(id||' '||label||' '||notes),lower(?))>0
            ORDER BY favorite DESC,rowid DESC LIMIT 21 OFFSET ?""", (archived, search, offset)).fetchall()
    return dict(more=len(rows)>20, items=[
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
