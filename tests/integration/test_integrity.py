"""Regression cases for simultaneous operations and capacity accounting."""
import pytest

from skenaloka_warehouse.contracts.shift import ShiftRequest
from skenaloka_warehouse.simulation.shift import simulate


@pytest.mark.parametrize("interval,stagger,expected", [(220, 0, 220), (100, 0, 160), (110, 30, 110)])
def test_break_during_idle_gap(interval, stagger, expected):
    result = simulate(ShiftRequest(waves=["33871", "33168"], picker_count=2,
        release_interval_s=interval, break_after_s=100, break_duration_s=60, break_stagger_s=stagger))
    events = result.events
    trips = [e for e in events if e.event_type == "TRIP_ASSIGNED"]
    assert trips[1].sim_time_s == expected
    assert trips[1].payload.wave_number == "33168"
    assert result.summary.kpis.delivered_units == 48
    assert result.summary.report.flow.pick_finish_s == max(
        e.sim_time_s for e in events if e.event_type == "TRIP_DELIVERED")
    if not stagger:
        assert any(e.event_type == "BREAK_STARTED" and e.sim_time_s == 100 for e in events)


@pytest.mark.parametrize("mode,seconds", [("manual",24), ("agv",10), ("agv",14), ("agv",24), ("agv",32)])
def test_wait_reconciles_for_transfer_and_interruption(mode, seconds):
    req = ShiftRequest(waves=["33171","33172"], picker_count=3, cart_capacity_units=8, second_staging=True,
        stock_policy="alternate", strategy="two_opt", release_interval_s=0, outbound_enabled=True,
        transfer_mode=mode, agv_s=seconds, packing_stop_s=400, packing_resume_after_s=180)
    result = simulate(req)
    r = result.summary.report
    assert r.wait_s == pytest.approx(sum(w.wait_s for w in r.workers.values()))
    assert r.operations.queue_s == pytest.approx(r.wait_s + sum(s.wait for s in r.flow.stages))
    assert sum(o.shipped for o in r.flow.orders) + r.flow.waiting == result.summary.kpis.delivered_units
    assert all(0 <= c.utilization <= 1 for c in r.operations.capacity.values())


def test_adaptive_staging_preserves_trip_continuity_and_handoff_points():
    req=ShiftRequest(waves=["33171","33172"],picker_count=3,cart_capacity_units=4,second_staging=True,
        adaptive_staging=True, strategy="two_opt",stock_policy="alternate",outbound_enabled=True,
        release_interval_s=0, unload_s=40)
    run=simulate(req)
    report=run.summary.report
    last={key:w.home for key,w in report.workers.items()}
    changes=0
    for e in run.events:
        if e.event_type=="TRIP_ASSIGNED":
            assert e.payload.staging_node_id==last[e.entity_id]
        if e.event_type=="TRIP_DELIVERED":
            changes+=int(last[e.entity_id]!=e.payload.staging_node_id)
            last[e.entity_id]=e.payload.staging_node_id
    assert changes>0
    unload={s.trip:s for s in report.flow.stages if s.stage=="unload"}
    assert all(p.staging==unload[p.trip].staging for p in report.flow.picks)
    assert report.flow.shipped==36
    assert run.summary.kpis.delivered_units==48
