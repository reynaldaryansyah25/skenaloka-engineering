"""Turn Python simulation outputs and source coordinates into a replay bundle."""

from ..contracts.replay import Layout, LayoutEdge, LayoutLocation, LayoutNode, ReplayBundle, RunComparison, RunSummary, StockRecord
from ..domain.models import StockLevel, WarehouseSnapshot
from ..navigation.graph import build_block_m_graph
from ..simulation.engine import BaselineResult, BaselineScenario, run_baseline


class ComparisonError(ValueError):
    """The two runs do not share comparable starting conditions."""


def _stock_record(level: StockLevel) -> StockRecord:
    return StockRecord(
        location_id=level.location_id, reference=level.sku.reference,
        size=format(level.sku.size.normalize(), "f"), quantity=level.quantity,
    )


def describe_run(
    snapshot: WarehouseSnapshot, scenario: BaselineScenario, result: BaselineResult,
    *, run_id: str, source_dir: str,
) -> RunSummary:
    return RunSummary(
        run_id=run_id, wave_number=snapshot.wave.number, source_dir=source_dir,
        scenario=scenario, stock_policy=snapshot.stock_policy,
        event_count=len(result.events), kpis=result.kpis,
        initial_stock=[_stock_record(level) for level in snapshot.initial_stock],
        final_stock=[_stock_record(level) for level in result.final_stock],
    )


def make_replay(snapshot: WarehouseSnapshot, scenario: BaselineScenario, *, run_id: str, source_dir: str) -> ReplayBundle:
    navigation = build_block_m_graph(snapshot)
    result = run_baseline(snapshot, scenario, run_id=run_id, navigation=navigation)
    layout = Layout(
        zone="Blok M kanan", staging_node_id=navigation.staging_node,
        nodes=[
            LayoutNode(id=node, x=data["position"].x, y=data["position"].y, level=data["position"].level)
            for node, data in navigation.network.nodes(data=True)
        ],
        edges=[LayoutEdge(start=start, end=end) for start, end in navigation.network.edges],
        locations=[
            LayoutLocation(id=location.location_id, x=location.position.x, y=location.position.y,
                           level=location.position.level, access_node_id=navigation.access_nodes.get(location.location_id))
            for location in snapshot.locations
        ],
    )
    return ReplayBundle(
        summary=describe_run(snapshot, scenario, result, run_id=run_id, source_dir=source_dir),
        layout=layout, events=result.events,
    )


def compare_runs(baseline: RunSummary, alternative: RunSummary) -> RunComparison:
    if baseline.wave_number != alternative.wave_number or baseline.initial_stock != alternative.initial_stock:
        raise ComparisonError("Kedua run harus memiliki wave dan stok awal yang sama.")
    original = baseline.scenario.model_dump(exclude={"scenario_id", "picker_id"})
    changed = alternative.scenario.model_dump(exclude={"scenario_id", "picker_id"})
    return RunComparison(
        baseline_id=baseline.run_id, alternative_id=alternative.run_id,
        distance_delta_source_units=round(alternative.kpis.distance_source_units - baseline.kpis.distance_source_units, 6),
        makespan_delta_s=round(alternative.kpis.makespan_s - baseline.kpis.makespan_s, 6),
        delivered_delta_units=alternative.kpis.delivered_units - baseline.kpis.delivered_units,
        changed_parameters=[field for field in original if original[field] != changed[field]],
    )
