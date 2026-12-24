import unittest
from dataclasses import replace
from decimal import Decimal
from pathlib import Path

from skenaloka_warehouse.data.loader import load_snapshot
from skenaloka_warehouse.domain.models import Position
from skenaloka_warehouse.navigation.graph import NavigationError, build_block_m_graph


SAMPLE = Path(__file__).resolve().parents[2] / "data" / "sample" / "wave_33871"
CENTRAL = ("CC-08", "CC-09", "CC-10", "CC-11", "CC-12", "CC-13")


class NavigationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.snapshot = load_snapshot(SAMPLE, wave_number="33871")

    def test_routes_from_staging_and_back_for_all_pick_locations(self) -> None:
        navigation = build_block_m_graph(self.snapshot)
        self.assertEqual(navigation.staging_node, "CC-08")
        expected = {
            "M-07-13": ("access@484", 561),
            "M-06-13": ("access@534", 611),
            "M-06-12": ("access@550", 627),
            "M-06-11": ("access@566", 643),
        }
        self.assertEqual(set(navigation.access_nodes), set(expected))
        for location, (node, distance) in expected.items():
            with self.subTest(location=location):
                there = navigation.route_to_location(location)
                self.assertEqual(there.node_ids[: len(CENTRAL)], CENTRAL)
                self.assertEqual(there.node_ids[-1], node)
                self.assertEqual(there.distance_source_units, Decimal(distance))
                back = navigation.shortest_route(node, navigation.staging_node)
                self.assertEqual(back.node_ids, there.node_ids[::-1])
                self.assertEqual(back.distance_source_units, there.distance_source_units)

    def test_access_nodes_are_on_the_corridor_and_support_travel_between_racks(self) -> None:
        navigation = build_block_m_graph(self.snapshot)
        self.assertEqual(navigation.network.number_of_nodes(), 11)
        self.assertEqual(navigation.network.number_of_edges(), 10)
        first = navigation.access_nodes["M-07-13"]
        last = navigation.access_nodes["M-06-11"]
        self.assertEqual(navigation.network.nodes[first]["position"], Position(Decimal(484), Decimal(1111), 1))
        self.assertEqual(navigation.network.nodes[last]["position"], Position(Decimal(566), Decimal(1111), 1))
        self.assertEqual(navigation.shortest_route(first, last).distance_source_units, Decimal(82))
        for start, end in navigation.network.edges:
            a = navigation.network.nodes[start]["position"]
            b = navigation.network.nodes[end]["position"]
            self.assertTrue((a.x == b.x) ^ (a.y == b.y))
            self.assertEqual(a.level, b.level)

    def test_keeps_the_existing_wave_quantity(self) -> None:
        build_block_m_graph(self.snapshot)
        self.assertEqual(self.snapshot.wave.ordered_units, 24)
        self.assertEqual(self.snapshot.wave.units_to_pick, 24)

    def test_rejects_a_missing_corridor_anchor(self) -> None:
        points = tuple(point for point in self.snapshot.navigation_points if point.label != "CC-12")
        with self.assertRaisesRegex(NavigationError, "missing corridor points: CC-12"):
            build_block_m_graph(replace(self.snapshot, navigation_points=points))

    def test_rejects_a_pick_outside_the_aisle(self) -> None:
        locations = tuple(
            replace(location, position=Position(location.position.x, Decimal(631), 1))
            if location.location_id == "M-07-13" else location
            for location in self.snapshot.locations
        )
        with self.assertRaisesRegex(NavigationError, "M-07-13.*outside the mapped block M aisle"):
            build_block_m_graph(replace(self.snapshot, locations=locations))
