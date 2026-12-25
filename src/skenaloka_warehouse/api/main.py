"""FastAPI application factory for Full Engineering Mode."""

import os
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from ..agent.tools import Assistant, LLMConfig
from ..application.engineering import Engineering
from ..experiments.replay import ComparisonError
from ..infrastructure.persistence.runs import RunNotFound
from ..navigation.graph import NavigationError
from ..simulation.engine import SimulationError
from .monitor import install
from .v1.simulations import create_router
from .v1.shifts import shift_router


def create_app(
    *, source: Path | None = None, database: Path | None = None,
    forecast_path: Path | None = None, llm_config: LLMConfig | None = None,
) -> FastAPI:
    source = source or Path(os.getenv("SKENALOKA_SAMPLE", "data/sample/wave_33871"))
    database = database or Path(os.getenv("SKENALOKA_DB", "artifacts/engineering/runs.sqlite3"))
    forecast_path = forecast_path or Path(os.getenv("SKENALOKA_FORECAST_DATA", "data/sample/daily_order_observations.csv"))
    calendar_verified = os.getenv("SKENALOKA_CALENDAR_VERIFIED") == "1"
    gemini = os.getenv("GEMINI_API_KEY", "").strip()
    if llm_config is None and gemini:
        llm_config = LLMConfig("https://generativelanguage.googleapis.com/v1beta/openai",
                               os.getenv("GEMINI_MODEL") or "gemini-flash-lite-latest", gemini)
    api_key = os.getenv("SKENALOKA_LLM_API_KEY")
    model = os.getenv("SKENALOKA_LLM_MODEL")
    if llm_config is None and api_key and model:
        llm_config = LLMConfig(os.getenv("SKENALOKA_LLM_BASE_URL", "https://api.openai.com/v1"), model, api_key)

    app = FastAPI(title="Skenaloka Engineering API", version="2.0.0")
    @app.middleware("http")
    async def api_guard(request: Request, call_next):
        if request.url.path.startswith("/api/"):
            if request.headers.get("sec-fetch-site") == "cross-site":
                return JSONResponse({"detail": "Permintaan lintas situs ditolak."}, status_code=403)
            if request.method == "POST":
                media = request.headers.get("content-type", "").split(";")[0].strip().lower()
                if media != "application/json":
                    return JSONResponse({"detail": "Gunakan application/json."}, status_code=415)
                size = request.headers.get("content-length")
                if size and (len(size)>10 or not size.isascii() or not size.isdecimal() or int(size)>524288):
                    return JSONResponse({"detail": "Batas masukan 512 KiB."}, status_code=413)
                if not size:
                    # Starlette caches request.body() for downstream validation.
                    if len(await request.body()) > 524288:
                        return JSONResponse({"detail":"Batas masukan 512 KiB."}, status_code=413)
        return await call_next(request)

    install(app)

    engineering = Engineering(source, database)
    app.include_router(shift_router(engineering.shifts))

    @app.get("/api/v1/health")
    def health():
        from ..data.catalog import catalog
        engineering.store.recent(1)
        return {"status": "ok", "version": app.version, "catalog_waves": catalog()["audit"]["waves"]}
    app.include_router(create_router(engineering, Assistant(engineering, llm_config), forecast_path, calendar_verified))

    @app.exception_handler(RunNotFound)
    def missing_run(_: Request, error: RunNotFound) -> JSONResponse:
        return JSONResponse(status_code=404, content={"detail": str(error)})

    @app.exception_handler(SimulationError)
    @app.exception_handler(NavigationError)
    @app.exception_handler(ComparisonError)
    def failed_run(_: Request, error: ValueError) -> JSONResponse:
        return JSONResponse(status_code=409, content={"detail": str(error)})

    return app
