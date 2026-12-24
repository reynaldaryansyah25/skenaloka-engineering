"""Run a baseline scenario and publish its event trace and KPI summary."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

from pydantic import ValidationError

from ..data.loader import DatasetValidationError, load_snapshot
from ..navigation.graph import NavigationError
from ..simulation.engine import BaselineScenario, SimulationError, run_baseline
from .replay import describe_run


def execute_baseline(scenario_path: Path, source_dir: Path, output_root: Path) -> Path:
    """Run the scenario and return the directory containing the two output files."""
    scenario = BaselineScenario.model_validate_json(scenario_path.read_text(encoding="utf-8-sig"))
    snapshot = load_snapshot(source_dir, wave_number=scenario.wave_number)
    run_id = uuid4().hex
    result = run_baseline(snapshot, scenario, run_id=run_id)
    summary = describe_run(snapshot, scenario, result, run_id=run_id, source_dir=source_dir.as_posix())

    output_root.mkdir(parents=True, exist_ok=True)
    destination = output_root / run_id
    with TemporaryDirectory(prefix=".baseline-", dir=output_root) as temporary:
        directory = Path(temporary)
        with (directory / "events.jsonl").open("w", encoding="utf-8", newline="\n") as stream:
            for event in result.events:
                stream.write(event.model_dump_json() + "\n")
        (directory / "summary.json").write_text(
            summary.model_dump_json(indent=2) + "\n", encoding="utf-8", newline="\n"
        )
        directory.rename(destination)
    return destination


def _main() -> None:
    parser = argparse.ArgumentParser(description="Run the single-picker warehouse baseline.")
    parser.add_argument("scenario", type=Path, help="baseline scenario JSON")
    parser.add_argument("source_dir", type=Path, help="directory containing the validated source CSV sample")
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/runs"))
    args = parser.parse_args()
    try:
        destination = execute_baseline(args.scenario, args.source_dir, args.output_dir)
    except (OSError, ValidationError, DatasetValidationError, NavigationError, SimulationError) as error:
        parser.exit(1, f"{error}\n")
    print(destination.as_posix())


if __name__ == "__main__":
    _main()
