import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.data.catalog import catalog
from skenaloka_warehouse.ml.picking import Artifact, artifact, comparison, predict
from skenaloka_warehouse.ml.picking_dataset import split
from skenaloka_warehouse.simulation.engine import SimulationError
from skenaloka_warehouse.simulation.shift import simulate


def test_predict_has_no_side_effect_and_verifies_same_scenario(tmp_path):
    client = TestClient(create_app(database=tmp_path / "runs.db"))
    result = client.get("/api/v1/ml/picking/42857").json()
    assert result["estimated_s"] == 615.7 and result["added_units"] == 21
    assert result["scenario"]["picker_count"] == 1 and not result["scenario"]["outbound_enabled"]
    assert client.get("/api/v1/shifts").json() == []
    verified = client.post("/api/v1/ml/picking/42857/verify", json={})
    assert verified.status_code == 201
    check = verified.json()
    assert check["prediction"] == result and check["duration_s"] == 653 and check["absolute_error_s"] == 37.3
    replay = client.get("/api/v1/shifts/"+check["run_id"]).json()
    assert replay["summary"]["scenario"] == result["scenario"]
    assert replay["summary"]["report"]["picking_proof"]["estimated_s"] == result["estimated_s"]
    assert replay["summary"]["report"]["picking_proof"]["absolute_error_s"] == check["absolute_error_s"]
    assert replay["summary"]["kpis"]["delivered_units"] == 24
    assert len(client.get("/api/v1/shifts").json()) == 1
    with pytest.raises(SimulationError):
        comparison(predict("42857"), simulate(predict("41650").scenario))


def test_no_prediction_outside_scope(tmp_path):
    c = catalog()
    client = TestClient(create_app(database=tmp_path / "runs.db"))
    blocked = next(n for n,w in c["waves"].items() if w["status"] == "blocked")
    outside = next(n for n,w in c["waves"].items() if w["status"] != "blocked" and w["units"] != 24)
    for n in [blocked, outside, "unlisted"]:
        assert client.get("/api/v1/ml/picking/"+n).status_code == 409
        assert client.post(f"/api/v1/ml/picking/{n}/verify",json={}).status_code == 409
    assert not client.get("/api/v1/shifts").json()


def test_evaluation_and_exported_model(tmp_path):
    client = TestClient(create_app(database=tmp_path / "runs.db"))
    evaluation = client.get("/api/v1/ml/picking").json()
    scores = evaluation["scores"]
    assert min(scores,key=lambda m:scores[m]["validation_mae_s"]) == evaluation["selected"] == "ridge"
    assert scores["ridge"]["test_mae_s"] == pytest.approx(18.442)
    assert scores["ridge"]["test_wape"] == pytest.approx(.047615)
    assert scores["ridge"]["test_p90_s"] == pytest.approx(41.424)
    parts, excluded = split(catalog())
    assert excluded == evaluation["excluded"]
    for name, numbers in parts.items():
        assert len(numbers) == evaluation["counts"][name]
        assert all(predict(n).estimated_s > 0 for n in numbers)
    model = artifact().model_dump()
    for bad in [dict(scale=[0]*8), dict(feature_names=["bad"]), dict(intercept=float("nan")),
                dict(evaluation=dict(model["evaluation"], catalog_sha256="old"))]:
        with pytest.raises(ValidationError):
            Artifact.model_validate({**model, **bad})
