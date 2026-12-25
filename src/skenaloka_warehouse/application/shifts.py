"""Shift operations and reproducible counterfactuals, shared by API and assistant."""
import sqlite3
from ..infrastructure.persistence.library import migrate
from contextlib import closing
from pathlib import Path

from ..contracts.shift import Policy, Recommendation, ShiftReplay, ShiftRequest, Trial
from ..infrastructure.persistence.runs import RunNotFound
from ..simulation.shift import simulate
from ..ml.picking import preview, record_estimate


def trial(run: ShiftReplay) -> Trial:
    result = run.summary
    req, kpi = result.scenario, result.kpis
    return Trial(variant=result.report.variant, shipped=result.report.flow.shipped if req.outbound_enabled else None,
                 shipped_orders=result.report.operations.shipped_orders,
                 system_wait_s=result.report.operations.queue_s, run_id=result.run_id, strategy=req.strategy, pickers=req.picker_count, dispatch=req.dispatch,
                 slotting=req.slotting, delivered=kpi.delivered_units, duration_s=kpi.makespan_s,
                 distance=kpi.distance_source_units, wait_s=result.report.wait_s, backlog=result.report.at_cutoff_backlog)


class Shifts:
    def __init__(self, database: Path):
        self.database = database
        with closing(sqlite3.connect(self.database)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS shifts (id TEXT PRIMARY KEY, trial TEXT NOT NULL, replay TEXT NOT NULL)")
            migrate(db, "shifts")

    def save(self, runs):
        with closing(sqlite3.connect(self.database, timeout=10)) as db, db:
            db.executemany("INSERT INTO shifts (id,trial,replay) VALUES (?,?,?)",
                           [(r.summary.run_id, trial(r).model_dump_json(), r.model_dump_json()) for r in runs])

    def run(self, request: ShiftRequest):
        estimate = preview(request).prediction
        replay = simulate(request)
        if estimate and replay.summary.kpis.delivered_units == 24:
            record_estimate(estimate, replay)
        self.save([replay])
        return replay

    def get(self, run_id: str) -> ShiftReplay:
        with closing(sqlite3.connect(self.database)) as db:
            row = db.execute("SELECT replay FROM shifts WHERE id=? AND archived=0", (run_id,)).fetchone()
        if row is None:
            raise RunNotFound("Run shift tidak ditemukan.")
        return ShiftReplay.model_validate_json(row[0])

    def history(self):
        with closing(sqlite3.connect(self.database)) as db:
            return [Trial.model_validate_json(row[0]) for row in db.execute(
                "SELECT trial FROM shifts WHERE archived=0 ORDER BY rowid DESC LIMIT 20")]

    def compare_policy(self, req: ShiftRequest, policy: Policy) -> Recommendation:
        from ..optimization.policies import compare
        result, runs = compare(req, policy)
        self.save(runs)
        return result

    def experiment(self, req: ShiftRequest) -> Recommendation:
        options = experiment_options(req)
        runs = [simulate(option) for option in options]
        self.save(runs)
        results = [trial(run) for run in runs]
        first = results[0]
        from ..optimization.policies import rank
        best = results[min(range(len(runs)), key=lambda i: rank(runs[i]))]
        strategy = {"nearest": "rute terdekat", "two_opt": "rute terdekat + 2-opt",
                    "source_order": "urutan sumber", "farthest_first": "sapuan dari ujung"}[best.strategy]
        time_delta = f"{best.duration_s-first.duration_s:+.1f}".replace(".", ",")
        wait_delta = f"{best.system_wait_s-first.system_wait_s:+.1f}".replace(".", ",")
        note = ("Konfigurasi awal tetap pilihan terbaik." if best is first else
                f"Pilih {strategy} dengan {best.pickers} picker. "
                f"Selisih durasi {time_delta} s, antrean {wait_delta} s, "
                f"jarak {best.distance-first.distance:+g} satuan.")
        if best.slotting:
            note += " Biaya pemindahan isi rak belum dihitung."
        if req.outbound_enabled:
            note += " Pengiriman sebelum batas shift dan jumlah pesanan terkirim diutamakan."
        note += " Prioritas penilaian adalah backlog akhir shift, unit diserahkan, lalu durasi simulasi."
        return Recommendation(trials=results, recommended_id=best.run_id, explanation=note)


def experiment_options(req: ShiftRequest) -> list[ShiftRequest]:
    options = [req]
    for delta in (dict(strategy="nearest"), dict(strategy="two_opt"),
                  dict(strategy="two_opt", dispatch="balanced"),
                  dict(strategy="two_opt", picker_count=min(24, req.picker_count + 1)),
                  dict(strategy="two_opt", slotting=True)):
        candidate = req.model_copy(update=delta)
        if candidate.slotting and candidate.stock_policy in ("alternate", "replenish"):
            continue
        if candidate not in options:
            options.append(candidate)
    return options
