import json
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from skenaloka_warehouse.api.main import create_app


def test_published_api_covers_endpoints(tmp_path):
    current = create_app(database=tmp_path / "api.db").openapi()
    published = json.loads(Path("contracts/openapi.json").read_text(encoding="utf-8"))
    assert published["info"] == current["info"]
    assert {path: set(verbs) for path, verbs in published["paths"].items()} == {
        path: set(verbs) for path, verbs in current["paths"].items()
    }
    for name in ("Edit", "ShiftRequest"):
        assert set(published["components"]["schemas"][name]["properties"]) == set(
            current["components"]["schemas"][name]["properties"]
        )


@pytest.mark.parametrize("kind", ["runs", "shifts"])
def test_migration_history_and_recovery(tmp_path, kind):
    path = tmp_path / "runs.db"
    with sqlite3.connect(path) as db:
        db.execute("CREATE TABLE runs (id TEXT PRIMARY KEY, summary TEXT NOT NULL, replay TEXT NOT NULL)")
        db.execute("CREATE TABLE shifts (id TEXT PRIMARY KEY, trial TEXT NOT NULL, replay TEXT NOT NULL)")
    api = TestClient(create_app(database=path))
    url = "/api/v1/" + kind
    library = "/api/v1/library/" + kind
    args = {"waves":["33785"]} if kind == "shifts" else {}
    ids = [api.post(url, json=args).json()["summary"]["run_id"] for _ in range(2)]
    assert api.post(library, json=dict(ids=ids, label="Tes", favorite=True)).json()["changed"]==2
    assert len(api.get(library+"?q=tes").json()["items"])==2
    assert api.post(library, json=dict(ids=ids+["unknown"], archived=True)).status_code==404
    assert len(api.get(url).json())==2
    assert api.post(library, json=dict(ids=ids, archived=True)).status_code==200
    assert api.get(url).json()==[]
    assert api.get(url+"/"+ids[0]).status_code==404
    assert len(api.get(library+"?archived=true").json()["items"])==2
    assert api.post(library, json=dict(ids=ids[:1], archived=False)).status_code==200
    assert api.get(url+"/"+ids[0]).status_code==200
    assert len(api.get(url).json())==1


def test_all_pages_both_kinds_and_favorites_can_be_archived_then_purged(tmp_path):
    path = tmp_path / "bulk.db"
    api = TestClient(create_app(database=path))
    library = "/api/v1/library/"
    archive = library + "bulk/archive_all"
    empty = library + "bulk/empty_trash"
    run = api.post("/api/v1/runs", json={}).json()["summary"]["run_id"]
    shift = api.post("/api/v1/shifts", json={"waves": ["33785"]}).json()["summary"]["run_id"]
    with sqlite3.connect(path) as db:
        db.executemany("INSERT INTO runs (id,summary,replay,favorite) VALUES (?, '{}', '{}', 1)",
                       [(f"test-{i}",) for i in range(110)])
        db.execute("INSERT INTO shifts (id,trial,replay,archived) VALUES ('previous','{}','{}',1)")
    before = api.get(archive).json()
    assert (before["runs"], before["shifts"], before["favorites"]) == (111, 1, 110)
    filtered = api.get(library+"runs?q=absent").json()
    assert filtered["items"] == [] and filtered["total"] == 111
    assert api.get(library+"shifts?archived=true&q=absent").json()["total"] == 1
    assert api.get(archive).json() == before
    assert api.post(archive, json={}).status_code == 422
    assert api.post(archive, json={"confirm":False, "revision":before["revision"]}).status_code == 409
    assert api.post(empty, json={"confirm":True, "revision":before["revision"]}).status_code == 409
    assert api.post(archive, json={"confirm":True, "revision":before["revision"]}).json() == before
    assert api.get(archive).json()["runs"] == api.get(archive).json()["shifts"] == 0
    assert api.get("/api/v1/runs/"+run).status_code == 404
    assert api.get("/api/v1/shifts/"+shift).status_code == 404
    stale = api.get(empty).json()
    assert stale["shifts"] == 2
    assert api.post(library+"runs",json={"ids":[run],"archived":False}).status_code == 200
    # Same size, different members. A stale confirmation must never delete the replacement.
    with sqlite3.connect(path) as db:
        db.execute("INSERT INTO runs (id,summary,replay,archived) VALUES ('new','{}','{}',1)")
    assert api.post(empty,json={"confirm":True,"revision":stale["revision"]}).status_code == 409
    current = api.get(empty).json()
    assert current["runs"] == 111 and current["shifts"] == 2
    assert api.post(empty, json={"confirm":True, "revision":current["revision"]}).json() == current
    assert api.get("/api/v1/runs/"+run).status_code == 200
    assert api.get("/api/v1/shifts/"+shift).status_code == 404
    for kind in ("runs", "shifts"):
        assert api.get(library+kind+"?archived=true").json()["items"] == []
    with sqlite3.connect(path) as db:
        assert db.execute("SELECT COUNT(*) FROM shifts").fetchone() == (0,)
        assert db.execute("SELECT COUNT(*) FROM runs").fetchone() == (1,)
        assert db.execute("PRAGMA integrity_check").fetchone() == ("ok",)


def test_bulk_transaction_rolls_back_both_tables(tmp_path):
    path = tmp_path / "rollback.db"
    api = TestClient(create_app(database=path), raise_server_exceptions=False)
    url = "/api/v1/library/bulk/empty_trash"
    with sqlite3.connect(path) as db:
        db.execute("INSERT INTO runs (id,summary,replay,archived) VALUES ('r','{}','{}',1)")
        db.execute("INSERT INTO shifts (id,trial,replay,archived) VALUES ('s','{}','{}',1)")
        db.execute("""CREATE TRIGGER stop_delete BEFORE DELETE ON shifts
                      BEGIN SELECT RAISE(ABORT, 'simulated interruption'); END""")
    preview = api.get(url).json()
    assert api.post(url, json={"confirm":True,"revision":preview["revision"]}).status_code == 500
    assert api.get(url).json() == preview


def test_order_line_index(tmp_path):
    api = TestClient(create_app(database=tmp_path / "lib.db"))
    url = "/api/v1/catalog"
    assert api.get(url+"?status=all&q=%2392489").json()["total"]==4
    row = api.get(url+"/33871").json()["orders"][0]
    assert (row["order_id"],row["units"],row["total"])==("92489",24,84)
    assert sum(row["waves"].values())==84
    assert api.get(url).json()["audit"]["missing_locations"]["RC-01"]==22979
