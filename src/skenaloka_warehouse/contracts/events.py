"""Version 1 of the simulation event trace."""

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, NonNegativeFloat, NonNegativeInt, PositiveInt, TypeAdapter


class _EventModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True, allow_inf_nan=False)


class _Event(_EventModel):
    schema_version: Literal["1.0"]
    run_id: str = Field(min_length=1)
    sequence: PositiveInt
    sim_time_s: NonNegativeFloat
    entity_id: str = Field(min_length=1)


class WaveAssignedPayload(_EventModel):
    wave_number: str
    staging_node_id: str
    ordered_units: PositiveInt
    cart_capacity_units: PositiveInt


class MovementPayload(_EventModel):
    phase: Literal["to_pick", "return_to_staging"]
    from_node_id: str
    to_node_id: str
    path_node_ids: tuple[str, ...] = Field(min_length=2)
    distance_source_units: NonNegativeFloat
    duration_s: NonNegativeFloat


class PickPayload(_EventModel):
    location_id: str
    access_node_id: str
    reference: str
    size: str
    quantity: PositiveInt
    duration_s: NonNegativeFloat


class PickCompletedPayload(PickPayload):
    stock_remaining_units: NonNegativeInt
    cart_load_units: PositiveInt


class WaveCompletedPayload(_EventModel):
    wave_number: str
    staging_node_id: str
    delivered_units: PositiveInt
    cart_load_units: Literal[0]


class WaveAssigned(_Event):
    event_type: Literal["WAVE_ASSIGNED"]
    payload: WaveAssignedPayload


class Movement(_Event):
    event_type: Literal["MOVE_STARTED", "MOVE_COMPLETED"]
    payload: MovementPayload


class PickStarted(_Event):
    event_type: Literal["PICK_STARTED"]
    payload: PickPayload


class PickCompleted(_Event):
    event_type: Literal["PICK_COMPLETED"]
    payload: PickCompletedPayload


class WaveCompleted(_Event):
    event_type: Literal["WAVE_COMPLETED"]
    payload: WaveCompletedPayload


SimulationEvent = Annotated[
    WaveAssigned | Movement | PickStarted | PickCompleted | WaveCompleted,
    Field(discriminator="event_type"),
]
EVENT_ADAPTER: TypeAdapter[SimulationEvent] = TypeAdapter(SimulationEvent)


def event_json_schema() -> dict[str, Any]:
    """Return the JSON Schema used to share the trace with other clients."""
    return {
        "$schema": "https://json-schema.org/draft/2020-12/schema",
        "title": "Skenaloka simulation event v1",
        **EVENT_ADAPTER.json_schema(mode="serialization"),
    }
