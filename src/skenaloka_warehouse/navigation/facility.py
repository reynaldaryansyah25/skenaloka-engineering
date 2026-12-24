"""Directed warehouse routes. Aisle identifiers describe half-aisles, L-01 to R-17."""
from collections import defaultdict
from itertools import pairwise

import networkx as nx

from ..contracts.replay import Layout, LayoutEdge, LayoutLocation, LayoutNode
from .graph import NavigationError

STAGING = "CC-08"


class Facility:
    def __init__(self, catalog: dict, closed=(), outbound=()):
        self.graph = nx.DiGraph()
        self.coords = {k: tuple(v) for k, v in catalog["points"].items()}
        self.locations = catalog["slots"]
        self.access = {}
        self.aisles = {}
        self.paths = {}
        self.distance = {}
        self.sections = set()
        self.corridors = {}
        self.closed = set(closed)
        self.outbound = set(outbound)

        def connect(a, b, section):
            d = self.heuristic(a, b)
            if section not in self.closed:
                self.graph.add_edge(a, b, weight=d, section=section)
                if section not in self.outbound:
                    self.graph.add_edge(b, a, weight=d, section=section)

        for prefix in ("LC", "CC", "RC"):
            points = sorted(i for i in self.coords if i.startswith(prefix))
            self.corridors[prefix] = [self.coords[points[0]], self.coords[points[-1]]]
            for a, b in pairwise(points):
                connect(a, b, prefix)

        # Pair the 32 shelf faces back-to-back. Nearest-coordinate lookup alone
        # misassigns the wider lane alongside staging.
        faces = sorted({y for x, y, z in self.locations.values() if z == 1})
        lanes = {y: f"{1 + (i+1)//2:02d}" for i, y in enumerate(faces)}
        stops = defaultdict(set)
        for loc, (x, y, level) in self.locations.items():
            lane = lanes[y]
            side = "L" if x < 403 else "R"
            section = f"{side}-{lane}"
            access = f"CC-{lane}" if x == 403 else f"{section}@{x}"
            self.access[loc] = access
            self.aisles[loc] = "CC" if x == 403 else section
            if x != 403:
                self.coords[access] = (x, self.coords[f"CC-{lane}"][1])
                stops[section].add(access)
        for section, nodes in stops.items():
            side, lane = section.split("-")
            self.sections.add(section)
            center, outer = f"CC-{lane}", f"{side}C-{lane}"
            self.corridors[section] = [self.coords[center], self.coords[outer]]
            ordered = sorted(nodes, key=lambda node: self.heuristic(center, node))
            for a, b in pairwise([center, *ordered, outer]):
                connect(a, b, section)
        if (self.closed | self.outbound) - self.sections or self.closed & self.outbound:
            raise NavigationError("Kode lorong atau kombinasi arah tidak valid.")
        reachable = nx.descendants(self.graph, STAGING) & nx.ancestors(self.graph, STAGING)
        self.available = {loc for loc, node in self.access.items() if node in reachable or node == STAGING}

    def heuristic(self, a, b):
        x, y = self.coords[a]
        u, v = self.coords[b]
        return abs(x-u) + abs(y-v)

    def path(self, a, b):
        if (a, b) not in self.paths:
            path = nx.astar_path(self.graph, a, b, heuristic=self.heuristic, weight="weight")
            self.paths[a, b] = path
            self.distance[a, b] = sum(self.heuristic(u, v) for u, v in pairwise(path))
        return self.paths[a, b]

    def cost(self, a, b):
        self.path(a, b)
        return self.distance[a, b]

    def legs(self, a, b):
        # One resource at a time. An access stop retains its aisle until exit.
        from itertools import groupby
        for lane, edges in groupby(pairwise(self.path(a, b)), key=lambda e: self.graph.edges[e]["section"]):
            chain = list(edges)
            nodes = [chain[0][0], *(v for _, v in chain)]
            yield lane, nodes, sum(self.heuristic(u, v) for u, v in chain)

    def layout(self, locations, visited):
        nodes = sorted({STAGING, *visited, *(self.access[loc] for loc in locations)})
        return Layout(zone=" · ".join(sorted({loc.split("-")[0] for loc in locations})), staging_node_id=STAGING,
                      nodes=[LayoutNode(id=k, x=self.coords[k][0], y=self.coords[k][1], level=1) for k in nodes],
                      edges=[LayoutEdge(start=u, end=v) for u, v in sorted(self.graph.subgraph(nodes).edges)],
                      locations=[LayoutLocation(id=k, x=self.locations[k][0], y=self.locations[k][1],
                                               level=self.locations[k][2], access_node_id=self.access[k])
                                 for k in sorted(locations)])
