import {useMemo} from 'react';
import type {Flow,Stage} from '../../types/shift';
import {Contact} from './Contact';
import {Cuboid,Trolley} from './Picker';
import {Operator,type Uniform} from './WorkerRig';
import {basePose,ease,grip,push,type Pose} from './workerMotion';
import {turn} from './pickerMotion';
import {deskAt,dockAt,receiveAt} from './stationMotion';
import type {PickerState} from '../playback/replay';
import {handoffQueue,waitingCarts,clearance,packProgress as progress,stagingPosition,loadPosition} from './dispatchState';
import {floorX,type Point} from './facility';

const path = [[-5.7,1.4],[-20,1.4],[-20,16],[-24.8,16],[-24.8,18.75],[-26.8,18.75]];
function handler(s:Stage,time:number){
  const reverse=s.stage==='return_cart';
  const base=[floorX(s.staging_y??631),1.4];
  const points=s.stage==='fetch'?[path[0],base]:reverse?[...path].reverse():[base,...path.slice(1)];
  const lengths=points.slice(1).map(([x,z],i)=>Math.hypot(x-points[i][0],z-points[i][1]));
  const distance=progress(s,time)*lengths.reduce((a,b)=>a+b);
  let left=distance;
  for(let i=0;i<lengths.length;i++){
    if(!lengths[i])continue;
    if(left<=lengths[i]||i===lengths.length-1){
      const [x,z]=points[i],dx=points[i+1][0]-x,dz=points[i+1][1]-z;
      const direction=Math.atan2(dx,dz);
      const angle=i>0?turn(Math.atan2(x-points[i-1][0],z-points[i-1][1]),direction,ease(0,.88,left)):direction;
      return {x:x+left*dx/lengths[i],z:z+left*dz/lengths[i],angle,distance};
    }
    left-=lengths[i];
  }
  return {x:-27,z:18.75,angle:0,distance};
}
function packingX(s:Stage){return -33-3*(Number(s.actor.split(' ')[1])-1)}
export function station(s:Stage,time:number){
  switch(s.stage){
    case 'unload':return {x:floorX(s.staging_y??631),z:1.4};
    case 'fetch':
    case 'transfer':case 'return_cart':return handler(s,time);
    case 'sort':return {x:-27,z:19};
    case 'qc':return {x:-30,z:20};
    case 'pack':return {x:packingX(s),z:20};
    case 'stage':return {x:-35,z:22};
    default:return {x:-35,z:25};
  }
}

interface WorkerProps {
  x:number; z:number; angle:number; pose:Pose;
  role:Uniform;reader?:{at:Point;light:string};
}
function Worker({x,z,angle,pose,reader,role}:WorkerProps){
  return <group position={[x,0,z]} rotation-y={angle}>
    <Operator pose={pose} role={role}/>
    {reader&&<group position={reader.at} rotation-x={1}>
      <Cuboid at={[0,0,0]} size={[.4,.235,.036]} color="#182238"/>
      <Cuboid at={[0,0,-.021]} size={[.344,.186,.008]} color="#22618c"/>
      <Cuboid at={[0,.038,-.027]} size={[.28,.022,.006]} color="#f6fcff"/>
      <Cuboid at={[-.045,-.023,-.027]} size={[.19,.04,.006]} color={reader.light}/>
      <Cuboid at={[0,.114,0]} size={[.18,.01,.041]} color={reader.light}/>
    </group>}
    <Contact/>
  </group>
}
function Parcel({at,scale=1,sealed=1}:{at:Point;scale?:number;sealed?:number}){
  return <group position={at} scale={scale}>
    <Cuboid at={[0,0,0]} size={[.71,.45,.54]} color="#cf9961"/>
    {sealed<.55&&<Cuboid at={[0,.225,0]} size={[.66,.007,.49]} color="#795137"/>}
    {sealed<1&&[-1,1].map(side=><group key={side} position={[side*.355,.226,0]} rotation-z={-side*1.24*(1-Math.min(1,sealed*1.8))}>
      <Cuboid at={[-side*.177,0,0]} size={[.35,.015,.54]} color="#e4b681"/>
    </group>)}
    {sealed>.55&&<Cuboid at={[0,.239,.27-.6*(sealed-.55)]} size={[.11,.009,1.2*(sealed-.55)]} color="#f3d8af"/>}
    <Cuboid at={[.19,.04,.272]} size={[.2,.13,.009]} color="#fffbed"/>
    {sealed===1&&<Cuboid at={[-.17,.06,-.272]} size={[.24,.135,.009]} color="#fffbed"/>}
    <Cuboid at={[0,0,.273]} size={[.11,.45,.01]} color="#e5bb8a"/>
  </group>
}


