"""Time intervals are in replay seconds. IDs refer to the current run only."""
from typing import Literal

from pydantic import BaseModel, Field


class UnfilledLine(BaseModel):
    wave: str
    reference: str
    size: str
    units: int = Field(gt=0)


class Order(BaseModel):
    unfilled: list[UnfilledLine] = Field(default_factory=list)
    id: str
    required: int
    planned: int
    waves: dict[str, int]
    verified: bool
    delivered: int = 0
    consolidated: int = 0
    shipped: int = 0


class PickLine(BaseModel):
    staging: str = "CC-08"
    order: str
    wave: str
    trip: str
    picker: str
    location: str
    reference: str
    size: str
    units: int = Field(gt=0)
    start: float
    scan: float
    end: float
    handoff: float


class Stage(BaseModel):
    staging: str = "CC-08"
    staging_y: float = 631
    stage: Literal["fetch","unload","transfer","return_cart","sort","qc","pack","stage","load","shipped"]
    actor: str
    trip: str
    order: str
    units: int
    start: float
    end: float
    wait: float = 0


class Fulfillment(BaseModel):
    source: Literal["catalog", "pilot"]
    orders: list[Order]
    picks: list[PickLine]
    stages: list[Stage] = []
    shipped: int = 0
    waiting: int = 0
    pick_finish_s: float
