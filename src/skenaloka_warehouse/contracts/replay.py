"""Shared wire format for static and live replay."""

from typing import Literal

from pydantic import BaseModel

from ..analytics.metrics.summary import BaselineKPIs
from ..simulation.engine import BaselineScenario
from .events import SimulationEvent


class LayoutNode(BaseModel):
    id: str
    x: float
    y: float
    level: int


class LayoutLocation(LayoutNode):
    access_node_id: str | None


class LayoutEdge(BaseModel):
    start: str
    end: str


class Layout(BaseModel):
    zone: str
    staging_node_id: str
    nodes: list[LayoutNode]
    edges: list[LayoutEdge]
    locations: list[LayoutLocation]


class StockRecord(BaseModel):
    location_id: str
    reference: str
    size: str
    quantity: int


class RunSummary(BaseModel):
    schema_version: Literal["1.0"] = "1.0"
    run_id: str
    wave_number: str
    source_dir: str
    scenario: BaselineScenario
    stock_policy: str
    events_file: str = "events.jsonl"
    event_count: int
    kpis: BaselineKPIs
    initial_stock: list[StockRecord]
    final_stock: list[StockRecord]


class ReplayBundle(BaseModel):
    schema_version: Literal["1.0"] = "1.0"
    summary: RunSummary
    layout: Layout
    events: tuple[SimulationEvent, ...]


class RunComparison(BaseModel):
    baseline_id: str
    alternative_id: str
    distance_delta_source_units: float
    makespan_delta_s: float
    delivered_delta_units: int
    changed_parameters: list[str]
