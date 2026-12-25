"""Audit simulated quantities, time and repeatability before admitting a replay."""
import hashlib
import json
from functools import lru_cache

from ..contracts.shift import Provenance, ShiftReplay
from ..data.catalog import CATALOG

ENGINE = "shift-2.1"


def digest(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(",", ":"),
                                     allow_nan=False).encode()).hexdigest()


@lru_cache(maxsize=1)
def catalog_digest() -> str:
    return hashlib.sha256(CATALOG.read_bytes()).hexdigest()


def verify(run: ShiftReplay) -> Provenance:
    s = run.summary
    k, r = s.kpis, s.report
    flow = r.flow
    if not flow or not run.events or s.event_count != len(run.events):
        raise ValueError("Jejak simulasi tidak lengkap.")
    previous = 0
    for index, event in enumerate(run.events, 1):
        if (event.run_id != s.run_id or event.sequence != index
                or not previous <= event.sim_time_s <= k.makespan_s):
            raise ValueError("Urutan peristiwa tidak valid.")
        previous = event.sim_time_s
    if (sum(p.units for p in flow.picks) != k.picked_units
            or k.picked_units != k.delivered_units
            or k.delivered_units + k.backlog_units != k.ordered_units
            or sum(o.delivered for o in flow.orders) != k.delivered_units
            or sum(o.shipped for o in flow.orders) != flow.shipped
            or any(o.shipped > o.delivered or (o.shipped and o.shipped != o.required) for o in flow.orders)):
        raise ValueError("Jumlah pesanan tidak seimbang.")
    if (any(not 0 <= p.start <= p.scan <= p.end <= p.handoff <= k.makespan_s for p in flow.picks)
            or any(not 0 <= step.start <= step.end <= k.makespan_s for step in flow.stages)):
        raise ValueError("Waktu proses tidak valid.")
    settings = s.scenario.model_dump(mode="json")
    return Provenance(engine=ENGINE, catalog_sha256=catalog_digest(), input_sha256=digest(settings),
                      output_sha256=digest([s.model_dump(mode="json", include={"kpis"})["kpis"], flow.model_dump(mode="json"),
                                            [e.model_dump(mode="json", exclude={"run_id"}) for e in run.events]]))
