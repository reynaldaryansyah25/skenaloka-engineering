"""Load a picking wave and its initial state from the Mendeley v1 CSV schema."""

import argparse
import csv
from collections import Counter
from collections.abc import Callable, Iterator, Mapping
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import TypeVar

from ..domain.models import (
    SKU,
    NavigationPoint,
    OrderLine,
    PickingWave,
    PickTask,
    Position,
    Product,
    StockLevel,
    StorageLocation,
    WarehouseSnapshot,
)

_T = TypeVar("_T")
_ORDER_HALF_SIZES = {Decimal(code): Decimal(f"{code // 10}.5") for code in range(35, 126, 10)}
_STOCK_COLUMNS = tuple(f"col_{index}" for index in range(1, 19))


class DatasetValidationError(ValueError):
    """The input files do not describe a consistent warehouse snapshot."""


@dataclass(frozen=True, slots=True)
class _CSVRow:
    source: str
    fields: dict[str, str]

    def required(self, column: str) -> str:
        value = self.fields[column]
        if not value:
            raise DatasetValidationError(f"{self.source}: empty {column!r}")
        return value

    def parse(self, column: str, parser: Callable[[str], _T]) -> _T:
        value = self.required(column)
        try:
            return parser(value)
        except (ValueError, InvalidOperation) as error:
            raise DatasetValidationError(
                f"{self.source}: invalid {column!r} ({value!r}): {error}"
            ) from error


def _csv_rows(
    path: Path, delimiter: str, required_columns: tuple[str, ...]
) -> Iterator[_CSVRow]:
    try:
        with path.open(encoding="utf-8-sig", newline="") as file:
            reader = csv.DictReader(file, delimiter=delimiter, strict=True)
            headers = reader.fieldnames or []
            if len(headers) != len(set(headers)) or "" in headers:
                raise DatasetValidationError(f"{path.name}: invalid or duplicate column name")
            missing = set(required_columns).difference(headers)
            if missing:
                raise DatasetValidationError(
                    f"{path.name}: missing columns: {', '.join(sorted(missing))}"
                )

            for fields in reader:
                source = f"{path.name}:{reader.line_num}"
                if None in fields or any(value is None for value in fields.values()):
                    raise DatasetValidationError(f"{source}: wrong number of columns")
                normalized = {column: value.strip() for column, value in fields.items()}
                yield _CSVRow(source, normalized)
    except (OSError, UnicodeError, csv.Error) as error:
        raise DatasetValidationError(f"{path.name}: cannot read CSV: {error}") from error


def _finite_decimal(value: str) -> Decimal:
    number = Decimal(value)
    if not number.is_finite():
        raise ValueError("expected a finite number")
    return number


def _positive_quantity(value: str) -> int:
    number = int(value)
    if number <= 0:
        raise ValueError("expected a positive quantity")
    return number


def _position(x: str, y: str, level: str) -> Position:
    level_number = _finite_decimal(level)
    if level_number <= 0 or level_number != level_number.to_integral_value():
        raise ValueError("expected a positive integer level")
    return Position(_finite_decimal(x), _finite_decimal(y), int(level_number))


def _navigation_position(value: str) -> Position:
    if not (value.startswith("(") and value.endswith(")")):
        raise ValueError("expected coordinates in the form (x, y, z)")
    x, y, level = value[1:-1].split(",")
    return _position(x, y, level)


def _sku(reference: str, size: Decimal, products: Mapping[str, Product], source: str) -> SKU:
    if reference not in products:
        raise DatasetValidationError(f"{source}: unknown product reference {reference!r}")
    if size <= 0:
        raise DatasetValidationError(f"{source}: expected a positive SKU size")
    return SKU(reference, size)


def _load_products(directory: Path) -> dict[str, Product]:
    products: dict[str, Product] = {}
    for row in _csv_rows(directory / "Product.csv", ";", ("Reference", "ABCCOD", "Sector")):
        reference = row.required("Reference")
        if reference in products:
            raise DatasetValidationError(f"{row.source}: duplicate product reference {reference!r}")
        products[reference] = Product(reference, row.required("ABCCOD"), row.required("Sector"))
    return products


