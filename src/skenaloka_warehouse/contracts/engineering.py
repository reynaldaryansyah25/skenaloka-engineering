"""Request and response contracts shared by the API and the assistant."""

from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from ..optimization.routing.strategies import Strategy


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class RunRequest(RequestModel):
    strategy: Strategy = "source_order"
    picker_count: int = Field(default=1, ge=1, le=5)
    cart_capacity_units: int = Field(default=24, ge=1, le=200)
    walking_speed_source_units_per_s: Decimal = Field(default=Decimal(10), ge=Decimal("0.1"), le=1000)
    pick_time_s_per_unit: Decimal = Field(default=Decimal(2), ge=Decimal("0.1"), le=120)


class InspectRequest(RequestModel):
    action: Literal["inspect"]


class CompareRequest(RequestModel):
    action: Literal["compare"]
    baseline_id: str = Field(min_length=1, max_length=64)
    alternative_id: str = Field(min_length=1, max_length=64)


class ExperimentRequest(RequestModel):
    action: Literal["experiment"]
    scenario: RunRequest


class ChatRequest(RequestModel):
    action: Literal["chat"]
    prompt: str = Field(min_length=1, max_length=2000)


class ShiftToolRequest(RequestModel):
    action: Literal["inspect_shift", "optimize_shift", "investigate_shift", "test_recommendation"]
    run_id: str = Field(pattern=r"^[a-f0-9]{32}$")


AssistantRequest = Annotated[InspectRequest | CompareRequest | ExperimentRequest | ChatRequest | ShiftToolRequest, Field(discriminator="action")]


class EngineeringStatus(BaseModel):
    wave_number: str
    ordered_units: int
    active_zone: str
    assistant_mode: Literal["local", "llm"]
    forecast_calendar_verified: bool


class AssistantAnswer(BaseModel):
    answer: str
    run_ids: list[str]
    mode: Literal["local", "llm"]
    evidence: list[str]
