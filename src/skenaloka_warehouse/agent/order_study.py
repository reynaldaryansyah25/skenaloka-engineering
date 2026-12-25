"""A bounded local agent. Inspect an order, test capacity and change supply only on evidence."""
from pydantic import BaseModel, Field

from .diagnosis import Diagnosis, Gap, diagnose
from ..contracts.engineering import RequestModel
from ..contracts.shift import ShiftReplay, ShiftRequest
from ..navigation.graph import NavigationError
from ..simulation.engine import SimulationError
from ..simulation.shift import simulate


class StudyRequest(RequestModel):
    run_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    order_id: str = Field(pattern=r"^[0-9]{1,30}$")
    execute: bool = Field(default=False, strict=True)
    allow_replenishment: bool = Field(default=False, strict=True)


class Outcome(BaseModel):
    run_id: str
    group: str
    waves: int
    policy: str
    picker_count: int
    transfer: str | None
    ordered: int
    delivered: int
    shipped_s: float | None
    orders: int
    shipped_orders: int | None
    on_time: int | None
    duration_s: float
    queue_s: float
    added: int
    gaps: list[Gap]


class OrderStudy(BaseModel):
    diagnosis: Diagnosis
    plan: list[str]
    trials: list[Outcome] = []
    skipped: list[str] = []
    recommended_id: str | None = None
    verdict: str = ""


def reference():
    return ShiftRequest(waves=["33171","33172"], strategy="two_opt", release_interval_s=0,
                        cart_capacity_units=8, stock_policy="alternate", outbound_enabled=True,
                        second_staging=True, packing_stop_s=400, transfer_mode="agv")


def outcome(run, group, diagnosis):
    s = run.summary
    scenario, ops = s.scenario, s.report.operations
    return Outcome(run_id=s.run_id, group=group, waves=len(scenario.waves), policy=scenario.stock_policy,
                   picker_count=scenario.picker_count, transfer=scenario.transfer_mode if scenario.outbound_enabled else None,
                   ordered=s.kpis.ordered_units, delivered=diagnosis.delivered, shipped_s=diagnosis.shipped_s,
                   orders=ops.orders, shipped_orders=ops.shipped_orders, on_time=ops.shipped_at_cutoff,
                   duration_s=round(s.kpis.makespan_s, 2), queue_s=round(ops.queue_s, 2),
                   added=sum(r.quantity for r in s.report.provisioned), gaps=diagnosis.gaps)


def capacity(req):
    modes = [req.transfer_mode]
    if req.outbound_enabled:
        modes.append("manual" if req.transfer_mode == "agv" else "agv")
    for mode in modes:
        for count in range(req.picker_count, min(24,req.picker_count+1)+1):
            yield dict(picker_count=count, transfer_mode=mode)


def choose(study, runs):
    """Keep service to existing orders. Only use speed to break ties within a workload."""
    base = runs[0].summary
    def served(run):
        flow = run.summary.report.flow
        return ({o.id for o in flow.orders if o.shipped},
                {s.order for s in flow.stages if s.stage == "shipped" and s.end <= base.scenario.shift_duration_s})

    shipped, on_time = served(runs[0])
    def rank(pair):
        row, run = pair
        sent, timely = served(run)
        regression = not (shipped <= sent and on_time <= timely)
        target = study.diagnosis.order.order_id
        return (regression, target not in timely, target not in sent, -row.delivered,
                row.added, row.waves, -(row.on_time or 0), -(row.shipped_orders or 0),
                run.summary.kpis.backlog_units, row.duration_s, row.picker_count)

    best, _ = min(zip(study.trials, runs, strict=True), key=rank)
    study.recommended_id = best.run_id
    goal = study.diagnosis.order.required
    if best.shipped_s is not None:
        timing = "tepat waktu" if best.shipped_s <= base.scenario.shift_duration_s else "setelah batas shift"
        status = f"Pesanan terkirim {timing} pada detik {best.shipped_s:.1f}."
    else:
        status = f"{best.delivered}/{goal} unit diserahkan. " + (
            "Pengiriman masih tertahan." if base.scenario.outbound_enabled else "Pengiriman tidak diuji.")
    assumption = f" Perlu stok asumsi {best.added} unit untuk shift ini." if best.added else ""
    transfer = f" · {best.transfer.upper()}" if best.transfer else ""
    study.verdict = f"{best.group} · {best.picker_count} picker{transfer}. {status}{assumption}"


