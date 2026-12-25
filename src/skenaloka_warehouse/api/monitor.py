"""Local process diagnostics. Do not retain query strings, bodies or raw URLs."""
from collections import defaultdict, deque
import logging
from math import ceil
from threading import Lock
from time import perf_counter
from uuid import uuid4

from fastapi import FastAPI, Request

logger = logging.getLogger("uvicorn.error")


def install(app: FastAPI):
    samples = defaultdict(lambda: deque(maxlen=100))
    lock = Lock()

    @app.middleware("http")
    async def observe(request: Request, call_next):
        if not request.url.path.startswith("/api/"):
            return await call_next(request)
        token = uuid4().hex
        started = perf_counter()
        code = 500
        try:
            response = await call_next(request)
            code = response.status_code
            response.headers["X-Request-ID"] = token
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Content-Type-Options"] = "nosniff"
            return response
        finally:
            latency = (perf_counter()-started)*1000
            route = getattr(request.scope.get("route"), "path", "unmatched")
            label = request.method + " " + route if route != "unmatched" else route
            with lock:
                samples[label].append((latency, code))
            if request.method == "POST" or code >= 400:
                logger.info("request_id=%s route=%s status=%d elapsed_ms=%.1f", token, label, code, latency)

    @app.get("/api/v1/diagnostics")
    def diagnostics() -> dict:
        with lock:
            rows = {name:list(items) for name,items in samples.items() if items}
        return {"window_per_route":100, "routes":{
            name: {"count":len(items), "errors":sum(code >= 400 for _,code in items),
                   "p95_ms":round(sorted(t for t,_ in items)[ceil(.95*len(items))-1], 2)}
            for name, items in rows.items()}}
