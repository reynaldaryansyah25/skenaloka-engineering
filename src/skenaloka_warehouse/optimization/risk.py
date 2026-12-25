"""Seeded sensitivity of a single shift to common speed and service-time changes."""
from math import ceil
from random import Random

from pydantic import BaseModel, Field

from ..contracts.shift import ShiftRequest
from ..simulation.shift import simulate
from .staffing import Study


class Stress(Study):
    seed: int = Field(default=33871, ge=0, le=2147483647)
    spread_pct: int = Field(default=10, ge=0, le=40)
    repeats: int = Field(default=12, ge=4, le=32)


class Risk(BaseModel):
    seed: int
    spread_pct: int
    repeats: int
    durations_s: list[float]
    median_s: float
    p90_s: float
    overtime: int
    incomplete: int
    worst: ShiftRequest


def evaluate(request: Stress) -> Risk:
    rng = Random(request.seed)
    width = request.spread_pct/100
    rows = []
    for _ in range(request.repeats):
        values = request.scenario.model_dump()
        for key, low, high in (("walking_speed_source_units_per_s", .1, 1000),
                               ("pick_time_s_per_unit", .1, 120), ("pack_s", 1, 900)):
            if key == "pack_s" and not values["outbound_enabled"]:
                continue
            base = values[key]
            values[key] = round(rng.uniform(max(low, base*(1-width)), min(high, base*(1+width))), 6)
        req = ShiftRequest.model_validate(values)
        s = simulate(req).summary
        op = s.report.operations
        incomplete = s.report.at_cutoff_backlog > 0 or (
            req.outbound_enabled and op.shipped_at_cutoff < op.orders)
        rows.append((s.kpis.makespan_s, incomplete, req))
    rows.sort(key=lambda r: r[0])
    n = len(rows)
    durations = [round(row[0], 3) for row in rows]
    return Risk(seed=request.seed, spread_pct=request.spread_pct, repeats=n, durations_s=durations,
                median_s=(durations[(n-1)//2]+durations[n//2])/2, p90_s=durations[ceil(.9*n)-1],
                overtime=sum(t > req.shift_duration_s for t, _, req in rows),
                incomplete=sum(int(v) for _, v, _ in rows), worst=rows[-1][2])
