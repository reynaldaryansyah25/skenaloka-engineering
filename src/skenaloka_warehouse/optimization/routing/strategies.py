"""Deterministic routing and workload assignment for the audited picking wave."""

from dataclasses import replace
from itertools import groupby
from typing import Literal

from ...domain.models import PickTask
from ...navigation.graph import WarehouseGraph

Strategy = Literal["source_order", "farthest_first"]


def assign_tasks(tasks: tuple[PickTask, ...], picker_count: int, capacity: int) -> list[list[PickTask]]:
    """Keep visits together where possible and split a visit only to fit capacity."""
    assignments: list[list[PickTask]] = [[] for _ in range(picker_count)]
    loads = [0] * picker_count
    for _, visit in groupby(tasks, key=lambda task: task.location_id):
        group = list(visit)
        total = sum(task.quantity for task in group)
        candidates = [i for i, assigned in enumerate(loads) if assigned + total <= capacity]
        if candidates:
            picker = min(candidates, key=loads.__getitem__)
            assignments[picker].extend(group)
            loads[picker] += total
            continue
        for task in group:
            remaining = task.quantity
            while remaining:
                picker = min(range(picker_count), key=loads.__getitem__)
                quantity = min(remaining, capacity - loads[picker])
                if quantity <= 0:
                    raise ValueError("picker capacity exhausted")
                assignments[picker].append(replace(task, quantity=quantity))
                loads[picker] += quantity
                remaining -= quantity
    return assignments


def order_tasks(tasks: list[PickTask], strategy: Strategy, navigation: WarehouseGraph) -> list[PickTask]:
    if strategy == "source_order":
        return tasks
    distances = {
        location: navigation.route_to_location(location).distance_source_units
        for location in dict.fromkeys(task.location_id for task in tasks)
    }
    return sorted(tasks, key=lambda task: (-distances[task.location_id], task.location_id))
