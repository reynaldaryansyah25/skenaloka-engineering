import csv
import shutil
import tempfile
import unittest
from collections import Counter
from datetime import datetime
from decimal import Decimal
from pathlib import Path

from skenaloka_warehouse.data.loader import DatasetValidationError, load_snapshot
from skenaloka_warehouse.domain.models import SKU


SAMPLE_DIRECTORY = Path(__file__).resolve().parents[2] / "data" / "sample" / "wave_33871"
WAVE_NUMBER = "33871"


class DatasetLoaderTests(unittest.TestCase):
    def setUp(self) -> None:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.sample = Path(temporary.name) / "sample"
        shutil.copytree(SAMPLE_DIRECTORY, self.sample)

    def _replace_values(
        self, filename: str, updates: dict[int, dict[str, str]], *, delimiter: str = ";"
    ) -> None:
        path = self.sample / filename
        with path.open(encoding="utf-8-sig", newline="") as file:
            reader = csv.DictReader(file, delimiter=delimiter)
            fieldnames = reader.fieldnames
            rows = list(reader)
        for index, fields in updates.items():
            rows[index].update(fields)
        with path.open("w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, fieldnames, delimiter=delimiter)
            writer.writeheader()
            writer.writerows(rows)

    def test_reconciles_wave_33871(self) -> None:
        snapshot = load_snapshot(self.sample, wave_number=WAVE_NUMBER)
        wave = snapshot.wave

        self.assertEqual(wave.number, WAVE_NUMBER)
        self.assertEqual(wave.ordered_units, 24)
        self.assertEqual(wave.units_to_pick, 24)
        self.assertEqual({line.order_number for line in wave.order_lines}, {"92489"})
        self.assertEqual({line.created_at for line in wave.order_lines}, {datetime(2023, 1, 25, 7, 36)})
        self.assertEqual(
            {line.sku: line.quantity for line in wave.order_lines},
            {
                SKU("WRRW1W", Decimal("9")): 7,
                SKU("WRRW1W", Decimal("9.5")): 6,
                SKU("WRRW1W", Decimal("10")): 8,
                SKU("WRRW1W", Decimal("10.5")): 3,
            },
        )
        self.assertEqual(len(wave.pick_tasks), 24)
        self.assertEqual(wave.pick_tasks[0].location_id, "M-07-13")
        self.assertEqual(wave.pick_tasks[-1].location_id, "M-06-11")
        self.assertEqual(
            Counter(task.location_id for task in wave.pick_tasks),
            {"M-07-13": 7, "M-06-13": 3, "M-06-12": 8, "M-06-11": 6},
        )
        self.assertEqual(len(snapshot.locations), 30)
        self.assertEqual(len(snapshot.navigation_points), 7)
        self.assertEqual(snapshot.stock_policy, "random_storage")
        self.assertEqual(len(snapshot.initial_stock), 4)
        self.assertTrue(all(level.quantity == 18 for level in snapshot.initial_stock))
        self.assertEqual(snapshot, load_snapshot(self.sample, wave_number=WAVE_NUMBER))

    def test_reports_unknown_pick_location_with_source_line(self) -> None:
        self._replace_values("Picking_Wave.csv", {0: {"locations": "UNKNOWN"}})
        with self.assertRaisesRegex(DatasetValidationError, r"Picking_Wave\.csv:2: unknown storage location"):
            load_snapshot(self.sample, wave_number=WAVE_NUMBER)

    def test_rejects_mismatched_skus_even_when_total_quantity_matches(self) -> None:
        self._replace_values(
            "Customer_Order.csv", {0: {"quantity (units)": "4"}, 1: {"quantity (units)": "7"}}
        )
        with self.assertRaisesRegex(DatasetValidationError, r"SKU WRRW1W/10\.5: ordered 4, to pick 3"):
            load_snapshot(self.sample, wave_number=WAVE_NUMBER)

    def test_rejects_insufficient_stock_at_a_pick_location(self) -> None:
        self._replace_values(
            "Random_Storage.csv", {3: {f"col_{index}": "" for index in range(7, 19)}}, delimiter=","
        )
        with self.assertRaisesRegex(DatasetValidationError, r"M-07-13: need 7, available 6"):
            load_snapshot(self.sample, wave_number=WAVE_NUMBER)

    def test_reports_blank_order_size(self) -> None:
        self._replace_values("Customer_Order.csv", {0: {"Size (US)": ""}})
        with self.assertRaisesRegex(DatasetValidationError, r"Customer_Order\.csv:2: empty 'Size \(US\)'"):
            load_snapshot(self.sample, wave_number=WAVE_NUMBER)

    def test_rejects_nonpositive_quantity(self) -> None:
        self._replace_values("Picking_Wave.csv", {0: {"quantityToPick (units)": "0"}})
        with self.assertRaisesRegex(DatasetValidationError, r"Picking_Wave\.csv:2: .*positive quantity"):
            load_snapshot(self.sample, wave_number=WAVE_NUMBER)

    def test_rejects_wave_with_no_orders(self) -> None:
        with self.assertRaisesRegex(DatasetValidationError, r"Customer_Order\.csv: no orders for wave 99999"):
            load_snapshot(self.sample, wave_number="99999")
