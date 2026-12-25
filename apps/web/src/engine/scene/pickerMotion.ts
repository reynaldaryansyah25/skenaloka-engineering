import type {ReplayBundle} from '../../types/replay';
import type {PickerState} from '../playback/replay';
import {point,shelfBase,slots,type Point} from './facility';
import {basePose,blend,ease,grip,push} from './workerMotion';

type Move=NonNullable<PickerState['movement']>;
interface Segment {angle:number; from:number; to:number; length:number; distance:number; prior?:number}
const travel=new WeakMap<Move,Segment[]>();
const indexed=new WeakSet<ReplayBundle>();

// Use the engine's clock and node order. Only the stride length is measured
// in rendered metres, since X and Z have different display scales.
function indexWalks(bundle:ReplayBundle){
  if(indexed.has(bundle))return;
  indexed.add(bundle);
  const nodes=new Map(bundle.layout.nodes.map(n=>[n.id,n]));
  const previous=new Map<string,Segment>();
  for(const event of bundle.events){
    if(event.event_type!=='MOVE_STARTED')continue;
    const path=event.payload.path_node_ids.map(id=>nodes.get(id)!);
    const parts:Segment[]=[];
    const total=event.payload.distance_source_units;
    let time=event.sim_time_s;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i];
      const dx=b.x-a.x,dy=b.y-a.y;
      if(!dx&&!dy)continue;
      const end=time+Math.hypot(dx,dy)/total*event.payload.duration_s;
      const last=previous.get(event.entity_id);
      const segment={angle:Math.atan2(dy,dx),from:time,to:end,length:Math.hypot(dx*.078,dy*.064),
        distance:last?last.distance+last.length:0,prior:last?.angle};
      previous.set(event.entity_id,segment);
      parts.push(segment);
      time=end;
    }
    travel.set(event,parts);
  }
}

export function turn(from:number,to:number,t:number){
  const d=to-from;
  return from+Math.atan2(Math.sin(d),Math.cos(d))*t;
}

export function walkAt(bundle:ReplayBundle,picker:PickerState,time:number){
  const move=picker.movement;
  if(move){
    indexWalks(bundle);
    const route=travel.get(move);
    const leg=route?.find(s=>s.to>=time)??route?.at(-1);
    if(leg){
      const elapsed=time-leg.from;
      const duration=leg.to-leg.from||1;
      const prior=leg.prior??leg.angle;
      // On a U turn, pivot about the space between the cart and the worker.
      // Swinging the cart at full extension would sweep through the shelf.
      const reverse=Math.cos(leg.angle-prior)<-.95;
      const pivot=ease(0,Math.min(duration,reverse?1.31:.69),elapsed);
      const heading=turn(prior,leg.angle,pivot);
      const inset=reverse?.64*Math.sin(Math.PI*pivot):0;
      return {heading,inset,distance:leg.distance+leg.length*Math.min(1,Math.max(0,elapsed/duration)),
        walk:ease(0,.24,time-move.sim_time_s)*ease(0,.24,move.sim_time_s+move.payload.duration_s-time)};
    }
  }
  return {heading:picker.heading,inset:0,distance:0,walk:0};
}

function deckHeight(level:number){
  return level>2?shelfBase[level]+.255-1.45:0;
}

// LIFT_STARTED contains a duration. Its target comes from the same picker's
// next pick, even when other workers' events occur in between.
export function liftTarget(bundle:ReplayBundle,id:string,since:number){
  const next=bundle.events.find(e=>e.entity_id===id&&e.sim_time_s>=since&&e.event_type==='PICK_STARTED');
  return next?.event_type==='PICK_STARTED'?deckHeight(slots.get(next.payload.location_id)?.level??0):0;
}

// Each unit moves through approach, grasp, withdrawal, scan and release.
// A seek recreates all transforms from the event, with no animation clock.
export function pickAt(p:PickerState,time:number,offset:number){
  const slot=p.activeLocation&&slots.get(p.activeLocation);
  if(!slot||p.phase!=='picking')return null;
  const qty=Math.max(1,p.pickQuantity??1);
  const elapsed=(time-(p.since??0))/(p.pickDuration||1);
  const step=Math.min(qty,Math.max(0,elapsed*qty));
  const t=step%1;
  const a=point(slot),b=point(p.position);
  const x=(a[0]-b[0])*Math.cos(p.heading)-(a[2]-b[2])*Math.sin(p.heading)-offset;
  const z=(a[0]-b[0])*Math.sin(p.heading)+(a[2]-b[2])*Math.cos(p.heading);
  const face=Math.atan2(x,z);
  const turnIn=ease(0,.245,t);
  const withdraw=ease(.34,.55,t);
  const turnOut=ease(.397,.664,t);
  const place=ease(.691,.895,t);
  const back=ease(.89,1,t);
  const toward=turnIn*(1-turnOut);
  const reach=turnIn*(1-withdraw);
  const yaw=face*toward;
  const lip=Math.max(.46,Math.hypot(x,z)-.86);
  const forward=Math.max(0,lip-.52)*reach;
  const height=shelfBase[slot.level]+(slot.level===1?.356:.255);
  const deck=deckHeight(slot.level);
  const platform=deck*(1-ease(qty-.48,qty,step));
  const low=slot.level===1;
  const crossing=ease(.48,1.29,forward)*Math.sin(Math.PI*reach);
  const pose=push(basePose(time,0,forward,crossing));
  const dip=place*(1-back);
  pose.lean+=reach*(low?.63:.08)+dip*.44;
  pose.hips[1]-=reach*(low?.297:.005)+dip*.132;
  pose.hips[2]-=reach*(low?.088:0);
  pose.nod=blend(.06+.4*turnIn,low?.83:-.16,reach)-back*.4;
  pose.gaze=.26*Math.sign(face)*Math.sin(2*Math.PI*toward)*toward;
  pose.twist=.09*Math.sign(face)*Math.sin(2*Math.PI*toward);
  pose.feet.forEach((foot,i)=>{
    const lead=(i===0)===(face<0);
    foot.at[0]*=1+.37*reach;
    foot.at[2]+=(lead?.11:-.09)*reach;
    foot.at[1]+=.062*Math.sin(Math.PI*(lead?turnIn:turnOut));
  });
  const drop=.745+((p.cartUnits+Math.floor(step))%12>=6?.18:0);
  const localY=blend(blend(height-deck,1.205,withdraw),drop,place);
  // The actor already moves with 'forward'. The carton is its child, so
  // never add the aisle gap again as the operator steps back from the rack.
  const localZ=blend(blend(Math.min(lip,.52),.534,withdraw),.73,place);
  const item:Point=[0,localY,localZ];
  grip(pose,item,.191,ease(.04,.245,t)*(1-back));
  const scanned=elapsed>=1-Math.min(1.2/(p.pickDuration||1),.35);
  return {pose,yaw,forward,platform,item,holding:t>=.242&&t<.9,
    loaded:Math.min(qty,Math.floor(step)+(t>=.9?1:0)),scanned};
}
