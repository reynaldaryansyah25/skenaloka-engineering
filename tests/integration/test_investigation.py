from datetime import date, timedelta
from fastapi.testclient import TestClient
from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.ml.forecast import evaluate_forecast


def test_investigation_and_traced_counterfactuals(tmp_path):
    api=TestClient(create_app(database=tmp_path/"inv.db"))
    req=dict(waves=["33171","33172"], stock_policy="backlog", outbound_enabled=True,
             picker_count=2, strategy="two_opt", release_interval_s=0)
    orig=api.post("/api/v1/shifts", json=req).json()["summary"]
    def ask(action):
        payload = dict(action=action, run_id=orig["run_id"])
        headers = {}
        if action == "test_recommendation":
            assert api.post("/api/v1/assistant", json=payload).status_code == 409
            ticket = api.post("/api/v1/assistant/prepare", json=payload).json()["ticket"]
            headers["X-Confirmation"] = ticket
        r=api.post("/api/v1/assistant", json=payload, headers=headers)
        if headers:
            assert api.post("/api/v1/assistant", json=payload, headers=headers).status_code == 409
        assert r.status_code == 200, r.text
        return r.json()
    plan=ask("investigate_shift")
    assert "Rak alternatif" in plan["answer"]
    assert len(api.get("/api/v1/shifts").json())==1
    result=ask("test_recommendation")
    ids=result["run_ids"]
    assert {r["run_id"] for r in result["comparisons"]} == set(ids)
    assert result["comparisons"][0]["delivered"] == 37
    assert 2<=len(ids)<=4 and len(ids)==len(set(ids))
    target=api.get("/api/v1/shifts/"+ids[0]).json()["summary"]
    assert target["report"]["flow"]["shipped"]==36
    for run_id in ids:
        trial=api.get("/api/v1/shifts/"+run_id).json()["summary"]
        if run_id==orig["run_id"]:
            assert trial==orig
        else:
            assert trial["report"]["parent_id"]==orig["run_id"]
            assert sum(v!=trial["scenario"][k] for k,v in orig["scenario"].items())==1


def test_forecast_calendar_gate_and_holdout(tmp_path):
    csv=tmp_path/"counts.csv"
    def days(n):
        return "date,units\n"+"".join(f"{date(2025,1,1)+timedelta(days=i)},20\n" for i in range(n))
    csv.write_text(days(29))
    assert evaluate_forecast(csv,calendar_verified=True).blockers
    csv.write_text(days(40))
    assert evaluate_forecast(csv).predicted_units is None
    r=evaluate_forecast(csv,calendar_verified=True)
    assert r.predicted_units==20 and r.typical_error_units==0 and not r.blockers
    assert r.first_test_date==date(2025,2,2)
    csv.write_text(days(40).replace("2025-01-04,20\n",""))
    blocked=evaluate_forecast(csv,calendar_verified=True)
    assert blocked.blockers and blocked.predicted_units is None
