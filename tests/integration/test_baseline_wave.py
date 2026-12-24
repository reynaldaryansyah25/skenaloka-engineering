import json
import unittest
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory

from pydantic import ValidationError

from skenaloka_warehouse.contracts.events import EVENT_ADAPTER, Movement, PickCompleted, event_json_schema
from skenaloka_warehouse.data.loader import load_snapshot
from skenaloka_warehouse.experiments.runner import execute_baseline
from skenaloka_warehouse.simulation.engine import BaselineScenario, SimulationError, run_baseline


ROOT = Path(__file__).resolve().parents[2]
SAMPLE = ROOT / "data" / "sample" / "wave_33871"
SCENARIO_FILE = ROOT / "scenarios" / "warehouse" / "baseline.json"


class BaselineWaveTests(unittest.TestCase):
    def setUp(self) -> None:
        self.scenario = BaselineScenario.model_validate_json(SCENARIO_FILE.read_text(encoding="utf-8"))
        self.snapshot = load_snapshot(SAMPLE, wave_number=self.scenario.wave_number)

    def test_completes_the_wave_and_reconciles_route_time_and_stock(self) -> None:
        result = run_baseline(self.snapshot, self.scenario, run_id="baseline-test")
        self.assertEqual(result.kpis.ordered_units, 24)
        self.assertEqual(result.kpis.picked_units, 24)
        self.assertEqual(result.kpis.delivered_units, 24)
        self.assertEqual(result.kpis.backlog_units, 0)
        self.assertEqual(result.kpis.peak_cart_load_units, 24)
        self.assertEqual(result.kpis.visited_picking_locations, 4)
        self.assertEqual(result.kpis.distance_source_units, 1286)
        self.assertAlmostEqual(result.kpis.walking_time_s, 128.6)
        self.assertAlmostEqual(result.kpis.picking_time_s, 48.0)
        self.assertAlmostEqual(result.kpis.makespan_s, 176.6)
        self.assertAlmostEqual(result.kpis.throughput_units_per_hour, 24 * 3600 / 176.6)
        self.assertAlmostEqual(result.kpis.picker_utilization_fraction, 1)
        self.assertTrue(result.kpis.returned_to_staging)

        self.assertEqual(len(result.events), 20)
        self.assertEqual(result.events[0].event_type, "WAVE_ASSIGNED")
        self.assertEqual(result.events[0].sim_time_s, 0)
        self.assertEqual([event.sequence for event in result.events], list(range(1, 21)))
        times = [event.sim_time_s for event in result.events]
        self.assertEqual(times, sorted(times))
        self.assertEqual(result.events[-1].event_type, "WAVE_COMPLETED")
        self.assertEqual(result.events[-1].payload.cart_load_units, 0)
        self.assertEqual(result.events[-1].payload.staging_node_id, "CC-08")

        arrivals = [
            event.payload for event in result.events
            if isinstance(event, Movement) and event.event_type == "MOVE_COMPLETED"
        ]
        self.assertEqual(
            [move.to_node_id for move in arrivals],
            ["access@484", "access@534", "access@550", "access@566", "CC-08"],
        )
        self.assertEqual(arrivals[0].from_node_id, "CC-08")
        self.assertEqual(arrivals[-1].phase, "return_to_staging")
        self.assertEqual(arrivals[-1].path_node_ids[-1], "CC-08")
        picks = [event.payload for event in result.events if isinstance(event, PickCompleted)]
        self.assertEqual([pick.quantity for pick in picks], [7, 3, 8, 6])
        self.assertEqual([pick.cart_load_units for pick in picks], [7, 10, 18, 24])
        self.assertEqual([pick.stock_remaining_units for pick in picks], [11, 15, 10, 12])
        self.assertEqual(sum(level.quantity for level in result.final_stock), 48)
        self.assertEqual(sum(level.quantity for level in self.snapshot.initial_stock), 72)

    def test_repeating_the_run_is_deterministic_and_timing_uses_configuration(self) -> None:
        original = run_baseline(self.snapshot, self.scenario, run_id="repeat")
        self.assertEqual(original, run_baseline(self.snapshot, self.scenario, run_id="repeat"))
        faster = BaselineScenario.model_validate({
            **self.scenario.model_dump(), "walking_speed_source_units_per_s": Decimal("20"),
        })
        recalculated = run_baseline(self.snapshot, faster, run_id="faster")
        self.assertEqual(recalculated.kpis.delivered_units, 24)
        self.assertAlmostEqual(recalculated.kpis.makespan_s, 112.3)

    def test_runner_writes_a_valid_trace_and_kpis_for_each_run(self) -> None:
        with TemporaryDirectory() as temporary:
            output = Path(temporary)
            first = execute_baseline(SCENARIO_FILE, SAMPLE, output)
            second = execute_baseline(SCENARIO_FILE, SAMPLE, output)
            self.assertNotEqual(first.name, second.name)
            self.assertEqual(set(output.iterdir()), {first, second})
            summary = json.loads((first / "summary.json").read_text(encoding="utf-8"))
            events = [
                EVENT_ADAPTER.validate_json(line)
                for line in (first / summary["events_file"]).read_text(encoding="utf-8").splitlines()
            ]
            self.assertEqual({event.run_id for event in events}, {summary["run_id"]})
            self.assertEqual(summary["event_count"], len(events))
            self.assertEqual(summary["kpis"]["delivered_units"], events[-1].payload.delivered_units)
            self.assertEqual(summary["kpis"]["makespan_s"], events[-1].sim_time_s)

    def test_cart_capacity_below_wave_demand_yields_no_output(self) -> None:
        with TemporaryDirectory() as temporary:
            directory = Path(temporary)
            path = directory / "too-small.json"
            path.write_text(json.dumps({
                **self.scenario.model_dump(mode="json"), "cart_capacity_units": 23,
            }), encoding="utf-8")
            output = directory / "runs"
            with self.assertRaisesRegex(SimulationError, "cart capacity is 23"):
                execute_baseline(path, SAMPLE, output)
            self.assertFalse(output.exists())

    def test_exported_schema_matches_contract_and_checks_event_payload(self) -> None:
        saved = ROOT / "contracts" / "v1" / "event.schema.json"
        self.assertEqual(json.loads(saved.read_text(encoding="utf-8")), event_json_schema())
        result = run_baseline(self.snapshot, self.scenario, run_id="schema")
        with self.assertRaises(ValidationError):
            EVENT_ADAPTER.validate_python({**result.events[0].model_dump(), "event_type": "PICK_COMPLETED"})
