import type { AssistantAnswer, Comparison, EngineeringStatus, Forecast, ReplayBundle, RunInput, RunSummary } from '../../types/replay';
import type { Catalog, ShiftInput, Trial, Recommendation, PilotLine } from '../../types/shift';
import type {Evaluation, Prediction, OrderStudy} from '../../types/intelligence';

async function request<T>(path: string, body?: object,signal?:AbortSignal,confirmation?:string): Promise<T> {
  const base = import.meta.env.VITE_ENGINEERING_API_BASE || '/api/v1';
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, body ? {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...(confirmation?{'X-Confirmation':confirmation}:{}) }, body: JSON.stringify(body),
    } : undefined);
  } catch {
    throw new Error('Engineering API belum dapat dijangkau.');
  }
  const json = await response.json().catch(() => null);
  if (!response.ok || json === null) {
    const detail = json?.detail;
    throw new Error(typeof detail === 'string' ? detail :
      Array.isArray(detail) ? detail.map(item => `${item.loc.at(-1)} ${item.msg}`).join(' · ') : 'Engineering API belum dapat dijangkau.');
  }
  return json as T;
}

export type HistoryAction = 'archive_all' | 'empty_trash';
export interface HistorySelection { runs:number; shifts:number; favorites:number; revision:string }

export interface Entry {
  id:string; label:string; notes:string; favorite:boolean; result:Trial|RunSummary;
}
export const api = {
  field:(input:object)=>request<import('../../types/studies').FieldReport>('/pilot/reconcile',input),
  risk:(input:object)=>request<import('../../types/studies').Risk>('/studies/risk',input),
  staffing:(input:object)=>request<import('../../types/studies').Staffing>('/studies/staffing',input),
  orderIssue:(run:string,id:string)=>request<import('../../types/intelligence').Issue>(
    '/shifts/'+encodeURIComponent(run)+'/orders/'+encodeURIComponent(id)),
  previewShift:(input:ShiftInput, signal?:AbortSignal)=>request<{
    prediction:Prediction|null;reason:string;plan_error:string|null;test_mae_s:number|null;
    plan:{requested:number;reserved:number;trips:number;added:number;blocked_access:number;short_stock:number}|null
  }>('/shifts/preview',input,signal),
  pickingModel:()=>request<Evaluation>('/ml/picking'),
  investigateOrder:(order_id:string,run_id:string|undefined,execute:boolean,allow_replenishment:boolean)=>
    request<OrderStudy>('/agent/order-study',{order_id,run_id,execute,allow_replenishment}),
  previewHistory:(action:HistoryAction)=>request<HistorySelection>('/library/bulk/'+action),
  changeHistory:(action:HistoryAction,revision:string)=>
    request<HistorySelection>('/library/bulk/'+action,{revision,confirm:true}),
  library:(kind:string, archived:boolean, offset:number, q:string)=>
    request<{items:Entry[];more:boolean;total:number}>('/library/'+kind+'?'+new URLSearchParams({archived:String(archived),offset:String(offset),q})),
  edit:(kind:string, ids:string[], fields:object)=>request('/library/'+kind,{ids,...fields}),
  wave:(number:string)=>request<{orders:{order_id:string;units:number;total:number;waves:Record<string,number>;verified:boolean}[]}>('/catalog/'+encodeURIComponent(number)),
  catalog: (q: string, status: string, offset: number) =>
    request<Catalog>('/catalog?' + new URLSearchParams({q,status,offset:String(offset),limit:'6'})),
  ready: () => request<Catalog>('/catalog?status=ready&limit=100'),
  inventory: (q: string) => request<{location:string;reference:string;size:string;quantity:number;abc:string}[]>(
    '/inventory?' + new URLSearchParams({q})),
  shift: (input: ShiftInput) => request<ReplayBundle>('/shifts',input),
  comparePolicy:(name:import('../../types/shift').Policy,input:ShiftInput)=>request<Recommendation>('/shifts/compare/'+name,input),
  sensitivity:(input:ShiftInput)=>request<import('../../types/shift').Sensitivity>('/shifts/sensitivity',input),
  optimize: (input: ShiftInput) => request<Recommendation>('/shifts/optimize',input),
  openShift: (id: string) => request<ReplayBundle>('/shifts/' + encodeURIComponent(id)),
  validate: (content: string) => request<PilotLine[]>('/pilot/validate',{content}),
  status: () => request<EngineeringStatus>('/status'),
  runs: () => request<RunSummary[]>('/runs'),
  replay: (id: string) => request<ReplayBundle>(`/runs/${encodeURIComponent(id)}`),
  run: (input: RunInput) => request<ReplayBundle>('/runs', input),
  forecast: () => request<Forecast>('/forecast'),
  compare: (baseline: string, alternative: string) => request<Comparison>(`/compare?${new URLSearchParams({ baseline_id: baseline, alternative_id: alternative })}`),
  prepare:(input:object)=>request<{summary:string;ticket:string}>('/assistant/prepare',input),
  ask: (input: object,ticket?:string) => request<AssistantAnswer>('/assistant', input,undefined,ticket),
};
