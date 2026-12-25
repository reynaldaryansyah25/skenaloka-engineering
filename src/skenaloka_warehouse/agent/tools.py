"""Bounded warehouse tools backed by the same operations as Scenario Lab."""

import json
from threading import BoundedSemaphore
from .context import explain, local_result, resolve_shift, supported
from dataclasses import dataclass, field

import httpx
from pydantic import ValidationError

from ..application.engineering import Engineering
from .investigation import investigate
from .diagnosis import diagnose
from ..ml.picking import predict
from ..contracts.shift import ShiftSummary
from ..contracts.engineering import (
    AssistantAnswer, ChatRequest, CompareRequest, ExperimentRequest, InspectRequest, ShiftToolRequest,
    AssistantRequest, PredictToolRequest, DiagnoseToolRequest,
)
from ..infrastructure.persistence.runs import RunNotFound
from ..simulation.engine import SimulationError


def shift_evidence(summary: ShiftSummary) -> list[str]:
    """Only cite facts from this replay. Separate picking from dispatch and the cutoff."""
    r, k = summary.report, summary.kpis
    notes = [f"Durasi simulasi {k.makespan_s:.1f} detik. "
             f"{r.at_cutoff_backlog} unit belum diserahkan pada batas shift."]
    if r.flow and summary.scenario.outbound_enabled:
        orders = r.flow.orders
        complete = sum(1 for order in orders if order.shipped == order.required and order.verified)
        notes.append(f"Pengiriman selesai untuk {complete} dari {len(orders)} pesanan. "
                     f"{r.flow.waiting} unit menunggu konsolidasi.")
        outside = sum(order.required - order.planned for order in orders)
        if outside:
            notes.append(f"{outside} unit berada di wave lain. Periksa cakupan pesanan sebelum menambah stok.")
    else:
        notes.append("Pengukuran berakhir di staging. Pengiriman tidak disimulasikan.")
    if r.blocked_units:
        notes.append(f"Akses terhalang untuk {r.blocked_units} unit. Periksa jalur dan alat angkat.")
    if r.provisioned:
        notes.append(f"Tambahan stok asumsi sebelum shift {sum(item.quantity for item in r.provisioned)} unit.")
    if r.picking_proof:
        proof = r.picking_proof
        notes.append(f"Estimasi awal {proof.estimated_s:.1f} detik hingga staging, "
                     f"selisih absolut {proof.absolute_error_s:.1f} detik terhadap simulasi.")
    return notes


class AssistantUnavailable(RuntimeError):
    """The requested model is unavailable or returned an invalid response."""


@dataclass(frozen=True, slots=True)
class LLMConfig:
    base_url: str
    model: str
    api_key: str = field(repr=False)

    @property
    def provider(self) -> str:
        return "Gemini" if self.base_url.startswith("https://generativelanguage.googleapis.com/") else "LLM"


