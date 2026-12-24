import pytest

from skenaloka_warehouse.contracts.shift import ShiftRequest
from skenaloka_warehouse.data.catalog import catalog
from skenaloka_warehouse.simulation.shift import simulate


def test_reserve_exact_sku_across_two_waves():
    opts = dict(waves=["33171","33172"],strategy="two_opt",picker_count=2,release_interval_s=0)
    before = simulate(ShiftRequest(**opts,stock_policy="backlog")).summary
    after = simulate(ShiftRequest(**opts,stock_policy="alternate")).summary
    assert before.kpis.delivered_units==37 and after.kpis.delivered_units==48
    assert not after.report.provisioned
    assert sum(a.units for a in after.report.allocations)==11
    assert any(a.location[0] in "ABCDEFG" for a in after.report.allocations)
    for row in after.initial_stock:
        assert row.quantity==catalog()["stock"].get((row.location_id,row.reference,row.size),0)
    assert all(row.quantity>=0 for row in after.final_stock)
    assert sum(row.quantity for row in after.initial_stock)-sum(row.quantity for row in after.final_stock)==48


def test_pilot_shared_bins_and_closed_access():
    entries = [dict(wave=w,location=l,reference="SKU",size=s,quantity=1,on_hand=q) for w,l,s,q in
               [("A","M-07-13","10",0),("B","M-07-13","10",0),
                ("A","A-14-11","10",2),("B","B-13-11","9",9)]]
    req=ShiftRequest(waves=["A","B"],stock_policy="alternate",pilot=entries,closed=["R-13"])
    result=simulate(req).summary
    assert result.kpis.delivered_units==3 and result.kpis.backlog_units==1
    assert result.report.allocations[-1].location is None
    with pytest.raises(ValueError):
        ShiftRequest(waves=["33171"],stock_policy="alternate",slotting=True)
