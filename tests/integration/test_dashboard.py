import json
from pathlib import Path

import pytest

from skenaloka_warehouse.application.shifts import trial
from skenaloka_warehouse.contracts.shift import ShiftReplay
from skenaloka_warehouse.experiments.dashboard import _demo_forecast, catalog_metrics
from skenaloka_warehouse.ml.forecast import evaluate_forecast

PUBLIC = Path("apps/web/public/demo")


def test_demo_forecast_is_reproducible_across_platforms(monkeypatch):
    monkeypatch.delenv("SKENALOKA_BOOST", raising=False)
    report = evaluate_forecast(Path("data/sample/daily_order_observations.csv"))
    raw = report.model_dump(mode="json")
    published = json.loads((PUBLIC / "dashboard.json").read_text(encoding="utf-8"))["forecast"]
    assert _demo_forecast(raw) == published
    assert raw == report.model_dump(mode="json")
    raw["history"][0]["estimates"]["ridge"] += 1e-12
    assert _demo_forecast(raw) == published
    raw["history"][0]["estimates"]["ridge"] += 0.01
    assert _demo_forecast(raw) != published


def test_public_charts_match_reconciled_catalog():
    dashboard = json.loads((PUBLIC / "dashboard.json").read_text(encoding="utf-8"))
    metrics = dashboard["catalog"]
    assert metrics == json.loads(json.dumps(catalog_metrics()))
    assert sum(q for _, q in metrics["months"]) == sum(q for _, q in metrics["blocks"]) == 130714
    assert sum(q for _, q in metrics["sizes"]) == metrics["waves"] - metrics["statuses"]["blocked"]
    assert dashboard["stock"] == {"waves": 75, "delivered": 1350, "ordered": 1484, "backlog": 134}


def test_every_comparison_bar_opens_its_own_replay():
    rows = json.loads((PUBLIC / "dashboard.json").read_text(encoding="utf-8"))["trials"]
    assert len({row["key"] for row in rows}) == 6
    for row in rows:
        replay = ShiftReplay.model_validate_json((PUBLIC / (row.pop("key") + ".json")).read_bytes())
        assert row == trial(replay).model_dump()
        assert row["delivered"] == 72
        assert replay.summary.scenario.waves == ["33871", "33168", "33169"]
    assert rows[2]["duration_s"] == pytest.approx(rows[4]["duration_s"])
    assert rows[0]["duration_s"] - rows[2]["duration_s"] == pytest.approx(242.2)
