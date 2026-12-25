"""Online SQLite backup or restore into a NEW offline database."""
from contextlib import closing
from pathlib import Path
import sqlite3


def copy_checked(source: Path, destination: Path) -> None:
    with closing(sqlite3.connect(source.resolve().as_uri()+"?mode=ro", uri=True, timeout=10)) as db:
        if not {"runs","shifts"} <= {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}:
            raise ValueError("Skema basis data tidak sesuai.")
        destination.touch(exist_ok=False)
        try:
            with closing(sqlite3.connect(destination)) as out:
                db.backup(out, pages=256)
                if out.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError("Pemeriksaan integritas gagal.")
        except Exception:
            destination.unlink(missing_ok=True)
            raise


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    copy_checked(args.source, args.destination)
