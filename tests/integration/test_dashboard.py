import json
from pathlib import Path

import pytest

from skenaloka_warehouse.application.shifts import trial
from skenaloka_warehouse.contracts.shift import ShiftReplay
from skenaloka_warehouse.experiments.dashboard import catalog_metrics

PUBLIC = Path("apps/web/public/demo")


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
