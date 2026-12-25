from fastapi.testclient import TestClient
from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.agent.order_study import reference

URL = "/api/v1/agent/order-study"


def test_preview_execute_and_reopen(tmp_path):
    api = TestClient(create_app(database=tmp_path/"study.db"))
    body = dict(order_id="89518", allow_replenishment=True)
    plan = api.post(URL,json=body).json()
    assert len(plan["plan"]) == 3 and not plan["trials"]
    assert not api.get("/api/v1/shifts").json()
    result = api.post(URL,json=dict(body,execute=True)).json()
    rows = result["trials"]
    assert len(rows) == len({r["run_id"] for r in rows}) == 12
    assert [r["delivered"] for r in rows] == [12]*4+[119]*4+[132]*4
    assert [r["shipped_orders"] for r in rows] == [5]*8+[6]*4
    assert [r["duration_s"] for r in rows] == [
        759.4,771.8,801.8,881.8,1664.4,2024.8,2060.8,2444.8,2010.4,2274.8,2396.8,2684.8]
    assert result["recommended_id"] == rows[8]["run_id"]
    assert rows[8]["added"] == 13 and rows[8]["shipped_s"] == 2010.4
    assert len(api.get("/api/v1/shifts").json()) == 12
    for row in rows[1:]:
        saved = api.get("/api/v1/shifts/"+row["run_id"]).json()["summary"]
        assert saved["report"]["parent_id"] == rows[0]["run_id"]
        assert saved["report"]["operations"]["shipped_orders"] == row["shipped_orders"]


def test_existing_order_no_implicit_replenishment_or_mutation(tmp_path):
    api = TestClient(create_app(database=tmp_path/"study.db"))
    base = api.post("/api/v1/shifts",json=reference().model_dump()).json()
    run_id = base["summary"]["run_id"]
    body = dict(run_id=run_id, order_id="89518", execute=True)
    result = api.post(URL,json=body).json()
    assert len(result["trials"]) == 8 and all(t["added"]==0 for t in result["trials"])
    assert "tertahan" in result["verdict"]
    assert api.get("/api/v1/shifts/"+run_id).json() == base
    assert api.post(URL,json=dict(body, order_id="123")).status_code == 409
    assert api.post(URL,json=dict(body, run_id="f"*32)).status_code == 404
    assert api.post(URL,json=dict(body, picker_count=24)).status_code == 422
    assert len(api.get("/api/v1/shifts").json()) == 8


def test_picking_only_and_pilot(tmp_path):
    api = TestClient(create_app(database=tmp_path/"study.db"))
    s = api.post("/api/v1/shifts",json=dict(waves=["33871"],picker_count=1)).json()["summary"]
    req = dict(run_id=s["run_id"],order_id="92489",execute=True,allow_replenishment=True)
    result = api.post(URL,json=req).json()
    assert result["trials"][-1]["delivered"] == 84
    assert all(r["shipped_orders"] is None and not r["transfer"] for r in result["trials"])
    assert "tidak diuji" in result["verdict"]
    pilot = dict(wave="X",location="M-07-13",reference="A",size="7",quantity=3,on_hand=3)
    p = api.post("/api/v1/shifts",json=dict(waves=["X"],pilot=[pilot])).json()["summary"]
    assert api.post(URL,json=dict(req,run_id=p["run_id"])).status_code == 409


def test_refuse_ambiguous_execution_and_blocked_order(tmp_path):
    api = TestClient(create_app(database=tmp_path/"study.db"))
    assert api.post(URL,json=dict(order_id="89518",execute="true")).status_code == 422
    assert api.post(URL,json=dict(order_id="89518",allow_replenishment=1)).status_code == 422
    root = api.post("/api/v1/shifts",json=dict(waves=["42565"])).json()["summary"]
    body = dict(run_id=root["run_id"],order_id="122414",execute=True,allow_replenishment=True)
    result = api.post(URL,json=body).json()
    assert result["diagnosis"]["order"]["blocked"] and result["recommended_id"] is None
    assert result["trials"] == [] and len(api.get("/api/v1/shifts").json()) == 1


def test_replenishment_in_parent_does_not_authorize_expanded_inventory(tmp_path):
    api = TestClient(create_app(database=tmp_path/"study.db"))
    req = {**reference().model_dump(),"stock_policy":"replenish"}
    root = api.post("/api/v1/shifts",json=req).json()["summary"]
    result = api.post(URL,json=dict(run_id=root["run_id"],order_id="89518",execute=True)).json()
    assert max(row["delivered"] for row in result["trials"]) == 119
    assert all(row["added"] == 0 for row in result["trials"])
