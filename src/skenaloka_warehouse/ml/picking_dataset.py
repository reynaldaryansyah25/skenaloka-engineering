"""Build deterministic, pre-dispatch features and isolated SimPy labels offline."""
import argparse
import json
from collections import Counter
from itertools import pairwise
from pathlib import Path
from random import Random

from ..contracts.shift import ShiftRequest
from ..data.catalog import catalog
from ..data.intelligence import catalog_version, check_wave
from ..navigation.facility import STAGING
from ..simulation.engine import SimulationError
from ..simulation.shift import simulate

DATASET = Path("artifacts/engineering/ml/picking-v1.json")
FEATURES = ("locations", "blocks", "tasks", "high_tasks", "span_x", "span_y", "max_level", "manhattan")
PARTS = ("train", "validation", "test")
SEED = 33871
VERSION = "picking-v1"


def scenario(number: str) -> ShiftRequest:
    return ShiftRequest(waves=[number], picker_count=1, cart_capacity_units=24, strategy="source_order",
                        stock_policy="provision", outbound_enabled=False)


def eligible(data, number):
    wave = check_wave(data, number)
    if wave["units"] != 24 or not wave["date"]:
        raise SimulationError("Model memerlukan satu wave katalog bertanggal dengan 24 unit.")
    return wave


def features(data, wave):
    tasks = wave["tasks"]
    points = [data["slots"][row[0]] for row in tasks]
    x, y, levels = zip(*points, strict=True)
    origin = data["points"][STAGING]
    distance = sum(abs(a[0]-b[0]) + abs(a[1]-b[1]) for a, b in pairwise([origin, *points, origin]))
    return [len({row[0] for row in tasks}), len(wave["blocks"]), len(tasks),
            sum(z > 2 for z in levels), max(x)-min(x), max(y)-min(y), max(levels), distance]


def split(data):
    """Keep the earliest partition of each order, never reuse it in a later partition."""
    pool = {part: [] for part in PARTS}
    exclusions = Counter()
    for wave in sorted(data["waves"].values(), key=lambda w: (w["date"], w["number"])):
        day, number = wave["date"], wave["number"]
        if wave["status"] == "blocked":
            exclusions["blocked"] += 1
        elif wave["units"] != 24 or not day:
            exclusions["outside_scope"] += 1
        else:
            eligible(data, number)
            part = "train" if day < "2023-08-01" else "validation" if day < "2023-09-01" else "test"
            pool[part].append(number)
    seen = set()
    rng = Random(SEED)
    for part, numbers in pool.items():
        current = set()
        accepted = []
        for number in numbers:
            ids = {line[0] for line in data["order_lines"][number]}
            if seen.intersection(ids):
                exclusions["shared_order"] += 1
                continue
            accepted.append(number)
            current.update(ids)
        seen.update(current)
        pool[part] = rng.sample(accepted, len(accepted))
    return pool, dict(exclusions)


def sample(data, number):
    wave = eligible(data, number)
    x = features(data, wave)
    result = simulate(scenario(number)).summary
    if result.kpis.delivered_units != 24 or result.kpis.backlog_units or result.kpis.makespan_s <= 0:
        raise SimulationError(f"Target wave {number} tidak lengkap.")
    return dict(wave=number, day=wave["date"], x=x, duration_s=round(result.kpis.makespan_s, 6))


def build(path=DATASET):
    data = catalog()
    partitions, excluded = split(data)
    rows = {}
    for part, numbers in partitions.items():
        rows[part] = [sample(data, n) for n in numbers]
        print(part, len(rows[part]), flush=True)
    payload = dict(version=VERSION, catalog_sha256=catalog_version(), features=FEATURES, excluded=excluded,
                   scenario=scenario("template").model_dump(exclude={"waves"}), rows=rows)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, separators=(",", ":"), allow_nan=False)+"\n", encoding="utf-8", newline="\n")
    tmp.replace(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DATASET)
    build(parser.parse_args().output)
