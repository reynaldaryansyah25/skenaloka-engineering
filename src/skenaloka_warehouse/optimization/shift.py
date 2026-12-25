"""Trip formation, slot reassignment and route heuristics on a directed graph."""
from collections import Counter

from ..navigation.facility import STAGING, Facility

Key = tuple[str, str, str]
Task = tuple[Key, int]


def slot_plan(demand: Counter, floor: Facility) -> dict[str, str]:
    """Rearrange complete bins on the same level, within the requested footprint."""
    frequency = Counter()
    for (loc, _, _), qty in demand.items():
        if loc in floor.available:
            frequency[loc] += qty
    moves = {}
    for level in range(1, 5):
        current = sorted(k for k in frequency if floor.locations[k][2] == level)
        by_volume = sorted(current, key=lambda k: -frequency[k])
        nearest = sorted(current, key=lambda k: floor.cost(STAGING, floor.access[k]) +
                         floor.cost(floor.access[k], STAGING))
        moves.update({a: b for a, b in zip(by_volume, nearest, strict=True) if a != b})
    return moves


def ordered(tasks: list[Task], strategy: str, floor: Facility, origin: str = STAGING) -> list[Task]:
    def node(task):
        return floor.access[task[0][0]]

    if strategy == "source_order":
        return tasks
    if strategy == "farthest_first":
        return sorted(tasks, key=lambda t: -floor.cost(origin, node(t)))
    remaining = list(tasks)
    route = []
    here = origin
    while remaining:
        best = min(remaining, key=lambda t: floor.cost(here, node(t)))
        remaining.remove(best)
        route.append(best)
        here = node(best)
    if strategy != "two_opt" or len(route) < 2:
        return route

    # Evaluate only changed edges. Keep all internal reversals for directed lanes.
    nodes = [origin, *map(node, route), origin]
    cost = floor.cost
    for _ in range(5):
        improved = False
        for i in range(len(route)-1):
            for j in range(i+2, len(route)+1):
                a, first, last, b = nodes[i], nodes[i+1], nodes[j], nodes[j+1]
                delta = cost(a,last)+cost(first,b)-cost(a,first)-cost(last,b)
                if floor.outbound:
                    delta += sum(cost(nodes[k+1],nodes[k])-cost(nodes[k],nodes[k+1]) for k in range(i+1,j))
                if delta < 0:
                    route[i:j] = reversed(route[i:j])
                    nodes[i+1:j+1] = reversed(nodes[i+1:j+1])
                    improved = True
        if not improved:
            break
    return route


def batch(tasks: list[Task], capacity: int, workers: int):
    """Fill carts in order, or split into near-equal workloads across workers."""
    from math import ceil
    limit = min(capacity, ceil(sum(n for _, n in tasks) / workers))
    trip, load = [], 0
    for key, qty in tasks:
        while qty:
            take = min(qty, limit - load)
            trip.append((key, take))
            load += take
            qty -= take
            if load == limit:
                yield trip
                trip, load = [], 0
    if trip:
        yield trip
