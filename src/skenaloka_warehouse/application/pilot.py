"""Read-only field comparison for repetitions of the same one-block pilot job."""
import csv
import io
from collections import Counter, defaultdict
from datetime import datetime, timezone
from statistics import mean, median
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from ..contracts.engineering import RequestModel
from ..contracts.shift import WaveId, ShiftRequest
from ..data.catalog import size_key
from ..simulation.shift import simulate


class Input(RequestModel):
    scenario: ShiftRequest
    content: str = Field(max_length=100000)
    tolerance_s: float | None = Field(default=None, gt=0, le=86400)

    @model_validator(mode="after")
    def scoped(self):
        s = self.scenario
        if not s.pilot or len({p.location.split("-")[0] for p in s.pilot}) != 1 or s.outbound_enabled:
            raise ValueError("Gunakan CSV pilot satu blok dan proses hingga staging.")
        if sum(p.quantity for p in s.pilot) > 240 or len(s.waves) > 8:
            raise ValueError("Pilot dibatasi hingga 8 wave dan 240 unit.")
        return self


class Event(RequestModel):
    event_id: WaveId
    batch: WaveId
    phase: Literal["calibration","validation"]
    kind: Literal["start","pick","handoff"]
    at: str
    wave: str
    location: str
    reference: str
    size: str
    units: int = Field(ge=0, le=240)


class Delta(BaseModel):
    batch: str
    phase: str
    observed_s: float
    delta_s: float


class Report(BaseModel):
    duration_s: float
    input_sha256: str
    rows: list[Delta]
    validation_mae_s: float
    bias_s: float
    adjusted_mae_s: float
    within_tolerance: bool | None
    reordered: bool


def reconcile(request: Input) -> Report:
    stream = csv.DictReader(io.StringIO(request.content.lstrip("\ufeff")), strict=True)
    if sorted(stream.fieldnames or []) != sorted(Event.model_fields):
        raise ValueError("Kolom peristiwa harus sama dengan contoh WMS.")
    batches, ids = defaultdict(list), set()
    reordered = False
    for i, row in enumerate(stream, 2):
        try:
            e = Event.model_validate(row)
            t = datetime.fromisoformat(e.at)
            if not t.tzinfo or e.event_id in ids or i > 1001:
                raise ValueError
        except (ValueError, OverflowError) as exc:
            raise ValueError(f"Baris {i} tidak valid. Periksa ID unik, zona waktu, nilai dan batas 1.000 peristiwa.") from exc
        ids.add(e.event_id)
        batch = batches[e.batch]
        reordered |= bool(batch and t < batch[-1][0])
        batch.append((t.astimezone(timezone.utc), e))
    if not batches:
        raise ValueError("Tidak ada peristiwa.")
    run = simulate(request.scenario).summary
    if run.kpis.backlog_units:
        raise ValueError("Selesaikan kekurangan barang pada skenario pilot dahulu.")
    expected = Counter()
    for line in run.report.flow.picks:
        expected[line.wave, line.location, line.reference, line.size] += line.units

    periods, rows = defaultdict(list), []
    for batch, entries in sorted(batches.items(), key=lambda item:min(v[0] for v in item[1])):
        entries.sort(key=lambda pair:pair[0])
        start, first = entries[0]
        end, last = entries[-1]
        phase = first.phase
        if (first.kind != "start" or last.kind != "handoff" or end <= start
                or any(e.phase != phase for _, e in entries)
                or any(e.units or e.wave or e.reference or e.size or e.location for e in (first,last))):
            raise ValueError(f"Urutan waktu atau fase batch {batch} tidak sesuai.")
        actual = Counter()
        for t, e in entries[1:-1]:
            if e.kind != "pick" or not start < t < end or not e.units:
                raise ValueError(f"Peristiwa picking tidak valid pada {batch}.")
            if len(e.size)>8 or not e.size.replace(".", "", 1).isdigit():
                raise ValueError("Ukuran SKU tidak valid.")
            actual[e.wave, e.location, e.reference, size_key(e.size)] += e.units
        if actual != expected:
            raise ValueError(f"Batch {batch} berbeda pada wave, lokasi, SKU, ukuran atau jumlah unit.")
        elapsed = (end-start).total_seconds()
        periods[phase].append((start,end))
        rows.append(Delta(batch=batch, phase=phase, observed_s=elapsed, delta_s=round(elapsed-run.kpis.makespan_s, 4)))
    if not periods["calibration"] or not periods["validation"] or (
            max(end for _,end in periods["calibration"]) >= min(t for t,_ in periods["validation"])):
        raise ValueError("Pisahkan periode kalibrasi dan validasi secara kronologis.")
    bias = median(d.delta_s for d in rows if d.phase == "calibration")
    errors = [d.delta_s for d in rows if d.phase == "validation"]
    adjusted = mean(abs(e-bias) for e in errors)
    return Report(duration_s=run.kpis.makespan_s, input_sha256=run.report.provenance.input_sha256,
                  rows=rows, bias_s=bias, reordered=reordered, validation_mae_s=mean(map(abs,errors)),
                  adjusted_mae_s=adjusted, within_tolerance=None if request.tolerance_s is None
                  else adjusted <= request.tolerance_s)
