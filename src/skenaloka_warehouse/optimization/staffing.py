"""Bounded, read-only staffing comparisons under identical workload and shift rules."""
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from ..contracts.engineering import RequestModel
from ..contracts.shift import ShiftRequest
from ..simulation.shift import simulate


class Study(RequestModel):
    scenario: ShiftRequest

    @model_validator(mode="after")
    def bounded(self):
        req = self.scenario
        if len(req.waves) > 8 or sum(row.quantity for row in req.pilot) > 240:
            raise ValueError("Gunakan maksimal 8 wave atau 240 unit pilot.")
        return self


class Staffing(Study):
    hourly_idr: int | None = Field(default=None, gt=0, le=10000000)
    objective: Literal["fastest", "economical"] = "fastest"
    max_pickers: int = Field(default=4, ge=2, le=8)


class Option(BaseModel):
    pickers: int
    used: int
    duration_s: float
    labor_s: float
    amount_idr: int | None
    per_order_idr: int | None
    pending: int
    late_units: int
    on_time: int | None
    shipped: int | None
    queue_s: float
    output_sha256: str


class Comparison(BaseModel):
    options: list[Option]
    recommended: int


def compare(request: Staffing) -> Comparison:
    req = request.scenario
    variants = set(range(2 if req.second_staging else 1, request.max_pickers+1))
    variants.add(req.picker_count)
    rows = []
    for count in sorted(variants):
        params = ShiftRequest.model_validate({**req.model_dump(), "picker_count":count})
        s = simulate(params).summary
        r = s.report
        # All assigned pickers reserved until the last cart arrives, including idle time.
        paid = r.flow.pick_finish_s * count
        amount = paid * request.hourly_idr / 3600 if request.hourly_idr else None
        shipped = r.operations.shipped_orders
        rows.append(Option(pickers=count, used=sum(w.trips > 0 for w in r.workers.values()),
            duration_s=round(s.kpis.makespan_s, 3), labor_s=round(paid, 3),
            amount_idr=round(amount) if amount is not None else None,
            per_order_idr=round(amount/shipped) if amount is not None and shipped else None,
            pending=s.kpis.backlog_units, late_units=r.at_cutoff_backlog,
            on_time=r.operations.shipped_at_cutoff, shipped=shipped, queue_s=round(r.operations.queue_s, 2),
            output_sha256=r.provenance.output_sha256))

    def rank(row):
        objectives = (row.duration_s, row.labor_s)
        return (row.pending, -(row.on_time or 0), -(row.shipped or 0), row.late_units,
                *(objectives if request.objective == "fastest" else reversed(objectives)), row.pickers)
    return Comparison(options=rows, recommended=min(rows, key=rank).pickers)
