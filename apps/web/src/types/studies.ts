export type Staffing = {
  recommended:number;
  options:Array<{
    pickers:number; used:number; duration_s:number; labor_s:number; amount_idr:number|null;
    per_order_idr:number|null; pending:number; late_units:number; on_time:number|null;
    shipped:number|null; queue_s:number; output_sha256:string
  }>
};
export type Risk = {
  seed:number; spread_pct:number; repeats:number; durations_s:number[];
  median_s:number; p90_s:number; overtime:number; incomplete:number;
  worst:import('./shift').ShiftInput;
};
export type FieldReport={
  duration_s:number; input_sha256:string; rows:{batch:string;phase:string;observed_s:number;delta_s:number}[];
  validation_mae_s:number; bias_s:number; adjusted_mae_s:number; within_tolerance:boolean|null; reordered:boolean;
};
