import { useGLTF } from '@react-three/drei';
import { memo, useLayoutEffect, useMemo } from 'react';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { PickerState } from '../playback/replay';
import { point, shelfBase, slots, type Point } from './facility';

export function Cuboid({ at, size, color }: { at: Point; size: Point; color: string }) {
  return <mesh position={at} scale={size}>
    <boxGeometry />
    <meshStandardMaterial color={color} />
  </mesh>;
}


const silver = '#aab7c0';
const sides = [-1, 1];

export function Operator({picker, time, index, walking=false}: {picker:PickerState;time:number;index:number;walking?:boolean}) {
  const model = useGLTF(import.meta.env.BASE_URL+'picker.glb');
  const actor = useMemo(()=>clone(model.scene),[model.scene]);
  const bones = useMemo(()=>Object.fromEntries(['legL','legR','shinL','shinR','head','chest','armL','armR']
    .map(key=>[key,actor.getObjectByName(key)!])),[actor]);
  const stride = walking||picker.movement ? Math.sin(time*6.9+index) : 0;
  const action = picker.phase==='picking' || picker.phase==='unloading';
  const reach = action ? .5-.5*Math.cos((time-(picker.since??0))*Math.PI) : 0;
  const slot = picker.activeLocation && slots.get(picker.activeLocation);
  const side = slot ? Math.sign((slot.y-picker.position.y)*Math.cos(picker.heading)) : 0;
  useLayoutEffect(()=>{
    bones.legL.rotation.x = stride*.36;
    bones.legR.rotation.x = -stride*.36;
    bones.shinL.rotation.x = Math.max(0,stride)*.31;
    bones.shinR.rotation.x = Math.max(0,-stride)*.31;
    bones.chest.rotation.set(reach*.22,side*reach*.76,stride*.025);
    bones.head.rotation.set(reach*.19,side*reach*.41,0);
    bones.armL.rotation.x = reach*(side<=0 ? -.95 : -.28);
    bones.armR.rotation.x = reach*(side>=0 ? -.95 : -.28);
  },[bones,reach,side,stride]);
  return <primitive object={actor} position-y={.012*Math.abs(stride)} dispose={null}/>;
}

export const Trolley = memo(function Trolley({ units }: { units: number }) {
  return <>
    {sides.map(side => <group key={side} position-x={0.307 * side}>
      {[0.52, 1.34].map(z => <group key={z} position-z={z}>
        <mesh position-y={0.1} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.092, 0.092, 0.048, 14]} />
          <meshStandardMaterial color="#1c2329" />
        </mesh>
        <Cuboid at={[0, 0.565, 0]} size={[0.029, z < 1 ? 0.86 : 0.67, 0.029]} color={silver} />
      </group>)}
      <Cuboid at={[0, 0.88, 0.93]} size={[0.026, 0.026, 0.85]} color={silver} />
      {[.385,.79].map(y=><Cuboid key={y} at={[0,y,.93]} size={[.018,.018,.85]} color={silver}/>)}
    </group>)}
    <Cuboid at={[0, 0.993, 0.51]} size={[0.64, 0.04, 0.04]} color="#303642" />
    {[0.216, 0.63].map(y => <Cuboid key={y} at={[0, y, 0.93]} size={[0.65, 0.055, 0.9]} color="#6d7d88" />)}
    {Array.from({ length: Math.min(24, units) }, (_, i) =>
      <Cuboid key={i} at={[(i % 2 - 0.5) * 0.29, 0.325 + Math.floor(i / 6) * 0.18 + (i >= 12 ? 0.055 : 0),
        0.66 + Math.floor(i / 2) % 3 * 0.27]} size={[0.275, 0.165, 0.255]} color={i % 2 ? '#c28a54' : '#e5be8d'} />)}
  </>;
});


function Grab({picker,time}:{picker:PickerState;time:number}){
  const location=slots.get(picker.activeLocation!);
  if(!location)return null;
  const a=point(location),b=point(picker.position);
  const elapsed=(time-(picker.since??time))/(picker.pickDuration||2);
  const u=(elapsed*(picker.pickQuantity||1))%1;
  const d=Math.min(1,u*1.4);
  const x=(a[0]-b[0])*Math.cos(picker.heading)-(a[2]-b[2])*Math.sin(picker.heading);
  const z=(a[0]-b[0])*Math.sin(picker.heading)+(a[2]-b[2])*Math.cos(picker.heading);
  const h=Math.min(1.75,shelfBase[location.level]+.37);
  return <>
    <group position={[x*(1-d),h*(1-d)+.83*d+.36*Math.sin(d*Math.PI),z*(1-d)+.88*d]}>
      <Cuboid at={[0,0,0]} size={[.34,.2,.32]} color="#dfa565"/>
      <Cuboid at={[0,.103,0]} size={[.075,.009,.32]} color="#ecd5a9"/>
      <Cuboid at={[0,0,.165]} size={[.16,.08,.006]} color="#ffffff"/>
      {[-5,-3,-2,0,1,3,5].map(i=><Cuboid key={i} at={[.012*i,0,.17]} size={[i%2?.005:.009,.06,.003]} color="#222a31"/>)}
    </group>
    <Cuboid at={[.28,1.07,.48]} size={[.105,.16,.13]} color="#172632"/>
    {elapsed>.65&&<mesh position={[.13,1,.71]} rotation={[0,-.55,0]}>
      <boxGeometry args={[.012,.012,.54]}/><meshBasicMaterial color="#6bff99"/></mesh>}
  </>;
}

export function Picker({ picker, index, time, offset }: {
  picker: PickerState; index: number; time: number; offset: number;
}) {
  return <group position={point(picker.position)} rotation-y={picker.heading}>
    <group position-x={offset}>
      <mesh position={[0, 0.038, 0.45]} rotation-x={-Math.PI / 2} scale={[0.45, 1.08, 1]}>
        <circleGeometry args={[1, 32]} /><meshBasicMaterial color="#17212d" transparent opacity={0.36} />
      </mesh>
      <Operator picker={picker} time={time} index={index}/>
      <Trolley units={picker.cartUnits} />
      {picker.phase==='picking'&&<Grab picker={picker} time={time}/>} 
    </group>
  </group>;
}
