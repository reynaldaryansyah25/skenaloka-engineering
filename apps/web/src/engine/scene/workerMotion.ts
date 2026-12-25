import type {Point} from './facility';

export const blend=(a:number,b:number,t:number)=>a+(b-a)*t;
export function ease(a:number,b:number,t:number){
  const w=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return w*w*(3-2*w);
}
export function between(a:Point,b:Point,t:number):Point{
  return [blend(a[0],b[0],t),blend(a[1],b[1],t),blend(a[2],b[2],t)];
}

export interface Hand {at:Point; pitch:number}
export interface Foot {at:Point; pitch:number}
export interface Pose {
  hips:Point;
  lean:number;
  twist:number;
  roll:number;
  nod:number;
  gaze:number;
  hands:[Hand,Hand];
  feet:[Foot,Foot];
}

// All targets are in the operator's frame, +Z forward. One cycle covers two
// steps. The stance foot travels opposite the body at the same linear speed.
export const strideLength=1.02;
export function footAt(distance:number,side:number,weight:number):Foot{
  const t=(distance/strideLength+(side<0?.5:0))%1;
  const contact=.57;
  const swing=Math.max(0,(t-contact)/(1-contact));
  const arc=Math.sin(swing*Math.PI);
  const z=t<contact?contact/2-t:contact*(ease(0,1,swing)-.5);
  const pitch=weight*arc*(.25*Math.cos(swing*Math.PI)+.085);
  const height=.093+weight*arc*(.105+.025*Math.cos(swing*Math.PI));
  return {at:[side*(.115+.014*weight*arc),height,z*strideLength*weight],pitch};
}

export function basePose(time:number,seed:number,distance=0,walk=0):Pose{
  const cycle=distance*Math.PI*2/strideLength;
  const pulse=Math.sin(time*1.73+seed*2.23);
  const sway=Math.sin(time*.97+seed);
  const swing=Math.sin(cycle-.25)*walk;
  const idle=1-walk;
  const hand=(side:number):Hand=>({
    at:[side*.287,.739+.064*Math.abs(swing)+.006*pulse,.079+side*swing*.264],pitch:-.35-.39*side*swing,
  });
  return {
    hips:[-.025*swing+.009*sway*idle,.916-walk*(.03+.014*Math.cos(cycle*2))+.003*pulse*idle,0],
    lean:.034+.067*walk+.012*pulse,twist:-.084*swing+.034*sway*idle,roll:-.034*swing,
    nod:.045+.021*pulse, gaze:idle*Math.sin(time*.76+seed)*.13,
    hands:[hand(-1),hand(1)],feet:[footAt(distance,-1,walk),footAt(distance,1,walk)],
  };
}

export function grip(pose:Pose,center:Point,radius:number,amount=1,pitch=-1.35){
  pose.hands.forEach((hand,i)=>{
    hand.at=between(hand.at,[center[0]+(i?radius:-radius),center[1],center[2]],amount);
    hand.pitch=blend(hand.pitch,pitch,amount);
  });
}

export function push(pose:Pose,z=.51){
  pose.lean+=.052;
  pose.gaze*=.25;
  pose.nod=.06;
  grip(pose,[0,.995,z],.225,1,-1.05);
  return pose;
}
