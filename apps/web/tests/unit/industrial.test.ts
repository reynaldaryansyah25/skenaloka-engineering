import {test,expect} from 'vitest';
import {replayAt} from '../../src/engine/playback/replay';
import {track} from '../../src/engine/playback/journey';
import type {ReplayBundle} from '../../src/types/replay';
import order from '../../public/demo/order.json';
import automated from '../../public/demo/automated.json';
import consolidated from '../../public/demo/consolidation.json';
import {trialLabel} from '../../src/features/insights/metrics';
import dashboard from '../../public/demo/dashboard.json';
import type {Trial} from '../../src/types/shift';

test('an unfinished cart still moves toward its next shelf',()=>{
  const flow=(order as unknown as ReplayBundle).summary.report!.flow!;
  const [a,b]=flow.picks;
  const next=track(flow,'92053',(a.end+b.start)/2);
  expect(next.status).toBe('Menuju rak');
  expect(next.pick?.location).toBe(b.location);
});

test('replay returns to the assigned node and supports rewind',()=>{
  const run=automated as unknown as ReplayBundle;
  const last=replayAt(run,run.summary.kpis.makespan_s);
  expect(last.pickers.find(p=>p.id==='picker-2')?.position.id).toBe('CC-13');
  expect(replayAt(run,0).deliveredUnits).toBe(0);
  expect(replayAt(run,Infinity).deliveredUnits).toBe(48);
});
test('two waves for one order and its final shipment',()=>{
  const f=(consolidated as unknown as ReplayBundle).summary.report!.flow!;
  const j=track(f,'123931',Infinity);
  expect(j.dispatched).toBe(true);
  expect(j.received).toBe(17);
  expect(new Set(j.picks.map(p=>p.wave)).size).toBe(2);
});
test('suggested replay is labeled and tied to an actual improvement',()=>{
  const {reference,suggestion}=dashboard.gallery;
  expect(trialLabel(suggestion as Trial)).toContain('Rak alternatif');
  expect(suggestion.shipped).toBeGreaterThan(reference.shipped);
});
