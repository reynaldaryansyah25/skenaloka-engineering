"""Domain objects shared by data ingestion and the engineering engine."""

from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal


@dataclass(frozen=True, slots=True)
class SKU:
    reference: str
    size: Decimal


@dataclass(frozen=True, slots=True)
class Product:
    reference: str
    abc_class: str
    sector: str


@dataclass(frozen=True, slots=True)
class Position:
    """Coordinates in source units and a warehouse level index."""

    x: Decimal
    y: Decimal
    level: int


@dataclass(frozen=True, slots=True)
class StorageLocation:
    location_id: str
    position: Position


@dataclass(frozen=True, slots=True)
class NavigationPoint:
    label: str
    position: Position


@dataclass(frozen=True, slots=True)
class OrderLine:
    order_number: str
    sku: SKU
    quantity: int
    created_at: datetime


@dataclass(frozen=True, slots=True)
class PickTask:
    location_id: str
    sku: SKU
    quantity: int
    operator: str


@dataclass(frozen=True, slots=True)
class StockLevel:
    location_id: str
    sku: SKU
    quantity: int


@dataclass(frozen=True, slots=True)
class PickingWave:
    number: str
    order_lines: tuple[OrderLine, ...]
    pick_tasks: tuple[PickTask, ...]

    @property
    def ordered_units(self) -> int:
        return sum(line.quantity for line in self.order_lines)

    @property
    def units_to_pick(self) -> int:
        return sum(task.quantity for task in self.pick_tasks)


@dataclass(frozen=True, slots=True)
class WarehouseSnapshot:
    """Initial warehouse state and the work requested by one wave."""

    products: tuple[Product, ...]
    locations: tuple[StorageLocation, ...]
    navigation_points: tuple[NavigationPoint, ...]
    initial_stock: tuple[StockLevel, ...]
    stock_policy: str
    wave: PickingWave
