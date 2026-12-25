"""Shift API and replay. Keeps v1 baseline clients and saved runs compatible."""
from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator

from ..analytics.operations import Operations
from .fulfillment import Fulfillment
from .engineering import RequestModel
from .events import Movement, PickCompleted, PickStarted, _Event
from .replay import Layout, StockRecord
from ..analytics.metrics.summary import BaselineKPIs

WaveId = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,30}$")]


class PilotLine(RequestModel):
    wave: WaveId
    location: str = Field(pattern=r"^[A-R]-[0-9]{2}-[0-9]{2}$")
    reference: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,40}$")
    size: str = Field(pattern=r"^[0-9]{1,4}(\.[0-9]{1,3})?$")
    quantity: int = Field(gt=0, le=500)
    on_hand: int = Field(ge=0, le=100000)


class ShiftRequest(RequestModel):
    waves: list[WaveId] = Field(min_length=1, max_length=100)
    picker_count: int = Field(default=3, ge=1, le=24)
    cart_capacity_units: int = Field(default=24, ge=1, le=200)
    strategy: Literal["source_order", "farthest_first", "nearest", "two_opt"] = "source_order"
    dispatch: Literal["batch", "balanced"] = "batch"
    stock_policy: Literal["strict", "provision", "backlog", "alternate", "replenish"] = "strict"
    walking_speed_source_units_per_s: float = Field(default=10, ge=0.1, le=1000)
    pick_time_s_per_unit: float = Field(default=2, ge=0.1, le=120)
    release_interval_s: int = Field(default=30, ge=0, le=3600)
    shift_duration_s: int = Field(default=28800, ge=1, le=86400)
    aisle_capacity: int = Field(default=2, ge=1, le=24)
    staging_capacity: int = Field(default=1, ge=1, le=24)
    unload_s: int = Field(default=8, ge=0, le=600)
    lift_count: int = Field(default=1, ge=0, le=12)
    lift_time_s: int = Field(default=15, ge=1, le=600)
    break_after_s: int = Field(default=0, ge=0, le=86400)
    break_stagger_s: int = Field(default=0, ge=0, le=7200)
    break_duration_s: int = Field(default=900, ge=1, le=7200)
    closed: list[str] = Field(default_factory=list, max_length=27)
    outbound: list[str] = Field(default_factory=list, max_length=27)
    priority: list[WaveId] = Field(default_factory=list, max_length=100)
    slotting: bool = False
    outbound_enabled: bool = False
    active_wave_limit: int = Field(default=0, ge=0, le=100)
    second_staging: bool = False
    adaptive_staging: bool = False
    stagger_s: int = Field(default=0, ge=0, le=3600)
    packing_stop_s: int = Field(default=0, ge=0, le=86400)
    packing_resume_after_s: int = Field(default=0, ge=0, le=86400)
    transfer_mode: Literal["manual", "agv"] = "manual"
    agv_s: float = Field(default=14, ge=1, le=600)
    transfer_s: float = Field(default=24, ge=1, le=600)
    sort_s_per_unit: float = Field(default=2, ge=0.1, le=120)
    qc_s_per_unit: float = Field(default=1.5, ge=0.1, le=120)
    pack_s: float = Field(default=18, ge=1, le=900)
    stage_s: float = Field(default=10, ge=1, le=600)
    load_s: float = Field(default=12, ge=1, le=600)
    packers: int = Field(default=1, ge=1, le=4)
    pilot: list[PilotLine] = Field(default_factory=list, max_length=500)

    @model_validator(mode="after")
    def check_waves(self):
        if len(set(self.waves)) != len(self.waves) or set(self.priority) - set(self.waves):
            raise ValueError("Nomor wave harus unik dan prioritas harus berasal dari daftar wave.")
        if self.adaptive_staging and not self.second_staging:
            raise ValueError("Pemilihan staging adaptif memerlukan dua staging.")
        if self.second_staging and self.picker_count < 2:
            raise ValueError("Dua staging memerlukan minimal dua picker.")
        if (self.transfer_mode == "agv" or self.packing_resume_after_s) and not self.outbound_enabled:
            raise ValueError("Aktifkan pengiriman untuk menguji AGV atau gangguan packing.")
        if self.slotting and self.stock_policy in ("alternate", "replenish"):
            raise ValueError("Uji relokasi rak dan pencarian stok alternatif secara terpisah.")
        if self.pilot and set(self.waves) != {row.wave for row in self.pilot}:
            raise ValueError("Daftar wave harus sama dengan impor pilot.")
        return self


