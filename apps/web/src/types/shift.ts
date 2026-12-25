export type RoutePolicy = 'source_order' | 'farthest_first' | 'nearest' | 'two_opt';
export interface PilotLine {
  wave: string; reference: string; location: string; size: string; quantity: number; on_hand: number;
}
export type Policy='storage'|'release'|'staging'|'adaptive'|'schedule'|'disruption'|'transfer';
export interface ShiftInput {
  active_wave_limit?:number;second_staging?:boolean;adaptive_staging?:boolean;stagger_s?:number;packing_stop_s?:number;
  packing_resume_after_s?:number;transfer_mode?:'manual'|'agv';agv_s?:number;
  outbound_enabled?:boolean;transfer_s?:number;sort_s_per_unit?:number;qc_s_per_unit?:number;
  pack_s?:number;packers?:number;stage_s?:number;load_s?:number;
  waves: string[]; picker_count: number; strategy: RoutePolicy; dispatch: 'batch' | 'balanced';
  stock_policy: 'strict' | 'provision' | 'backlog' | 'alternate' | 'replenish'; cart_capacity_units: number;
  release_interval_s: number; shift_duration_s: number; aisle_capacity: number; staging_capacity: number;
  unload_s: number; lift_count: number; lift_time_s: number; break_after_s: number; break_stagger_s?: number; break_duration_s: number;
  walking_speed_source_units_per_s: number; pick_time_s_per_unit: number;
  closed: string[]; outbound: string[]; priority: string[]; slotting: boolean; pilot: PilotLine[];
}
export interface Trial {
  variant?:string; shipped?:number|null;shipped_orders?:number|null;system_wait_s?:number;
  run_id: string; pickers: number; strategy: RoutePolicy; dispatch: string; slotting: boolean;
  duration_s: number; distance: number; delivered: number; wait_s: number; backlog: number;
}
export interface Recommendation { trials: Trial[]; recommended_id: string; explanation: string }
export type Eligibility = 'ready' | 'scenario' | 'blocked';
export interface Catalog {
  audit: { orders:number; invalid_orders:number; missing_locations: Record<string,number>; waves: number; statuses: Record<Eligibility, number>; missing_rows: number; without_picks: number };
  sections: string[]; reachable: number; total: number;
  items: {number: string; units: number; status: Eligibility; shortage: number; date: string; blocks: string[]; reasons: string[]}[];
}
export interface TransferResult {
  mode:'manual'|'agv';seconds:number;duration:number;queue:number;shipped:number;on_time:number;constraint:string|null;
}
export interface Sensitivity {manual:TransferResult;samples:TransferResult[]}
export interface Order {
  unfilled?:{wave:string;reference:string;size:string;units:number}[];
  id:string; required:number; planned:number; waves:Record<string,number>; verified:boolean;
  delivered:number; consolidated:number; shipped:number;
}
export interface PickLine {
  staging?:string;
  order:string; wave:string; trip:string; picker:string; location:string; reference:string; size:string;
  units:number; start:number; scan:number; end:number; handoff:number;
}
export type StageName='fetch'|'unload'|'transfer'|'return_cart'|'sort'|'qc'|'pack'|'stage'|'load'|'shipped';
export interface Stage {staging?:string;staging_y?:number;stage:StageName;actor:string;trip:string;order:string;units:number;start:number;end:number;wait:number}
export interface Flow {
  orders:Order[]; picks:PickLine[]; stages:Stage[]; source:'catalog'|'pilot'; pick_finish_s:number; shipped:number; waiting:number
}
export interface Operations {
  fill_rate:number; orders:number; complete:number; shipped_orders:number|null;
  shipped_at_cutoff:number|null; fulfillment:number|null; shipping_per_hour:number|null;
  productivity:Record<string,number>; queue_s:number; constraint:string|null; traffic_peak:string|null;
  capacity:Record<string,{servers:number;busy_s:number;wait_s:number;unavailable_s:number;utilization:number}>;
}
export interface ShiftReport {
  provenance?:{engine:string;catalog_sha256:string;input_sha256:string;output_sha256:string};
  picking_proof?:{number:string; model:string; dataset_sha256:string; estimated_s:number; absolute_error_s:number};
  operations?:Operations|null; variant?:string; parent_id?:string|null;
  flow?:Flow|null;
  allocations?: {wave:string;original:string;location:string|null;units:number;reference:string;size:string;reason:string}[];
  corridors: Record<string, [number, number][]>;
  waves: {number: string; units: number; delivered: number; backlog: number; release_s: number; scheduled_s?:number; completed_s: number | null}[];
  resources: Record<string, {visits: number; wait_s: number; distance: number}>;
  workers: Record<string, {home?:string; available_s?:number; trips: number; units: number; busy_s: number; wait_s: number; utilization: number}>;
  heat: Record<string, number>; swaps: Record<string, string>; provisioned: {quantity: number}[];
  bottleneck: string | null; wait_s: number; overtime_s: number; at_cutoff_backlog: number;
  blocked_units: number; dataset: string;
}
