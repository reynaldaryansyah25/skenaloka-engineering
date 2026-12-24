"""KPI calculation from completed simulation events."""

from dataclasses import dataclass
from math import fsum

from ...contracts.events import Movement, PickCompleted, SimulationEvent, WaveCompleted


@dataclass(frozen=True, slots=True)
class BaselineKPIs:
    ordered_units: int
    picked_units: int
    delivered_units: int
    backlog_units: int
    visited_picking_locations: int
    peak_cart_load_units: int
    distance_source_units: float
    walking_time_s: float
    picking_time_s: float
    makespan_s: float
    throughput_units_per_hour: float
    picker_utilization_fraction: float
    returned_to_staging: bool


def summarize(events: list[SimulationEvent], *, ordered_units: int, staging: str, picker_count: int) -> BaselineKPIs:
    moves = [event for event in events if isinstance(event, Movement) and event.event_type == "MOVE_COMPLETED"]
    picks = [event.payload for event in events if isinstance(event, PickCompleted)]
    completions = [event for event in events if isinstance(event, WaveCompleted)]
    final_moves = {event.entity_id: event.payload for event in moves}
    delivered = sum(event.payload.delivered_units for event in completions)
    makespan = max(event.sim_time_s for event in completions)
    walking_time = fsum(event.payload.duration_s for event in moves)
    picking_time = fsum(pick.duration_s for pick in picks)
    return BaselineKPIs(
        ordered_units=ordered_units,
        picked_units=sum(pick.quantity for pick in picks),
        delivered_units=delivered,
        backlog_units=ordered_units - delivered,
        visited_picking_locations=len({pick.location_id for pick in picks}),
        peak_cart_load_units=max(pick.cart_load_units for pick in picks),
        distance_source_units=fsum(event.payload.distance_source_units for event in moves),
        walking_time_s=walking_time,
        picking_time_s=picking_time,
        makespan_s=makespan,
        throughput_units_per_hour=delivered * 3600 / makespan,
        picker_utilization_fraction=fsum((walking_time, picking_time)) / (makespan * picker_count),
        returned_to_staging=all(
            move.phase == "return_to_staging" and move.to_node_id == staging for move in final_moves.values()
        ) and final_moves.keys() == {event.entity_id for event in completions},
    )
