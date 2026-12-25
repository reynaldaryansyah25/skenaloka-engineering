import {expect,test} from 'vitest';
import demo from '../../public/demo/order.json';
import recovered from '../../public/demo/recovery.json';
import automated from '../../public/demo/automated.json';
import {adjacent,chronology} from '../../src/engine/playback/chronology';
import type {ReplayBundle} from '../../src/types/replay';
import {track,cameraTarget} from '../../src/engine/playback/journey';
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

test('all scans remain selectable while other carts transfer',()=>{
  const f=automated.summary.report.flow as unknown as Flow;
  expect(f.picks.some(p=>p.location==='D-17-11')).toBe(true);
  for(const p of f.picks){
    const j=track(f,p.order,p.scan,p);
    expect(j.now).toBeUndefined();
    expect(j.pick).toBe(p);
    expect(cameraTarget(j,f,p.scan,{kind:'picker',target:p}).picker).toBe(p.picker);
    const transfer=f.stages.find(s=>s.trip===p.trip&&s.stage==='transfer')!;
    expect(cameraTarget(j,f,transfer.start,{kind:'cart',target:p}).station).toBe(transfer);
    expect(cameraTarget(j,f,transfer.start,{kind:'carrier'}).station).toBe(transfer);
    expect(j.status).toBe('Pindai barcode');
  }
});

test('stepping includes action boundaries beyond the last delivery',()=>{
  const rows=chronology(demo as unknown as ReplayBundle);
  const times=[...new Set(rows.map(r=>r.time))];
  for(let i=0;i<times.length;i++){
    expect(adjacent(rows,times[i],1)?.time).toBe(times[i+1]);
    expect(adjacent(rows,times[i],-1)?.time).toBe(times[i-1]);
  }
  expect(adjacent(rows,190.4,1)?.time).toBeCloseTo(214.4);
});
