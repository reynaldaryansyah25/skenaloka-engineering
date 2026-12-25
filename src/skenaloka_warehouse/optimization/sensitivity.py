"""One-factor experiments. Each row starts from the same stock snapshot."""
from pydantic import BaseModel
from ..contracts.shift import ShiftRequest
from ..simulation.engine import SimulationError
from ..simulation.shift import simulate


class Result(BaseModel):
    mode: str
    seconds: float
    duration: float
    queue: float
    shipped: int
    on_time: int
    constraint: str | None


class Sensitivity(BaseModel):
    manual: Result
    samples: list[Result]


def sensitivity(request: ShiftRequest) -> Sensitivity:
    if not request.outbound_enabled:
        raise SimulationError("Aktifkan pengiriman untuk mengukur sensitivitas transfer.")
    if len(request.waves) > 12:
        raise SimulationError("Uji sensitivitas dibatasi sampai 12 wave per eksperimen.")

    def measure(mode, seconds):
        parameter = "agv_s" if mode == "agv" else "transfer_s"
        config = request.model_copy(update={"transfer_mode": mode, parameter: seconds})
        summary = simulate(config, run_id=f"sample-{mode}-{seconds}").summary
        ops = summary.report.operations
        return Result(mode=mode, seconds=seconds, duration=summary.kpis.makespan_s, queue=ops.queue_s,
                      shipped=summary.report.flow.shipped, on_time=ops.shipped_at_cutoff, constraint=ops.constraint)

    # Include a matched-duration control and the operator's actual setting.
    grid = sorted({10, 14, 18, 24, 32, request.agv_s, request.transfer_s})
    return Sensitivity(manual=measure("manual", request.transfer_s),
                       samples=[measure("agv", seconds) for seconds in grid])
