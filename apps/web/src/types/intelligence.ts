import type {DemoRun} from '../services/demo/client';

export interface Evaluation {
  interval?: {calibration:number;tested:number;cutoff:string;groups:number;hits:number;regret_s:number;
    segments: Record<string,{radius_s:number;count:number;mae_s:number;covered:number;pooled:boolean}>}|null;
  version:string;
  selected:string;
  dataset_sha256:string;
  counts:Record<string, number>;
  dates:Record<string, [string,string]>;
  excluded:Record<string, number>;
  scores:Record<string, {validation_mae_s:number;test_mae_s:number;test_wape:number;test_p90_s:number}>;
}
export interface Prediction {
  number:string;
  estimated_s:number;
  range_s?:[number,number]|null;
  added_units:number;
  model:string;
  dataset_sha256:string;
  inputs:Record<string,number>;
}
export interface Verification {
  prediction:Prediction;
  duration_s:number;
  absolute_error_s:number;
  run_id:string;
}
interface OrderLinks {
  order_id:string;
  required:number;
  verified:boolean;
  blocked:Record<string,string[]>;
  waves:Record<string, number>;
  items:{wave:string;reference:string;size:string;units:number;
    bins:{location:string;requested_in_wave:number;on_hand:number|null}[]}[];
}
export interface Gap {
  wave:string; reference:string; size:string; units:number;
  cause:'access'|'stock'|'mixed'|'unknown'; locations:string[];
}
export interface Issue {
  order: Pick<OrderLinks,'verified'|'blocked'>;
  missing_waves:Record<string,number>;
  gaps:Gap[];
  findings:string[];
}
export interface Outcome {
  run_id:string; group:string; waves:number; policy:string; picker_count:number;
  transfer:string|null; ordered:number; delivered:number; shipped_s:number|null;
  orders:number; shipped_orders:number|null; on_time:number|null;
  duration_s:number;queue_s:number;added:number;gaps:Gap[];
}
export interface OrderStudy {
  diagnosis:{
    run_id:string;order:OrderLinks;planned:number;delivered:number;shipped:number|null;
    missing_waves:Record<string, number>;gaps:Gap[];findings:string[];
  };
  plan:string[]; trials:Outcome[]; skipped:string[]; recommended_id:string|null; verdict:string;
}
export interface Packet {
  evaluation:Evaluation;
  verification:Verification;
  study:OrderStudy;
  replays:Record<string,DemoRun>;
}
