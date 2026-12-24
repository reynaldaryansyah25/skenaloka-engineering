"""Route picking tasks through the verified corridor topology of the MVP zone."""

import argparse
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from decimal import Decimal
from itertools import pairwise
from pathlib import Path
from types import MappingProxyType

import networkx as nx

from ..data.loader import DatasetValidationError, load_snapshot
from ..domain.models import Position, WarehouseSnapshot

_CENTRAL_CORRIDOR = ("CC-08", "CC-09", "CC-10", "CC-11", "CC-12", "CC-13")
_AISLE_EXIT = "RC-13"
_PICKING_RACK_ROWS = frozenset((1080, 1138))
_LEVEL = 1
_DISTANCE = "distance_source_units"


class NavigationError(ValueError):
    """A navigation point, picking location, or route is invalid for this layout."""


@dataclass(frozen=True, slots=True)
class Route:
    node_ids: tuple[str, ...]
    distance_source_units: Decimal


@dataclass(frozen=True, slots=True)
class WarehouseGraph:
    network: nx.Graph
    staging_node: str
    access_nodes: Mapping[str, str]

    def shortest_route(self, start_node: str, end_node: str) -> Route:
        """Find a path using the sum of the corridor segment lengths."""
        try:
            distance, nodes = nx.single_source_dijkstra(
                self.network, start_node, end_node, weight=_DISTANCE
            )
        except (nx.NodeNotFound, nx.NetworkXNoPath) as error:
            raise NavigationError(f"cannot route {start_node!r} to {end_node!r}: {error}") from error
        return Route(tuple(nodes), Decimal(distance))

    def route_to_location(self, location_id: str) -> Route:
        """Find a path from staging to the corridor point serving a rack slot."""
        if location_id not in self.access_nodes:
            raise NavigationError(f"no picking access point for {location_id!r}")
        return self.shortest_route(self.staging_node, self.access_nodes[location_id])


def _add_corridor(network: nx.Graph, labels: Sequence[str]) -> None:
    for start, end in pairwise(labels):
        first = network.nodes[start]["position"]
        second = network.nodes[end]["position"]
        distance = abs(second.x - first.x) + abs(second.y - first.y)
        network.add_edge(start, end, **{_DISTANCE: distance})


def build_block_m_graph(snapshot: WarehouseSnapshot) -> WarehouseGraph:
    """Build the level-one corridor from CC-08 to the right side of block M."""
    points = {point.label: point.position for point in snapshot.navigation_points}
    anchors = (*_CENTRAL_CORRIDOR, _AISLE_EXIT)
    missing = [label for label in anchors if label not in points]
    if missing:
        raise NavigationError(f"missing corridor points: {', '.join(missing)}")
    if any(points[label].level != _LEVEL for label in anchors):
        raise NavigationError("corridor points must be on level 1")

    central = [points[label] for label in _CENTRAL_CORRIDOR]
    if any(first.x != second.x or first.y >= second.y for first, second in pairwise(central)):
        raise NavigationError("CC-08 through CC-13 must follow the central corridor in ascending Y")

    aisle_start = central[-1]
    aisle_end = points[_AISLE_EXIT]
    if aisle_start.y != aisle_end.y or aisle_start.x >= aisle_end.x:
        raise NavigationError("CC-13 and RC-13 must form the eastward picking corridor")

    network = nx.Graph()
    network.add_nodes_from((label, {"position": points[label]}) for label in anchors)
    _add_corridor(network, _CENTRAL_CORRIDOR)

    storage = {location.location_id: location.position for location in snapshot.locations}
    access_nodes: dict[str, str] = {}
    aisle_access: dict[Decimal, str] = {}
    for location_id in dict.fromkeys(task.location_id for task in snapshot.wave.pick_tasks):
        position = storage.get(location_id)
        if (
            position is None
            or not location_id.startswith("M-")
            or position.level != _LEVEL
            or position.y not in _PICKING_RACK_ROWS
            or not aisle_start.x < position.x < aisle_end.x
        ):
            raise NavigationError(f"picking location {location_id!r} is outside the mapped block M aisle")

        if position.x not in aisle_access:
            node_id = f"access@{position.x.normalize():f}"
            aisle_access[position.x] = node_id
            network.add_node(node_id, position=Position(position.x, aisle_start.y, _LEVEL))
        access_nodes[location_id] = aisle_access[position.x]

    ordered_access = [aisle_access[x] for x in sorted(aisle_access)]
    _add_corridor(network, (_CENTRAL_CORRIDOR[-1], *ordered_access, _AISLE_EXIT))
    return WarehouseGraph(nx.freeze(network), _CENTRAL_CORRIDOR[0], MappingProxyType(access_nodes))


def _main() -> None:
    parser = argparse.ArgumentParser(description="Map the routes from staging to picking in block M.")
    parser.add_argument("source_dir", type=Path, help="directory containing the six source CSV files")
    parser.add_argument("--wave", required=True, help="wave number to map")
    args = parser.parse_args()

    try:
        snapshot = load_snapshot(args.source_dir, wave_number=args.wave)
        navigation = build_block_m_graph(snapshot)
        print(f"Wave {snapshot.wave.number} | staging {navigation.staging_node} | jarak dalam satuan sumber")
        for location, access_node in navigation.access_nodes.items():
            inbound = navigation.route_to_location(location)
            outbound = navigation.shortest_route(access_node, navigation.staging_node)
            nodes = " -> ".join(inbound.node_ids)
            round_trip = inbound.distance_source_units + outbound.distance_source_units
            print(f"{location}: {nodes} | pergi {inbound.distance_source_units:f} | PP {round_trip:f}")
    except (DatasetValidationError, NavigationError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    _main()
