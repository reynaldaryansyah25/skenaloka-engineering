"""Reduce shift data to auditable facts. No prompts or model text trigger writes."""
import re

from ..contracts.engineering import AssistantAnswer
from ..contracts.shift import ShiftRequest
from ..simulation.engine import SimulationError
from ..simulation.shift import simulate


def resolve_shift(service, request):
    if request.shift_id:
        return service.get(request.shift_id).summary
    if request.sample is not None:
        scenario = ShiftRequest.model_validate(request.sample)
        if scenario.pilot or len(scenario.waves) > 8:
            raise SimulationError("Gunakan analisis lokal atau pilih hasil tersimpan.")
        return simulate(scenario).summary
    return None


def explain(summary, prompt, evidence, stored):
    k, r = summary.kpis, summary.report
    facts = [f"{k.delivered_units}/{k.ordered_units} unit diserahkan ke staging.", *evidence]
    if not r.flow:
        return facts
    requested = re.search(r"(?:#|pesanan\s+|order\s+)(\d+)", prompt.lower())
    issues = [o for o in r.flow.orders if not o.verified or o.required > o.delivered]
    if requested:
        order = next((o for o in r.flow.orders if o.id == requested[1]), None)
        if not order:
            return [f"Pesanan #{requested[1]} tidak ditemukan pada shift ini. Periksa pilihan wave."]
    else:
        order = next(iter(issues), None)
    if order:
        facts.insert(0, f"Pesanan #{order.id} terkumpul {order.delivered}/{order.required} unit.")
        if not order.verified:
            facts.insert(1, "Periksa kesesuaian sumber pesanan sebelum mengubah stok.")
        elif order.required > order.planned:
            missing = [w for w in order.waves if w not in summary.scenario.waves]
            facts.insert(1, f"{order.required-order.planned} unit di luar shift. Uji tambahan wave "
                            + ", ".join(missing[:8]) + " sebelum menambah stok.")
        if order.planned > order.delivered:
            facts.insert(2, f"{order.planned-order.delivered} unit tertahan di dalam shift. Periksa akses dan saldo rak.")
    if r.operations and r.operations.constraint:
        facts.append(f"Antrean terbesar di {r.operations.constraint}. Uji satu perubahan kapasitas.")
    if not stored:
        facts.append("Skenario dihitung ulang tanpa menyimpan riwayat.")
    return list(dict.fromkeys(facts))


def local_result(facts, ids, reason):
    return AssistantAnswer(answer=reason+" "+facts[0], mode="local", evidence=facts, run_ids=ids)


def supported(text, facts):
    def numbers(s):
        return set(re.findall(r"\d+(?:[.,]\d+)?", s.replace(",", ".")))
    return numbers(text) <= numbers(" ".join(facts))
