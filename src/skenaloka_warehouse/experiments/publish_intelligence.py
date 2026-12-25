"""Replayable, read-only ML and order study. Never read or write the private library."""
import json
from pathlib import Path

from ..agent.order_study import StudyRequest, investigate_order, reference
from ..agent.diagnosis import diagnose
from ..contracts.shift import ShiftReplay
from ..ml.picking import artifact, verify
from ..simulation.shift import simulate


def publish_intelligence(directory: Path):
    directory.mkdir(parents=True, exist_ok=True)
    verification, picking = verify("42857", run_id="demo-picking-ml")
    base = simulate(reference(), run_id="demo-automated")
    request = StudyRequest(order_id="89518", execute=True, allow_replenishment=True)
    study, runs = investigate_order(base, request, demo=True)
    replays = {"picking-ml": picking, "automated": base,
               "wave-lengkap": next(r for r in runs if len(r.summary.scenario.waves) == 7
                                    and not r.summary.report.provisioned),
               "pesanan-lengkap": next(r for r in runs if r.summary.run_id == study.recommended_id)}
    for key, run in replays.items():
        if key != "automated":  # Already published by the dashboard using the same reference.
            (directory / f"{key}.json").write_text(run.model_dump_json()+"\n", encoding="utf-8")
    packet = dict(evaluation=artifact().evaluation.model_dump(),
                  verification=verification.model_dump(), study=study.model_dump(),
                  replays={run.summary.run_id: key for key,run in replays.items()})
    (directory / "intelligence.json").write_text(
        json.dumps(packet, separators=(",", ":"), ensure_ascii=False)+"\n", encoding="utf-8")


def publish_diagnoses(directory: Path):
    """Only include the known demo cases. No user library or unrelated JSON files."""
    cases = ["source", "nearest", "shift", "balanced", "four", "slotting", "order", "deficit",
             "recovery", "consolidation", "manual", "incident", "automated", "suggestion",
             "shortfall", "redistribute", "replenish", "picking-ml", "wave-lengkap", "pesanan-lengkap"]
    issues = {}
    for name in cases:
        run = ShiftReplay.model_validate_json((directory / f"{name}.json").read_bytes())
        for order in run.summary.report.flow.orders:
            if order.verified and order.delivered == order.required:
                continue
            result = diagnose(run, order.id)
            issues.setdefault(run.summary.run_id, {})[order.id] = result.model_dump(
                include={"findings": True, "gaps": True, "missing_waves": True, "order": {"blocked","verified"}})
    (directory / "order-issues.json").write_text(
        json.dumps(issues, ensure_ascii=False, separators=(",", ":"))+"\n", encoding="utf-8")
