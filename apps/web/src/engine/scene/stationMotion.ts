import type {Stage} from '../../types/shift';
import {packProgress,stagingPosition} from './dispatchState';
import {basePose,between,blend,ease,grip} from './workerMotion';
import type {Point} from './facility';

// The reader and both hand targets use the same transform, independent of
// the event duration. A short confirmation tap frees the right hand.
export function receiveAt(time:number,progress:number){
  const pose=basePose(time,3);
  const check=ease(.04,.33,progress)*(1-ease(.76,.985,progress));
  const tap=Math.sin(Math.PI*ease(.58,.808,progress));
  const tablet:Point=[0,1.016+.18*check,.445+.066*check];
  pose.nod=.21+.33*check;
  pose.gaze=-.42*(1-check);
  grip(pose,tablet,.208);
  pose.hands[1].at=between(pose.hands[1].at,[.064,tablet[1]+.05,tablet[2]-.047],tap);
  return {pose,tablet};
}

export function deskAt(x:number,index:number,time:number,activity?:Stage,slide?:Stage){
  const t=activity?packProgress(activity,time):0;
  const packing=activity?.stage==='pack';
  const size=packing?1:.8;
  const pose=basePose(time,index+5);
  const travel=slide?packProgress(slide,time):0;
  const onDesk=!!slide&&travel<.35;
  const parcel:Point=onDesk?stagingPosition(x,travel,0):
    [x+.26-.52*ease(.01,1,t),.989+.225*size,19.75];
  const dx=parcel[0]-x;
  const working=!!activity||onDesk;
  const release=onDesk?ease(.213,.35,travel):0;
  const step=working?Math.max(-.295,dx*.84)*(1-release):0;
  const z=onDesk?20.53+.32*ease(.02,.212,travel)*(1-release):working?20.53:20.62;
  const workerX=x+step;
  if(working){
    // Worker faces -Z. The carton edges and flap tips are expressed in the
    // worker's local frame. The two sides close before the sealing stroke.
    const side=workerX-parcel[0],front=z-parcel[2];
    const wave=Math.sin(t*Math.PI*(packing?6:4));
    pose.lean=(packing?.24:.395)+.035*wave;
    pose.nod=.56;
    pose.gaze=Math.sin(t*9)*.126;
    pose.twist=.07*wave;
    pose.hips[1]-=.037;
    grip(pose,[side,parcel[1]+.08,front-.18],size*.356);
    if(packing){
      const fold=1.24*(1-Math.min(1,ease(.08,.94,t)*1.8));
      const close=ease(.07,.535,t);
      const press=ease(.56,.62,t)*(1-ease(.86,.99,t));
      const release=ease(.69,.98,t);
      const lift=.028*Math.sin(Math.PI*ease(.015,.2,t));
      const edge=.355-.136*Math.cos(fold);
      pose.hands.forEach((hand,i)=>{
        const sign=i?1:-1;
        const seal=i?press:0;
        const height=parcel[1]+.232+.127*Math.sin(fold);
        hand.at=between(hand.at,[side+sign*blend(edge,.027,seal),
          height+lift,front-.239+close*.058+seal*.071],1-release);
        hand.pitch=-1.02;
      });
    }else if(onDesk){
      pose.twist=.34*ease(0,.18,travel)*(1-release);
      pose.gaze=pose.twist;
      const idle=basePose(time,index+5);
      pose.hands.forEach((hand,i)=>{
        const push=between(hand.at,[side-(i?.265:.344),parcel[1],front+(i?-.233:.008)],ease(0,.105,travel));
        hand.at=between(push,idle.hands[i].at,release);
      });
    }else{
      const reach=Math.sin(Math.PI*ease(.06,.96,t));
      pose.hands[1].at=between(pose.hands[1].at,[side+.08,parcel[1]+.208,front-.18],reach);
      pose.gaze+=reach*.23;
    }
  }
  return {pose,parcel,workerX,z,size,sealed:packing?ease(.08,.94,t):1};
}

export function dockAt(time:number,loading?:Stage){
  const t=loading?packProgress(loading,time):0;
  const follow=ease(.12,.71,t);
  const walk=Math.sin(Math.PI*follow);
  const pose=basePose(time,8,1.51*follow,walk);
  const guide=loading?1-ease(.05,.22,t):0;
  pose.nod=.18+.48*guide;
  pose.lean+=.62*guide;
  pose.hips[1]-=.166*guide;
  pose.gaze=loading?-.23*follow:.12;
  const z=24.38+1.51*follow;
  const angle=1.46-.86*follow;
  // Guide the near corner, then take two steps alongside the moving belt.
  const gap=24.48+4.24*t-z;
  const dx=.673;
  pose.hands[0].at=between(pose.hands[0].at,[
    dx*Math.cos(angle)-gap*Math.sin(angle),.79,
    dx*Math.sin(angle)+gap*Math.cos(angle)],guide);
  pose.hands[0].pitch=-.32-guide*.87;
  return {pose,z,angle};
}
