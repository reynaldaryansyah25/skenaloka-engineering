import type { ReplayBundle } from '../../types/replay';
import type { Trial } from '../../types/shift';
import { strategyNames } from '../../types/replay';

export const trialKeys = ['source', 'nearest', 'shift', 'balanced', 'four', 'slotting'] as const;
export type Sample = typeof trialKeys[number];
export type DemoTrial = Trial & {key: Sample};
export type Series = [string, number][];
export interface Insights {
  sensitivity:import('../../types/shift').Sensitivity;
  forecast:import('../../types/replay').Forecast;
  supply:{key:import('../../services/demo/client').SupplyCase;order:import('../../types/shift').Order;added:number}[];
  investigation:{result:Trial;on_time:number;allocations:NonNullable<import('../../types/shift').ShiftReport['allocations']>}[];
  gallery:Record<'consolidation'|'manual'|'incident'|'automated'|'suggestion'|'reference',Trial>;
  catalog: {
    source: string; waves: number; statuses: {ready:number; scenario:number; blocked:number};
    quality:{rc:{rows:number;waves:number;review:string[];other:number};orders:number;invalid:number;unmapped:Series}; missingRows:number; withoutPicks:number; months: Series; blocks: Series; products: Series; frequency:Series; calendar:{observed:number;missing:number};
    sizes: Series; units:number; locations:number; references:number;
  };
  stock: { waves:number; delivered:number; ordered:number; backlog:number };
  trials: DemoTrial[];
}

export function trialLabel(row: Trial) {
  if(row.variant) return row.variant;
  const additions = [row.dispatch === 'balanced' && 'merata', row.slotting && 'relokasi'].filter(Boolean);
  return [strategyNames[row.strategy], ...additions, row.pickers+' picker'].join(' · ');
}

export type Metric = 'duration_s'|'distance'|'wait_s'|'backlog';
export const metrics = {duration_s:'Durasi', distance:'Jarak', wait_s:'Antrean', backlog:'Backlog'};
export const metricUnit = {duration_s:'dtk',distance:'satuan',wait_s:'dtk',backlog:'unit'};
export interface Wait {start:number; duration:number; resource:string; picker:string}
export function timeline(run: ReplayBundle) {
  const {events,summary:{kpis}} = run;
  const max = Math.max(1,kpis.ordered_units);
  const pos = (time:number) => +(time/Math.max(.001,kpis.makespan_s)*1000).toFixed(3);
  const level = (units:number) => +(200*(1-units/max)).toFixed(3);
  const starts = new Map<string, number>();
  const units = new Map<string, number>();
  const waits: Wait[] = [];
  let picked=0, delivered=0, picks='M0 200', drops='M0 200';
  for(const {entity_id:id,sim_time_s:time,...event} of events) {
    if(event.event_type==='PICK_COMPLETED') {
      picked+=event.payload.quantity;
      units.set(id,(units.get(id)??0)+event.payload.quantity);
      picks+='H'+pos(time)+'V'+level(picked);
    } else if(event.event_type==='TRIP_DELIVERED'||event.event_type==='WAVE_COMPLETED'){
      delivered+='delivered_units' in event.payload ? event.payload.delivered_units : event.payload.quantity;
      drops+='H'+pos(time)+'V'+level(delivered);
    } else if(event.event_type==='WAIT_STARTED') starts.set(id,time);
    else if(event.event_type==='WAIT_ENDED'){
      const start=starts.get(id);
      if(start!==undefined && event.payload.duration_s>0)
        waits.push({start,duration:event.payload.duration_s,resource:event.payload.resource,picker:id});
      starts.delete(id);
    }
  }
  return {picked,delivered,picks:picks+'H1000',drops:drops+'H1000',units,
    waits:waits.sort((a,b)=>b.duration-a.duration)};
}
