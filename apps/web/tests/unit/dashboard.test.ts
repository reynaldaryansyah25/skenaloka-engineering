import { it, expect } from 'vitest';
import demo from '../../public/demo/shift.json';
import wave from '../../public/demo/wave-33871/baseline.json';
import dashboard from '../../public/demo/dashboard.json';
import { replayAt } from '../../src/engine/playback/replay';
import { timeline, trialKeys } from '../../src/features/insights/metrics';
import { demoFile } from '../../src/services/demo/client';
import type { ReplayBundle } from '../../src/types/replay';

it('uses actual pick and delivery events for both simulation contracts',()=>{
  for(const sample of [demo,wave]){
    const run=sample as unknown as ReplayBundle;
    const chart=timeline(run);
    expect(chart.delivered).toBe(run.summary.kpis.delivered_units);
    expect(chart.picked).toBe(run.summary.kpis.picked_units);
    expect([...chart.units.values()].reduce((a,b)=>a+b,0)).toBe(chart.picked);
    expect(chart.drops).toContain('V0');
  }
});
it('uses exact queue times for drill-down, independent of the formatted timestamp',()=>{
  const run=demo as unknown as ReplayBundle;
  const {waits}=timeline(run);
  expect(waits[0]).toMatchObject({picker:'picker-3',start:21,resource:'L-09'});
  expect(waits.reduce((n,w)=>n+w.duration,0)).toBeCloseTo(72.2);
  for(const w of waits)expect(replayAt(run,w.start).pickers.find(p=>p.id===w.picker)?.phase).toBe('waiting');
});
it('resolves local comparison and single-wave assets separately',()=>{
  expect(dashboard.trials.map(t=>t.key)).toEqual(trialKeys);
  expect(demoFile('baseline')).toBe('wave-33871/baseline');
  for(const name of trialKeys)expect(demoFile(name)).toBe(name);
});
