"""Chronological demand backtest with explicit calendar eligibility."""

import csv
import os
from datetime import date, timedelta
from pathlib import Path
from statistics import mean
from typing import Literal

from pydantic import BaseModel
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


class ModelScore(BaseModel):
    name: str
    mae: float
    wape: float | None


class ForecastReport(BaseModel):
    status: Literal["calendar_unverified", "insufficient_data", "ready"]
    observed_days: int
    missing_days: int
    test_days: int
    scores: list[ModelScore]
    selected_model: str | None = None
    next_date: date | None = None
    predicted_units: int | None = None
    typical_error_units: float | None = None
    first_test_date: date | None = None
    last_observation: date | None = None
    blockers: list[str] = []


def _features(day: date, recent: list[int]) -> list[float]:
    return [recent[-1], mean(recent[-7:]), *(int(day.weekday() == weekday) for weekday in range(7))]


def evaluate_forecast(path: Path, *, calendar_verified: bool = False) -> ForecastReport:
    if not path.is_file():
        return ForecastReport(status="insufficient_data", observed_days=0, missing_days=0, test_days=0, scores=[], blockers=["Berkas histori belum tersedia."])
    with path.open(encoding="utf-8-sig", newline="") as stream:
        history = [(date.fromisoformat(row["date"]), int(row["units"])) for row in csv.DictReader(stream)]
    days = [day for day, _ in history]
    if days != sorted(set(days)) or any(units < 0 for _, units in history):
        raise ValueError("Forecast data requires unique ascending dates and nonnegative quantities.")
    observed = len(history)
    missing = (days[-1] - days[0]).days + 1 - observed if days else 0
    if observed < 30:
        return ForecastReport(status="insufficient_data", observed_days=observed, missing_days=missing, test_days=0, scores=[],
                              blockers=[f"Minimal 30 observasi. Tambahkan {30-observed} hari."])

    units = [quantity for _, quantity in history]
    features = [_features(day, units[index - 7:index]) for index, day in enumerate(days) if index >= 7]
    targets = units[7:]
    cutoff = int(observed * 0.8) - 7
    errors: dict[str, list[float]] = {"mean_7": [], "ridge": []}
    model = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
    boost = None
    if os.getenv("SKENALOKA_BOOST") == "1":
        import numpy as np
        from lightgbm import LGBMRegressor
        boost = LGBMRegressor(n_estimators=35, num_leaves=6, min_child_samples=6, n_jobs=1,
                              random_state=33871, verbosity=-1)
        errors["lightgbm"] = []
    for index in range(cutoff, len(targets)):
        model.fit(features[:index], targets[:index])
        if boost is not None:
            boost.fit(np.asarray(features[:index]), targets[:index])
            prediction = boost.booster_.predict(np.asarray([features[index]]), num_threads=1)[0]
            errors["lightgbm"].append(abs(max(0.0, float(prediction)) - targets[index]))
        errors["mean_7"].append(abs(features[index][1] - targets[index]))
        errors["ridge"].append(abs(max(0.0, float(model.predict([features[index]])[0])) - targets[index]))
    denominator = sum(targets[cutoff:])
    scores = [ModelScore(name=name, mae=mean(values), wape=sum(values) / denominator if denominator else None)
              for name, values in errors.items()]
    best = min(scores, key=lambda score: score.mae).name
    blockers = []
    if missing:
        blockers.append(f"Konfirmasi {missing} hari tanpa catatan. Hari kosong belum tentu nol pesanan.")
    if not calendar_verified:
        blockers.append("Kalender kerja belum diverifikasi oleh pengelola data.")
    qualified = not blockers
    report = ForecastReport(
        status="ready" if qualified else "calendar_unverified", observed_days=observed,
        missing_days=missing, test_days=len(targets) - cutoff, scores=scores, selected_model=best,
        first_test_date=days[cutoff+7], last_observation=days[-1], blockers=blockers,
        typical_error_units=min(s.mae for s in scores),
    )
    if qualified:
        report.next_date = days[-1] + timedelta(days=1)
        next_features = _features(report.next_date, units)
        model.fit(features, targets)
        estimate = next_features[1] if best == "mean_7" else float(model.predict([next_features])[0])
        if best == "lightgbm" and boost is not None:
            boost.fit(np.asarray(features), targets)
            estimate = float(boost.booster_.predict(np.asarray([next_features]), num_threads=1)[0])
        report.predicted_units = max(0, round(estimate))
    return report
