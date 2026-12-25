"""Explain an actual order in its stored shift, keeping missing waves separate from stock."""
from typing import Literal

from pydantic import BaseModel

from ..contracts.fulfillment import UnfilledLine
from ..contracts.shift import ShiftReplay
from ..data.catalog import catalog
from ..data.intelligence import OrderLinks, order_links
from ..navigation.facility import Facility
from ..simulation.engine import SimulationError


class Gap(UnfilledLine):
    cause: Literal["stock", "access", "mixed", "unknown"]
    locations: list[str]


class Diagnosis(BaseModel):
    run_id: str
    order: OrderLinks
    planned: int
    delivered: int
    shipped: int | None
    shipped_s: float | None
    missing_waves: dict[str, int]
    gaps: list[Gap]
    findings: list[str]


def diagnose(run: ShiftReplay, order_id: str) -> Diagnosis:
    summary = run.summary
    req, report = summary.scenario, summary.report
    flow = report.flow
    if not flow or not report.operations or req.pilot or flow.source != "catalog":
        raise SimulationError("Diperlukan shift katalog dengan jejak pesanan. CSV pilot hanya berisi lot.")
    order = next((o for o in flow.orders if o.id == order_id), None)
    if not order:
        raise SimulationError("Pesanan tidak terdapat dalam shift ini.")
    try:
        links = order_links(order_id)
    except KeyError as exc:
        raise SimulationError("Pesanan arsip tidak ditemukan di katalog aktif.") from exc
    missing = {n: qty for n, qty in links.waves.items() if n not in req.waves}
    if (links.waves != order.waves or links.required != order.required
            or order.planned + sum(missing.values()) != order.required
            or order.delivered + sum(row.units for row in order.unfilled) != order.planned):
        raise SimulationError("Jejak berbeda atau tidak lengkap. Jalankan ulang shift katalog.")
    gaps, findings = [], []
    if not links.verified or not order.verified:
        findings.append("Relasi pesanan belum valid. Periksa wave tertahan dan data sumber.")
    if missing:
        findings.append(f"{sum(missing.values())} unit di {len(missing)} wave belum masuk shift.")
    if order.unfilled:
        floor = Facility(catalog(), req.closed, req.outbound)
        for row in order.unfilled:
            key = row.wave, row.reference, row.size
            matches = [a for a in report.allocations if (a.wave,a.reference,a.size) == key and not a.location]
            if req.stock_policy in ("alternate", "replenish"):
                causes = {a.reason for a in matches}
                locations = sorted({a.original for a in matches})
            else:
                # Identical SKU lines may be shared. Attribute a category only when unambiguous.
                locations = sorted({report.swaps.get(b.location,b.location) for item in links.items
                                    if (item.wave,item.reference,item.size) == key for b in item.bins})
                causes = {"access" if loc not in floor.available or
                          (floor.locations[loc][2] > 2 and not req.lift_count) else "stock"
                          for loc in locations}
            cause = "mixed" if len(causes)>1 else next(iter(causes), "unknown")
            gaps.append(Gap(**row.model_dump(), cause=cause, locations=locations))
        for cause, label in (("stock","stok tidak mencukupi"), ("access","akses rak terhalang"),
                             ("mixed","indikasi stok dan akses"), ("unknown","bukti alokasi belum lengkap")):
            units = sum(row.units for row in gaps if row.cause == cause)
            if units:
                findings.append(f"{units} unit di dalam shift belum terpenuhi · {label}.")
    shipped = next((s.end for s in flow.stages if s.stage == "shipped" and s.order == order_id), None)
    if not req.outbound_enabled:
        findings.append("Pengiriman tidak diaktifkan. Penilaian berhenti di staging.")
    elif shipped is not None:
        findings.append("Terkirim sebelum batas shift." if shipped <= req.shift_duration_s
                        else f"Terkirim {shipped-req.shift_duration_s:.1f} detik setelah batas shift.")
    elif order.consolidated:
        findings.append(f"{order.consolidated} unit menunggu di konsolidasi.")
    if report.provisioned:
        findings.append(f"Shift memakai {sum(x.quantity for x in report.provisioned)} unit stok asumsi.")
    return Diagnosis(run_id=summary.run_id, order=links, planned=order.planned,
                     delivered=order.delivered, shipped=order.shipped if req.outbound_enabled else None,
                     shipped_s=shipped, missing_waves=missing, gaps=gaps, findings=findings)
