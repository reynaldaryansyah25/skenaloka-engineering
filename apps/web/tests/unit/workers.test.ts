import {readFileSync} from 'node:fs';
import {beforeAll,describe,expect,it} from 'vitest';
import {Vector3,type Object3D,type SkinnedMesh} from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import example from '../../public/demo/order.json';
import shift from '../../public/demo/shift.json';
import {replayAt} from '../../src/engine/playback/replay';
import type {ReplayBundle} from '../../src/types/replay';
import {basePose,footAt,push,type Pose} from '../../src/engine/scene/workerMotion';
import {pickAt,turn,walkAt} from '../../src/engine/scene/pickerMotion';
import {deskAt,dockAt,receiveAt} from '../../src/engine/scene/stationMotion';
import {createRig,workwear} from '../../src/engine/scene/WorkerRig';

const order=example as unknown as ReplayBundle;
const flow=order.summary.report!.flow!;
let root:Object3D;
let apply:ReturnType<typeof createRig>;

beforeAll(async()=>{
  const bytes=readFileSync('public/picker.glb');
  root=(await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'')).scene;
  apply=createRig(root);
});

function deviations(pose:Pose){
  apply(pose);
  root.updateMatrixWorld(true);
  const delta=(joint:string,target:number[])=>root.getObjectByName(joint)!
    .getWorldPosition(new Vector3()).distanceTo(new Vector3().fromArray(target));
  return {
    hands:Math.max(...pose.hands.map(({at},i)=>delta(i?'palmR':'palmL',at))),
    feet:Math.max(...pose.feet.map(({at},i)=>delta(i?'bootR':'bootL',at))),
  };
}

describe('worker animation on exported GLB',()=>{
  it('shares rig geometry between roles and keeps one skinned draw per worker',()=>{
    const model=root.getObjectByName('Picker') as SkinnedMesh;
    expect(model.skeleton.bones).toHaveLength(15);
    expect(Array.isArray(model.material)).toBe(false);
    expect(model.geometry.index!.count/3).toBeLessThan(10000);
    const alternate=workwear(model.geometry,'supervisor');
    expect(alternate).toBe(workwear(model.geometry,'supervisor'));
    expect(alternate.getAttribute('position')).toBe(model.geometry.getAttribute('position'));
    expect(alternate.getAttribute('color').array).not.toEqual(model.geometry.getAttribute('color').array);
  });

  it('anchors the stance boot and keeps the push bar inside both gloves',()=>{
    const z=(distance:number)=>footAt(distance,1,1).at[2]+distance;
    expect(z(.08)).toBeCloseTo(z(.43),6);
    for(let i=0;i<=80;i++){
      const t=i/40;
      const pose=push(basePose(t,1,t*.9,1));
      const errors=deviations(pose);
      expect(errors.hands).toBeLessThan(.004);
      expect(errors.feet).toBeLessThan(.006);
      expect(Math.min(...pose.feet.map(f=>f.at[1]))).toBeCloseTo(.093,5);
    }
  });

  it('eases changes of direction, retaining the route across seeks',()=>{
    const move=(t:number)=>walkAt(order,replayAt(order,t).pickers[0],t);
    expect(move(57.001).heading).toBeCloseTo(move(56.999).heading,3);
    const original=move(60.68);
    move(10);
    expect(move(60.68)).toEqual(original);
    expect(Math.abs(turn(3.1,-3.1,.5))).toBeCloseTo(Math.PI,5);
  });

  it('keeps every held unit within the gloves at both picking levels and on reverse seek',()=>{
    let worst=0,boots=0;
    for(const p of flow.picks){
      for(let i=0;i<100*p.units;i++){
        const time=p.start+(p.end-p.start)*i/(p.units*100);
        const picker=replayAt(order,time).pickers[0];
        const pose=pickAt(picker,time,0)!;
        const errors=deviations(pose.pose);
        boots=Math.max(boots,errors.feet);
        if(pose.holding)worst=Math.max(worst,errors.hands);
      }
    }
    expect(worst).toBeLessThan(.025);
    expect(boots).toBeLessThan(.01);
    const sample=(t:number)=>pickAt(replayAt(order,t).pickers[0],t,0);
    const paused=sample(73.46);
    expect(paused?.scanned).toBe(true);
    expect(paused?.holding).toBe(true);
    expect(sample(140.61)?.loaded).toBe(2);
    expect(sample(73.46)).toEqual(paused);
    expect(replayAt(order,Infinity).deliveredUnits).toBe(4);
    expect(replayAt(shift as unknown as ReplayBundle,Infinity).deliveredUnits).toBe(72);
  });

  it('keeps the carton with the picker in wide aisles, including the three-wave run',()=>{
    const bundle=shift as unknown as ReplayBundle;
    let carried=0,worst=0;
    for(const e of bundle.events){
      if(e.event_type!=='PICK_STARTED')continue;
      for(const ratio of [.26,.38,.445,.515,.68,.84]){
        const time=e.sim_time_s+ratio*e.payload.duration_s/e.payload.quantity;
        const picker=replayAt(bundle,time).pickers.find(p=>p.id===e.entity_id)!;
        const pick=pickAt(picker,time,0)!;
        expect(pick.holding).toBe(true);
        apply(pick.pose);
        root.updateMatrixWorld(true);
        for(const side of ['L','R']){
          const palm=root.getObjectByName('palm'+side)!.getWorldPosition(new Vector3());
          const target=new Vector3(...pick.item);
          target.x+=side==='L'?-.191:.191;
          worst=Math.max(worst,palm.distanceTo(target));
        }
      }
      carried+=e.payload.quantity;
    }
    expect(carried).toBe(72);
    expect(worst).toBeLessThan(.03);
  });

  it('keeps hands at the reader, carton flaps and dock while working',()=>{
    const stage=(name:string)=>flow.stages.find(s=>s.stage===name)!;
    const pack=stage('pack'),load=stage('load');
    const worst={tablet:0,packing:0,dock:0};
    for(let i=0;i<=100;i++){
      const ratio=i/100;
      const desk=deskAt(-33,2,pack.start+ratio*(pack.end-pack.start),pack);
      const dock=dockAt(load.start+ratio*(load.end-load.start),load);
      worst.tablet=Math.max(worst.tablet,deviations(receiveAt(i,ratio).pose).hands);
      worst.packing=Math.max(worst.packing,deviations(desk.pose).hands);
      worst.dock=Math.max(worst.dock,deviations(dock.pose).hands);
    }
    expect(worst.tablet).toBeLessThan(.015);
    expect(worst.packing).toBeLessThan(.025);
    expect(worst.dock).toBeLessThan(.025);
  });
});
