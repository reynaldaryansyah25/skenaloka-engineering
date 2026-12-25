import type { RoutePolicy, ShiftInput, ShiftReport } from './shift';
export type Strategy = 'source_order' | 'farthest_first';

export interface RunInput {
  strategy: Strategy;
  picker_count: number;
  cart_capacity_units: number;
  walking_speed_source_units_per_s: number;
  pick_time_s_per_unit: number;
}

export interface LayoutNode { id: string; x: number; y: number; level: number }
export interface LayoutLocation extends LayoutNode { access_node_id: string | null }
export interface Layout {
  zone: string;
  staging_node_id: string;
  nodes: LayoutNode[];
  edges: { start: string; end: string }[];
  locations: LayoutLocation[];
}

interface EventFields { schema_version: '1.0'; run_id: string; sequence: number; sim_time_s: number; entity_id: string }
interface Movement {
  phase: 'to_pick' | 'return_to_staging';
  from_node_id: string;
  to_node_id: string;
  path_node_ids: string[];
  distance_source_units: number;
  duration_s: number;
}
interface Pick { location_id: string; access_node_id: string; reference: string; size: string; quantity: number; duration_s: number }
export type ReplayEvent = EventFields & (
  | { event_type: 'TRIP_ASSIGNED' | 'TRIP_DELIVERED' | 'WAIT_STARTED' | 'WAIT_ENDED' | 'UNLOADING' | 'BREAK_STARTED' | 'BREAK_ENDED' | 'LIFT_STARTED';
      payload: { wave_number: string; staging_node_id: string; quantity: number; resource: string; duration_s: number } }
  | { event_type: 'WAVE_ASSIGNED'; payload: { wave_number: string; staging_node_id: string; ordered_units: number; cart_capacity_units: number } }
  | { event_type: 'MOVE_STARTED' | 'MOVE_COMPLETED'; payload: Movement }
  | { event_type: 'PICK_STARTED'; payload: Pick }
  | { event_type: 'PICK_COMPLETED'; payload: Pick & { stock_remaining_units: number; cart_load_units: number } }
  | { event_type: 'WAVE_COMPLETED'; payload: { wave_number: string; staging_node_id: string; delivered_units: number; cart_load_units: 0 } }
);

export interface KPIs {
  ordered_units: number;
  picked_units: number;
  delivered_units: number;
  backlog_units: number;
  visited_picking_locations: number;
  peak_cart_load_units: number;
  distance_source_units: number;
  walking_time_s: number;
  picking_time_s: number;
  makespan_s: number;
  throughput_units_per_hour: number;
  picker_utilization_fraction: number;
  returned_to_staging: boolean;
}

export interface Stock { location_id: string; reference: string; size: string; quantity: number }
export interface RunSummary {
  run_id: string;
  wave_number: string;
  scenario: { scenario_id: string; strategy: Strategy; picker_count: number } | ShiftInput;
  report?: ShiftReport;
  event_count: number;
  kpis: KPIs;
  initial_stock: Stock[];
  final_stock: Stock[];
}

export interface ReplayBundle { schema_version: '1.0'; layout: Layout; summary: RunSummary; events: ReplayEvent[] }
export interface Comparison {
  baseline_id: string; alternative_id: string; distance_delta_source_units: number;
  makespan_delta_s: number; delivered_delta_units: number; changed_parameters: string[];
}

export interface Forecast {
  status: 'calendar_unverified' | 'insufficient_data' | 'ready'; observed_days: number; missing_days: number;
  validation_days:number;validation_scores: {name:string;mae:number;wape:number|null}[];
  history:{day:string;actual:number;estimates:Record<string,number>}[];
  test_days: number; scores: { name: string; mae: number; wape: number | null }[];
  blockers:string[];first_test_date:string|null;last_observation:string|null;typical_error_units:number|null;
  selected_model: string | null; next_date: string | null; predicted_units: number | null;
}
export interface AssistantAnswer { comparisons?:(import('../features/insights/Investigation').EvidenceRow&{ordered:number})[]; mode: 'local' | 'llm'; answer: string; run_ids: string[]; evidence: string[] }
export interface EngineeringStatus { wave_number: string; active_zone: string; ordered_units: number; assistant_provider?:string; assistant_mode: 'local' | 'llm'; forecast_calendar_verified: boolean }

export const strategyNames: Record<RoutePolicy, string> = {
  nearest: 'Terdekat', two_opt: 'Terdekat + 2-opt',
  source_order: 'Urutan sumber', farthest_first: 'Sapuan dari ujung',
};
