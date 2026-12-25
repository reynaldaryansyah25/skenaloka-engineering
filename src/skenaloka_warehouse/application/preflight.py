"""Plan an engineering shift without starting SimPy or writing any run."""
from pydantic import BaseModel

from ..contracts.shift import ShiftRequest
from ..data.catalog import catalog
from ..data.shift import schedule
from ..ml.picking import ShiftEstimate, artifact, preview
from ..navigation.facility import Facility
from ..navigation.graph import NavigationError
from ..simulation.engine import SimulationError


class PlanSummary(BaseModel):
    requested: int
    reserved: int
    trips: int
    added: int
    blocked_access: int
    short_stock: int


class ShiftPreview(ShiftEstimate):
    plan: PlanSummary | None = None
    plan_error: str | None = None
    test_mae_s: float | None = None


def preflight(request: ShiftRequest) -> ShiftPreview:
    source = catalog()
    try:
        floor = Facility(source, request.closed, request.outbound)
        _, extra, _, waves, jobs, blocked, _ = schedule(request, source, floor)
    except (SimulationError, NavigationError) as exc:
        # Keep configuration errors separate from unavailable model coverage.
        return ShiftPreview(plan_error=str(exc), reason="Periksa skenario sebelum memperkirakan durasi.")
    requested = sum(w.units for w in waves.values())
    missing = sum(w.backlog for w in waves.values())
    plan = PlanSummary(requested=requested, reserved=requested-missing, trips=len(jobs),
                       added=sum(extra.values()), blocked_access=blocked, short_stock=missing-blocked)
    estimate = preview(request)
    if not estimate.prediction:
        return ShiftPreview(plan=plan, reason=estimate.reason)
    if missing or len(jobs) != 1:
        return ShiftPreview(plan=plan, reason="Estimasi memerlukan satu perjalanan dengan alokasi lengkap.")
    model = artifact().evaluation
    return ShiftPreview(plan=plan, prediction=estimate.prediction,
                        test_mae_s=model.scores[model.selected].test_mae_s)
