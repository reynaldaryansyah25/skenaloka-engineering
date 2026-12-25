"""Read-only pilot adapter and stock reservations for scheduled waves."""
import csv
import io
from collections import Counter, defaultdict
from functools import partial

from ..contracts.shift import Allocation, PilotLine, ShiftRequest, WaveReport
from ..navigation.facility import Facility
from ..optimization.shift import batch, ordered, slot_plan
from ..simulation.engine import SimulationError
from .catalog import size_key


def parse_export(text: str) -> list[PilotLine]:
    """Only accept picking instructions and inventory. No paths, SQL or external writes."""
    rows = csv.DictReader(io.StringIO(text.lstrip("\ufeff")), strict=True)
    if sorted(rows.fieldnames or []) != sorted(PilotLine.model_fields):
        raise ValueError("Kolom harus wave,location,reference,size,quantity,on_hand.")
    records = []
    for line in rows:
        if None in line or len(records) >= 500:
            raise ValueError("Format kolom tidak sesuai atau jumlah baris melebihi 500.")
        try:
            records.append(PilotLine.model_validate(line))
        except ValueError as exc:
            raise ValueError(f"Baris {rows.line_num} tidak sesuai kontrak pilot.") from exc
    if not records:
        raise ValueError("CSV kosong.")
    return records


def resolve(request: ShiftRequest, catalog: dict):
    waves = defaultdict(Counter)
    snapshot = {}
    if request.pilot:
        for line in request.pilot:
            if line.location not in catalog["slots"]:
                raise SimulationError(f"Lokasi pilot {line.location} tidak ada di denah.")
            key = (line.location, line.reference, size_key(line.size))
            if snapshot.setdefault(key, line.on_hand) != line.on_hand:
                raise SimulationError(f"Stok awal tidak konsisten di {line.location}.")
            waves[line.wave][key] += line.quantity
    else:
        for number in request.waves:
            wave = catalog["waves"].get(number)
            if not wave:
                raise SimulationError(f"Wave {number} tidak ditemukan.")
            if wave["status"] == "blocked":
                raise SimulationError(f"Wave {number} tertahan. " + ", ".join(wave["reasons"]))
            for loc, ref, size, qty in wave["tasks"]:
                key = loc, ref, size
                waves[number][key] += qty
                snapshot[key] = catalog["stock"].get(key, 0)
    if sum(sum(tasks.values()) for tasks in waves.values()) > 3000 or any(len(t) > 40 for t in waves.values()):
        raise SimulationError("Batas satu eksperimen 3.000 unit dan 40 kombinasi SKU-lokasi per wave.")
    return waves, snapshot


