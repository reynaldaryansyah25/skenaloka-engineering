import pytest
from fastapi.testclient import TestClient

from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.contracts.shift import ShiftRequest
from skenaloka_warehouse.simulation.shift import simulate


def test_dynamic_partial_wave_staging_and_shifts():
    req = ShiftRequest(waves=["33171","33172"], picker_count=2, stock_policy="backlog", release_interval_s=0,
                       active_wave_limit=1, second_staging=True, stagger_s=10, cart_capacity_units=6,
                       outbound_enabled=True, transfer_mode="agv")
    run = simulate(req)
    r = run.summary.report
    first = max(e.sim_time_s for e in run.events if e.event_type=="TRIP_DELIVERED" and e.payload.wave_number=="33171")
    assert r.waves[1].release_s == first > r.waves[1].scheduled_s
    assert any(s.stage=="fetch" and s.actor=="AGV-01" for s in r.flow.stages)
    assert run.summary.kpis.delivered_units == 37 == r.flow.shipped+r.flow.waiting
    for name, worker in r.workers.items():
        rows = [e for e in run.events if e.entity_id==name]
        assert rows[0].sim_time_s >= worker.available_s
        assert rows[-1].payload.staging_node_id == worker.home
        assert next(e for e in reversed(rows) if e.event_type=="MOVE_COMPLETED").payload.to_node_id == worker.home


def test_maintenance_and_agv_times():
    req = ShiftRequest(waves=["33785"],outbound_enabled=True,packing_stop_s=234,packing_resume_after_s=60)
    s = simulate(req).summary
    ops = s.report.operations
    assert ops.capacity["Packing"].unavailable_s == 60
    assert next(x for x in s.report.flow.stages if x.stage=="pack").start == 294
    assert s.report.flow.shipped == 4 and ops.constraint == "Packing"
    original = req.model_copy(update=dict(packing_resume_after_s=0))
    faster = simulate(original.model_copy(update=dict(transfer_mode="agv"))).summary
    assert faster.kpis.makespan_s == pytest.approx(simulate(original).summary.kpis.makespan_s-10)


@pytest.mark.parametrize("family", ["storage","release","staging","schedule","disruption","transfer"])
def test_policy_pairs_reopen(tmp_path,family):
    api = TestClient(create_app(database=tmp_path/"runs.db"))
    req = dict(waves=["33871","33168","33169"],release_interval_s=0,outbound_enabled=True)
    res = api.post("/api/v1/shifts/compare/"+family,json=req)
    assert res.status_code == 200, res.text
    result = res.json()
    a,b = result["trials"]
    assert a["variant"] != b["variant"] and a["delivered"]==b["delivered"]==72
    assert result["recommended_id"] in {a["run_id"], b["run_id"]}
    for row in (a,b):
        r = api.get("/api/v1/shifts/"+row["run_id"]).json()["summary"]
        assert r["report"]["variant"] == row["variant"] and r["scenario"]["waves"] == req["waves"]
