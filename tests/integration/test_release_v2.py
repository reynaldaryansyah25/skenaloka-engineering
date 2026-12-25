import json
from itertools import pairwise
from pathlib import Path
import httpx
import pytest
from fastapi.testclient import TestClient

from skenaloka_warehouse.agent.tools import Assistant, LLMConfig, AssistantUnavailable
from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.application.engineering import Engineering
from skenaloka_warehouse.contracts.engineering import ChatRequest
from skenaloka_warehouse.contracts.shift import ShiftRequest, ShiftReplay


def test_local_api_guards_and_no_side_effects(tmp_path):
    client = TestClient(create_app(database=tmp_path/"test.db"))
    url = "/api/v1/shifts"
    job = dict(waves=["33785"])
    assert client.post(url, json=job, headers={"Sec-Fetch-Site":"cross-site"}).status_code == 403
    assert client.post(url, content=json.dumps(job), headers={"Content-Type":"text/plain"}).status_code == 415
    assert client.post(url, json=dict(waves=["33785"], note="a"*524288)).status_code == 413
    for change in ({"active_wave_limit":-1},{"transfer_mode":"agv"},{"packing_resume_after_s":10},
                   {"picker_count":1,"second_staging":True},{"stagger_s":4001},{"transfer_mode":"other"},
                   {"unknown_field":1},{"transfer_s":"Infinity"}):
        assert client.post(url,json={**job,**change}).status_code == 422
    assert client.post(url+"/compare/other",json=job).status_code == 422
    assert client.post("/api/v1/assistant",json={"action":"delete_shift"}).status_code==422
    result=client.get(url)
    assert result.json()==[] and result.headers["cache-control"]=="no-store"


def test_ml_and_order_tools_return_local_evidence_without_writes(tmp_path):
    from skenaloka_warehouse.agent.order_study import reference
    svc = Engineering(Path("data/sample/wave_33871"), tmp_path/"ai.db")
    run = svc.shifts.run(reference()).summary.run_id
    def provider(req):
        body=json.loads(req.content)
        assert {"diagnose_order","predict_picking"} <= {t["function"]["name"] for t in body["tools"]}
        calls = [("diagnose_order",dict(run_id=run,order_id="89518")), ("predict_picking",dict(number="42857"))]
        answer = {"content":"Hasil uji."}
        if len(body["messages"]) == 2:
            answer = {"content":None, "tool_calls":[{"id":name,"type":"function",
                      "function":{"name":name,"arguments":json.dumps(args)}} for name,args in calls]}
        return httpx.Response(200,json={"choices":[{"message":answer}]})
    agent = Assistant(svc,LLMConfig("https://provider.example/v1","mock","fixture-only"),httpx.MockTransport(provider))
    result = agent.answer(ChatRequest(action="chat",prompt="Periksa pesanan dan prediksi wave."))
    assert result.run_ids == [run] and len(svc.shifts.history()) == 1
    assert "615.7" in " ".join(result.evidence) and "120 unit" in " ".join(result.evidence)


def test_bounded_model_investigation(tmp_path):
    svc = Engineering(Path("data/sample/wave_33871"), tmp_path/"qa.db")
    base = svc.shifts.run(ShiftRequest(waves=["33785"],outbound_enabled=True)).summary.run_id
    def provider(req):
        body=json.loads(req.content)
        assert "test_recommendation" not in {item["function"]["name"] for item in body["tools"]}
        answer={"content":"Periksa hasil tercatat."}
        if len(body["messages"])==2:
            answer = {"content":None, "tool_calls":[{"id":"check", "type":"function",
                "function":{"name":"investigate_shift","arguments":json.dumps({"run_id":base})}}]}
        return httpx.Response(200,json={"choices":[{"message":answer}]})
    cfg = LLMConfig("https://provider.example/v1","mock","fixture-only")
    agent=Assistant(svc,cfg,httpx.MockTransport(provider))
    answer=agent.answer(ChatRequest(action="chat",prompt="Periksa shift"))
    assert answer.run_ids==[base] and answer.evidence and "4/4" in answer.evidence[0]
    assert isinstance(agent._call_tool("delete_shift","{}"),str)
    assert isinstance(agent._call_tool("investigate_shift",json.dumps({"action":"experiment","run_id":base})),str)
    assert len(svc.shifts.history())==1
    def empty(_):
        return httpx.Response(200,json={"choices":[{"message":{"content":"No evidence"}}]})
    with pytest.raises(AssistantUnavailable):
        Assistant(svc,cfg,httpx.MockTransport(empty)).answer(ChatRequest(action="chat",prompt="Periksa shift"))


@pytest.mark.parametrize("name",["order","manual","incident","automated","consolidation","suggestion"])
def test_public_replay_invariants(name):
    run=ShiftReplay.model_validate_json(Path(f"apps/web/public/demo/{name}.json").read_bytes())
    s, events=run.summary, run.events
    assert s.kpis.ordered_units==s.kpis.delivered_units+s.kpis.backlog_units
    f=s.report.flow
    assert sum(o.delivered for o in f.orders)==f.shipped+f.waiting==s.kpis.delivered_units
    assert all((not o.shipped) or (o.verified and o.required==o.shipped==o.delivered) for o in f.orders)
    assert all(0<=x.quantity for x in s.final_stock)
    assert all(a.sim_time_s<=b.sim_time_s for a,b in pairwise(events))
    assert all(0<=a.start<=a.end<=s.kpis.makespan_s for a in f.stages)
    assert s.report.operations.shipped_orders==sum(a.stage=="shipped" for a in f.stages)
    assert s.kpis.peak_cart_load_units<=s.scenario.cart_capacity_units
