"""Evidence from a stored run. Evaluate one change at a time, never modify the reference."""
from ..contracts.engineering import AssistantAnswer, InvestigationRow
from ..contracts.shift import ShiftRequest
from ..optimization.policies import rank
from ..simulation.shift import simulate
from ..simulation.engine import SimulationError


def proposals(s):
    r, req, kpi = s.report, s.scenario, s.kpis
    if kpi.backlog_units and req.stock_policy not in ("alternate", "replenish") and not req.slotting and not r.provisioned:
        yield "Rak alternatif", dict(stock_policy="alternate")
    if r.blocked_units and req.lift_count == 0:
        yield "Satu alat angkat", dict(lift_count=1)
    if r.operations is not None:
        pool = r.operations.constraint
        if pool == "Transfer" and req.transfer_mode == "manual":
            yield "Transfer AGV", dict(transfer_mode="agv")
        if pool == "Packing" and req.packers < 4:
            yield "Tambah meja packing", dict(packers=req.packers+1)
        if pool and pool.startswith("Staging") and req.staging_capacity < 24:
            yield "Tambah kapasitas staging", dict(staging_capacity=req.staging_capacity+1)
        if pool in r.corridors and req.aisle_capacity < 24:
            yield "Tambah kapasitas lorong", dict(aisle_capacity=req.aisle_capacity+1)
    if req.strategy != "two_opt":
        yield "Rute 2-opt", dict(strategy="two_opt")
    if len(req.waves) > 1 and r.wait_s and not req.active_wave_limit:
        yield "Satu wave aktif", dict(active_wave_limit=1)
    if req.dispatch != "balanced" and req.picker_count > 1:
        yield "Pembagian merata", dict(dispatch="balanced")
    if req.picker_count < 24:
        yield "Tambah picker", dict(picker_count=req.picker_count+1)


def evidence(s, label):
    k, ops = s.kpis, s.report.operations
    sent = f" · {ops.shipped_orders} pesanan dikirim" if ops and ops.shipped_orders is not None else ""
    return (f"{label} · {s.run_id[:8]} · {k.delivered_units}/{k.ordered_units} unit{sent}"
            f" · {k.makespan_s:.1f} s · antre {(ops.queue_s if ops else s.report.wait_s):.1f} s")


def investigate(service, run_id, execute=False):
    original = service.get(run_id)
    s = original.summary
    ops, flow = s.report.operations, s.report.flow
    if not ops or not flow:
        return AssistantAnswer(mode="local", run_ids=[run_id], evidence=[evidence(s, "Arsip")],
                               answer="Salin skenario dan jalankan ulang agar indikator kapasitas tersedia.")
    findings = [evidence(s, "Acuan")]
    if s.kpis.backlog_units:
        findings.append(f"{s.kpis.backlog_units} unit belum terpenuhi, termasuk {s.report.blocked_units} unit dengan akses terhalang.")
    if flow.waiting:
        other = sum(o.required-o.planned for o in flow.orders if o.consolidated and not o.shipped)
        findings.append(f"{flow.waiting} unit di konsolidasi. Pesanan terkait memerlukan {other} unit dari wave lain.")
    if ops.constraint:
        pool = ops.capacity[ops.constraint]
        findings.append(f"Antrean tertinggi di {ops.constraint} · {pool.wait_s:.1f} s, utilisasi {pool.utilization:.1%}.")
    else:
        findings.append("Tidak ada antrean terukur dalam konfigurasi ini.")
    if s.report.provisioned:
        findings.append("Acuan memakai penambahan stok asumsi.")
    options = list(proposals(s))[:3]
    limits = (" Hasil bergantung pada asumsi waktu dan kapasitas. Biaya serta kelayakan fisik perlu diuji di lapangan.")
    ids = [run_id]
    if not execute or not options:
        plan = "Uji terpisah · " + ", ".join(name for name, _ in options) if options else "Tidak ada perubahan dalam batas uji."
        return AssistantAnswer(mode="local", run_ids=ids, answer=plan+"."+limits, evidence=findings)
    candidates = []
    for label, changes in options:
        try:
            candidate = simulate(ShiftRequest.model_validate({**s.scenario.model_dump(), **changes}))
        except SimulationError as exc:
            findings.append(f"{label} dilewati · {exc}")
            continue
        candidate.summary.report.variant = "AI · " + label
        candidate.summary.report.parent_id = run_id
        findings.append(evidence(candidate.summary, label))
        candidates.append(candidate)
    if candidates:
        service.save(candidates)
    best = min([original, *candidates], key=rank).summary
    ids = list(dict.fromkeys([best.run_id, run_id, *(r.summary.run_id for r in candidates)]))
    verdict = "Pertahankan acuan." if best is s else (
        f"Pilihan terbaik yang diuji · {best.report.variant} ({best.run_id[:8]}). "
        f"Perubahan {best.kpis.delivered_units-s.kpis.delivered_units:+d} unit diserahkan dan "
        f"{best.kpis.makespan_s-s.kpis.makespan_s:+.1f} s durasi.")
    comparisons = []
    for run in [original, *candidates]:
        report, kpi = run.summary.report, run.summary.kpis
        comparisons.append(InvestigationRow(run_id=run.summary.run_id,
            variant="Acuan" if run is original else report.variant,
            ordered=kpi.ordered_units, delivered=kpi.delivered_units, duration_s=kpi.makespan_s,
            system_wait_s=report.operations.queue_s, on_time=report.operations.shipped_at_cutoff,
            shipped=report.flow.shipped if run.summary.scenario.outbound_enabled else None))
    return AssistantAnswer(mode="local", run_ids=ids, evidence=findings, comparisons=comparisons, answer=verdict +
        " Urutan penilaian mengutamakan pesanan terkirim sebelum batas shift, total terkirim, backlog lalu durasi." + limits)
