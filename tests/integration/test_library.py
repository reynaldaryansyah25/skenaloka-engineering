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


def test_order_line_index(tmp_path):
    api = TestClient(create_app(database=tmp_path / "lib.db"))
    url = "/api/v1/catalog"
    assert api.get(url+"?status=all&q=%2392489").json()["total"]==4
    row = api.get(url+"/33871").json()["orders"][0]
    assert (row["order_id"],row["units"],row["total"])==("92489",24,84)
    assert sum(row["waves"].values())==84
    assert api.get(url).json()["audit"]["missing_locations"]["RC-01"]==22979
