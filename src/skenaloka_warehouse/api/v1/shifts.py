import csv
from typing import Literal

from fastapi import APIRouter, Body, HTTPException, Query

from ...application.shifts import Shifts
from ...application import pilot
from ...application.preflight import ShiftPreview, preflight
from ...agent.diagnosis import Diagnosis, diagnose
from ...agent.order_study import OrderStudy, StudyRequest, run_study
from ...optimization.risk import Risk, Stress, evaluate
from ...optimization.staffing import Staffing, Comparison, compare
from ...optimization.sensitivity import sensitivity, Sensitivity
from ...contracts.shift import PilotLine, Policy, Recommendation, ShiftReplay, ShiftRequest, Trial
from ...data.catalog import catalog
from ...data.intelligence import OrderLinks, order_links
from ...data.shift import parse_export, resolve
from ...navigation.facility import Facility
from ...ml.picking import Evaluation, Prediction, Verification, artifact, predict, verify


def order_listing(data, wave):
    return [dict(order_id=order, units=data["order_totals"][order][wave],
                 total=sum(data["order_totals"][order].values()), waves=data["order_totals"][order],
                 verified=order not in data["invalid_orders"])
            for order in dict.fromkeys(t[0] for t in data["order_lines"].get(wave, []))]


def shift_router(service: Shifts):
    router = APIRouter(prefix="/api/v1")

    @router.post("/agent/order-study")
    def order_study(request: StudyRequest) -> OrderStudy:
        return run_study(service, request)

    @router.post("/studies/risk")
    def risk(request: Stress) -> Risk:
        return evaluate(request)

    @router.post("/studies/staffing")
    def workforce(request: Staffing) -> Comparison:
        return compare(request)

    @router.post("/shifts/preview")
    def preview_shift(request: ShiftRequest) -> ShiftPreview:
        return preflight(request)

    @router.get("/ml/picking")
    def picking_evaluation() -> Evaluation:
        return artifact().evaluation

    @router.get("/ml/picking/{number}")
    def picking_prediction(number: str) -> Prediction:
        return predict(number)

    @router.post("/ml/picking/{number}/verify", status_code=201)
    def verify_prediction(number: str) -> Verification:
        result, replay = verify(number)
        service.save([replay])
        return result

    @router.get("/catalog")
    def listing(q: str = Query("", max_length=40), status: Literal["all", "ready", "scenario", "blocked"] = "ready",
                offset: int = Query(0, ge=0), limit: int = Query(12, ge=1, le=100)):
        data = catalog()
        floor = Facility(data)
        needle = q.strip().lower()
        related = data["order_totals"].get(needle.removeprefix("#"), {})
        matches = [wave for wave in data["waves"].values()
                   if (status == "all" or status == wave["status"]) and
                   (wave["number"] in related or needle in wave["number"] or needle in wave["date"] or needle.upper() in wave["blocks"])]
        return dict(audit=data["audit"], sections=sorted(floor.sections), reachable=len(floor.available),
                    total=len(matches), items=[{k: v for k, v in w.items() if k != "tasks"}
                                               for w in matches[offset:offset+limit]])

    @router.get("/catalog/{number}")
    def detail(number: str):
        data = catalog()
        wave = data["waves"].get(number)
        if not wave:
            raise HTTPException(404, "Wave tidak ditemukan.")
        return dict(wave, orders=order_listing(data, number), tasks=[dict(location=loc, reference=ref, size=size, quantity=qty,
                                      on_hand=data["stock"].get((loc, ref, size), 0))
                                 for loc, ref, size, qty in wave["tasks"]])

    @router.get("/orders/{order_id}")
    def inspect_order(order_id: str) -> OrderLinks:
        try:
            return order_links(order_id)
        except KeyError as exc:
            raise HTTPException(404, "Pesanan tidak ditemukan.") from exc

    @router.get("/inventory")
    def inventory(q: str = Query(min_length=2, max_length=40), limit: int = Query(18, ge=1, le=100)):
        data = catalog()
        needle = q.strip().upper()
        if len(needle) < 2:
            raise HTTPException(422, "Masukkan minimal dua karakter.")
        results = []
        for (loc, ref, size), qty in data["stock"].items():
            if needle in loc or needle in ref:
                results.append(dict(location=loc, reference=ref, size=size, quantity=qty, abc=data["products"][ref]))
                if len(results) == limit:
                    break
        return results

    @router.post("/pilot/reconcile")
    def compare_wms(request: pilot.Input) -> pilot.Report:
        try:
            return pilot.reconcile(request)
        except (ValueError, csv.Error, OverflowError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    @router.post("/pilot/validate")
    def validate_csv(content: str = Body(embed=True, max_length=100000)) -> list[PilotLine]:
        try:
            rows = parse_export(content)
            req = ShiftRequest(waves=list(dict.fromkeys(row.wave for row in rows)), pilot=rows)
            resolve(req, catalog())
            return rows
        except (ValueError, csv.Error) as error:
            raise HTTPException(422, str(error)[:240]) from error

    @router.get("/shifts")
    def history() -> list[Trial]:
        return service.history()

    @router.get("/shifts/{run_id}")
    def reopen(run_id: str) -> ShiftReplay:
        return service.get(run_id)

    @router.get("/shifts/{run_id}/orders/{order_id}")
    def diagnose_order(run_id: str, order_id: str) -> Diagnosis:
        return diagnose(service.get(run_id), order_id)

    @router.post("/shifts", status_code=201)
    def create(request: ShiftRequest) -> ShiftReplay:
        return service.run(request)

    @router.post("/shifts/sensitivity")
    def analyze_transfer(request: ShiftRequest) -> Sensitivity:
        return sensitivity(request)

    @router.post("/shifts/optimize")
    def optimize(request: ShiftRequest) -> Recommendation:
        return service.experiment(request)

    @router.post("/shifts/compare/{policy}")
    def compare_policy(policy: Policy, request: ShiftRequest) -> Recommendation:
        return service.compare_policy(request, policy)

    return router
