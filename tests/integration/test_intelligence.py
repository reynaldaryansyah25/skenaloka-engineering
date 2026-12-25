from datetime import date, timedelta
from statistics import mean

import pytest
from fastapi.testclient import TestClient
from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.contracts.shift import ShiftRequest
from skenaloka_warehouse.ml.forecast import evaluate_forecast
from skenaloka_warehouse.simulation.shift import simulate


@pytest.mark.parametrize("policy,fulfilled,added,sent", [
    ("backlog",74,0,0), ("alternate",81,0,0), ("replenish",84,3,84)
])
def test_complete_92489_only_after_replenishment(policy,fulfilled,added,sent):
    req = ShiftRequest(waves=["33869","33870","33871","33872"], stock_policy=policy,
                       strategy="two_opt", outbound_enabled=True)
    result = simulate(req).summary
    r = result.report
    order = next(o for o in r.flow.orders if o.id == "92489")
    assert order.waves == {"33869":20, "33870":24, "33871":24, "33872":16}
    assert (order.required,order.delivered,order.shipped) == (84,fulfilled,sent)
    assert sum(x.units for x in order.unfilled) == 84-fulfilled
    assert sum(x.quantity for x in r.provisioned) == added
    assert sum(x.units for x in r.allocations if x.reason=="replenishment") == added
    assert result.kpis.ordered_units == 96
    assert all(x.quantity>=0 for x in result.final_stock)


def test_sensitivity_matches_manual_without_creating_runs(tmp_path):
    api=TestClient(create_app(database=tmp_path/"sensitivity.db"))
    req=dict(waves=["33171","33172"], stock_policy="alternate", outbound_enabled=True,
             picker_count=3, strategy="two_opt", second_staging=True, cart_capacity_units=8,
             release_interval_s=0, agv_s=19)
    response=api.post("/api/v1/shifts/sensitivity",json=req)
    assert response.status_code==200
    data=response.json()
    rows={row["seconds"]:row for row in data["samples"]}
    assert sorted(rows)==[10,14,18,19,24,32]
    assert rows[24]=={**data["manual"],"mode":"agv"}
    assert rows[14]["duration"]==pytest.approx(759.4)
    assert rows[32]["duration"]>data["manual"]["duration"]>rows[14]["duration"]
    assert api.get("/api/v1/shifts").json()==[]
    assert api.post("/api/v1/shifts/sensitivity",json={**req,"outbound_enabled":False}).status_code>=400


def test_final_observations_cannot_select_a_different_model(tmp_path):
    path=tmp_path/"sample.csv"
    def report(offset):
        path.write_text("date,units\n"+"".join(
            f"{date(2024,1,1)+timedelta(days=i)},{i%7+10+(offset if i>=48 else 0)}\n" for i in range(60)))
        return evaluate_forecast(path)
    before,after=report(0),report(5000)
    assert before.selected_model==after.selected_model
    assert before.validation_scores==after.validation_scores
    assert before.history[0].estimates==after.history[0].estimates
    assert len(after.history)==after.test_days==12
    assert after.predicted_units is None
    assert after.typical_error_units==pytest.approx(mean(
        abs(p.actual-p.estimates[after.selected_model]) for p in after.history))
