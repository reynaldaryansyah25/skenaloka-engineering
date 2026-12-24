import pytest
from skenaloka_warehouse.contracts.shift import ShiftRequest
from skenaloka_warehouse.simulation.shift import simulate
from skenaloka_warehouse.experiments.dashboard import catalog_metrics


def test_order_rates_and_resource_seconds():
    r = simulate(ShiftRequest(waves=["33171","33172"], release_interval_s=0,
                              stock_policy="alternate", picker_count=2, strategy="two_opt",
                              outbound_enabled=True, shift_duration_s=50)).summary
    ops = r.report.operations
    assert (ops.orders, ops.complete, ops.shipped_orders, ops.shipped_at_cutoff)==(6,5,5,0)
    assert ops.fulfillment == pytest.approx(5/6) and ops.fill_rate == 1
    assert ops.capacity["Packing"].busy_s == pytest.approx(5*18)
    assert ops.capacity["Dock 02"].busy_s == pytest.approx(5*12)
    assert ops.queue_s == pytest.approx(r.report.wait_s+sum(s.wait for s in r.report.flow.stages))
    assert sum(ops.productivity.values()) == pytest.approx(r.kpis.throughput_units_per_hour)
    assert all(0 <= item.utilization <= 1 for item in ops.capacity.values())


def test_picking_only_and_inspector():
    r = simulate(ShiftRequest(waves=["33871","33168","33169"], release_interval_s=0,
                              aisle_capacity=1)).summary
    ops = r.report.operations
    assert ops.constraint and ops.constraint == r.report.bottleneck
    assert ops.traffic_peak in r.report.corridors
    assert ops.fulfillment is None and ops.shipped_at_cutoff is None
    data = catalog_metrics()
    assert sum(n for _,n in data["quality"]["unmapped"]) == data["missingRows"]
