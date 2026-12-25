import {expect,test} from 'vitest';
import demo from '../../public/demo/automated.json';
import {handoffQueue,waitingCarts,clearance,packProgress} from '../../src/engine/scene/dispatchState';
import {shelfCases} from '../../src/engine/scene/inventory';
import {replayAt} from '../../src/engine/playback/replay';
import type {ReplayBundle} from '../../src/types/replay';

const replay=demo as unknown as ReplayBundle;
const flow=replay.summary.report!.flow!;
test('shelf balance includes every SKU and is reversible after scrubbing',()=>{
  const initial=[{location_id:'D-17-11',reference:'X',size:'8',quantity:18}];
  expect(shelfCases(initial,initial)).toHaveLength(18);
  expect(shelfCases([{...initial[0],quantity:11}],initial)).toHaveLength(11);
  expect(shelfCases([{...initial[0],quantity:0}],initial)).toHaveLength(0);
  const cases=(time:number)=>shelfCases(replayAt(replay,time).remainingStock,replay.summary.initial_stock);
  const start=cases(0);
  expect(cases(flow.pick_finish_s).length).toBeLessThan(start.length);
  expect(cases(0)).toEqual(start);
});
test('queued carts exist from handover up to actual collection only',()=>{
  const queue=handoffQueue(flow);
  const q=queue.find(item=>item.until>item.arrival.end)!;
  const visible=(time:number)=>waitingCarts(queue,time).some(s=>s.arrival.trip===q.arrival.trip);
  expect(visible(q.arrival.end-.01)).toBe(false);
  expect(visible(q.arrival.end)).toBe(true);
  expect(visible(q.until)).toBe(false);
  const pack=flow.stages.find(s=>s.stage==='pack')!;
  expect(packProgress(pack,pack.start)).toBe(0);
  expect(packProgress(pack,pack.end)).toBe(1);
});
test('proximity warning only for nearby active pickers',()=>{
  const active=replayAt(replay,0).pickers;
  expect(clearance(-5.7,1.4,active).close).toBe(true);
  expect(clearance(-30,20,active).close).toBe(false);
});
