import {useGLTF} from '@react-three/drei';
import {useLayoutEffect,useMemo} from 'react';
import {BufferGeometry,Color,Euler,Quaternion,Vector3,type Object3D,type SkinnedMesh} from 'three';
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js';
import type {Pose} from './workerMotion';

const down=new Vector3(0,-1,0);
const across=new Vector3(1,0,0);

// Analytic two-link chain. Both links have equal length in picker.py.
// Work in operator space so a hand can stay on its target as the torso turns.
export function createRig(root:Object3D){
  function joint(name:string){
    const node=root.getObjectByName(name);
    if(!node)throw Error('Missing worker joint '+name);
    return node;
  }
  const pelvis=joint('pelvis'),chest=joint('chest'),head=joint('head');
  const chains=['L','R'].map(side=>({
    arm:[joint('arm'+side),joint('fore'+side),joint('palm'+side)],
    leg:[joint('leg'+side),joint('shin'+side),joint('boot'+side)],
  }));
  const line=new Vector3(),bend=new Vector3(),start=new Vector3(),diff=new Vector3();
  const q1=new Quaternion(),q2=new Quaternion(),inverse=new Quaternion(),euler=new Euler();

  function solve(chain:Object3D[],target:number[],length:number,pitch:number,isArm:boolean,side:number){
    const [upper,lower,end]=chain;
    line.fromArray(target).sub(start);
    const distance=Math.max(.0001,line.length());
    line.divideScalar(distance);
    const along=Math.min(.99999,distance/(2*length));
    if(isArm)bend.set(side*.54,-.76,-.89);
    else bend.set(side*.115,0,1);
    bend.addScaledVector(line,-line.dot(bend)).normalize().multiplyScalar(Math.sqrt(1-along*along));
    q1.setFromUnitVectors(down,diff.copy(line).multiplyScalar(along).add(bend));
    q2.setFromUnitVectors(down,diff.copy(line).multiplyScalar(along).sub(bend));
    if(isArm) upper.quaternion.copy(inverse.copy(chest.quaternion).invert()).multiply(q1);
    else upper.quaternion.copy(q1);
    lower.quaternion.copy(inverse.copy(q1).invert()).multiply(q2);
    end.quaternion.setFromAxisAngle(across,pitch).premultiply(inverse.copy(q2).invert());
  }

  return (pose:Pose)=>{
    pelvis.position.fromArray(pose.hips);
    chest.quaternion.setFromEuler(euler.set(pose.lean,pose.twist,pose.roll,'YXZ'));
    head.rotation.set(pose.nod-pose.lean*.7,pose.gaze,-pose.roll*.62,'YXZ');
    chains.forEach(({arm,leg},i)=>{
      const side=i?1:-1;
      const hand=pose.hands[i],foot=pose.feet[i];
      start.copy(arm[0].position).applyQuaternion(chest.quaternion).add(chest.position).add(pelvis.position);
      solve(arm,hand.at,.332,hand.pitch,true,side);
      start.copy(leg[0].position).add(pelvis.position);
      solve(leg,foot.at,.421,foot.pitch,false,side);
    });
  };
}

const trims={
  supervisor:[0xeaf4ff,0x1683ae,0x11608a],
  transfer:[0x188ccd,0xff7419,0xcd5316],
  packing:[0xffbd27,0xc7da32,0x879a22],
  dock:[0xf0f4fa,0xff671c,0xe35c16],
};
export type Uniform=keyof typeof trims;
const variants=new WeakMap<BufferGeometry,Partial<Record<Uniform,BufferGeometry>>>();

// Reuse the loaded mesh's vertex positions, normals, indices and skin weights.
// Only the colour attribute varies, once per uniform, never per frame.
export function workwear(source:BufferGeometry,role:Uniform){
  const cached=variants.get(source)??{};
  if(cached[role])return cached[role];
  const result=new BufferGeometry();
  result.setIndex(source.index);
  for(const name of Object.keys(source.attributes))result.setAttribute(name,source.getAttribute(name));
  const colors=source.getAttribute('color').clone();
  const palette=[0xffb513,0xff671c,0xe35c16];
  const color=new Color();
  for(let i=0;i<colors.count;i++){
    const id=palette.indexOf(color.setRGB(colors.getX(i),colors.getY(i),colors.getZ(i)).getHex());
    if(id<0)continue;
    color.setHex(trims[role][id]);
    colors.setXYZ(i,color.r,color.g,color.b);
  }
  result.setAttribute('color',colors);
  cached[role]=result;
  variants.set(source,cached);
  return result;
}

export function Operator({pose,role}:{pose:Pose;role?:Uniform}){
  const model=useGLTF(import.meta.env.BASE_URL+'picker.glb?rig=2');
  const actor=useMemo(()=>{
    const instance=clone(model.scene);
    const worker=instance.getObjectByName('Picker') as SkinnedMesh;
    if(role)worker.geometry=workwear(worker.geometry,role);
    return instance;
  },[model.scene,role]);
  const apply=useMemo(()=>createRig(actor),[actor]);
  useLayoutEffect(()=>apply(pose),[apply,pose]);
  // SkeletonUtils.clone shares geometry and materials, but creates a new skeleton.
  useLayoutEffect(()=>()=>{(actor.getObjectByName('Picker') as SkinnedMesh).skeleton.dispose()},[actor]);
  return <primitive object={actor} dispose={null}/>;
}
