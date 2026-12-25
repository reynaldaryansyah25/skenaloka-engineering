import pytest

from skenaloka_warehouse.data.catalog import catalog
from skenaloka_warehouse.data.quality import location_review


def test_location_review():
    d = catalog()
    queue = location_review(d)
    assert (queue["rows"], queue["waves"], len(queue["review"])) == (22979, 2283, 1616)
    assert all(d["waves"][num]["status"] == "blocked" for num in queue["review"])
    with pytest.raises(ValueError):
        location_review({**d, "audit": {**d["audit"], "waves": 0}})

from skenaloka_warehouse.contracts.shift import ShiftRequest
from skenaloka_warehouse.simulation.shift import simulate
from skenaloka_warehouse.simulation.verification import verify


def test_replay_proof():
    req = ShiftRequest(waves=["33871"], picker_count=1, outbound_enabled=True)
    a, b = simulate(req), simulate(req)
    assert a.summary.run_id != b.summary.run_id
    assert a.summary.report.provenance == verify(b)
    assert a.summary.kpis.delivered_units == 24
    a.events.reverse()
    with pytest.raises(ValueError):
        verify(a)
    b.summary.report.flow.orders[0].delivered += 1
    with pytest.raises(ValueError):
        verify(b)

import json
from pathlib import Path
import httpx

from skenaloka_warehouse.agent.tools import Assistant, LLMConfig
from skenaloka_warehouse.application.engineering import Engineering
from skenaloka_warehouse.contracts.engineering import ChatRequest
from skenaloka_warehouse.agent.order_study import reference


@pytest.mark.parametrize("answer", ["[0,1]", "Pesanan 9999", "[9999]", "outage", "write"])
def test_restricted_context(tmp_path, answer):
    service = Engineering(Path("data/sample/wave_33871"), tmp_path/"test.db")

    def respond(req):
        if answer == "outage":
            return httpx.Response(429)
        body = json.loads(req.content)
        assert [t["function"]["name"] for t in body["tools"]] == ["active_shift"]
        message = {"content": answer}
        if len(body["messages"]) == 2:
            message = {"tool_calls": [{"id":"probe","function":{"arguments":"{}",
                       "name":"experiment" if answer == "write" else "active_shift"}}]}
        return httpx.Response(200, json={"choices":[{"message":message}]})

    agent = Assistant(service, LLMConfig("https://provider.example", "stub", "fixture"), httpx.MockTransport(respond))
    payload = ChatRequest(action="chat", sample=reference().model_dump(), prompt="Pesanan #89518")
    for _ in range(2):
        result = agent.answer(payload)
        assert (result.mode == "llm") == (answer == "[0,1]")
        assert "9999" not in result.answer and "120 unit" in " ".join(result.evidence)
    assert "tidak ditemukan" in agent.answer(payload.model_copy(update={"prompt":"#123456"})).answer
    assert not service.shifts.history() and not service.store.recent(1)

def test_grouped_intervals():
    from skenaloka_warehouse.ml.picking import artifact, predict, preview
    report = artifact().evaluation.interval
    assert sum(v.count for v in report.segments.values()) == report.tested == 683
    assert all(0 <= v.covered <= v.count for v in report.segments.values())
    assert report.hits <= report.groups and report.calibration + report.tested == 893
    p = predict("42857")
    assert p.range_s[0] < p.estimated_s < p.range_s[1]
    assert preview(ShiftRequest(waves=["42857"], picker_count=2)).prediction is None

from skenaloka_warehouse.optimization.staffing import compare, Staffing


def test_staffing():
    scenario = ShiftRequest(waves=["33871","33168","33169"], strategy="two_opt",
                            release_interval_s=0, aisle_capacity=1)
    result = compare(Staffing(scenario=scenario, hourly_idr=36000))
    a, b = result.options[-2:]
    assert result.recommended == 3 and a.duration_s == b.duration_s == 501
    assert b.used == 3 and b.amount_idr > a.amount_idr == 15030
    assert not a.per_order_idr and not a.shipped
    two = compare(Staffing(scenario=reference(), max_pickers=2))
    assert all(opt.pickers >= 2 and opt.amount_idr is None for opt in two.options)
    assert scenario.picker_count == 3

def test_seeded_risk():
    from skenaloka_warehouse.optimization.risk import evaluate, Stress
    scenario = ShiftRequest(waves=["33871"], shift_duration_s=100)
    req = Stress(scenario=scenario, repeats=4)
    a = evaluate(req)
    assert a == evaluate(req) and a != evaluate(req.model_copy(update={"seed":1}))
    assert a.incomplete == a.overtime == 4 and a.p90_s >= a.median_s
    assert len(set(evaluate(Stress(scenario=scenario, repeats=4, spread_pct=0)).durations_s)) == 1
    with pytest.raises(ValueError):
        Stress(scenario=scenario, repeats=1000)

def test_snapshot_and_restore(tmp_path):
    from skenaloka_warehouse.infrastructure.persistence.snapshot import copy_checked
    src, backup, restored = [tmp_path/name for name in ("src.db","copy.db","restore.db")]
    service = Engineering(Path("data/sample/wave_33871"), src)
    before = service.shifts.run(reference())
    copy_checked(src, backup)
    copy_checked(backup, restored)
    with pytest.raises(FileExistsError):
        copy_checked(backup, src)
    after = Engineering(Path("data/sample/wave_33871"), restored).shifts.get(before.summary.run_id)
    assert verify(after) == before.summary.report.provenance


def test_monitor_and_read_only_studies(tmp_path):
    from fastapi.testclient import TestClient
    from skenaloka_warehouse.api.main import create_app
    client = TestClient(create_app(database=tmp_path/"test.db"))
    for route in ("staffing","risk"):
        payload = {"scenario":{"waves":["33871"]}}
        response = client.post("/api/v1/studies/"+route, json=payload)
        assert response.status_code == 200 and len(response.headers["X-Request-ID"]) == 32
    assert client.get("/api/v1/shifts").json() == []
    result = client.get("/api/v1/diagnostics").json()
    assert result["routes"]["POST /api/v1/studies/risk"]["p95_ms"] > 0
    assert "33871" not in str(result)

def test_pilot_field_periods():
    from skenaloka_warehouse.application.pilot import Input, reconcile
    from skenaloka_warehouse.data.shift import parse_export
    data = parse_export(Path("data/sample/pilot.csv").read_text())
    s = ShiftRequest(pilot=data, waves=["P001","P002","P003"])
    text = Path("data/sample/wms-synthetic.csv").read_text()
    req = Input(scenario=s, content=text, tolerance_s=3)
    r = reconcile(req)
    assert len(r.rows)==4 and r.adjusted_mae_s == 2 and r.within_tolerance
    lines = text.splitlines()
    lines[1], lines[2] = lines[2], lines[1]
    assert reconcile(req.model_copy(update={"content":"\n".join(lines)})).reordered
    for old, new in (("E41","E11"), ("+07:00",""), ("M-07-13","M-09-13"),
                     ("validation","calibration"), ("06-03","06-01"), ("WRRW1W","BAD")):
        with pytest.raises(ValueError):
            reconcile(req.model_copy(update={"content":text.replace(old,new)}))
