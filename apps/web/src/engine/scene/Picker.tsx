import {Contact} from './Contact';
import {memo,useLayoutEffect,useMemo,useRef} from 'react';
import {Color,InstancedMesh,Object3D} from 'three';
import type {ReplayBundle} from '../../types/replay';
import type {PickerState} from '../playback/replay';
import {point,type Point} from './facility';
import {basePose,ease,grip,push} from './workerMotion';
import {liftTarget,pickAt,walkAt} from './pickerMotion';
import {Operator} from './WorkerRig';

export function Cuboid({ at, size, color }: { at: Point; size: Point; color: string }) {
  return <mesh position={at} scale={size}>
    <boxGeometry />
    <meshStandardMaterial color={color} />
  </mesh>;
}


const silver = '#aab7c0';
const sides = [-1, 1];

// All frame components and the variable load share one draw call per trolley.
// The 24 visible cartons are a representation. The authoritative quantity is cartUnits.
type Piece=[number,number,number,number,number,number,string];
const frame:Piece[]=[
  [0,.993,.51,.64,.04,.04,'#303642'],
  ...[.216,.63].map((y):Piece=>[0,y,.93,.65,.055,.9,'#6d7d88']),
];
for(const side of sides){
  const x=.307*side;
  for(const z of [.52,1.34])frame.push([x,.565,z,.029,z<1?.86:.67,.029,silver]);
  for(const y of [.385,.79,.88])frame.push([x,y,.93,.026,.026,.85,silver]);
}
const pieces=frame.concat(Array.from({length:24},(_,i):Piece=>[
  (i%2-.5)*.29,.745+Math.floor((i%12)/6)*.18-(i>=12?.42:0),.66+Math.floor(i/2)%3*.27,
  .275,.165,.255,i%2?'#c28a54':'#e5be8d'
]));
export const Trolley=memo(function Trolley({units}:{units:number}){
  const parts=useRef<InstancedMesh>(null!);
  const wheels=useRef<InstancedMesh>(null!);
  useLayoutEffect(()=>{
    const object=new Object3D(),color=new Color();
    pieces.forEach(([x,y,z,w,h,d,tint],index)=>{
      object.position.set(x,y,z);
      object.scale.set(w,h,d);
      object.updateMatrix();
      parts.current.setMatrixAt(index,object.matrix);
      parts.current.setColorAt(index,color.set(tint));
    });
    object.rotation.z=Math.PI/2;
    object.scale.setScalar(1);
    for(let i=0;i<4;i++){
      object.position.set(i%2?.307:-.307,.1,i<2?.52:1.34);
      object.updateMatrix();
      wheels.current.setMatrixAt(i,object.matrix);
    }
    parts.current.instanceMatrix.needsUpdate=true;
    parts.current.instanceColor!.needsUpdate=true;
    wheels.current.instanceMatrix.needsUpdate=true;
  },[]);
  return <>
    <Contact z={.93} width={.59} length={.84}/>
    <instancedMesh args={[undefined,undefined,pieces.length]} count={frame.length+Math.min(24,units)} ref={parts}>
      <boxGeometry/><meshStandardMaterial/>
    </instancedMesh>
    <instancedMesh args={[undefined,undefined,4]} ref={wheels}>
      <cylinderGeometry args={[.092,.092,.048,14]}/><meshStandardMaterial color="#1c2329"/>
    </instancedMesh>
  </>;
});

function InHand(){
  return <>
    <Cuboid at={[0,0,0]} size={[.335,.183,.284]} color="#d2a173"/>
    <Cuboid at={[0,.093,0]} size={[.065,.006,.284]} color="#fde1b3"/>
    <Cuboid at={[0,0,-.144]} size={[.18,.081,.004]} color="#fffdf6"/>
    {[-4,-2,-1,1,3,4].map(i=><Cuboid key={i} at={[.014*i,0,-.147]}
      size={[i%2?.006:.012,.051,.002]} color="#242c39"/>)}
  </>;
}

export function Picker({picker,index,time,offset,bundle}:{
  picker:PickerState;index:number;time:number;offset:number;bundle:ReplayBundle;
}){
  const {heading,walk,distance,inset}=walkAt(bundle,picker,time);
  const pick=pickAt(picker,time,offset);
  const progress=(time-(picker.since??time))/(picker.actionDuration||1);
  const unloading=picker.phase==='unloading';
  const parked=picker.phase==='done'||picker.phase==='break';
  const outbound=!!bundle.summary.report?.flow?.stages.length;
  const finished=parked&&outbound&&picker.since!==undefined;
  const handover=finished?1:unloading?ease(.06,.49,progress):0;
  const release=finished?1:unloading?ease(.43,.63,progress):0;
  const clear=finished?1:unloading?ease(.52,.85,progress):0;
  const step=handover*1.07+clear*.95;
  const pose=pick?.pose??basePose(time,index,distance+step,
    unloading?Math.max(Math.sin(handover*Math.PI),Math.sin(clear*Math.PI)):walk);
  if(unloading||finished){
    grip(pose,[0,.995,.51+.14*handover],.225,1-release,-1.04);
    pose.lean+=.23*handover*(1-release);
    pose.gaze=.44*release;
    pose.nod=.36;
  }else if(!pick&&!parked&&picker.phase!=='waiting')push(pose);
  const lift=useMemo(()=>picker.phase==='lift'?liftTarget(bundle,picker.id,picker.since??0):0,
    [bundle,picker.id,picker.phase,picker.since]);
  const platform=pick?.platform??lift*ease(0,1,progress);
  const advance=pick?.forward??0;
  return <group position={point(picker.position)} rotation-y={heading}>
    <group position={[offset,0,-inset]}>
      <group position={[-.95*clear,0,-1.07*handover]} rotation-y={pick?.yaw??0}>
        <group position={[0,platform,advance]}>
          <Contact/>
          <Operator pose={pose}/>
          {pick?.holding&&<group position={pick.item}><InHand/></group>}
        </group>
      </group>
      {platform>0&&<group>
        <Cuboid at={[0,.12,0]} size={[.78,.2,.86]} color="#efa524"/>
        {sides.map(sign=><Cuboid key={sign} at={[sign*.34,platform/2,-.31]} size={[.068,platform,.064]} color="#34414a"/>)}
        <Cuboid at={[0,platform-.037,.44]} size={[.82,.07,1.94]} color="#ffb534"/>
      </group>}
      {!(parked&&outbound)&&<group position={[0,platform,-.93*handover]}>
        <Trolley units={picker.cartUnits+(pick?.loaded??0)}/>
        <Cuboid at={[.295,1.067,.512]} size={[.119,.142,.092]} color="#182333"/>
        <mesh position={[.295,1.087,.462]}>
          <boxGeometry args={[.093,.067,.01]}/>
          <meshBasicMaterial color={pick?.scanned?'#40ff96':'#52c6e6'}/>
        </mesh>
      </group>}
    </group>
  </group>;
}
