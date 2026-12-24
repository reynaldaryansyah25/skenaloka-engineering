import type { AssistantAnswer, Comparison, EngineeringStatus, Forecast, ReplayBundle, RunInput, RunSummary } from '../../types/replay';
import type { Catalog, ShiftInput, Trial, Recommendation, PilotLine } from '../../types/shift';

async function request<T>(path: string, body?: object): Promise<T> {
  const base = import.meta.env.VITE_ENGINEERING_API_BASE || '/api/v1';
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, body ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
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

export interface Entry {
  id:string; label:string; notes:string; favorite:boolean; result:Trial|RunSummary;
}
export const api = {
  library:(kind:string, archived:boolean, offset:number, q:string)=>
    request<{items:Entry[];more:boolean}>('/library/'+kind+'?'+new URLSearchParams({archived:String(archived),offset:String(offset),q})),
  edit:(kind:string, ids:string[], fields:object)=>request('/library/'+kind,{ids,...fields}),
  wave:(number:string)=>request<{orders:{order_id:string;units:number;total:number;waves:Record<string,number>;verified:boolean}[]}>('/catalog/'+encodeURIComponent(number)),
  catalog: (q: string, status: string, offset: number) =>
    request<Catalog>('/catalog?' + new URLSearchParams({q,status,offset:String(offset),limit:'6'})),
  ready: () => request<Catalog>('/catalog?status=ready&limit=100'),
  inventory: (q: string) => request<{location:string;reference:string;size:string;quantity:number;abc:string}[]>(
    '/inventory?' + new URLSearchParams({q})),
  shift: (input: ShiftInput) => request<ReplayBundle>('/shifts',input),
  comparePolicy:(name:import('../../types/shift').Policy,input:ShiftInput)=>request<Recommendation>('/shifts/compare/'+name,input),
  optimize: (input: ShiftInput) => request<Recommendation>('/shifts/optimize',input),
  shifts: () => request<Trial[]>('/shifts'),
  openShift: (id: string) => request<ReplayBundle>('/shifts/' + encodeURIComponent(id)),
  validate: (content: string) => request<PilotLine[]>('/pilot/validate',{content}),
  status: () => request<EngineeringStatus>('/status'),
  runs: () => request<RunSummary[]>('/runs'),
  replay: (id: string) => request<ReplayBundle>(`/runs/${encodeURIComponent(id)}`),
  run: (input: RunInput) => request<ReplayBundle>('/runs', input),
  forecast: () => request<Forecast>('/forecast'),
  compare: (baseline: string, alternative: string) => request<Comparison>(`/compare?${new URLSearchParams({ baseline_id: baseline, alternative_id: alternative })}`),
  ask: (input: object) => request<AssistantAnswer>('/assistant', input),
};
