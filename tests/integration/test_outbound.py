from collections import defaultdict

import pytest

from skenaloka_warehouse.contracts.shift import ShiftRequest
from skenaloka_warehouse.simulation.shift import simulate


def execute(*waves, **overrides):
    return simulate(ShiftRequest(waves=list(waves),outbound_enabled=True,stock_policy="alternate",
                                 release_interval_s=0,**overrides)).summary


def test_order_to_shipment():
    result = execute("33785", picker_count=1)
    f = result.report.flow
    assert f.pick_finish_s == pytest.approx(190.4)
    assert f.shipped == 4 and f.waiting == 0
    assert [s.stage for s in f.stages if s.stage!="return_cart"] == [
        "unload","transfer","sort","qc","pack","stage","load","shipped"]
    assert f.stages[-1].end == pytest.approx(result.kpis.makespan_s)
    assert f.stages[-1].order=="92053"
    assert f.stages[-1].trip=="CT-92053"


def test_partial_and_multi_trip():
    single=execute("33871").report.flow
    assert single.shipped==0 and single.waiting==24
    assert not any(s.stage=="pack" for s in single.stages)
    r=execute("33171","33172",picker_count=3,cart_capacity_units=6,packers=2)
    f=r.report.flow
    assert f.shipped==36 and f.waiting==12
    assert r.kpis.delivered_units==f.shipped+f.waiting==48
    assert len({s.order for s in f.stages if s.stage=="shipped"})==5
    assert not next(o for o in f.orders if o.id=="89518").shipped
    busy=defaultdict(float)
    for s in f.stages:
        assert 0<=s.start<=s.end<=r.kpis.makespan_s
        if s.stage in {"transfer","return_cart","pack","qc","load"}:
            assert s.start >= busy[s.actor]
            busy[s.actor]=s.end
        if s.stage=="qc":
            assert sum(t.units for t in f.stages if t.order==s.order and t.stage=="sort" and t.end<=s.start)==s.units
    assert all(s.end<=r.kpis.makespan_s for s in f.stages)


def test_pilot_lots_and_configurable_times():
    rows=[dict(wave=w,reference="P1",location="M-07-13",size="10",quantity=3,on_hand=4) for w in ("X","Y")]
    r=execute("X","Y",pilot=rows,pack_s=68)
    f=r.report.flow
    assert (f.shipped,f.waiting,r.kpis.backlog_units)==(3,1,2)
    assert all(s.end-s.start==pytest.approx(68) for s in f.stages if s.stage=="pack")
    assert [(x.id,x.shipped) for x in f.orders]==[("LOT-X",3),("LOT-Y",0)]
