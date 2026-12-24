"""Capacity measured by resource occupancy, not path length or visit frequency."""
from pydantic import BaseModel, Field


class Capacity(BaseModel):
    servers: int
    busy_s: float = 0
    wait_s: float = 0
    unavailable_s: float = 0
    utilization: float = Field(default=0, ge=0, le=1)


class Operations(BaseModel):
    fill_rate: float
    orders: int
    complete: int
    shipped_orders: int | None
    shipped_at_cutoff: int | None
    fulfillment: float | None
    shipping_per_hour: float | None
    productivity: dict[str, float]
    capacity: dict[str, Capacity]
    constraint: str | None
    queue_s: float
    traffic_peak: str | None


def analyze(req, kpis, report, resources, occupancy):
    flow = report.flow
    duration = kpis.makespan_s
    rows = {name: Capacity(servers=resource.capacity, busy_s=occupancy[name],
                           wait_s=report.resources[name].wait_s if name in report.resources else 0)
            for name, resource in sorted(resources.items()) if name in report.resources}
    outbound = req.outbound_enabled
    if outbound:
        rows.update({"Transfer": Capacity(servers=1), "Pemeriksaan": Capacity(servers=1),
                     "Packing": Capacity(servers=req.packers), "Dock 02": Capacity(servers=1)})
        outage = min(req.packing_resume_after_s, max(0, duration - req.packing_stop_s))
        rows["Packing"].unavailable_s = outage * req.packers
        pool = {"fetch": "Transfer", "transfer": "Transfer", "sort": "Transfer", "return_cart": "Transfer",
                "qc": "Pemeriksaan", "pack": "Packing", "load": "Dock 02"}
        for s in flow.stages:
            if s.stage in pool:
                row = rows[pool[s.stage]]
                row.busy_s += s.end - s.start
                row.wait_s += s.wait
            elif s.stage == "stage":
                rows["Dock 02"].wait_s += s.wait
    for row in rows.values():
        available = duration * row.servers - row.unavailable_s
        if row.busy_s > available + 1e-6:
            raise RuntimeError("Pemakaian sumber daya melebihi kapasitas.")
        row.utilization = min(1, row.busy_s / available) if available > 0 else 0
    shipped = sum(o.shipped > 0 for o in flow.orders)
    total = len(flow.orders)
    queue = sum(r.wait_s for r in rows.values())
    lanes = [name for name in report.resources if name in report.corridors]
    return Operations(
        fill_rate=kpis.delivered_units / kpis.ordered_units,
        orders=total, complete=sum(o.verified and o.delivered == o.required for o in flow.orders),
        shipped_orders=shipped if outbound else None,
        shipped_at_cutoff=sum(s.stage == "shipped" and s.end <= req.shift_duration_s
                              for s in flow.stages) if outbound else None,
        fulfillment=shipped / total if outbound else None,
        shipping_per_hour=flow.shipped * 3600 / duration if outbound else None,
        productivity={name: w.units * 3600 / duration for name, w in report.workers.items()},
        capacity=rows, queue_s=queue,
        constraint=max(rows, key=lambda name: rows[name].wait_s) if queue > 1e-6 else None,
        traffic_peak=max(lanes, key=lambda name: report.resources[name].visits, default=None))
