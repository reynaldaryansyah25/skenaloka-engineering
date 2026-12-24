"""Offline, reproducible catalog from the six checksummed Mendeley v1 CSVs."""
import argparse
import csv
import gzip
import hashlib
import io
import json
import zipfile
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal
from functools import lru_cache
from pathlib import Path

from .loader import _ORDER_HALF_SIZES, _navigation_position

CATALOG = Path("data/catalog/footwear-v1.json.gz")


def size_key(value: str, order: bool = False) -> str:
    size = Decimal(value)
    if not size.is_finite() or size <= 0:
        raise ValueError("Ukuran SKU harus positif.")
    return format((_ORDER_HALF_SIZES.get(size, size) if order else size).normalize(), "f")


def build(archive: Path, destination: Path = CATALOG) -> dict:
    manifest = json.loads(Path("data/manifest.json").read_text(encoding="utf-8"))
    sources = {}
    with zipfile.ZipFile(archive) as source:
        for entry in manifest["files"]:
            name = entry["source_file"]
            matches = [item for item in source.infolist() if Path(item.filename).name == name]
            if len(matches) != 1 or matches[0].file_size > 32_000_000:
                raise ValueError(f"Missing, duplicated or oversized file: {name}")
            raw = source.read(matches[0])
            if hashlib.sha256(raw).hexdigest() != entry["source_sha256"]:
                raise ValueError(f"Checksum mismatch: {name}")
            sources[name] = raw

    counts = {}

    def rows(name):
        file = name + ".csv"
        spec = next(row for row in manifest["files"] if row["source_file"] == file)
        buffer = io.StringIO(sources[file].decode("utf-8-sig"), newline="")
        reader = csv.DictReader(buffer, delimiter=spec["delimiter"], strict=True)
        count = 0
        for row in reader:
            count += 1
            if None in row or None in row.values():
                raise ValueError(f"{file}:{reader.line_num}")
            yield {k: v.strip() for k, v in row.items()}
        if count != spec["source_row_count"]:
            raise ValueError(f"Row count mismatch: {file}")
        counts[file] = count

    products = {r["Reference"]: r["ABCCOD"] for r in rows("Product")}
    slots = {r["originalLocation"]: [int(r[x]) for x in ("x", "y", "z")] for r in rows("Storage_Location")}
    if len(slots) != counts["Storage_Location.csv"] or len(products) != counts["Product.csv"]:
        raise ValueError("Duplicate master keys")
    points = {}
    for r in rows("Support_Points_Navigation"):
        position = _navigation_position(r["points_specified"])
        points[r["labels"]] = [int(position.x), int(position.y)]
    stock = Counter()
    for r in rows("Random_Storage"):
        location = r.pop("originalLocation")
        if location not in slots:
            raise ValueError(f"Unknown storage location {location}")
        for item in r.values():
            reference, size = item.split(";")
            stock[location, reference, size_key(size)] += 1

    lines, totals, invalid = defaultdict(list), defaultdict(Counter), set()
    orders, picks = defaultdict(Counter), defaultdict(Counter)
    issues, dates = defaultdict(set), defaultdict(set)
    missing = Counter()
    anomalies = Counter()
    for row in rows("Customer_Order"):
        wave = row["waveNumber"]
        qty = int(row["quantity (units)"])
        dates[wave].add(datetime.strptime(row["creationDate"], "%d/%m/%Y %H:%M").date().isoformat())
        if not row["Size (US)"] or qty <= 0:
            reason = "Ukuran kosong" if not row["Size (US)"] else "Jumlah nol"
            invalid.add(row["orderNumber"])
            issues[wave].add(reason)
            anomalies[reason] += 1
            continue
        ref, size, order_id = row["Reference"], size_key(row["Size (US)"], True), row["orderNumber"]
        orders[wave][ref, size] += qty
        totals[order_id][wave] += qty
        lines[wave].append([order_id, ref, size, qty])

    for row in rows("Picking_Wave"):
        wave, loc = row["waveNumber"], row["locations"]
        if loc not in slots:
            missing[loc] += 1
            issues[wave].add("Lokasi tidak dikenal")
        picks[wave][loc, row["reference"], size_key(row["Size (US)"])] += int(row["quantityToPick (units)"])

    waves = {}
    statuses = Counter()
    for wave in sorted(set(dates) | set(picks)):
        tasks = picks[wave]
        actual = Counter()
        lack = 0
        blocks = set()
        for key, qty in tasks.items():
            loc, ref, size = key
            blocks.add(loc.split("-")[0])
            actual[ref, size] += qty
            lack += max(0, qty - stock[key])
            if ref not in products:
                issues[wave].add("Referensi tidak dikenal")
            if qty <= 0:
                issues[wave].add("Jumlah picking tidak valid")
        if not tasks:
            issues[wave].add("Tanpa picking")
        if actual != orders[wave]:
            issues[wave].add("Selisih SKU atau jumlah")
        status = "blocked" if issues[wave] else "scenario" if lack else "ready"
        statuses[status] += 1
        waves[wave] = dict(number=wave, date=min(dates[wave], default=""), status=status,
                           reasons=sorted(issues[wave]), shortage=lack, blocks=sorted(blocks),
                           units=sum(orders[wave].values()), pick_units=sum(tasks.values()),
                           tasks=[[*key, qty] for key, qty in tasks.items()])
    audit = dict(source=manifest["dataset"]["doi"], counts=counts, statuses=dict(statuses),
                 waves=len(waves), order_waves=len(dates), missing_locations=dict(missing),
                 missing_rows=sum(missing.values()), anomalies=dict(anomalies),
                 without_picks=sum(not w["tasks"] for w in waves.values()))
    audit.update(orders=len(set(totals) | invalid), split_orders=sum(len(v)>1 for v in totals.values()),
                 mixed_waves=sum(len({line[0] for line in batch})>1 for batch in lines.values()),
                 invalid_orders=len(invalid))
    output = dict(order_lines=lines, order_totals=totals, invalid_orders=sorted(invalid), audit=audit, waves=waves, slots=slots, points=points, products=products,
                  stock=[[*key, qty] for key, qty in stock.items()])
    destination.parent.mkdir(exist_ok=True, parents=True)
    raw = json.dumps(output, ensure_ascii=False, separators=(",", ":")).encode()
    destination.write_bytes(gzip.compress(raw, compresslevel=7, mtime=0))
    destination.with_suffix("").with_suffix(".audit.json").write_text(
        json.dumps(audit, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return audit


@lru_cache(maxsize=1)
def catalog() -> dict:
    with gzip.open(CATALOG, "rt", encoding="utf-8") as stream:
        data = json.load(stream)
    data["stock"] = {(loc, ref, size): qty for loc, ref, size, qty in data["stock"]}
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip", type=Path)
    print(json.dumps(build(parser.parse_args().zip), indent=2))
