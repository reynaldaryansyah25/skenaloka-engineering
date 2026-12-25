"""Reconcile the source catalog without treating a rack snapshot as reserved stock."""
from collections import Counter, defaultdict
from functools import lru_cache
from hashlib import sha256

from pydantic import BaseModel

from .catalog import CATALOG, catalog
from ..simulation.engine import SimulationError


class BinBalance(BaseModel):
    location: str
    requested_in_wave: int
    on_hand: int | None


class OrderItem(BaseModel):
    wave: str
    reference: str
    size: str
    units: int
    bins: list[BinBalance]


class OrderLinks(BaseModel):
    order_id: str
    required: int
    waves: dict[str, int]
    blocked: dict[str, list[str]]
    verified: bool
    items: list[OrderItem]


@lru_cache(maxsize=1)
def catalog_version() -> str:
    return sha256(CATALOG.read_bytes()).hexdigest()


def check_wave(data, number):
    """Check both sides of the join, even for ready waves from a stale export."""
    wave = data["waves"].get(number)
    if not wave:
        raise SimulationError(f"Wave {number} tidak ditemukan.")
    if wave["status"] == "blocked":
        raise SimulationError(f"Wave {number} tertahan. " + ", ".join(wave["reasons"]))
    requested, planned, totals = Counter(), Counter(), Counter()
    for oid, ref, size, qty in data["order_lines"].get(number, ()):
        if qty <= 0 or not size or ref not in data["products"] or oid in data["invalid_orders"]:
            raise SimulationError(f"Baris pesanan wave {number} tidak valid.")
        requested[ref, size] += qty
        totals[oid] += qty
    for oid, units in totals.items():
        if data["order_totals"].get(oid, {}).get(number) != units:
            raise SimulationError(f"Total pesanan {oid} tidak cocok dengan wave {number}.")
    shortage = 0
    bins = set()
    for location, ref, size, qty in wave["tasks"]:
        key = location, ref, size
        stock = data["stock"].get(key, 0)
        if location not in data["slots"] or stock < 0 or qty <= 0 or key in bins:
            raise SimulationError(f"Lokasi atau stok wave {number} tidak valid.")
        bins.add(key)
        planned[ref, size] += qty
        shortage += max(0, qty - stock)
    if (not planned or requested != planned or planned.total() != wave["units"]
            or planned.total() != wave["pick_units"] or shortage != wave["shortage"]
            or wave["status"] != ("scenario" if shortage else "ready")):
        raise SimulationError(f"Rekonsiliasi SKU, ukuran, unit atau stok wave {number} gagal.")
    return wave


def order_links(order_id: str, data=None) -> OrderLinks:
    data = catalog() if data is None else data
    totals = data["order_totals"].get(order_id, {})
    invalid = order_id in data["invalid_orders"]
    if not totals and not invalid:
        raise KeyError(order_id)
    items, blocked = [], {}
    for number, expected in sorted(totals.items()):
        try:
            check_wave(data, number)
        except SimulationError as exc:
            blocked[number] = data["waves"].get(number, {}).get("reasons") or [str(exc)]
        demand = Counter()
        for oid, ref, size, qty in data["order_lines"].get(number, ()):
            if oid == order_id:
                demand[ref, size] += qty
        if demand.total() != expected:
            blocked.setdefault(number, []).append("Total pesanan berbeda dari baris wave.")
        bins = defaultdict(list)
        for loc, ref, size, qty in data["waves"].get(number, {}).get("tasks", ()):
            if (ref, size) in demand:
                bins[ref, size].append(BinBalance(location=loc, requested_in_wave=qty,
                    on_hand=data["stock"].get((loc, ref, size), 0) if loc in data["slots"] else None))
        items.extend(OrderItem(wave=number, reference=ref, size=size, units=qty, bins=bins[ref, size])
                     for (ref, size), qty in demand.items())
    return OrderLinks(order_id=order_id, required=sum(totals.values()), waves=dict(sorted(totals.items())),
                      blocked=blocked, verified=bool(totals) and not blocked and not invalid, items=items)