def _load_locations(directory: Path) -> dict[str, StorageLocation]:
    locations: dict[str, StorageLocation] = {}
    columns = ("originalLocation", "x", "y", "z")
    for row in _csv_rows(directory / "Storage_Location.csv", ",", columns):
        location_id = row.required("originalLocation")
        if location_id in locations:
            raise DatasetValidationError(f"{row.source}: duplicate storage location {location_id!r}")
        x, y, level = (row.required(column) for column in ("x", "y", "z"))
        try:
            position = _position(x, y, level)
        except (ValueError, InvalidOperation) as error:
            raise DatasetValidationError(
                f"{row.source}: invalid storage coordinates: {error}"
            ) from error
        locations[location_id] = StorageLocation(location_id, position)
    return locations


def _load_navigation(directory: Path) -> tuple[NavigationPoint, ...]:
    points: dict[str, NavigationPoint] = {}
    columns = ("labels", "points_specified")
    for row in _csv_rows(directory / "Support_Points_Navigation.csv", ";", columns):
        label = row.required("labels")
        if label in points:
            raise DatasetValidationError(f"{row.source}: duplicate navigation label {label!r}")
        points[label] = NavigationPoint(label, row.parse("points_specified", _navigation_position))
    if not points:
        raise DatasetValidationError("Support_Points_Navigation.csv: no navigation points")
    return tuple(points.values())


def _load_order_lines(
    directory: Path, wave_number: str, products: Mapping[str, Product]
) -> tuple[OrderLine, ...]:
    columns = ("waveNumber", "orderNumber", "Reference", "Size (US)", "quantity (units)", "creationDate")
    lines = []
    for row in _csv_rows(directory / "Customer_Order.csv", ";", columns):
        if row.required("waveNumber") != wave_number:
            continue
        size = row.parse("Size (US)", _finite_decimal)
        sku = _sku(row.required("Reference"), _ORDER_HALF_SIZES.get(size, size), products, row.source)
        created_at = row.parse("creationDate", lambda value: datetime.strptime(value, "%d/%m/%Y %H:%M"))
        lines.append(
            OrderLine(
                order_number=row.required("orderNumber"),
                sku=sku,
                quantity=row.parse("quantity (units)", _positive_quantity),
                created_at=created_at,
            )
        )
    if not lines:
        raise DatasetValidationError(f"Customer_Order.csv: no orders for wave {wave_number}")
    return tuple(lines)


def _load_pick_tasks(
    directory: Path,
    wave_number: str,
    products: Mapping[str, Product],
    locations: Mapping[str, StorageLocation],
) -> tuple[PickTask, ...]:
    columns = ("waveNumber", "reference", "Size (US)", "quantityToPick (units)", "locations", "operator")
    tasks = []
    for row in _csv_rows(directory / "Picking_Wave.csv", ";", columns):
        if row.required("waveNumber") != wave_number:
            continue
        location_id = row.required("locations")
        if location_id not in locations:
            raise DatasetValidationError(f"{row.source}: unknown storage location {location_id!r}")
        size = row.parse("Size (US)", _finite_decimal)
        tasks.append(
            PickTask(
                location_id=location_id,
                sku=_sku(row.required("reference"), size, products, row.source),
                quantity=row.parse("quantityToPick (units)", _positive_quantity),
                operator=row.required("operator"),
            )
        )
    if not tasks:
        raise DatasetValidationError(f"Picking_Wave.csv: no pick tasks for wave {wave_number}")
    return tuple(tasks)


