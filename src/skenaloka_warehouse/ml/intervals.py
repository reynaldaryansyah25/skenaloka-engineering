"""Post-fit temporal backtest. Simulated labels only, no changes to the fitted model."""
from hashlib import sha256
import json
from math import ceil
from statistics import mean

from ..data.catalog import catalog
from .picking_dataset import DATASET


def group(stops):
    return "1–10" if stops <= 10 else "11–18" if stops <= 18 else "19–24"


def evaluate(model, rows):
    from .picking import Calibration, Segment
    # Frozen model. Reserve the first two weeks for calibration, remove shared orders.
    cutoff = "2023-09-15"
    orders = catalog()["order_lines"]
    fit = [r for r in rows if r["day"] < cutoff]
    seen = {l[0] for r in fit for l in orders[r["wave"]]}
    later = [r for r in rows if r["day"] >= cutoff and not any(l[0] in seen for l in orders[r["wave"]])]
    if len(fit) < 60 or len(later) < 60:
        return None

    def prediction(row):
        return round(model.estimate(row["x"]), 1)

    def error(row):
        return abs(prediction(row) - row["duration_s"])

    def radius(samples):
        return ceil(10 * sorted(error(r) for r in samples)[ceil(.9*(len(samples)+1))-1])/10

    segments = {}
    for key in sorted({group(r["x"][0]) for r in later}):
        subset = [r for r in fit if group(r["x"][0]) == key]
        values = [error(r) for r in later if group(r["x"][0]) == key]
        width = radius(subset if len(subset) >= 40 else fit)
        segments[key] = Segment(radius_s=width, count=len(values), mae_s=round(mean(values), 2),
                                covered=sum(v <= width for v in values), pooled=len(subset)<40)
    # Screen for the longest trip, verify the two candidates against all eight simulations.
    regret = []
    ordered = sorted(later, key=lambda r: (r["day"], r["wave"]))
    for i in range(0, len(ordered)-7, 8):
        batch = ordered[i:i+8]
        top = sorted(batch, key=prediction)[-2:]
        regret.append(max(r["duration_s"] for r in batch)-max(r["duration_s"] for r in top))
    return Calibration(cutoff=cutoff, calibration=len(fit), tested=len(later), segments=segments,
                       groups=len(regret), hits=regret.count(0), regret_s=round(mean(regret), 2))


if __name__ == "__main__":
    from .picking import MODEL, artifact
    model = artifact()
    raw = DATASET.read_bytes()
    if sha256(raw).hexdigest() != model.evaluation.dataset_sha256:
        raise ValueError("Dataset berbeda dari model.")
    model.evaluation.interval = evaluate(model, json.loads(raw)["rows"]["test"])
    print(model.evaluation.interval)
    MODEL.write_text(model.model_dump_json(indent=2)+"\n", encoding="utf-8", newline="\n")
