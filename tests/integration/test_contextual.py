import json
from pathlib import Path

from fastapi.testclient import TestClient
from skenaloka_warehouse.api.main import create_app


def test_contextual_prediction_binds_exact_inputs_before_dispatch(tmp_path):
    api = TestClient(create_app(database=tmp_path / "context.db"))
    profile = dict(waves=["42857"], picker_count=1, stock_policy="provision",
                   release_interval_s=0, aisle_capacity=1)
    def preview(**change):
        r = api.post("/api/v1/shifts/preview", json={**profile, **change})
        assert r.status_code == 200, r.text
        return r.json()
    for change in [dict(picker_count=2),dict(waves=["42857","33871"]),dict(cart_capacity_units=32),
                   dict(stock_policy="alternate"),dict(strategy="two_opt"),dict(closed=["R-13"]),
                   dict(outbound_enabled=True),dict(pick_time_s_per_unit=4),dict(break_after_s=100),
                   dict(waves=["MISSING"]),dict(slotting=True),dict(lift_count=0)]:
        data = preview(**change)
        assert data["prediction"] is None and data["reason"]
    eligible = preview()["prediction"]
    assert eligible["estimated_s"] == 615.7 and eligible["added_units"] == 21
    assert eligible["scenario"]["aisle_capacity"] == 1
    assert preview(waves=["33871"],stock_policy="strict")["prediction"]["added_units"] == 0
    assert not api.get("/api/v1/shifts").json()
    run = api.post("/api/v1/shifts",json=profile).json()["summary"]
    saved = api.get("/api/v1/shifts/"+run["run_id"]).json()["summary"]
    proof = saved["report"]["picking_proof"]
    assert proof["estimated_s"] == 615.7 and proof["absolute_error_s"] == 37.3
    assert saved["scenario"] == eligible["scenario"] and saved["kpis"]["delivered_units"] == 24
    changed = api.post("/api/v1/shifts",json=dict(profile,picker_count=2)).json()["summary"]
    assert not changed["report"].get("picking_proof")


def test_missing_model_does_not_disable_simpy(tmp_path,monkeypatch):
    from skenaloka_warehouse.ml import picking
    monkeypatch.setattr(picking,"MODEL",tmp_path/"missing")
    picking.artifact.cache_clear()
    api = TestClient(create_app(database=tmp_path/"context.db"))
    profile = dict(waves=["42857"], picker_count=1,stock_policy="provision")
    result = api.post("/api/v1/shifts/preview",json=profile).json()
    assert result["prediction"] is None and "Model" in result["reason"]
    assert api.post("/api/v1/shifts",json=profile).status_code == 201


def test_demo_issues_only_cover_incomplete_or_unverified_orders():
    demo = Path("apps/web/public/demo")
    issues = json.loads((demo / "order-issues.json").read_text(encoding="utf-8"))
    expected = set()
    for path in demo.glob("*.json"):
        summary = json.loads(path.read_text(encoding="utf-8")).get("summary", {})
        flow = (summary.get("report") or {}).get("flow")
        if not flow or flow["source"] != "catalog":
            continue
        for order in flow["orders"]:
            if order["verified"] and order["delivered"] == order["required"]:
                continue
            run, oid = summary["run_id"], order["id"]
            expected.add((run, oid))
            issue = issues[run][oid]
            assert set(issue["order"]) == {"verified", "blocked"}
            assert sum(issue["missing_waves"].values()) == order["required"] - order["planned"]
            assert sum(g["units"] for g in issue["gaps"]) == order["planned"] - order["delivered"]
    assert ("demo-automated", "89518") in expected
    assert expected == {(run, oid) for run in issues for oid in issues[run]}