Policy = Literal["storage", "release", "staging", "adaptive", "schedule", "disruption", "transfer"]


class ActivityData(BaseModel):
    wave_number: str
    staging_node_id: str = "CC-08"
    resource: str = ""
    quantity: int = 0
    duration_s: float = 0


class Activity(_Event):
    event_type: Literal["TRIP_ASSIGNED", "TRIP_DELIVERED", "WAIT_STARTED", "WAIT_ENDED",
                        "UNLOADING", "BREAK_STARTED", "BREAK_ENDED", "LIFT_STARTED"]
    payload: ActivityData


ShiftEvent = Annotated[Activity | Movement | PickStarted | PickCompleted, Field(discriminator="event_type")]


class WaveReport(BaseModel):
    number: str
    release_s: float
    scheduled_s: float = 0
    units: int
    delivered: int = 0
    backlog: int = 0
    completed_s: float | None = None


class ResourceStats(BaseModel):
    visits: int = 0
    wait_s: float = 0
    distance: float = 0


class WorkerStats(BaseModel):
    home: str = "CC-08"
    available_s: float = 0
    trips: int = 0
    units: int = 0
    busy_s: float = 0
    wait_s: float = 0
    utilization: float = 0


class Allocation(BaseModel):
    wave: str
    original: str
    location: str | None
    reference: str
    size: str
    units: int
    reason: Literal["stock", "access", "replenishment"]


class PickingProof(BaseModel):
    number: str
    model: str
    dataset_sha256: str
    estimated_s: float = Field(gt=0)
    absolute_error_s: float = Field(ge=0)


class Provenance(BaseModel):
    engine: str
    catalog_sha256: str
    input_sha256: str
    output_sha256: str


class Report(BaseModel):
    provenance: Provenance | None = Field(default=None, exclude_if=lambda value: value is None)
    picking_proof: PickingProof | None = Field(default=None, exclude_if=lambda value: value is None)
    operations: Operations | None = None
    variant: str = ""
    parent_id: str | None = None
    flow: Fulfillment | None = None
    allocations: list[Allocation] = []
    corridors: dict[str, list[tuple[int, int]]]
    waves: list[WaveReport]
    resources: dict[str, ResourceStats]
    workers: dict[str, WorkerStats]
    heat: dict[str, int]
    provisioned: list[StockRecord]
    swaps: dict[str, str]
    blocked_units: int
    at_cutoff_backlog: int
    overtime_s: float
    wait_s: float
    bottleneck: str | None
    dataset: str


class ShiftSummary(BaseModel):
    run_id: str
    wave_number: str
    scenario: ShiftRequest
    kpis: BaselineKPIs
    event_count: int
    initial_stock: list[StockRecord]
    final_stock: list[StockRecord]
    report: Report


class ShiftReplay(BaseModel):
    schema_version: Literal["1.0"] = "1.0"
    summary: ShiftSummary
    layout: Layout
    events: list[ShiftEvent]


class Trial(BaseModel):
    variant: str = ""
    shipped: int | None = None
    shipped_orders: int | None = None
    system_wait_s: float = 0
    run_id: str
    strategy: str
    pickers: int
    dispatch: str
    slotting: bool
    delivered: int
    duration_s: float
    distance: float
    wait_s: float
    backlog: int


class Recommendation(BaseModel):
    trials: list[Trial]
    recommended_id: str
    explanation: str
