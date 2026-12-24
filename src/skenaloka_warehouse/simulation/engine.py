"""SimPy warehouse wave execution from staging back to staging."""

from collections import Counter
from collections.abc import Generator
from dataclasses import dataclass
from decimal import Decimal
from itertools import groupby

import simpy
from pydantic import BaseModel, ConfigDict, Field, PositiveInt

from ..analytics.metrics.summary import BaselineKPIs, summarize
from ..contracts.events import EVENT_ADAPTER, SimulationEvent
from ..domain.models import PickTask, StockLevel, WarehouseSnapshot
from ..navigation.graph import WarehouseGraph, build_block_m_graph
from ..optimization.routing.strategies import Strategy, assign_tasks, order_tasks


class SimulationError(ValueError):
    """The snapshot and scenario cannot complete the baseline trip."""


class BaselineScenario(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)

    scenario_id: str = Field(min_length=1)
    wave_number: str = Field(min_length=1)
    picker_count: int = Field(ge=1, le=5)
    picker_id: str = Field(min_length=1)
    strategy: Strategy
    cart_capacity_units: PositiveInt
    walking_speed_source_units_per_s: Decimal = Field(gt=0)
    pick_time_s_per_unit: Decimal = Field(gt=0)


@dataclass(frozen=True, slots=True)
class BaselineResult:
    events: tuple[SimulationEvent, ...]
    kpis: BaselineKPIs
    final_stock: tuple[StockLevel, ...]


def run_baseline(
    snapshot: WarehouseSnapshot, scenario: BaselineScenario, *, run_id: str,
    navigation: WarehouseGraph | None = None,
) -> BaselineResult:
    """Run a wave with one trip per assigned picker and fresh inventory per run."""
    wave = snapshot.wave
    if scenario.wave_number != wave.number:
        raise SimulationError(f"scenario wave {scenario.wave_number} does not match snapshot wave {wave.number}")
    if not wave.pick_tasks or wave.ordered_units != wave.units_to_pick:
        raise SimulationError(f"wave {wave.number} must have a reconciled picking list")
    if wave.units_to_pick > scenario.cart_capacity_units * scenario.picker_count:
        raise SimulationError(
            f"wave {wave.number} needs {wave.units_to_pick} units; "
            f"cart capacity is {scenario.cart_capacity_units} per picker ({scenario.picker_count} pickers)"
        )

    navigation = navigation or build_block_m_graph(snapshot)
    staging = navigation.staging_node
    stock = {(level.location_id, level.sku): level.quantity for level in snapshot.initial_stock}
    reservations = Counter()
    for task in wave.pick_tasks:
        reservations[task.location_id, task.sku] += task.quantity
    for (location, sku), quantity in reservations.items():
        if stock.get((location, sku), 0) < quantity:
            raise SimulationError(f"insufficient stock for {sku.reference}/{sku.size} at {location}")

    events: list[SimulationEvent] = []
    environment = simpy.Environment(initial_time=Decimal(0))

    def emit(picker_id: str, event_type: str, **payload: object) -> None:
        event = EVENT_ADAPTER.validate_python({
            "schema_version": "1.0",
            "run_id": run_id,
            "sequence": len(events) + 1,
            "sim_time_s": environment.now,
            "entity_id": picker_id,
            "event_type": event_type,
            "payload": payload,
        })
        events.append(event)

    def move(picker: str, start: str, end: str, phase: str) -> Generator[simpy.Event, None, None]:
        route = navigation.shortest_route(start, end)
        duration = route.distance_source_units / scenario.walking_speed_source_units_per_s
        movement = {
            "phase": phase,
            "from_node_id": start,
            "to_node_id": end,
            "path_node_ids": route.node_ids,
            "distance_source_units": route.distance_source_units,
            "duration_s": duration,
        }
        emit(picker, "MOVE_STARTED", **movement)
        yield environment.timeout(duration)
        emit(picker, "MOVE_COMPLETED", **movement)

    def picker_process(picker: str, assigned_tasks: list[PickTask]) -> Generator[simpy.Event, None, None]:
        current = staging
        cart_load = 0
        emit(
            picker,
            "WAVE_ASSIGNED",
            wave_number=wave.number,
            staging_node_id=staging,
            ordered_units=sum(task.quantity for task in assigned_tasks),
            cart_capacity_units=scenario.cart_capacity_units,
        )

        for (location, sku), tasks in groupby(assigned_tasks, key=lambda task: (task.location_id, task.sku)):
            quantity = sum(task.quantity for task in tasks)
            key = (location, sku)
            access_node = navigation.access_nodes[location]
            if current != access_node:
                yield from move(picker, current, access_node, "to_pick")
                current = access_node

            duration = scenario.pick_time_s_per_unit * quantity
            pick = {
                "location_id": location,
                "access_node_id": access_node,
                "reference": sku.reference,
                "size": format(sku.size.normalize(), "f"),
                "quantity": quantity,
                "duration_s": duration,
            }
            emit(picker, "PICK_STARTED", **pick)
            yield environment.timeout(duration)
            stock[key] -= quantity
            cart_load += quantity
            emit(picker, "PICK_COMPLETED", **pick, stock_remaining_units=stock[key], cart_load_units=cart_load)

        yield from move(picker, current, staging, "return_to_staging")
        emit(
            picker,
            "WAVE_COMPLETED",
            wave_number=wave.number,
            staging_node_id=staging,
            delivered_units=cart_load,
            cart_load_units=0,
        )

    assignments = assign_tasks(wave.pick_tasks, scenario.picker_count, scenario.cart_capacity_units)
    processes = []
    for index, tasks in enumerate(assignments, start=1):
        if tasks:
            picker = scenario.picker_id if index == 1 else f"{scenario.picker_id}:{index}"
            processes.append(environment.process(picker_process(picker, order_tasks(tasks, scenario.strategy, navigation))))
    environment.run(until=environment.all_of(processes))
    return BaselineResult(
        events=tuple(events),
        kpis=summarize(events, ordered_units=wave.ordered_units, staging=staging, picker_count=scenario.picker_count),
        final_stock=tuple(StockLevel(location, sku, units) for (location, sku), units in stock.items()),
    )
