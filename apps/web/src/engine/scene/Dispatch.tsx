import {useMemo} from 'react';
import type {Flow,Stage} from '../../types/shift';
import {Cuboid,Operator,Trolley} from './Picker';
import {floorX,type Point} from './facility';

const path = [[-5.7,1.4],[-20,1.4],[-20,16],[-24.8,16],[-24.8,18.75],[-26.8,18.75]];
function progress(s:Stage,time:number){
  return Math.max(0,Math.min(1,(time-s.start)/(s.end-s.start||1)));
}
function handler(s:Stage,time:number){
  const reverse=s.stage==='return_cart';
  const base=[floorX(s.staging_y??631),1.4];
  const points=s.stage==='fetch'?[path[0],base]:reverse?[...path].reverse():[base,...path.slice(1)];
  const lengths=points.slice(1).map(([x,z],i)=>Math.hypot(x-points[i][0],z-points[i][1]));
  let left=progress(s,time)*lengths.reduce((a,b)=>a+b);
  for(let i=0;i<lengths.length;i++){
    if(left<=lengths[i]||i===lengths.length-1){
      const [x,z]=points[i],dx=points[i+1][0]-x,dz=points[i+1][1]-z;
      return {x:x+left*dx/lengths[i],z:z+left*dz/lengths[i],angle:Math.atan2(dx,dz)};
    }
    left-=lengths[i];
  }
  return {x:-27,z:18.75,angle:0};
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

function Worker({x,z,time,active,angle=0,walk=false}:{x:number;z:number;time:number;active:boolean;angle?:number;walk?:boolean}){
  return <group position={[x,0,z]} rotation-y={angle}>
    <Operator picker={{id:'staff',cartUnits:0,position:{x:0,y:0,level:1,id:'floor'},activeLocation:null,
      heading:0,phase:active?'unloading':'staging'}} walking={walk} index={4} time={time}/>
    <mesh rotation-x={-Math.PI/2} position-y={.045}><circleGeometry args={[.46,18]}/>
      <meshBasicMaterial color="#12222d" transparent opacity={.21}/></mesh>
  </group>
}
function Parcel({at,scale=1}:{at:Point;scale?:number}){
  return <group position={at} scale={scale}>
    <Cuboid at={[0,0,0]} size={[.71,.45,.54]} color="#cc935d"/>
    <Cuboid at={[0,.226,0]} size={[.11,.008,.54]} color="#f3d8af"/>
    <Cuboid at={[.19,.04,.272]} size={[.2,.13,.009]} color="#fffbed"/>
    <Cuboid at={[0,0,.273]} size={[.11,.45,.01]} color="#e5bb8a"/>
  </group>
}

export function Dispatch({flow,time,packers}:{flow:Flow;time:number;packers:number}){
  const live=flow.stages.filter(s=>s.start<=time&&time<s.end);
  const agv=useMemo(()=>flow.stages.some(s=>s.actor==='AGV-01'),[flow]);
  const movement=live.find(s=>s.stage==='fetch'||s.stage==='transfer'||s.stage==='return_cart');
  const sort=live.find(s=>s.stage==='sort');
  const position=movement?handler(movement,time):sort?{x:-26.8,z:18.75,angle:-Math.PI/2}:{x:-6.6,z:2.55,angle:Math.PI};
  const {x,z,angle}=position;
  const wall=useMemo(()=>flow.stages.filter(s=>s.stage==='sort'),[flow]);
  const packed=useMemo(()=>new Map(flow.stages.filter(s=>s.stage==='pack').map(s=>[s.order,s])),[flow]);
  const sorted=new Set(wall.filter(s=>s.end<=time && (packed.get(s.order)?.start??Infinity)>time).map(s=>s.order));
  const cartons=live.filter(s=>s.stage==='stage');
  const shipped=flow.stages.filter(s=>s.stage==='shipped'&&s.end<=time);
  const loading=live.find(s=>s.stage==='load');
  return <>
    {agv?<group position={[x,0,z]} rotation-y={angle}>
      <Cuboid at={[0,.18,0]} size={[.95,.28,1.32]} color="#193245"/>
      <Cuboid at={[0,.37,0]} size={[.99,.16,1.34]} color="#ffae2b"/>
      <Cuboid at={[0,.24,.675]} size={[.68,.075,.03]} color="#19ffef"/>
      <Cuboid at={[0,.5,-.44]} size={[.66,.12,.18]} color="#33516a"/>
      {!!(movement?.units||sort?.units)&&<Parcel at={[0,.69,.08]}/>}
    </group>:<Worker x={x-Math.sin(angle)*.86} z={z-Math.cos(angle)*.86} angle={angle}
      time={time} active={!!sort||live.some(s=>s.stage==='unload')} walk={!!movement}/>}
    {!agv&&(movement||sort)&&<group position={[x,0,z]} rotation-y={angle}>
      <group position-z={-.9}><Trolley units={movement?.units??sort?.units??0}/></group>
    </group>}
    {[...sorted].slice(0,18).map((id,i)=><group key={id} position={[-28.2+i%6*.48,.46+Math.floor(i/6)*.7,17.89]}>
      <Parcel at={[0,0,0]} scale={.51}/><Cuboid at={[0,.25,0]} size={[.25,.055,.05]} color="#37ffd1"/>
    </group>)}
    {[-27,-30,...Array.from({length:packers},(_,i)=>-33-i*3)].map((x,i)=>{
      const s=live.find(a=>i===0?a.stage==='sort':i===1?a.stage==='qc':a.actor==='Packing '+(i-1));
      return <group key={x}>
        <Worker x={x} z={20.82} active={!!s} angle={Math.PI} time={time}/>
        <Cuboid at={[x,2.16,19.14]} size={[.46,.10,.15]} color={s?'#10f4c8':'#ffae2b'}/>
        {s&&<Parcel at={[x+.27-.52*progress(s,time),1.19,19.75]} scale={i<2?.8:1}/>}
      </group>
    })}
    {cartons.slice(0,7).map((s,i)=>{
      const p=Math.min(1,progress(s,time)*1.8),desk=packed.get(s.order);
      return <Parcel key={s.order} at={[(desk?packingX(desk): -35)*(1-p)-35*p,1.18-.54*p,19.75+p*(4.73-i*.59)]}/>;
    })}
    <Worker x={-36.3} z={25.6} time={time} active={!!loading} angle={Math.PI/2}/>
    {loading&&<Parcel at={[-35,.64+progress(loading,time)*.48,24.48+progress(loading,time)*4.1]}/>}
    {shipped.slice(-9).map((s,i)=><Parcel key={s.order} at={[-35+(i%3-1)*.75,1.12+Math.floor(i/3)*.46,28.72]}/>)}
  </>;
}