def investigate_order(original: ShiftReplay, request: StudyRequest, *, demo=False):
    d = diagnose(original, request.order_id)
    req = original.summary.scenario
    plan = ["Bandingkan kapasitas picker" + (" dan metode transfer." if req.outbound_enabled else ".")]
    if d.missing_waves:
        plan.append("Tambahkan wave terkait dan periksa kembali alokasi SKU.")
    needs_supply = bool(d.gaps or d.missing_waves or original.summary.report.provisioned)
    try_alternate = not req.slotting and req.stock_policy != "alternate" and needs_supply
    if try_alternate:
        plan.append("Cari stok pada rak alternatif yang dapat diakses.")
    if not req.lift_count:
        plan.append("Uji alat angkat bila akses menghambat pengambilan.")
    if needs_supply and not req.slotting and request.allow_replenishment:
        plan.append("Uji tambahan sebelum shift jika masih ada kekurangan stok.")
    study = OrderStudy(diagnosis=d, plan=plan)
    if not d.order.verified:
        study.plan = []
        study.verdict = "Perbaiki data wave tertahan sebelum menjalankan eksperimen."
        return study, []
    if not request.execute:
        return study, []

    runs = []
    def group(label, params):
        # The first run in each group determines whether another intervention is justified.
        first = None
        for variation in capacity(req):
            if len(runs) >= 12:
                break
            try:
                scenario = ShiftRequest.model_validate({**req.model_dump(), **params, **variation})
                if scenario == req:
                    if runs:
                        continue
                    run = original
                else:
                    run = simulate(scenario, run_id=f"demo-ai-{len(runs)}" if demo else None)
                    # Never add stock above the original assumption without explicit opt-in.
                    if not request.allow_replenishment and sum(x.quantity for x in run.summary.report.provisioned) > study.trials[0].added:
                        study.skipped.append(f"{label} · memerlukan tambahan stok.")
                        continue
                    transfer = f" · {scenario.transfer_mode.upper()}" if scenario.outbound_enabled else ""
                    run.summary.report.variant = f"AI #{request.order_id} · {label} · {scenario.picker_count} picker{transfer}"
                    run.summary.report.parent_id = original.summary.run_id
                diagnosis = d if run is original else diagnose(run, request.order_id)
            except (SimulationError, NavigationError) as exc:
                study.skipped.append(f"{label} · {exc}")
                if first is None:
                    break
                continue
            first = first or diagnosis
            runs.append(run)
            study.trials.append(outcome(run, label, diagnosis))
        return first

    group("Acuan", {})
    params = {}
    if d.missing_waves:
        params["waves"] = [*req.waves, *d.missing_waves]
    if try_alternate:
        params["stock_policy"] = "alternate"
    if not req.lift_count and any(g.cause in ("access","mixed") for g in d.gaps):
        params["lift_count"] = 1
    current = d
    if params:
        if len(params.get("waves", [])) > 100:
            study.skipped.append("Gabungan melebihi batas 100 wave.")
            current = None
        else:
            changes = [label for key, label in (("waves","Wave lengkap"), ("stock_policy","Rak alternatif"),
                                                ("lift_count","Alat angkat")) if key in params]
            current = group(" + ".join(changes), params)
    if current and current.gaps:
        if not req.lift_count and "lift_count" not in params and any(g.cause == "access" for g in current.gaps):
            params["lift_count"] = 1
            current = group("Akses dengan alat angkat", params)
        if (current and request.allow_replenishment and not req.slotting
                and (req.stock_policy != "replenish" or d.missing_waves or "lift_count" in params)
                and any(g.cause == "stock" for g in current.gaps)):
            if len(runs) < 12:
                group("Isi stok sebelum shift", {**params, "stock_policy":"replenish"})
            else:
                study.skipped.append("Batas 12 uji tercapai sebelum pengisian stok.")
    choose(study, runs)
    return study, runs


def run_study(service, request):
    if request.run_id:
        original = service.get(request.run_id)
    elif request.order_id == "89518":
        original = simulate(reference(), run_id=None if request.execute else "preview")
    else:
        raise SimulationError("Pilih shift tersimpan untuk menyelidiki pesanan ini.")
    result, runs = investigate_order(original, request)
    if runs:
        pending = runs[1:] if request.run_id else runs
        if pending:
            service.save(pending)
    return result