def schedule(req: ShiftRequest, catalog: dict, floor: Facility):
    waves, snapshot = resolve(req, catalog)
    demand = Counter()
    for tasks in waves.values():
        demand.update(tasks)
    swaps = slot_plan(demand, floor) if req.slotting else {}

    def placed(key):
        loc, ref, size = key
        return swaps.get(loc, loc), ref, size

    initial = {placed(key): qty for key, qty in snapshot.items()}
    provisioned = {}
    available = Counter(initial)
    candidates = defaultdict(list)
    changes = []
    if req.stock_policy in ("alternate", "replenish"):
        # Pilot runs are isolated from the warehouse snapshot. Reserve only real, accessible bins.
        for key, qty in (snapshot if req.pilot else catalog["stock"]).items():
            loc, ref, size = key
            if qty and loc in floor.available and floor.locations[loc][2] <= 2:
                candidates[ref, size].append(key)
                available[key] = qty
    reports = {n: WaveReport(number=n, release_s=i * req.release_interval_s, scheduled_s=i * req.release_interval_s, units=sum(waves[n].values()))
               for i, n in enumerate(req.waves)}
    trips, blocked = [], 0
    # Reserve in release order. Priority breaks ties and orders pending trips.
    for number in sorted(req.waves, key=lambda n: (reports[n].release_s, n not in req.priority)):
        tasks = []
        report = reports[number]
        direct = waves[number].items()
        if req.stock_policy in ("alternate", "replenish"):
            tasks, count = allocate(number, waves[number], floor, req.lift_count, candidates,
                                    initial, available, changes, report,
                                    provisioned if req.stock_policy == "replenish" else None)
            blocked += count
            direct = ()
        for original, qty in direct:
            key = placed(original)
            loc = key[0]
            if loc not in floor.available or (floor.locations[loc][2] > 2 and req.lift_count == 0):
                report.backlog += qty
                blocked += qty
                continue
            missing = max(0, qty - available[key])
            if missing:
                if req.stock_policy == "strict":
                    raise SimulationError(f"Stok {loc} · {key[1]} ukuran {key[2]} kurang {missing} unit. "
                                          "Pilih backlog atau tambahan stok skenario.")
                if req.stock_policy == "provision":
                    initial[key] += missing
                    available[key] += missing
                    provisioned[key] = provisioned.get(key, 0) + missing
                else:
                    report.backlog += missing
                    qty -= missing
            if qty:
                tasks.append((key, qty))
                available[key] -= qty
        sequence = ordered(tasks, req.strategy, floor)
        for part in batch(sequence, req.cart_capacity_units, req.picker_count if req.dispatch == "balanced" else 1):
            trips.append((report.release_s, number not in req.priority, len(trips), number, part))
    if not trips:
        raise SimulationError("Tidak ada tugas yang bisa dilayani. Periksa stok, akses lorong, dan alat angkat.")
    if len(trips) > 500:
        raise SimulationError("Lebih dari 500 perjalanan. Naikkan kapasitas troli atau kurangi wave per eksperimen.")
    return initial, provisioned, swaps, reports, trips, blocked, changes


def allocate(number, demand, floor, lift_count, candidates, initial, available, changes, report, refill=None):
    """Reserve requested bins first. For each shortfall pick a nearby matching SKU.
    The detour estimate uses both directions so one-way lanes are respected.
    """
    from ..navigation.facility import STAGING
    tasks, missing = Counter(), []
    stops = {STAGING}
    for key, units in demand.items():
        loc = key[0]
        accessible = loc in floor.available and (floor.locations[loc][2] <= 2 or lift_count)
        reserved = min(units, available[key]) if accessible else 0
        if reserved:
            available[key] -= reserved
            tasks[key] += reserved
            stops.add(floor.access[loc])
        if reserved < units:
            missing.append((key, units-reserved, "stock" if accessible else "access"))

    def score(key, *, remaining):
        node = floor.access[key[0]]
        detour = min(floor.cost(stop, node) + floor.cost(node, stop) for stop in stops)
        return detour / min(remaining, available[key]), key[0]

    blocked = 0
    for (loc, ref, size), need, reason in missing:
        while need:
            choices = [k for k in candidates[ref, size] if available[k] > 0]
            dest = min(choices, key=partial(score, remaining=need)) if choices else None
            qty = min(need, available[dest]) if dest else need
            # Explicit scenario stock, only after exhausting accessible matches.
            # It cannot open a closed aisle or substitute another SKU.
            if not dest and reason == "stock" and refill is not None:
                key = loc, ref, size
                refill[key] = refill.get(key, 0) + need
                initial[key] += need
                tasks[key] += need
                stops.add(floor.access[loc])
                changes.append(Allocation(wave=number, original=loc, location=loc,
                                          reference=ref, size=size, units=need, reason="replenishment"))
                break
            changes.append(Allocation(wave=number, original=loc, location=dest[0] if dest else None,
                                      reference=ref, size=size, units=qty, reason=reason))
            need -= qty
            if dest:
                initial.setdefault(dest, available[dest])
                available[dest] -= qty
                tasks[dest] += qty
                stops.add(floor.access[dest[0]])
            else:
                report.backlog += qty
                if reason == "access":
                    blocked += qty
    return list(tasks.items()), blocked