def _load_stock(
    directory: Path, products: Mapping[str, Product], locations: Mapping[str, StorageLocation]
) -> Counter[tuple[str, SKU]]:
    stock: Counter[tuple[str, SKU]] = Counter()
    stocked_locations: set[str] = set()
    columns = ("originalLocation", *_STOCK_COLUMNS)
    for row in _csv_rows(directory / "Random_Storage.csv", ",", columns):
        location_id = row.required("originalLocation")
        if location_id not in locations:
            raise DatasetValidationError(f"{row.source}: unknown storage location {location_id!r}")
        if location_id in stocked_locations:
            raise DatasetValidationError(f"{row.source}: duplicate stock row for {location_id!r}")
        stocked_locations.add(location_id)
        for column in _STOCK_COLUMNS:
            value = row.fields[column]
            if not value:
                continue
            try:
                reference, size = value.split(";")
                size_number = _finite_decimal(size)
            except (ValueError, InvalidOperation) as error:
                raise DatasetValidationError(
                    f"{row.source}: invalid {column!r} ({value!r}); expected reference;size"
                ) from error
            sku = _sku(reference.strip(), size_number, products, f"{row.source} ({column})")
            stock[location_id, sku] += 1
    return stock


def _validate_wave(wave: PickingWave, stock: Counter[tuple[str, SKU]]) -> None:
    ordered: Counter[SKU] = Counter()
    for line in wave.order_lines:
        ordered[line.sku] += line.quantity

    to_pick: Counter[SKU] = Counter()
    by_location: Counter[tuple[str, SKU]] = Counter()
    for task in wave.pick_tasks:
        to_pick[task.sku] += task.quantity
        by_location[task.location_id, task.sku] += task.quantity

    for sku in dict.fromkeys((*ordered, *to_pick)):
        if ordered[sku] != to_pick[sku]:
            raise DatasetValidationError(
                f"Customer_Order.csv / Picking_Wave.csv: wave {wave.number}, "
                f"SKU {sku.reference}/{sku.size}: ordered {ordered[sku]}, to pick {to_pick[sku]}"
            )

    for (location_id, sku), quantity in by_location.items():
        if stock[location_id, sku] < quantity:
            raise DatasetValidationError(
                f"Random_Storage.csv / Picking_Wave.csv: wave {wave.number}, "
                f"insufficient stock for {sku.reference}/{sku.size} at {location_id}: "
                f"need {quantity}, available {stock[location_id, sku]}"
            )


def load_snapshot(source_dir: str | Path, *, wave_number: str) -> WarehouseSnapshot:
    """Return a snapshot after reconciling each SKU and checking stock by location."""
    directory = Path(source_dir)
    wave_number = wave_number.strip()
    if not wave_number:
        raise DatasetValidationError("wave number is required")

    products = _load_products(directory)
    locations = _load_locations(directory)
    navigation_points = _load_navigation(directory)
    wave = PickingWave(
        number=wave_number,
        order_lines=_load_order_lines(directory, wave_number, products),
        pick_tasks=_load_pick_tasks(directory, wave_number, products, locations),
    )
    stock = _load_stock(directory, products, locations)
    _validate_wave(wave, stock)

    return WarehouseSnapshot(
        products=tuple(products.values()),
        locations=tuple(locations.values()),
        navigation_points=navigation_points,
        initial_stock=tuple(
            StockLevel(location_id, sku, units) for (location_id, sku), units in stock.items()
        ),
        stock_policy="random_storage",
        wave=wave,
    )


def _main() -> None:
    parser = argparse.ArgumentParser(description="Validate warehouse CSVs and summarize a picking wave.")
    parser.add_argument("source_dir", type=Path, help="directory containing the six source CSV files")
    parser.add_argument("--wave", required=True, help="wave number to load")
    args = parser.parse_args()
    try:
        wave = load_snapshot(args.source_dir, wave_number=args.wave).wave
    except DatasetValidationError as error:
        parser.exit(1, f"{error}\n")
    print(f"Wave {wave.number}: {wave.ordered_units} unit pesanan, {wave.units_to_pick} unit picking")


if __name__ == "__main__":
    _main()
