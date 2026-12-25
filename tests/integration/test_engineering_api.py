import json
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
from fastapi.testclient import TestClient

from skenaloka_warehouse.agent.tools import Assistant, LLMConfig
from skenaloka_warehouse.api.main import create_app
from skenaloka_warehouse.application.engineering import Engineering
from skenaloka_warehouse.contracts.engineering import ChatRequest, RunRequest
from skenaloka_warehouse.contracts.replay import ReplayBundle
from skenaloka_warehouse.ml.forecast import evaluate_forecast


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "data/sample/wave_33871"
HISTORY = ROOT / "data/sample/daily_order_observations.csv"


class EngineeringAPITests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.database = self.root / "runs.sqlite3"
        self.client = TestClient(create_app(source=SOURCE, database=self.database, forecast_path=HISTORY))

    def test_compare_and_reopen_runs_in_new_application(self):
        baseline = self.client.post("/api/v1/runs", json={})
        alternative = self.client.post("/api/v1/runs", json={"strategy": "farthest_first"})
        self.assertEqual((baseline.status_code, alternative.status_code), (201, 201))
        base = ReplayBundle.model_validate(baseline.json())
        alt = ReplayBundle.model_validate(alternative.json())
        self.assertEqual(base.summary.kpis.delivered_units, 24)
        self.assertEqual(base.summary.kpis.makespan_s, 176.6)
        self.assertEqual(base.summary.kpis.distance_source_units, 1286)
        self.assertNotEqual([e for e in base.events if e.event_type == "PICK_COMPLETED"][0].payload.location_id,
                            [e for e in alt.events if e.event_type == "PICK_COMPLETED"][0].payload.location_id)
        ids = {"baseline_id": base.summary.run_id, "alternative_id": alt.summary.run_id}
        comparison = self.client.get("/api/v1/compare", params=ids).json()
        self.assertEqual(comparison["makespan_delta_s"], 0)
        self.assertEqual(comparison["distance_delta_source_units"], 0)
        restarted = TestClient(create_app(source=SOURCE, database=self.database, forecast_path=HISTORY))
        self.assertEqual(restarted.get(f"/api/v1/runs/{base.summary.run_id}").json(), baseline.json())
        self.assertEqual(restarted.get("/api/v1/runs/missing").status_code, 404)
        self.assertEqual(restarted.get("/api/v1/runs").json()[0]["run_id"], alt.summary.run_id)

    def test_multi_picker_reservations_and_capacity(self):
        response = self.client.post("/api/v1/runs", json={"picker_count": 3, "cart_capacity_units": 8})
        self.assertEqual(response.status_code, 201, response.text)
        run = ReplayBundle.model_validate(response.json())
        self.assertEqual(run.summary.kpis.delivered_units, 24)
        self.assertEqual(sum(stock.quantity for stock in run.summary.final_stock), 48)
        self.assertEqual(sum(stock.quantity for stock in run.summary.initial_stock), 72)
        self.assertLessEqual(run.summary.kpis.peak_cart_load_units, 8)
        completed = [event for event in run.events if event.event_type == "WAVE_COMPLETED"]
        self.assertEqual(len(completed), 3)
        self.assertEqual(sum(event.payload.delivered_units for event in completed), 24)
        self.assertEqual([e.sim_time_s for e in run.events], sorted(e.sim_time_s for e in run.events))
        self.assertEqual(self.client.post("/api/v1/runs", json={"picker_count": 2, "cart_capacity_units": 10}).status_code, 409)
        self.assertEqual(self.client.post("/api/v1/runs", json={"picker_count": 6}).status_code, 422)

    def test_concurrent_runs_use_isolated_stock_and_persist_each_result(self):
        service = Engineering(SOURCE, self.database)
        with ThreadPoolExecutor(max_workers=4) as executor:
            results = list(executor.map(lambda _: service.run(RunRequest(picker_count=3)), range(4)))
        self.assertEqual(len({item.summary.run_id for item in results}), 4)
        self.assertTrue(all(item.summary.kpis.delivered_units == 24 for item in results))
        self.assertEqual(len(service.store.recent()), 4)

    def test_historical_backtest_withholds_operational_forecast(self):
        report = self.client.get("/api/v1/forecast").json()
        self.assertEqual(report["observed_days"], 178)
        self.assertEqual(report["missing_days"], 110)
        self.assertEqual(report["status"], "calendar_unverified")
        self.assertIsNone(report["predicted_units"])
        self.assertEqual({row['name'] for row in report['scores']}, {"mean_7", "ridge"})
        calendar = self.root / "complete.csv"
        calendar.write_text("date,units\n" + "".join(f"{date(2026, 1, 1) + timedelta(days=i)},{i % 7}\n" for i in range(40)))
        validated = evaluate_forecast(calendar, calendar_verified=True)
        self.assertEqual(validated.status, "ready")
        self.assertEqual(validated.next_date, date(2026, 2, 10))
        self.assertIsNotNone(validated.predicted_units)

    def test_local_assistant_and_model_tool_call(self):
        result = self.client.post("/api/v1/assistant", json={"action": "inspect"})
        self.assertIn("24 unit", result.json()["answer"])
        self.assertEqual(self.client.post("/api/v1/assistant", json={"action": "chat", "prompt": "Status?"}).status_code, 503)
        payloads = []

        def provider(request: httpx.Request) -> httpx.Response:
            payloads.append(json.loads(request.content))
            if len(payloads) == 1:
                message = {"content": None, "tool_calls": [{"id": "call-1", "type": "function",
                    "function": {"name": "inspect", "arguments": '{}'}}]}
            else:
                message = {"content": "Wave memuat 24 unit."}
            return httpx.Response(200, json={"choices": [{"message": message}]})

        service = Engineering(SOURCE, self.database)
        assistant = Assistant(service, LLMConfig("https://provider.example/v1", "test", "test-key"), httpx.MockTransport(provider))
        answer = assistant.answer(ChatRequest(action="chat", prompt="Periksa wave"))
        self.assertEqual(answer.mode, "llm")
        self.assertEqual(payloads[1]["messages"][-1]["tool_call_id"], "call-1")
        self.assertIsInstance(assistant._call_tool("experiment", '{"picker_count": 2}'), str)
        self.assertFalse(answer.run_ids)
        self.assertFalse(service.store.recent(1))
        self.assertIn("24 unit", answer.evidence[0])