class Assistant:
    def __init__(self, engineering: Engineering, config: LLMConfig | None, transport: httpx.BaseTransport | None = None) -> None:
        self.engineering = engineering
        self.config = config
        self.transport = transport
        self.slots = BoundedSemaphore(2)

    def _local(self, request: InspectRequest | CompareRequest | ExperimentRequest | ShiftToolRequest |
               PredictToolRequest | DiagnoseToolRequest) -> AssistantAnswer:
        if isinstance(request, PredictToolRequest):
            p = predict(request.number)
            text = f"Wave {p.number} · Ridge memperkirakan {p.estimated_s:.1f} detik hingga kembali ke staging."
            return AssistantAnswer(answer=text, run_ids=[], mode="local", evidence=[
                text, f"Simulasi 24 unit, satu picker, urutan sumber, stok asumsi +{p.added_units} unit, tanpa pengiriman.",
                f"Dataset {p.dataset_sha256[:12]}. Belum dikalibrasi terhadap waktu kerja lapangan."])
        if isinstance(request, DiagnoseToolRequest):
            d = diagnose(self.engineering.shifts.get(request.run_id), request.order_id)
            text = f"Pesanan #{request.order_id} · {d.delivered}/{d.order.required} unit diserahkan."
            return AssistantAnswer(answer=text, run_ids=[d.run_id], mode="local",
                evidence=[text, *d.findings, *(f"Wave {n} di luar shift · {qty} unit" for n,qty in d.missing_waves.items()),
                          *(f"Wave {g.wave} · {g.reference} / US {g.size} kurang {g.units}" for g in d.gaps)])
        if isinstance(request, ShiftToolRequest):
            if request.action in {"investigate_shift", "test_recommendation"}:
                return investigate(self.engineering.shifts, request.run_id, request.action == "test_recommendation")
            shift = self.engineering.shifts.get(request.run_id).summary
            report, kpi = shift.report, shift.kpis
            if request.action == "optimize_shift":
                result = self.engineering.shifts.experiment(shift.scenario)
                return AssistantAnswer(answer=result.explanation, run_ids=[result.recommended_id], mode="local",
                    evidence=[f"{t.run_id} · {t.delivered} unit · {t.duration_s:.1f} s · antre sistem {t.system_wait_s:.1f} s"
                              for t in result.trials])
            pool = report.operations.constraint if report.operations else report.bottleneck
            capacities = report.operations.capacity if report.operations else report.resources
            note = (f"Antrean terbesar di {pool} selama {capacities[pool].wait_s:.1f} s."
                    if pool else "Tidak ada antrean terukur.")
            text = (f"{len(report.waves)} wave, {kpi.delivered_units}/{kpi.ordered_units} unit diserahkan. "
                    f"{note}")
            return AssistantAnswer(answer=text, run_ids=[shift.run_id], mode="local",
                                   evidence=shift_evidence(shift))
        if isinstance(request, InspectRequest):
            snapshot = self.engineering.snapshot
            recent = self.engineering.store.recent(limit=4)
            text = f"Wave {snapshot.wave.number} memuat {snapshot.wave.ordered_units} unit. Zona aktif Blok M kanan, level 1."
            return AssistantAnswer(answer=text, run_ids=[run.run_id for run in recent], mode="local", evidence=[text])
        if isinstance(request, ExperimentRequest):
            result = self.engineering.run(request.scenario).summary
            text = (f"Run {result.run_id} mengantar {result.kpis.delivered_units} unit dalam "
                    f"{result.kpis.makespan_s:g} s dan menempuh {result.kpis.distance_source_units:g} satuan sumber.")
            return AssistantAnswer(answer=text, run_ids=[result.run_id], mode="local", evidence=[text])

        result = self.engineering.compare(request.baseline_id, request.alternative_id)
        changes = ", ".join(result.changed_parameters) or "konfigurasi setara"
        time = result.makespan_delta_s
        distance = result.distance_delta_source_units
        verdict = "Durasi kedua run setara." if time == 0 else ("Alternatif lebih cepat." if time < 0 else "Baseline lebih cepat.")
        text = f"{verdict} Selisih alternatif terhadap baseline {time:+g} s dan {distance:+g} satuan sumber. Perubahan konfigurasi {changes}."
        return AssistantAnswer(answer=text, run_ids=[result.baseline_id, result.alternative_id], mode="local", evidence=[text])

    def answer(self, request: AssistantRequest) -> AssistantAnswer:
        if isinstance(request, ChatRequest):
            if not self.slots.acquire(blocking=False):
                raise AssistantUnavailable("Asisten sedang melayani dua permintaan. Coba lagi sebentar.")
            try:
                try:
                    summary = resolve_shift(self.engineering.shifts, request)
                except ValidationError as error:
                    raise SimulationError("Skenario tidak valid.") from error
                if not summary:
                    return self._chat(request.prompt)
                facts = explain(summary, request.prompt, shift_evidence(summary), bool(request.shift_id))
                ids = [summary.run_id] if request.shift_id else []
                if summary.scenario.pilot or len(facts) == 1:
                    return local_result(facts, ids, "Analisis lokal.")
                try:
                    return self._chat(request.prompt, facts, ids)
                except AssistantUnavailable:
                    return local_result(facts, ids, "Model belum dapat menjawab. Hasil lokal.")
            finally:
                self.slots.release()
        return self._local(request)

    def _chat(self, prompt: str, facts=None, ids=None) -> AssistantAnswer:
        if self.config is None:
            raise AssistantUnavailable("Mode chat memerlukan model dan API key di backend. Gunakan tindakan asisten lokal.")
        config = self.config
        tools = [
            {"type": "function", "function": {"name": name, "description": description, "parameters": schema}}
            for name, description, schema in (
                ("inspect", "Read the warehouse and recent run IDs", {"type": "object", "properties": {}, "additionalProperties": False}),
                ("predict_picking", "Read the one-picker, 24-unit simulated time prediction for a catalog wave",
                 {"type":"object","properties":{"number":{"type":"string"}},"required":["number"],"additionalProperties":False}),
                ("diagnose_order", "Read only. Inspect missing waves and SKU gaps for an order in an existing shift",
                 {"type":"object","properties":{"run_id":{"type":"string"},"order_id":{"type":"string"}},
                  "required":["run_id","order_id"],"additionalProperties":False}),
                *((name, description, {"type": "object", "properties": {"run_id": {"type": "string"}},
                                       "required": ["run_id"], "additionalProperties": False})
                  for name, description in (("inspect_shift", "Inspect a shift by ID"),
                                            ("investigate_shift", "Read shift evidence and propose interventions without saving"),
                                            )),
                ("compare", "Compare two existing engine runs", {
                    "type": "object", "properties": {"baseline_id": {"type": "string"}, "alternative_id": {"type": "string"}},
                    "required": ["baseline_id", "alternative_id"], "additionalProperties": False,
                }),
            )
        ]
        if facts:
            tools = [{"type":"function", "function":{"name":"active_shift",
                      "description":"Baca bukti simulasi aktif dan diagnosis pesanan.",
                      "parameters":{"type":"object","properties":{}}}}]
        messages = [
            {"role": "system", "content": "Anda analis gudang. Gunakan tools untuk angka dan ID run, jelaskan dalam bahasa Indonesia. Selalu baca tool sebelum menjawab. Akses Anda hanya baca. Untuk perubahan arahkan ke Simulasi. Jangan menyebut angka di luar hasil tool. Bedakan hasil simulasi dari hasil lapangan."},
            {"role": "user", "content": prompt},
        ]
        if facts:
            messages[0]["content"] = ("Gunakan active_shift satu kali. Pilih satu sampai tiga indeks fakta "
                "yang paling menjawab pertanyaan beserta tindakan yang relevan. Jawab hanya array JSON "
                "berisi indeks berbasis nol, misalnya [0,1]. Jangan membuat fakta baru.")
        evidence: list[str] = []
        run_ids: list[str] = []
        used = 0
        try:
            with httpx.Client(timeout=15, transport=self.transport) as client:
                for _ in range(5):
                    response = client.post(
                        f"{config.base_url.rstrip('/')}/chat/completions",
                        headers={"Authorization": f"Bearer {config.api_key}"},
                        json={"model": config.model, "messages": messages, "tools": tools,
                              "tool_choice": "auto" if used else "required"},
                    )
                    response.raise_for_status()
                    message = response.json()["choices"][0]["message"]
                    if not isinstance(message, dict):
                        raise AssistantUnavailable("Format respons model tidak valid.")
                    calls = message.get("tool_calls") or []
                    if not isinstance(calls, list):
                        raise AssistantUnavailable("Format panggilan tool tidak valid.")
                    if not calls:
                        if not evidence:
                            raise AssistantUnavailable("Model belum menyertakan bukti dari tool. Gunakan investigasi lokal.")
                        text = message.get("content")
                        if not isinstance(text, str) or not text.strip():
                            raise AssistantUnavailable("Model tidak mengembalikan jawaban.")
                        if facts:
                            # Only return facts verbatim. Gemini chooses the relevant references and order.
                            try:
                                refs = json.loads(text.strip().removeprefix("```json").removesuffix("```"))
                                if not isinstance(refs, list) or not 1 <= len(refs) <= 3 or not all(
                                        type(i) is int and 0 <= i < len(facts) for i in refs):
                                    raise ValueError
                            except ValueError:
                                return local_result(facts, ids, "Jawaban tidak terverifikasi. Hasil lokal.")
                            text = " ".join(facts[i] for i in dict.fromkeys(refs))
                        elif not supported(text, evidence):
                            return local_result(evidence, run_ids, "Angka tidak sesuai bukti. Hasil lokal.")
                        return AssistantAnswer(answer=text, run_ids=list(dict.fromkeys(run_ids)), mode="llm", evidence=evidence)
                    if used + len(calls) > 4:
                        raise AssistantUnavailable("Batas panggilan tool per permintaan tercapai.")
                    used += len(calls)
                    messages.append({**message, "role": "assistant"})
                    for call in calls:
                        if facts:
                            if call["function"]["name"] != "active_shift" or used != 1:
                                raise AssistantUnavailable("Konteks tidak sesuai.")
                            evidence.extend(facts)
                            run_ids.extend(ids)
                            messages.append({"role":"tool","tool_call_id":call["id"],
                                             "content":json.dumps(dict(enumerate(facts)))})
                            continue
                        result = self._call_tool(call["function"]["name"], call["function"]["arguments"])
                        if isinstance(result, AssistantAnswer):
                            evidence.extend(result.evidence)
                            run_ids.extend(result.run_ids)
                            content = result.model_dump_json()
                        else:
                            content = json.dumps({"error": result})
                        messages.append({"role": "tool", "tool_call_id": call["id"], "content": content})
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as error:
            raise AssistantUnavailable("Provider model tidak dapat menyelesaikan permintaan.") from error
        raise AssistantUnavailable("Batas iterasi asisten tercapai.")

    def _call_tool(self, name: str, arguments: str) -> AssistantAnswer | str:
        try:
            inputs = json.loads(arguments)
            if not isinstance(inputs, dict) or "action" in inputs:
                return "Argumen tool tidak valid."
            if name == "predict_picking":
                request = PredictToolRequest.model_validate({**inputs, "action": name})
            elif name == "diagnose_order":
                request = DiagnoseToolRequest.model_validate({**inputs, "action": name})
            elif name in {"inspect_shift", "investigate_shift"}:
                request = ShiftToolRequest.model_validate({**inputs, "action": name})
            elif name == "compare":
                request = CompareRequest.model_validate({**inputs, "action": "compare"})
            elif name == "inspect":
                request = InspectRequest.model_validate({**inputs, "action": "inspect"})
            else:
                return "Tool tidak terdaftar."
            return self._local(request)
        except (ValidationError, RunNotFound, SimulationError, ValueError, TypeError):
            return "Argumen tool atau konfigurasi run tidak valid."
