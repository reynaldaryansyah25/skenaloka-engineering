"""Read-only inference. No simulator, pickle, or fitting in the prediction path."""
from functools import lru_cache
from math import fsum
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .picking_dataset import FEATURES, VERSION, eligible, features, scenario
from ..contracts.shift import PickingProof, ShiftRequest
from ..data.catalog import catalog
from ..data.intelligence import catalog_version
from ..simulation.engine import SimulationError

MODEL = Path("data/models/picking-v1.json")


class Metrics(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    validation_mae_s: float = Field(ge=0)
    test_mae_s: float = Field(ge=0)
    test_wape: float = Field(ge=0)
    test_p90_s: float = Field(ge=0)


class Segment(BaseModel):
    radius_s: float = Field(ge=0, allow_inf_nan=False)
    count: int = Field(gt=0)
    mae_s: float
    covered: int = Field(ge=0)
    pooled: bool


class Calibration(BaseModel):
    cutoff: str
    calibration: int
    tested: int
    segments: dict[str, Segment]
    groups: int
    hits: int
    regret_s: float


class Evaluation(BaseModel):
    interval: Calibration | None = None
    version: str
    dataset_sha256: str
    catalog_sha256: str
    selected: Literal["ridge"]
    counts: dict[str, int]
    excluded: dict[str, int]
    dates: dict[str, tuple[str, str]]
    scores: dict[str, Metrics]


class Artifact(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    evaluation: Evaluation
    parameters: dict
    feature_names: tuple[str, ...]
    intercept: float
    coefficients: list[float]
    center: list[float]
    scale: list[float]

    @model_validator(mode="after")
    def compatible(self):
        if (self.evaluation.version != VERSION or self.feature_names != FEATURES
                or self.evaluation.catalog_sha256 != catalog_version()
                or self.parameters != scenario("template").model_dump(exclude={"waves"})
                or any(len(a) != len(FEATURES) for a in (self.coefficients, self.center, self.scale))
                or min(self.scale) <= 0 or not {"ridge", "distance_stops"} <= self.evaluation.scores.keys()):
            raise ValueError("Versi model, fitur atau katalog tidak sesuai.")
        return self

    def estimate(self, x):
        return self.intercept + fsum(w*(v-m)/s for v,m,s,w in
                                     zip(x, self.center, self.scale, self.coefficients, strict=True))


class Prediction(BaseModel):
    range_s: tuple[float, float] | None = None
    number: str
    estimated_s: float = Field(gt=0)
    model: str
    dataset_sha256: str
    added_units: int
    inputs: dict[str, int]
    scenario: ShiftRequest


class Verification(BaseModel):
    prediction: Prediction
    run_id: str
    duration_s: float
    absolute_error_s: float


class ShiftEstimate(BaseModel):
    prediction: Prediction | None = None
    reason: str = ""


def preview(request: ShiftRequest) -> ShiftEstimate:
    """Compare only inputs affecting this single trip. Never modify the proposed scenario."""
    if request.pilot:
        return ShiftEstimate(reason="Estimasi belum tersedia untuk CSV pilot.")
    if len(request.waves) != 1 or request.picker_count != 1 or request.cart_capacity_units != 24:
        return ShiftEstimate(reason="Estimasi tersedia untuk satu wave 24 unit, satu picker dan troli 24 unit.")
    if request.outbound_enabled:
        return ShiftEstimate(reason="Model hanya mencakup perjalanan hingga staging.")
    number = request.waves[0]
    profile = scenario(number)
    # One picker, one release and no contention. The cutoff affects overtime, not makespan.
    fields = ("strategy", "dispatch", "walking_speed_source_units_per_s", "pick_time_s_per_unit",
              "unload_s", "lift_count", "lift_time_s", "break_after_s", "closed", "outbound", "slotting")
    if any(getattr(request, key) != getattr(profile, key) for key in fields):
        return ShiftEstimate(reason="Rute, akses atau waktu di luar profil estimasi. Simulasi tetap tersedia.")
    try:
        p = predict(number)
    except SimulationError as exc:
        return ShiftEstimate(reason=str(exc))
    if p.added_units and request.stock_policy != "provision":
        return ShiftEstimate(reason=f"Stok rak asal kurang {p.added_units} unit. Estimasi memerlukan stok asumsi di rak asal.")
    return ShiftEstimate(prediction=p.model_copy(update={"scenario":request}))


def comparison(prediction, run) -> Verification:
    if prediction.scenario != run.summary.scenario:
        raise SimulationError("Konfigurasi simulasi dan prediksi berbeda.")
    seconds = round(run.summary.kpis.makespan_s, 6)
    return Verification(prediction=prediction, run_id=run.summary.run_id, duration_s=seconds,
                        absolute_error_s=round(abs(seconds-prediction.estimated_s), 1))


def record_estimate(prediction, run) -> Verification:
    result = comparison(prediction, run)
    run.summary.report.picking_proof = PickingProof(
        number=prediction.number, model=prediction.model, dataset_sha256=prediction.dataset_sha256,
        estimated_s=prediction.estimated_s, absolute_error_s=result.absolute_error_s)
    return result


def verify(number: str, run_id: str | None = None):
    from ..simulation.shift import simulate
    prediction = predict(number)
    run = simulate(prediction.scenario, run_id=run_id)
    result = record_estimate(prediction, run)
    run.summary.report.variant = f"ML · Wave {number} · Ridge"
    return result, run


@lru_cache(maxsize=1)
def artifact() -> Artifact:
    try:
        return Artifact.model_validate_json(MODEL.read_bytes())
    except (ValueError, OSError) as exc:
        raise SimulationError("Model picking tidak tersedia atau berbeda versi. Bangun ulang dataset dan model.") from exc


def predict(number: str) -> Prediction:
    data = catalog()
    wave = eligible(data, number)
    x = features(data, wave)
    fitted = artifact()
    estimate = round(fitted.estimate(x), 1)
    if estimate <= 0:
        raise SimulationError("Estimasi di luar rentang durasi yang valid.")
    from .intervals import group
    interval = fitted.evaluation.interval
    segment = interval.segments.get(group(x[0])) if interval else None
    bounds = (max(0, round(estimate-segment.radius_s, 1)), round(estimate+segment.radius_s, 1)) if segment else None
    return Prediction(number=number, range_s=bounds, estimated_s=estimate, model=fitted.evaluation.selected,
                      dataset_sha256=fitted.evaluation.dataset_sha256, added_units=wave["shortage"],
                      inputs=dict(zip(FEATURES, x, strict=True)), scenario=scenario(number))
