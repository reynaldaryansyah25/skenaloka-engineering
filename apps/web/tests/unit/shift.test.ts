import { expect, it } from 'vitest';
import demo from '../../public/demo/shift.json';
import type { ReplayBundle } from '../../src/types/replay';
import { replayAt } from '../../src/engine/playback/replay';

const run = demo as unknown as ReplayBundle;
it('tracks three pickers and reconciles stock after seeking in either direction', () => {
  const start = replayAt(run,0);
  expect(start.pickers).toHaveLength(3);
  const end = replayAt(run,run.summary.kpis.makespan_s);
  expect(end.deliveredUnits).toBe(72);
  expect(end.remainingStock).toEqual(run.summary.final_stock);
  expect(end.pickers.every(p=>p.phase==='done' && p.cartUnits===0)).toBe(true);
  expect(replayAt(run,0)).toEqual(start);
  for (const second of [30,130,166,267,400]) {
    const state = replayAt(run,second);
    expect(state.pickedUnits).toBe(state.deliveredUnits + state.pickers.reduce((total,p)=>total+p.cartUnits,0));
  }
});
it('shows a queue for the duration emitted by Python', ()=>{
  const event = run.events.find(e=>e.event_type==='WAIT_ENDED' && e.payload.duration_s>0);
  if (event?.event_type!=='WAIT_ENDED') throw Error('Missing queue event');
  const state=replayAt(run,event.sim_time_s-event.payload.duration_s/2);
  expect(state.pickers.find(p=>p.id===event.entity_id)?.phase).toBe('waiting');
});
