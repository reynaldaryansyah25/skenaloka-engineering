"""Fit on train, gate on validation and report the untouched chronological test once."""
import argparse
import json
from hashlib import sha256
from pathlib import Path

import numpy as np
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from .picking import MODEL, Artifact, Evaluation, Metrics
from .picking_dataset import DATASET, FEATURES, PARTS, SEED, VERSION, features, scenario, split
from ..data.catalog import catalog
from ..data.intelligence import catalog_version


def validate(dataset):
    data = catalog()
    groups, excluded = split(data)
    if (dataset["version"] != VERSION or dataset["catalog_sha256"] != catalog_version()
            or tuple(dataset["features"]) != FEATURES or dataset["excluded"] != excluded
            or dataset["scenario"] != scenario("template").model_dump(exclude={"waves"})):
        raise ValueError("Dataset berbeda versi atau konfigurasi.")
    for part, numbers in groups.items():
        rows = dataset["rows"][part]
        if not rows or [r["wave"] for r in rows] != numbers:
            raise ValueError(f"Partisi {part} tidak cocok dengan katalog.")
        for row in rows:
            wave = data["waves"][row["wave"]]
            if (row["day"] != wave["date"] or row["x"] != features(data, wave)
                    or not np.isfinite(row["duration_s"]) or row["duration_s"] <= 0):
                raise ValueError(f"Data wave {row['wave']} tidak valid.")


def train(source=DATASET, destination=MODEL, boost=False):
    raw = source.read_bytes()
    dataset = json.loads(raw)
    validate(dataset)
    rows = dataset["rows"]
    x = {p: np.array([r["x"] for r in rows[p]], dtype=float) for p in PARTS}
    y = {p: np.array([r["duration_s"] for r in rows[p]]) for p in PARTS}
    full = list(range(len(FEATURES)))
    ridge = make_pipeline(StandardScaler(), Ridge(alpha=1))
    models = {"stops": (LinearRegression(), [0]), "distance_stops": (LinearRegression(), [7, 0]),
              "ridge": (ridge, full)}
    if boost:
        from lightgbm import LGBMRegressor
        models["lightgbm"] = (LGBMRegressor(random_state=SEED, n_estimators=90, num_leaves=12,
                                             n_jobs=1, verbosity=-1), full)
    for model, indices in models.values():
        model.fit(x["train"][:, indices], y["train"])

    def errors(part):
        results = {"median": np.abs(y[part] - np.median(y["train"]))}
        for name, (model, indices) in models.items():
            values = x[part][:, indices]
            prediction = (model.booster_.predict(values, num_threads=1) if name == "lightgbm"
                          else model.predict(values))
            results[name] = np.abs(y[part] - prediction)
        return results

    validation = errors("validation")
    if any(validation["ridge"].mean() >= e.mean() for name,e in validation.items() if name != "ridge"):
        raise ValueError("Ridge tidak unggul pada validasi. Tinjau model sebelum menerbitkan artefak.")
    test = errors("test")
    scores = {name: Metrics(validation_mae_s=round(validation[name].mean(), 3),
                            test_mae_s=round(e.mean(), 3), test_p90_s=round(np.quantile(e, .9), 3),
                            test_wape=round(e.sum()/y["test"].sum(), 6)) for name, e in test.items()}
    dates = {p: [row["day"] for row in rows[p]] for p in PARTS}
    report = Evaluation(version=VERSION, dataset_sha256=sha256(raw).hexdigest(),
                        catalog_sha256=catalog_version(), selected="ridge", scores=scores,
                        counts={p:len(rows[p]) for p in PARTS}, excluded=dataset["excluded"],
                        dates={p:(min(d),max(d)) for p,d in dates.items()})
    result = Artifact(evaluation=report, parameters=dataset["scenario"], feature_names=FEATURES,
                      intercept=ridge[1].intercept_, coefficients=ridge[1].coef_.tolist(),
                      center=ridge[0].mean_.tolist(), scale=ridge[0].scale_.tolist())
    from .intervals import evaluate
    report.interval = evaluate(result, rows["test"])
    encoded = result.model_dump_json(indent=2)
    exported = Artifact.model_validate_json(encoded)
    np.testing.assert_allclose([exported.estimate(v) for v in x["test"]], ridge.predict(x["test"]), atol=1e-8)
    destination.parent.mkdir(parents=True, exist_ok=True)
    tmp = destination.with_suffix(".tmp")
    tmp.write_text(encoded+"\n", encoding="utf-8", newline="\n")
    tmp.replace(destination)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", type=Path, default=DATASET)
    parser.add_argument("--output", type=Path, default=MODEL)
    parser.add_argument("--boost", action="store_true", help="Compare with LightGBM (forecast extra)")
    args = parser.parse_args()
    print(train(args.dataset, args.output, args.boost).model_dump_json(indent=2))
