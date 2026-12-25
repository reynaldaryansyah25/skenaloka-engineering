"""Build anonymous charts and deterministic comparison replays for the public workspace."""
import csv
import json
from datetime import date
from collections import Counter
from pathlib import Path

from ..application.shifts import experiment_options, trial
from ..agent.order_study import reference
from ..contracts.shift import ShiftRequest
from ..data.catalog import catalog
from ..data.quality import location_review
from ..simulation.shift import simulate


def catalog_metrics() -> dict:
    data = catalog()
    monthly, blocks, references, sizes = Counter(), Counter(), Counter(), Counter()
    frequency = Counter()
    with Path("data/sample/daily_order_observations.csv").open(encoding="utf-8-sig") as source:
        days = {date.fromisoformat(row["date"]) for row in csv.DictReader(source)}
    missing_days = (max(days) - min(days)).days + 1 - len(days) if days else 0
    for wave in data["waves"].values():
        if wave["status"] == "blocked":
            continue
        monthly[wave["date"][:7] or "Tanpa tanggal"] += wave["units"]
        sizes[next(label for stop, label in [(10, "1–10"), (20, "11–20"), (30, "21–30"),
                                              (50, "31–50"), (float("inf"), ">50")]
                   if wave["units"] <= stop)] += 1
        frequency.update(sorted({row[1] for row in wave["tasks"]}))
        for location, ref, _, qty in wave["tasks"]:
            blocks[location.split("-")[0]] += qty
            references[ref] += qty
    audit = data["audit"]
    return {
        "source": audit["source"], "waves": audit["waves"], "statuses": audit["statuses"],
        "quality": {"rc": location_review(data), "orders": audit["orders"], "invalid": audit["invalid_orders"],
                    "unmapped": sorted(audit["missing_locations"].items(), key=lambda r: -r[1])},
        "missingRows": audit["missing_rows"], "withoutPicks": audit["without_picks"],
        "months": sorted(monthly.items()), "blocks": sorted(blocks.items()),
        "products": references.most_common(8), "frequency": frequency.most_common(8),
        "calendar": {"observed": len(days), "missing": missing_days},
        "sizes": [(label, sizes[label]) for label in ("1–10", "11–20", "21–30", "31–50", ">50")],
        "units": sum(monthly.values()), "locations": len(data["slots"]),
        "references": len(data["products"]),
    }


def _demo_forecast(value):
    """Keep static charts byte-stable across numerical libraries on Windows and Linux."""
    if isinstance(value, float):
        return round(value, 6)
    if isinstance(value, dict):
        return {key: _demo_forecast(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_demo_forecast(item) for item in value]
    return value


def publish_dashboard(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    sample = ShiftRequest(waves=["33871", "33168", "33169"], release_interval_s=0,
                          aisle_capacity=1, strategy="source_order")
    trials = []
    for option, name in zip(experiment_options(sample),
                            ["source", "nearest", "shift", "balanced", "four", "slotting"], strict=True):
        run = simulate(option, run_id=f"demo-{name}-72")
        (directory / f"{name}.json").write_text(run.model_dump_json() + "\n", encoding="utf-8")
        trials.append({**trial(run).model_dump(), "key": name})
    for name, request in (
        ("order", ShiftRequest(waves=["33785"], picker_count=1)),
        ("deficit", ShiftRequest(waves=["33171", "33172"], picker_count=2, strategy="two_opt",
                                 release_interval_s=0, stock_policy="backlog")),
        ("recovery", ShiftRequest(waves=["33171", "33172"], picker_count=2, strategy="two_opt",
                                  release_interval_s=0, stock_policy="alternate")),
    ):
        replay = simulate(request.model_copy(update={"outbound_enabled": True}), run_id="demo-" + name)
        (directory / f"{name}.json").write_text(replay.model_dump_json() + "\n", encoding="utf-8")
    from ..agent.investigation import proposals
    from ..optimization.policies import rank
    case = reference().model_copy(update={"transfer_mode":"manual"})
    gallery = {}
    for name, scenario in (
        ("consolidation", ShiftRequest(waves=["43016","43015"], stock_policy="alternate", strategy="two_opt",
                                       release_interval_s=0, outbound_enabled=True)),
        ("manual", case),
        ("incident", case.model_copy(update={"packing_resume_after_s":180})),
        ("automated", case.model_copy(update={"transfer_mode":"agv"})),
    ):
        replay = simulate(scenario, run_id="demo-"+name)
        (directory / f"{name}.json").write_text(replay.model_dump_json()+"\n", encoding="utf-8")
        gallery[name] = trial(replay).model_dump()
    # Same candidate set and ranking as a local investigation. IDs in a public build are deterministic.
    from ..contracts.shift import ShiftReplay
    original = ShiftReplay.model_validate_json((directory / "deficit.json").read_bytes())
    candidates = [original]
    for i, (label, change) in enumerate(list(proposals(original.summary))[:3]):
        config = ShiftRequest.model_validate({**original.summary.scenario.model_dump(), **change})
        alternative = simulate(config, run_id=f"demo-suggestion-{i}")
        alternative.summary.report.variant = "AI · "+label
        alternative.summary.report.parent_id = original.summary.run_id
        candidates.append(alternative)
    best = min(candidates, key=rank)
    (directory / "suggestion.json").write_text(best.model_dump_json()+"\n", encoding="utf-8")
    gallery["suggestion"] = trial(best).model_dump()
    gallery["reference"] = trial(original).model_dump()
    ready = [w["number"] for w in catalog()["waves"].values() if w["status"] == "ready"]
    stock = simulate(ShiftRequest(waves=ready, picker_count=10, release_interval_s=300,
                                  break_after_s=14400, stock_policy="backlog", aisle_capacity=2,
                                  strategy="source_order"), run_id="demo-stock").summary
    from ..ml.forecast import evaluate_forecast
    from ..optimization.sensitivity import sensitivity
    report = evaluate_forecast(Path("data/sample/daily_order_observations.csv"))
    supply = []
    for key, policy in [("shortfall","backlog"), ("redistribute","alternate"), ("replenish","replenish")]:
        scenario = ShiftRequest(waves=sorted(catalog()["order_totals"]["92489"]), stock_policy=policy,
                                strategy="two_opt", outbound_enabled=True)
        replay = simulate(scenario, run_id="demo-"+key)
        (directory / f"{key}.json").write_text(replay.model_dump_json()+"\n", encoding="utf-8")
        order = next(o for o in replay.summary.report.flow.orders if o.id == "92489")
        supply.append(dict(key=key, order=order.model_dump(),
                           added=sum(x.quantity for x in replay.summary.report.provisioned)))
    investigation = [{"result": trial(run).model_dump(), "on_time":run.summary.report.operations.shipped_at_cutoff,
                      "allocations":[a.model_dump() for a in run.summary.report.allocations]}
                     for run in candidates]
    result = {"sensitivity": sensitivity(case).model_dump(), "supply": supply,
              "forecast": _demo_forecast(report.model_dump(mode="json")),
              "investigation":investigation, "gallery": gallery, "catalog": catalog_metrics(), "trials": trials,
              "stock": {"waves": len(ready), "ordered": stock.kpis.ordered_units,
                        "delivered": stock.kpis.delivered_units, "backlog": stock.kpis.backlog_units}}
    (directory / "dashboard.json").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
