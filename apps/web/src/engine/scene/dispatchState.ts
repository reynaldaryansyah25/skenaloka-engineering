import type {Flow,Stage} from '../../types/shift';
import type {PickerState} from '../playback/replay';
import {ease} from './workerMotion';
import {floorX,point} from './facility';

export function handoffQueue(flow:Flow){
  const pickup=new Map(flow.stages.filter(s=>s.stage==='transfer').map(s=>[s.trip,s.start]));
  return flow.stages.filter(s=>s.stage==='unload'&&pickup.has(s.trip)).map(s=>({
    arrival:s,until:pickup.get(s.trip)!
  }));
}

export function waitingCarts(queue:ReturnType<typeof handoffQueue>,time:number){
  const lanes=new Map<string,number>();
  return queue.filter(q=>q.arrival.end<=time&&q.until>time).map(({arrival,until})=>{
    const lane=arrival.staging??'CC-08',index=lanes.get(lane)??0;
    lanes.set(lane,index+1);
    return {arrival,index,until,x:floorX(arrival.staging_y??631)-index*.92};
  });
}

// Display-only separation inside the cross aisle. It never modifies engine times.
export function clearance(x:number,z:number,pickers:PickerState[]){
  const distance=pickers.reduce((d,p)=>{
    if(p.phase==='done'||p.phase==='break')return d;
    const [px,,pz]=point(p.position);
    return Math.min(d,Math.hypot(x-px,z-pz));
  },Infinity);
  return {close:distance<3.5,offset:Math.max(0,Math.min(1,(3.5-distance)/2))*1.12};
}

export function packProgress(s:Stage,time:number){
  return Math.max(0,Math.min(1,(time-s.start)/(s.end-s.start||1)));
}

// The heights include the parcel half-height. The apron rollers meet the
// trailer at z=28.14. Both sides of every transition share one endpoint.
export function loadPosition(t:number,index:number):[number,number,number]{
  const slot=Math.max(0,index)%9;
  const z=24.48+Math.min(1,Math.max(0,t))*4.24;
  const ramp=Math.max(0,Math.min(1,(z-26.45)/1.69));
  const inside=Math.max(0,Math.min(1,(z-28.14)/.58));
  return [-35+(slot%3-1)*.75*inside,.64+.48*ramp+Math.floor(slot/3)*.46*inside,z];
}

export function stagingPosition(x:number,t:number,index:number):[number,number,number]{
  if(t<.26)return [x-.26-.63*ease(.03,.255,t),1.214,19.75+.58*ease(0,.26,t)];
  if(t<.45){
    const u=(t-.26)/.19;
    return [x-.89,1.214-.574*Math.min(1,u*1.88/1.4),20.33+1.88*u];
  }
  if(t<.72)return [x-.89+(-35-x+.89)*(t-.45)/.27,.64,22.21];
  return [-35,.64,22.21+(2.27-index*.54)*(t-.72)/.28];
}
