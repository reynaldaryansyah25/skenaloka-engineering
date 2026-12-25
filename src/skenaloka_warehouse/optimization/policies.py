"""Paired simulations. Same demand, same stock source, one policy family per pair."""
from ..contracts.shift import Policy, Recommendation, ShiftRequest
from ..simulation.shift import simulate
from ..simulation.engine import SimulationError


def variants(req: ShiftRequest, policy: Policy):
    if policy in ("transfer", "disruption") and not req.outbound_enabled:
        raise SimulationError("Aktifkan pengiriman untuk membandingkan proses hilir.")
    if policy in ("staging", "adaptive", "schedule") and req.picker_count < 2:
        raise SimulationError("Perbandingan ini memerlukan minimal dua picker.")
    if policy == "release" and len(req.waves) < 2:
        raise SimulationError("Pilih minimal dua wave untuk membandingkan rilis.")
    limit = req.active_wave_limit or 1
    stagger = req.stagger_s or 60
    downtime = req.packing_resume_after_s or 300
    storage = (("Rak awal", dict(stock_policy="backlog")), ("Rak alternatif", dict(stock_policy="alternate"))) \
        if req.stock_policy in ("alternate", "replenish") else (("Posisi awal", dict(slotting=False)),
                                                 ("Relokasi per volume", dict(slotting=True)))
    if req.stock_policy == "replenish":
        storage = (("Rak alternatif", dict(stock_policy="alternate")),
                   ("Tambahan sebelum shift", dict(stock_policy="replenish")))
    policies = {
        "storage": storage,
        "release": (("Rilis terjadwal", dict(active_wave_limit=0)),
                    (f"Maks. {limit} wave aktif", dict(active_wave_limit=limit))),
        "staging": (("CC-08", dict(second_staging=False, adaptive_staging=False)),
                    ("CC-08 + CC-13", dict(second_staging=True, adaptive_staging=False))),
        "adaptive": (("Staging tetap", dict(second_staging=True, adaptive_staging=False)),
                     ("Staging adaptif", dict(second_staging=True, adaptive_staging=True))),
        "schedule": (("Mulai serentak", dict(stagger_s=0)), (f"Selang {stagger} s", dict(stagger_s=stagger))),
        "disruption": (("Tanpa gangguan", dict(packing_resume_after_s=0)),
                       (f"Packing berhenti {downtime} s", dict(packing_resume_after_s=downtime))),
        "transfer": (("Transfer manual", dict(transfer_mode="manual")), ("AGV", dict(transfer_mode="agv"))),
    }
    return [(label, ShiftRequest.model_validate({**req.model_dump(), **changes}))
            for label, changes in policies[policy]]


def rank(run):
    s = run.summary
    ops = s.report.operations
    return (-(ops.shipped_at_cutoff or 0), -(ops.shipped_orders or 0),
            s.report.at_cutoff_backlog, -s.kpis.delivered_units,
            round(s.kpis.makespan_s, 6), s.scenario.picker_count, s.kpis.distance_source_units)


def compare(req, policy):
    from ..application.shifts import trial
    runs = []
    for label, scenario in variants(req, policy):
        run = simulate(scenario)
        run.summary.report.variant = label
        runs.append(run)
    rows = list(map(trial, runs))
    a, b = rows
    best = min(runs, key=rank).summary
    equal = rank(runs[0]) == rank(runs[1])
    text = "Kedua pilihan setara pada kriteria ini." if equal else f"Unggul dalam simulasi ini · {best.report.variant}."
    text += (f" Perubahan opsi kedua terhadap pertama · {b.delivered-a.delivered:+d} unit diserahkan, "
             f"{b.duration_s-a.duration_s:+.1f} s durasi, {b.system_wait_s-a.system_wait_s:+.1f} s antre.")
    if req.outbound_enabled:
        text += f" Dikirim {a.shipped_orders} → {b.shipped_orders} pesanan."
    text += " Prioritas pada pengiriman tepat waktu, kelengkapan, backlog, lalu durasi. Biaya investasi dan relokasi belum dihitung."
    return Recommendation(trials=rows, recommended_id=best.run_id, explanation=text), runs