export function Dispatch({flow,time,packers,pickers}:{flow:Flow;time:number;packers:number;pickers:PickerState[]}){
  const handoffs=useMemo(()=>handoffQueue(flow),[flow]);
  const queued=waitingCarts(handoffs,time);
  const bays=useMemo(()=>[...new Set(flow.stages.filter(s=>s.stage==='unload').map(s=>s.staging_y??631))],[flow]);
  const live=flow.stages.filter(s=>s.start<=time&&time<s.end);
  const receiving=live.filter(s=>s.stage==='unload');
  const agv=useMemo(()=>flow.stages.some(s=>s.actor==='AGV-01'),[flow]);
  const movement=live.find(s=>s.stage==='fetch'||s.stage==='transfer'||s.stage==='return_cart');
  const sort=live.find(s=>s.stage==='sort');
  const position=movement?handler(movement,time):sort?{x:-26.8,z:18.75,angle:-Math.PI/2,distance:0}:{x:-4.766,z:2.41,angle:Math.PI,distance:0};
  const {x,angle}=position;
  const warning=clearance(x,position.z,pickers);
  const z=position.z+(agv&&movement?warning.offset:0);
  const wall=useMemo(()=>flow.stages.filter(s=>s.stage==='sort'),[flow]);
  const packed=useMemo(()=>new Map(flow.stages.filter(s=>s.stage==='pack').map(s=>[s.order,s])),[flow]);
  const sorted=new Set(wall.filter(s=>s.end<=time && (packed.get(s.order)?.start??Infinity)>time).map(s=>s.order));
  const waiting=useMemo(()=>{
    const loads=new Map(flow.stages.filter(s=>s.stage==='load').map(s=>[s.order,s.start]));
    return flow.stages.filter(s=>s.stage==='stage').map(stage=>({stage,until:loads.get(stage.order)??Infinity}));
  },[flow]);
  const cartons=waiting.filter(({stage,until})=>stage.start<=time&&time<until);
  const shipped=flow.stages.filter(s=>s.stage==='shipped'&&s.end<=time);
  const loading=live.find(s=>s.stage==='load');
  const moving=movement?ease(0,.3,time-movement.start)*ease(0,.3,movement.end-time):0;
  const courier=basePose(time,4,position.distance,moving);
  if(movement||sort)push(courier);
  // If a cart is being handed directly to the carrier, approach the handle
  // after the picker has released it. Queued and AGV transfers stay separate.
  const direct=!movement&&!sort&&receiving.find(s=>handoffs.some(h=>h.arrival===s&&h.until===s.end));
  const approach=direct?ease(.51,.995,progress(direct,time)):0;
  const arrival=basePose(time,4,approach*1.94,Math.sin(approach*Math.PI));
  grip(arrival,[0,.995,.51],.225,ease(.74,1,approach),-1.05);
  const dock=dockAt(time,loading);
  return <>
    {bays.map(y=>{
      const s=receiving.find(r=>(r.staging_y??631)===y);
      const amount=s?progress(s,time):0;
      const {pose,tablet}=receiveAt(time,amount);
      return <Worker key={y} role="supervisor" x={floorX(y)-.34} z={2.51} pose={pose}
        angle={-2.92} reader={{at:tablet,light:s?amount>.72?'#25ebad':'#ffb533':'#63bbe4'}}/>;
    })}
    {queued.filter(q=>q.index<6).map(({arrival,x,index,until})=>{
      const engage=index===0?Math.max(0,1-(until-time)/Math.min(2,until-arrival.end)):0;
      return <group key={arrival.trip} position={[x,0,2.67-1.27*engage]} rotation-y={Math.PI}>
        <group position-z={-.93}><Trolley units={arrival.units}/></group>
        <Cuboid at={[0,1.17,0]} size={[.34,.06,.12]} color={engage?'#25ebad':'#ffb533'}/>
      </group>
    })}
    {agv?<group position={[x,0,z]} rotation-y={angle}>
      {movement&&<mesh position={[0,.048,1.5]} rotation-x={-Math.PI/2}>
        <ringGeometry args={[.82,.92,32]}/><meshBasicMaterial color={warning.close?'#ffad2e':'#21ecd4'} transparent opacity={.72} depthWrite={false}/>
      </mesh>}
      {[-1,1].map(side=><group key={side} position-x={side*.45}>
        {[-.43,.43].map(axle=><mesh key={axle} position={[0,.145,axle]} rotation-z={Math.PI/2}>
          <cylinderGeometry args={[.14,.14,.11,12]}/><meshStandardMaterial color="#182129"/></mesh>)}
        <Cuboid at={[0,.46,.55]} size={[.08,.07,.10]} color={warning.close?'#ff8c23':'#21ecd4'}/>
      </group>)}
      <Cuboid at={[0,.18,0]} size={[.95,.28,1.32]} color="#193245"/>
      <Cuboid at={[0,.37,0]} size={[.99,.16,1.34]} color="#ffae2b"/>
      <Cuboid at={[0,.24,.675]} size={[.68,.075,.03]} color="#19ffef"/>
      <Cuboid at={[0,.5,-.44]} size={[.66,.12,.18]} color="#33516a"/>
      {!!(movement?.units||sort?.units)&&<Parcel at={[0,.69,.08]}/>}
    </group>:direct?
      <Worker role="transfer" x={floorX(direct.staging_y??631)+.93} z={3.34-1.94*approach}
        angle={Math.PI+Math.PI*.5*approach} pose={arrival}/>:
      <Worker role="transfer" x={x-Math.sin(angle)*.93} z={z-Math.cos(angle)*.93} angle={angle} pose={courier}/>}
    {!agv&&(movement||sort)&&<group position={[x,0,z]} rotation-y={angle}>
      <group position-z={-.93}><Trolley units={movement?.units??sort?.units??0}/></group>
    </group>}
    {[...sorted].slice(0,18).map((id,i)=><group key={id} position={[-28.2+i%6*.48,.46+Math.floor(i/6)*.7,17.89]}>
      <Parcel at={[0,0,0]} scale={.51}/><Cuboid at={[0,.25,0]} size={[.25,.055,.05]} color="#37ffd1"/>
    </group>)}
    {[-27,-30,...Array.from({length:packers},(_,i)=>-33-i*3)].map((x,i)=>{
      const s=live.find(a=>i===0?a.stage==='sort':i===1?a.stage==='qc':a.actor==='Packing '+(i-1));
      const slide=i<2||s?undefined:cartons.find(({stage})=>{
        const desk=packed.get(stage.order);
        return desk&&packingX(desk)===x&&progress(stage,time)<.35;
      })?.stage;
      const desk=deskAt(x,i,time,s,slide);
      return <group key={x}>
        <Worker role={i===1?"supervisor":"packing"} x={desk.workerX} z={desk.z} pose={desk.pose} angle={Math.PI}/>
        <Cuboid at={[x,2.16,19.14]} size={[.46,.10,.15]} color={s?'#10f4c8':'#ffae2b'}/>
        {s&&<Parcel at={desk.parcel} scale={desk.size} sealed={desk.sealed}/>}
      </group>
    })}
    {cartons.slice(0,5).map(({stage:s},i)=>{
      const desk=packed.get(s.order);
      const t=progress(s,time);
      const at=stagingPosition(desk?packingX(desk):-35,t,i);
      const pitch=.389*ease(.255,.29,t)*(1-ease(.375,.41,t));
      return <group key={s.order} position={at} rotation-x={pitch}>
        <Parcel at={[0,0,0]}/>
      </group>;
    })}
    <Worker role="dock" x={-36.02} z={dock.z} pose={dock.pose} angle={dock.angle}/>
    {loading&&<Parcel at={loadPosition(progress(loading,time),shipped.length)}/>}
    {shipped.slice(-9).map((s,i)=><Parcel key={s.order} at={loadPosition(1,Math.max(0,shipped.length-9)+i)}/>)}
  </>;
}
