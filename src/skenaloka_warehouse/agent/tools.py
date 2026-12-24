"""Bounded warehouse tools backed by the same operations as Scenario Lab."""

import json
from dataclasses import dataclass

import httpx
from pydantic import ValidationError

from ..application.engineering import Engineering
from .investigation import investigate
from ..contracts.engineering import (
    AssistantAnswer, ChatRequest, CompareRequest, ExperimentRequest, InspectRequest, RunRequest, ShiftToolRequest,
)
from ..infrastructure.persistence.runs import RunNotFound
from ..simulation.engine import SimulationError


class AssistantUnavailable(RuntimeError):
    """The requested model is unavailable or returned an invalid response."""


@dataclass(frozen=True, slots=True)
class LLMConfig:
    base_url: str
    model: str
    api_key: str


class Assistant:
    def __init__(self, engineering: Engineering, config: LLMConfig | None, transport: httpx.BaseTransport | None = None) -> None:
        self.engineering = engineering
        self.config = config
        self.transport = transport

    def _local(self, request: InspectRequest | CompareRequest | ExperimentRequest | ShiftToolRequest) -> AssistantAnswer:
        if isinstance(request, ShiftToolRequest):
            if request.action in {"investigate_shift", "test_recommendation"}:
                return investigate(self.engineering.shifts, request.run_id, request.action == "test_recommendation")
            shift = self.engineering.shifts.get(request.run_id).summary
            report, kpi = shift.report, shift.kpis
            if request.action == "optimize_shift":
                result = self.engineering.shifts.experiment(shift.scenario)
                return AssistantAnswer(answer=result.explanation, run_ids=[result.recommended_id], mode="local",
                    evidence=[f"{t.run_id} · {t.delivered} unit · {t.duration_s:.1f} s · antre {t.wait_s:.1f} s"
                              for t in result.trials])
            pool = report.operations.constraint if report.operations else report.bottleneck
            capacities = report.operations.capacity if report.operations else report.resources
            note = (f"Antrean terbesar di {pool} selama {capacities[pool].wait_s:.1f} s."
                    if pool else "Tidak ada antrean terukur.")
            text = (f"{len(report.waves)} wave, {kpi.delivered_units}/{kpi.ordered_units} unit diserahkan. "
                    f"Backlog pada batas shift {report.at_cutoff_backlog} unit. {note} "
                    f"Tambahan stok skenario {sum(r.quantity for r in report.provisioned)} unit.")
            return AssistantAnswer(answer=text, run_ids=[shift.run_id], mode="local", evidence=[text])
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

    def answer(self, request: InspectRequest | CompareRequest | ExperimentRequest | ChatRequest | ShiftToolRequest) -> AssistantAnswer:
        if isinstance(request, ChatRequest):
            return self._chat(request.prompt)
        return self._local(request)

    def _chat(self, prompt: str) -> AssistantAnswer:
        if self.config is None:
            raise AssistantUnavailable("Mode chat memerlukan model dan API key di backend. Gunakan tindakan asisten lokal.")
        config = self.config
        tools = [
            {"type": "function", "function": {"name": name, "description": description, "parameters": schema}}
            for name, description, schema in (
                ("inspect", "Read the warehouse and recent run IDs", {"type": "object", "properties": {}, "additionalProperties": False}),
                ("experiment", "Run a picking scenario", RunRequest.model_json_schema()),
                *((name, description, {"type": "object", "properties": {"run_id": {"type": "string"}},
                                       "required": ["run_id"], "additionalProperties": False})
                  for name, description in (("inspect_shift", "Inspect a shift by ID"),
                                            ("investigate_shift", "Read shift evidence and propose interventions without saving"),
                                            ("test_recommendation", "Only on explicit request, test and save up to three recommendations"),
                                            ("optimize_shift", "Compare bounded trials on an existing shift when requested"))),
                ("compare", "Compare two existing engine runs", {
                    "type": "object", "properties": {"baseline_id": {"type": "string"}, "alternative_id": {"type": "string"}},
                    "required": ["baseline_id", "alternative_id"], "additionalProperties": False,
                }),
            )
        ]
        messages = [
            {"role": "system", "content": "Anda analis gudang. Gunakan tools untuk angka dan ID run, jelaskan dalam bahasa Indonesia. Jalankan eksperimen hanya saat diminta. Bedakan hasil simulasi dari hasil lapangan."},
            {"role": "user", "content": prompt},
        ]
        evidence: list[str] = []
        run_ids: list[str] = []
        used = 0
        try:
            with httpx.Client(timeout=25, transport=self.transport) as client:
                for _ in range(5):
                    response = client.post(
                        f"{config.base_url.rstrip('/')}/chat/completions",
                        headers={"Authorization": f"Bearer {config.api_key}"},
                        json={"model": config.model, "messages": messages, "tools": tools},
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
                        return AssistantAnswer(answer=text, run_ids=list(dict.fromkeys(run_ids)), mode="llm", evidence=evidence)
                    if used + len(calls) > 4:
                        raise AssistantUnavailable("Batas panggilan tool per permintaan tercapai.")
                    used += len(calls)
                    messages.append({"role": "assistant", "content": message.get("content"), "tool_calls": calls})
                    for call in calls:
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
            if name in {"inspect_shift", "optimize_shift", "investigate_shift", "test_recommendation"}:
                request = ShiftToolRequest.model_validate({**inputs, "action": name})
            elif name == "experiment":
                request = ExperimentRequest(action="experiment", scenario=RunRequest.model_validate(inputs))
            elif name == "compare":
                request = CompareRequest.model_validate({**inputs, "action": "compare"})
            elif name == "inspect":
                request = InspectRequest.model_validate({**inputs, "action": "inspect"})
            else:
                return "Tool tidak terdaftar."
            return self._local(request)
        except (ValidationError, RunNotFound, SimulationError, ValueError, TypeError):
            return "Argumen tool atau konfigurasi run tidak valid."
