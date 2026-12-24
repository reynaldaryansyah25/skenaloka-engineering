from collections import Counter
from skenaloka_warehouse.contracts.shift import ShiftRequest
from skenaloka_warehouse.simulation.shift import simulate


def test_trace_shared_trips_and_scans():
    session = simulate(ShiftRequest(waves=["33171","33172"], picker_count=2, cart_capacity_units=4,
                                    stock_policy="alternate")).summary
    flow = session.report.flow
    assert sum(line.units for line in flow.picks)==48
    assert all(p.start<p.scan<p.end<=p.handoff for p in flow.picks)
    assert len({p.trip for p in flow.picks})==12
    assert all(sum(x.units for x in flow.picks if x.trip==s.trip)==s.units for s in flow.stages)
    assert {o.id:o.delivered for o in flow.orders}=={"89513":15,"89514":18,"89515":1,"89516":1,"89517":1,"89518":12}
    assert next(o.required for o in flow.orders if o.id=="89518")==132


def test_wave_does_not_imply_order_completion():
    flow = simulate(ShiftRequest(waves=["33871"])).summary.report.flow
    assert [(o.id,o.planned,o.delivered,o.required) for o in flow.orders]==[("92489",24,24,84)]
    assert {p.location for p in flow.picks}=={"M-07-13","M-06-13","M-06-12","M-06-11"}
