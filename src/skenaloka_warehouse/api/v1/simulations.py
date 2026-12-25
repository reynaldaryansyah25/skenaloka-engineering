"""Engineering API routes consumed by Scenario Lab."""

from pathlib import Path

from fastapi import APIRouter, Header, HTTPException, Query

from ...infrastructure.persistence.library import (
    BulkAction, BulkConfirmation, Edit, Kind, LibraryChanged, LibrarySelection,
    apply_bulk, listing, preview_bulk, update,
)
from ...agent.approvals import Approval, Approvals, WRITES
from ...agent.tools import Assistant, AssistantUnavailable
from ...application.engineering import Engineering
from ...contracts.engineering import AssistantAnswer, AssistantRequest, EngineeringStatus, RunRequest
from ...contracts.replay import ReplayBundle, RunComparison, RunSummary
from ...ml.forecast import ForecastReport, evaluate_forecast


def create_router(engineering: Engineering, assistant: Assistant, forecast_path: Path, calendar_verified: bool) -> APIRouter:
    router = APIRouter(prefix="/api/v1")

    @router.get("/library/{kind}")
    def library(kind: Kind, archived: bool = False, offset: int = Query(0, ge=0), q: str = Query("", max_length=80)):
        return listing(engineering.store.path, kind, archived, offset, q.strip())

    @router.post("/library/{kind}")
    def edit_library(kind: Kind, edit: Edit):
        return {"changed": update(engineering.store.path, kind, edit)}

    @router.get("/library/bulk/{action}")
    def preview_library_change(action: BulkAction) -> LibrarySelection:
        return preview_bulk(engineering.store.path, action)

    @router.post("/library/bulk/{action}", responses={409: {"description": "Selection changed"}})
    def change_library(action: BulkAction, confirmation: BulkConfirmation) -> LibrarySelection:
        try:
            return apply_bulk(engineering.store.path, action, confirmation)
        except LibraryChanged as error:
            raise HTTPException(status_code=409, detail=(
                "Konfirmasi tidak sesuai dengan isi riwayat saat ini. Periksa kembali jumlah simulasi."
            )) from error

    @router.get("/status")
    def status() -> EngineeringStatus:
        snapshot = engineering.snapshot
        return EngineeringStatus(
            wave_number=snapshot.wave.number, ordered_units=snapshot.wave.ordered_units, active_zone="Blok M kanan",
            assistant_provider=assistant.config.provider if assistant.config else "Lokal",
            assistant_mode="llm" if assistant.config else "local", forecast_calendar_verified=calendar_verified,
        )

    @router.get("/runs")
    def recent_runs(limit: int = Query(default=30, ge=1, le=100)) -> list[RunSummary]:
        return engineering.store.recent(limit)

    @router.post("/runs", status_code=201, responses={409: {"description": "Simulation cannot complete"}})
    def create_run(request: RunRequest) -> ReplayBundle:
        return engineering.run(request)

    @router.get("/runs/{run_id}", responses={404: {"description": "Run does not exist"}})
    def replay(run_id: str) -> ReplayBundle:
        return engineering.store.get(run_id)

    @router.get("/compare", responses={404: {"description": "Run does not exist"}, 409: {"description": "Starting conditions differ"}})
    def compare(baseline_id: str, alternative_id: str) -> RunComparison:
        return engineering.compare(baseline_id, alternative_id)

    @router.get("/forecast")
    def forecast() -> ForecastReport:
        try:
            return evaluate_forecast(forecast_path, calendar_verified=calendar_verified)
        except (OSError, ValueError, KeyError) as error:
            raise HTTPException(status_code=422, detail="Dataset forecast belum sesuai format.") from error

    approvals = Approvals()

    @router.post("/assistant/prepare")
    def prepare(request: AssistantRequest) -> Approval:
        if request.action not in WRITES:
            raise HTTPException(status_code=422, detail="Analisis baca-saja tidak memerlukan konfirmasi.")
        if hasattr(request, "run_id"):
            engineering.shifts.get(request.run_id)
        return approvals.issue(request)

    @router.post("/assistant", responses={503: {"description": "Model unavailable"}})
    def ask(request: AssistantRequest, x_confirmation: str = Header(default="", max_length=80)) -> AssistantAnswer:
        if request.action in WRITES and not approvals.consume(x_confirmation, request):
            raise HTTPException(status_code=409, detail="Konfirmasi ulang tindakan. Persetujuan hanya berlaku satu kali selama dua menit.")
        try:
            return assistant.answer(request)
        except AssistantUnavailable as error:
            raise HTTPException(status_code=503, detail=str(error)) from error

    return router
