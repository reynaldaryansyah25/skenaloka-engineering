from fastapi.testclient import TestClient
import pytest

from skenaloka_warehouse.api.main import create_app


@pytest.fixture
def api(tmp_path):
    return TestClient(create_app(database=tmp_path / "ds.db"))


@pytest.mark.parametrize("payload", [
    dict(waves=["33785"], picker_count=1, outbound_enabled=True, cart_capacity_units=2),
    dict(waves=["42857"], picker_count=1, stock_policy="backlog"),
    dict(waves=["42857"], picker_count=1, stock_policy="provision"),
    dict(waves=["33871", "33168", "33169"], picker_count=3, cart_capacity_units=12),
    dict(waves=["33171", "33172"], picker_count=3, stock_policy="alternate"),
])
def test_preflight_matches_dispatch_without_creating_runs(api, payload):
    result = api.post("/api/v1/shifts/preview", json=payload).json()
    assert api.get("/api/v1/shifts").json() == []
    plan = result["plan"]
    assert not result["plan_error"] and plan
    actual = api.post("/api/v1/shifts", json=payload).json()
    summary = actual["summary"]
    report, kpi = summary["report"], summary["kpis"]
    assert plan["requested"] == kpi["ordered_units"]
    assert plan["reserved"] == kpi["delivered_units"]
    assert plan["blocked_access"] + plan["short_stock"] == kpi["backlog_units"]
    assert plan["added"] == sum(item["quantity"] for item in report["provisioned"])
    assert plan["trips"] == sum(e["event_type"] == "TRIP_ASSIGNED" for e in actual["events"])
    assert bool(result["prediction"]) == bool(report.get("picking_proof"))
    if result["prediction"]:
        assert result["test_mae_s"] == pytest.approx(18.442)
    evidence = api.post("/api/v1/assistant", json={
        "action": "inspect_shift", "run_id": summary["run_id"],
    }).json()
    assert evidence["run_ids"] == [summary["run_id"]]
    text = " ".join(evidence["evidence"])
    if payload.get("outbound_enabled"):
        assert "1 dari 1 pesanan" in text
    else:
        assert "Pengiriman tidak disimulasikan" in text
    if result["prediction"]:
        assert "615.7" in text and "37.3" in text
    assert len(api.get("/api/v1/shifts").json()) == 1


def test_does_not_offer_an_estimate_for_invalid_stock(api):
    response = api.post("/api/v1/shifts/preview", json={
        "waves": ["42857"], "picker_count": 1, "stock_policy": "strict",
    })
    body = response.json()
    assert body["plan"] is None and body["prediction"] is None
    assert "kurang" in body["plan_error"]
    assert not api.get("/api/v1/shifts").json()
