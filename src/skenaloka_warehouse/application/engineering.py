"""Engineering operations used by both the browser API and the assistant."""

from pathlib import Path
from uuid import uuid4

from ..contracts.engineering import RunRequest
from ..contracts.replay import ReplayBundle, RunComparison
from ..data.loader import load_snapshot
from ..experiments.replay import compare_runs, make_replay
from ..infrastructure.persistence.runs import RunStore
from ..simulation.engine import BaselineScenario
from .shifts import Shifts


class Engineering:
    def __init__(self, source: Path, database: Path) -> None:
        self.snapshot = load_snapshot(source, wave_number="33871")
        self.source_name = source.name
        self.store = RunStore(database)
        self.shifts = Shifts(database)

    def run(self, request: RunRequest) -> ReplayBundle:
        scenario = BaselineScenario(
            scenario_id=f"{request.strategy}-{request.picker_count}-pickers", wave_number=self.snapshot.wave.number,
            picker_id="picker-1", **request.model_dump(),
        )
        replay = make_replay(self.snapshot, scenario, run_id=uuid4().hex, source_dir=self.source_name)
        self.store.save(replay)
        return replay

    def compare(self, baseline_id: str, alternative_id: str) -> RunComparison:
        return compare_runs(self.store.get(baseline_id).summary, self.store.get(alternative_id).summary)
