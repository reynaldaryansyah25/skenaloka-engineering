import {expect,test} from 'vitest';
import demo from '../../public/demo/order.json';
import recovered from '../../public/demo/recovery.json';
import {track} from '../../src/engine/playback/journey';
import type {Flow} from '../../src/types/shift';

test('a scan previews the correct SKU without advancing the stock counter',()=>{
  const f=demo.summary.report.flow as Flow;
  expect(track(f,'92053',0).picked).toBe(0);
  for(const p of f.picks){
    const j=track(f,'92053',p.scan);
    expect(j.status).toBe('Pindai barcode');
    expect(j.active?.reference).toBe(p.reference);
    expect(track(f,'92053',p.end).picked-j.picked).toBe(p.units);
  }
  expect(track(f,'92053',f.pick_finish_s).received).toBe(4);
  expect(track(f,'92053',0).received).toBe(0);
});

test('a completed wave may leave orders waiting',()=>{
  const f=recovered.summary.report.flow as unknown as Flow;
  const j=track(f,'89518',Infinity);
  expect(j.received).toBe(12);
  expect(j.order.required).toBe(132);
  expect(j.dispatched).toBe(false);
});
