"""Build the static replay files shipped with the browser demo."""

import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from ..contracts.replay import ReplayBundle
from ..contracts.shift import ShiftReplay
from .dashboard import publish_dashboard
from .publish_intelligence import publish_intelligence, publish_diagnoses
from ..data.loader import load_snapshot
from ..simulation.engine import BaselineScenario
from .replay import compare_runs, make_replay


def publish_demo(source: Path, scenarios: Path, destination: Path) -> None:
    snapshot = load_snapshot(source, wave_number="33871")
    runs: dict[str, ReplayBundle] = {}
    for name, path in (("baseline", "baseline.json"), ("alternative", "route-optimization.json")):
        scenario = BaselineScenario.model_validate_json((scenarios / path).read_text(encoding="utf-8"))
        runs[name] = make_replay(snapshot, scenario, run_id=f"demo-{name}-33871", source_dir=source.name)
    comparison = compare_runs(runs["baseline"].summary, runs["alternative"].summary)
    destination.mkdir(parents=True, exist_ok=True)
    for name, bundle in runs.items():
        (destination / f"{name}.json").write_text(bundle.model_dump_json() + "\n", encoding="utf-8")
    (destination / "comparison.json").write_text(comparison.model_dump_json(indent=2) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=Path("data/sample/wave_33871"))
    parser.add_argument("--scenarios", type=Path, default=Path("scenarios/warehouse"))
    parser.add_argument("--output", type=Path, default=Path("apps/web/public/demo/wave-33871"))
    args = parser.parse_args()
    publish_demo(args.source, args.scenarios, args.output)
    (args.output.parent / "pilot.csv").write_bytes(Path("data/sample/pilot.csv").read_bytes())
    (args.output.parent / "wms-synthetic.csv").write_bytes(Path("data/sample/wms-synthetic.csv").read_bytes())
    publish_dashboard(args.output.parent)
    publish_intelligence(args.output.parent)
    publish_diagnoses(args.output.parent)
    from ..data.catalog import catalog
    from ..navigation.facility import Facility
    Path("apps/web/src/engine/scene/network.json").write_text(
        json.dumps(Facility(catalog()).corridors,sort_keys=True)+"\n", encoding="utf-8")
    export_contracts(args.source)


def export_contracts(source: Path = Path("data/sample/wave_33871")) -> None:
    """Build the compatibility fixtures against an isolated store."""
    Path("contracts/v1/shift.schema.json").write_text(
        json.dumps(ShiftReplay.model_json_schema(mode="serialization"), indent=2) + "\n", encoding="utf-8")
    schema = ReplayBundle.model_json_schema(mode="serialization")
    Path("contracts/v1/replay.schema.json").write_text(json.dumps({
        "$schema": "https://json-schema.org/draft/2020-12/schema", **schema,
    }, indent=2) + "\n", encoding="utf-8")
    from ..api.main import create_app
    with TemporaryDirectory() as temp:
        api = create_app(source=source, database=Path(temp) / "schema.sqlite3")
        Path("contracts/openapi.json").write_text(
            json.dumps(api.openapi(), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
