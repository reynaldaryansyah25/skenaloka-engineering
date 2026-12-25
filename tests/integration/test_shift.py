import json
from pathlib import Path

import networkx as nx
import pytest
from fastapi.testclient import TestClient

from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.contracts.shift import ShiftRequest, ShiftReplay
from skenaloka_warehouse.data.catalog import catalog
from skenaloka_warehouse.navigation.facility import Facility, STAGING
from skenaloka_warehouse.simulation.shift import simulate
from skenaloka_warehouse.simulation.engine import SimulationError

WAVES = ["33871", "33168", "33169"]
DEMO = {"waves": WAVES, "release_interval_s": 0, "aisle_capacity": 1}


@pytest.fixture
def api(tmp_path):
    return TestClient(create_app(database=tmp_path / "shifts.db"))


def test_catalog_profiles_and_exclusions(api):
    data = api.get("/api/v1/catalog").json()
    assert data["audit"]["statuses"] == {"ready": 75, "scenario": 5587, "blocked": 4122}
    assert data["audit"]["missing_rows"] == 23609
    assert data["audit"]["without_picks"] == 77
    assert len(data["sections"]) == 27
    assert data["reachable"] == 2292
    items=api.get("/api/v1/inventory?q=A-14-11").json()
    assert sum(item["quantity"] for item in items)==18
    assert all(item["location"]=="A-14-11" for item in items)
    assert api.get("/api/v1/catalog/33871").json()["units"] == 24
    invalid = api.get("/api/v1/catalog?status=blocked").json()["items"][0]
    assert invalid["reasons"]
    assert api.post("/api/v1/shifts", json={"waves":[invalid["number"]],"stock_policy":"provision"}).status_code == 409
    assert api.post("/api/v1/shifts", json={"waves":["33871","33871"]}).status_code == 422
    assert api.post("/api/v1/shifts", json={**DEMO,"closed":["R-99"]}).status_code == 409


def test_full_graph_and_one_way():
    floor = Facility(catalog(), outbound=["R-13"])
    destinations = set(floor.access.values())
    assert len(floor.available) == len(floor.locations) == 2292
    for a, b in [(STAGING, "RC-13"), ("RC-13", STAGING)]:
        assert floor.cost(a,b) == nx.shortest_path_length(floor.graph,a,b,weight="weight")
    # The outer endpoint can use another lane with the same total distance.
    stop = floor.access["M-07-13"]
    assert floor.cost(STAGING, stop) < floor.cost(stop, STAGING)
    assert "RC-13" in floor.path(stop,STAGING)
    assert destinations <= nx.descendants(floor.graph,STAGING) | {STAGING}
    assert destinations <= nx.ancestors(floor.graph,STAGING) | {STAGING}


def test_shift_baseline_matches_original_when_unloading_is_instant():
    run = simulate(ShiftRequest(waves=["33871"],picker_count=1,unload_s=0))
    assert run.summary.kpis.makespan_s == pytest.approx(176.6)
    assert run.summary.kpis.distance_source_units == 1286
    assert run.summary.kpis.delivered_units == 24


def test_multiwave_stock_and_congestion():
    run = simulate(ShiftRequest(**DEMO, shift_duration_s=200))
    s = run.summary
    assert s.kpis.delivered_units == s.kpis.ordered_units == 72
    assert s.report.wait_s > 0
    assert s.report.at_cutoff_backlog == 48 and s.report.overtime_s > 0
    assert s.report.bottleneck in s.report.resources
    assert sum(x.quantity for x in s.initial_stock)-sum(x.quantity for x in s.final_stock) == 72
    assert [e.sim_time_s for e in run.events] == sorted(e.sim_time_s for e in run.events)
    assert all(0 <= row.utilization <= 1.000001 for row in s.report.workers.values())
    assert s.report.wait_s == pytest.approx(sum(e.payload.duration_s for e in run.events if e.event_type=="WAIT_ENDED"))
    assert s.kpis == simulate(s.scenario).summary.kpis


def test_split_cart_dispatch_priority_break_and_backlog():
    run = simulate(ShiftRequest(**DEMO, cart_capacity_units=7,picker_count=1,break_after_s=60,
                                break_duration_s=15,priority=["33168"],closed=["R-13"]))
    assert run.events[0].payload.wave_number=="33168"
    assert run.summary.kpis.peak_cart_load_units<=7
    assert run.summary.kpis.backlog_units>=24
    assert run.summary.report.blocked_units==run.summary.kpis.backlog_units
    assert sum(e.event_type=="BREAK_STARTED" for e in run.events)==1
    assert all("R-13@" not in node for e in run.events if e.event_type=="MOVE_STARTED" for node in e.payload.path_node_ids)


def test_shortage_policies():
    with pytest.raises(SimulationError):
        simulate(ShiftRequest(waves=["33171"]))
    a = simulate(ShiftRequest(waves=["33171"],stock_policy="provision"))
    b = simulate(ShiftRequest(waves=["33171"],stock_policy="backlog"))
    assert sum(x.quantity for x in a.summary.report.provisioned) == b.summary.kpis.backlog_units == 3
    assert a.summary.kpis.delivered_units == 24 and b.summary.kpis.delivered_units == 21
    assert all(x.quantity >= 0 for x in b.summary.final_stock)


def test_csv_read_only_adapter_and_lift(api):
    text = Path("data/sample/pilot.csv").read_text()
    assert api.post("/api/v1/pilot/validate",json={"content":"bad\nvalue"}).status_code == 422
    parsed = api.post("/api/v1/pilot/validate",json={"content":text})
    assert parsed.status_code==200,parsed.text
    req = dict(pilot=parsed.json(),waves=["P001","P002","P003"],lift_count=1)
    run = api.post("/api/v1/shifts",json=req)
    assert run.status_code==201,run.text
    assert any(e["event_type"]=="LIFT_STARTED" for e in run.json()["events"])
    assert api.post("/api/v1/shifts",json={**req,"lift_count":0}).json()["summary"]["kpis"]["backlog_units"]==4
    assert api.post("/api/v1/pilot/validate",json={"content":text+"P002,M-07-13,WRRW1W,9,1,300\n"}).status_code==422


def test_shared_inventory_and_staging(api):
    rows = [{"wave":wave,"reference":"SKU","size":"10","quantity":7,"on_hand":10,"location":"A-14-11"}
            for wave in ("W1","W2")]
    job = dict(waves=["W1","W2"],pilot=rows,release_interval_s=0)
    assert api.post("/api/v1/shifts",json=job).status_code==409
    run = api.post("/api/v1/shifts",json={**job,"stock_policy":"backlog","unload_s":40}).json()
    assert run["summary"]["kpis"]["delivered_units"]==10
    assert run["summary"]["report"]["resources"]["Staging"]["wait_s"]>0


def test_recommendation_and_assistant_can_be_traced(api):
    study = api.post("/api/v1/shifts/optimize",json=DEMO).json()
    assert len(study["trials"])==6
    assert {t["delivered"] for t in study["trials"]}=={72}
    winner=study["recommended_id"]
    result=ShiftReplay.model_validate(api.get(f"/api/v1/shifts/{winner}").json())
    assert result.summary.kpis.makespan_s < study["trials"][0]["duration_s"]
    for action in ("inspect_shift","optimize_shift"):
        payload = {"action":action,"run_id":winner}
        headers = {}
        if action == "optimize_shift":
            headers["X-Confirmation"] = api.post("/api/v1/assistant/prepare",json=payload).json()["ticket"]
        answer = api.post("/api/v1/assistant",json=payload,headers=headers).json()
        assert answer["evidence"]
        assert api.get("/api/v1/shifts/"+answer["run_ids"][0]).status_code==200
    assert len(api.get("/api/v1/shifts").json())>=6
    assert api.get("/api/v1/shifts/unknown").status_code==404


def test_contract_and_public_sample():
    assert ShiftReplay.model_json_schema(mode="serialization")==json.loads(Path("contracts/v1/shift.schema.json").read_text())
    demo = ShiftReplay.model_validate_json(Path("apps/web/public/demo/shift.json").read_bytes())
    assert demo.summary.kpis.delivered_units==72
    assert demo.summary.report.provisioned==[]
