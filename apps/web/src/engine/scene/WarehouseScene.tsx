import { Edges, Line } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, Suspense, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { PCFShadowMap, Vector3 } from 'three';
import type { ShiftReport } from '../../types/shift';
import network from './network.json';
import { slots,facility } from './facility';
import {orderChapters,type Chapter} from '../playback/chapters';
import type { LayoutNode, ReplayBundle } from '../../types/replay';
import type { ReplayState } from '../playback/replay';
import { RouteInset } from './RouteInset';
import { CameraRig } from './CameraRig';
import { FacilityModel } from './FacilityModel';
import { Dispatch, station } from './Dispatch';
import { labels as stageLabels } from '../playback/journey';
import type { Stage } from '../../types/shift';
import { Picker } from './Picker';
import { cutaway, faceSide, pickerName, routeColor, point, shelfBase, slotSize, zones, type Point, type Layer, type View } from './facility';

interface Props {
  bundle: ReplayBundle;
  state: ReplayState;
  time: number;
  view: View;
  selected: LayoutNode;
  pickerId: string;
  layer: Layer;
  expanded: boolean;
  labels: boolean;
  guided?: boolean;
  preview?:boolean;
  onZone?:(key:Chapter)=>void;
  orderId?:string;
  eco?:boolean;
  stationFocus?: Stage;
  parked?:boolean;
  onSelect: (id: string) => void;
  onView: (view: View) => void;
}

function Pin({ at, text, active, onClick, detail, kind = '' }: {
  at: Point; text: string; detail?:string; active?: boolean; onClick?: () => void; kind?: string;
}) {
  // A single DOM node per label avoids nested React roots when switching canvases.
  const surface = useThree(s=>s.gl.domElement);
  const projected = useMemo(()=>new Vector3(),[]);
  const clickable = Boolean(onClick);
  const pin = useMemo(()=>{
    const container=document.createElement('div');
    container.appendChild(document.createElement(clickable?'button':'span'));
    return container;
  },[clickable]);
  useLayoutEffect(()=>{
    surface.parentElement?.appendChild(pin);
    return ()=>pin.remove();
  },[pin,surface]);
  useLayoutEffect(()=>{
    pin.className='pin '+(active?'highlight ':'')+kind;
    const label=pin.firstElementChild as HTMLElement;
    label.textContent=text;
    if(clickable)label.setAttribute('aria-label',text);
    if(detail){const extra=document.createElement('small');extra.textContent=detail;label.appendChild(extra)}
    label.onclick=onClick??null;
  },[pin,active,kind,text,onClick,detail,clickable]);
  useFrame(({camera,size})=>{
    projected.set(...at).project(camera);
    const x=(projected.x+1)*size.width/2, y=(1-projected.y)*size.height/2;
    pin.hidden=projected.z>1||projected.z< -1||x<0||x>size.width||y<0||y>size.height;
    pin.style.transform='translate3d('+x+'px,'+y+'px,0)';
  });
  return null;
}

function Network({bundle}:{bundle:ReplayBundle}){
  const scenario=bundle.summary.scenario;
  const lines=Object.entries(network).filter(([key])=>!('closed' in scenario&&scenario.closed.includes(key)));
  return <Line segments points={lines.flatMap(([,line])=>line.map(([x,y])=>point({x,y},6.25)))}
    color="#15e8eb" lineWidth={3.2} depthTest={false} transparent opacity={.91} renderOrder={3}/>;
}

function RouteLine({ bundle, top }: { bundle: ReplayBundle; top: boolean }) {
  // Deduplicate shared segments within a picker. Keep the source coordinates intact.
  const paths=useMemo(()=>{
    const nodes=new Map(bundle.layout.nodes.map(node=>[node.id,node]));
    const routes=new Map<string,Map<string,Point[]>>();
    for(const event of bundle.events){
      if(event.event_type!=='MOVE_STARTED')continue;
      const id=bundle.summary.scenario.picker_count<=5?event.entity_id:'all';
      const edges=routes.get(id)??new Map<string,Point[]>();
      const path=event.payload.path_node_ids;
      for(let i=1;i<path.length;i++){
        const ids=[path[i-1],path[i]].sort();
        edges.set(ids.join('/'),ids.map(key=>point(nodes.get(key)!,0.055)));
      }
      routes.set(id,edges);
    }
    return [...routes].map(([id,edges])=>({id,points:[...edges.values()].flat()}));
  },[bundle]);
  return <>{paths.map(({id,points})=>points.length>0&&<group key={id}>
    <Line points={points} segments color={routeColor(id)} lineWidth={top?3.7:6}/>
    {top&&<Line points={points} segments color={routeColor(id)} lineWidth={2.7} transparent
      opacity={.66} depthTest={false} depthWrite={false} renderOrder={2}/>}
  </group>)}</>;
}

function Coverage({ report, layer, select }: {report: ShiftReport; layer: Layer; select: (id:string)=>void}) {
  const heat = layer==='heat';
  const values = heat ? report.heat : Object.fromEntries(Object.entries(report.resources)
    .map(([key,r])=>[key,layer==='traffic'?r.visits:r.wait_s]));
  const peak = Math.max(...Object.entries(values).filter(([key])=>heat||key in report.corridors).map(([,v])=>v), .01);
  return <>{Object.entries(values).map(([key,value])=>{
    if (!value) return null;
    const ratio = value/peak;
    const color=ratio>.7?'#ff5629':ratio>.3?'#ffce43':'#2de9ff';
    if (heat) {
      const loc = slots.get(key);
      if (!loc) return null;
      return <mesh key={key} position={point(loc,6.5)} rotation-x={-Math.PI/2}
        onClick={e=>{e.stopPropagation();select(key);}}>
        <circleGeometry args={[.55+.55*ratio,24]}/><meshBasicMaterial color={color}/></mesh>;
    }
    const line=report.corridors[key];
    if (!line) return null;
    return <Line key={key} points={line.map(([x,y])=>point({x,y},6.3))}
      color={color} lineWidth={3+ratio*7} transparent opacity={.88}/>;
  })}</>;
}

function Highlight({ node, color }: { node: LayoutNode; color: string }) {
  const size = slotSize(node.level);
  return <mesh position={point(node, shelfBase[node.level] + size[1] / 2 - 0.04)}>
    <boxGeometry args={[size[0] + 0.2, size[1], size[2]]} />
    <meshBasicMaterial color={color} transparent opacity={0.19} depthWrite={false} />
    <Edges color={color} lineWidth={3} />
  </mesh>;
}

function Twin({ eco, bundle, state, time, view, selected, pickerId, layer, expanded, labels, guided, preview, onZone, orderId, onSelect, onView, stationFocus, parked }: Props) {
  const top = view.mode === 'top' || view.mode==='overview';
  const picker = state.pickers.find(item => item.id === pickerId) ?? state.pickers[0];
  const nodes=useMemo(()=>new Map(bundle.layout.nodes.map(n=>[n.id,n])),[bundle]);
  const staging=nodes.get(bundle.layout.staging_node_id)!;
  const tasks = useMemo(()=>bundle.layout.locations.filter(location => location.access_node_id),[bundle]);
  const levels=useMemo(()=>{
    const map=new Map<string,typeof bundle.summary.initial_stock>();
    for (const item of bundle.summary.initial_stock) {
      const list=map.get(item.location_id)??[];
      list.push(item);map.set(item.location_id,list);
    }
    return map;
  },[bundle]);
  const remaining=new Map<string,typeof state.remainingStock>();
  if(layer==='stock'||layer==='activity') for(const item of state.remainingStock){
    const list=remaining.get(item.location_id)??[];
    list.push(item);remaining.set(item.location_id,list);
  }
  const focus = view.mode === 'follow' || view.mode === 'rack';
  const stock = layer === 'stock';
  const cut = stationFocus||parked?undefined:cutaway(view, selected, picker?.position);
  const cell = stationFocus?station(stationFocus,time):parked?{x:-4.766,z:2.41}:undefined;
  const outbound = 'waves' in bundle.summary.scenario && bundle.summary.scenario.outbound_enabled;
  const aisle = view.mode === 'follow' && picker?.position.x !== 403 && Math.abs(picker.position.y-selected.y)<65;
  const report = bundle.summary.report;
  const firstWaiting=state.pickers.find(item=>item.phase==='waiting');
  const queueLabel=picker?.phase==='waiting'?picker:firstWaiting;
  const overlay = layer==='heat'||layer==='traffic'||layer==='queue';
  const opposite = aisle && faceSide(selected.y) < 0;
  const flow=report?.flow;
  const {pick:first,unload:handoff,pack:packing,load:loading}=useMemo<Partial<ReturnType<typeof orderChapters>>>(()=>flow?orderChapters(flow,orderId):{},[flow,orderId]);
  const handoffId=handoff?.staging??first?.staging??staging.id;
  const rack=first?slots.get(first.location):tasks[0];
  const rackPin = point(selected, shelfBase[selected.level] + 1.12);
  rackPin[0] += 0.94 * faceSide(selected.y);
  return <>
    <FacilityModel eco={eco} inspectionRow={!cell&&(view.mode==='rack'||aisle)?selected.y:undefined}
      nearSide={selected.x<403} initial={bundle.summary.initial_stock} balances={state.remainingStock} onSelect={onSelect} cutX={cut?.x} upper={cut?.upper}
      showReserve={view.mode === 'orbit' || (view.mode === 'rack' && selected.x === 403)} />
    {outbound&&report?.flow&&!preview&&<Dispatch pickers={state.pickers} flow={report.flow} time={time}
      packers={'waves' in bundle.summary.scenario?bundle.summary.scenario.packers??1:1}/>}
    {cell&&stationFocus&&labels&&!guided&&<Pin at={[cell.x,2.5,cell.z]} text={stageLabels[stationFocus.stage]+' · '+stationFocus.units+' unit'} active kind="mini"/>}
    <CameraRig station={cell} view={view} picker={picker?.position} selected={selected} expanded={expanded} preview={preview} />
    {layer==='network'&&<Network bundle={bundle}/>}
    {layer==='route'&&picker?.movement&&<Line points={[point(picker.position,.097),...picker.movement.payload.path_node_ids.slice(
      Math.max(1,picker.movement.payload.path_node_ids.indexOf(picker.position.id)+1)
    ).map(id=>point(nodes.get(id)!, .097))]} color="#ffb543" lineWidth={5} renderOrder={5} transparent depthTest={!top}/>}
    {layer === 'route' && <RouteLine bundle={bundle} top={top} />}
    {report && overlay && <Coverage report={report} layer={layer} select={onSelect}/>}
    {preview&&onZone&&<>
      <Pin at={[-28,5,-19]} kind="site-tag storage-tag" text="Penyimpanan" detail={facility.blocks+' blok · '+facility.locations.toLocaleString('id-ID')+' lokasi'} onClick={()=>onZone('storage')}/>
      {rack&&<Pin at={point(rack,5.4)} kind={'site-tag pick-tag'+(rack.y<850?' west':'')} text="Picking" detail={first?first.location+' · '+first.units+' unit':bundle.summary.kpis.visited_picking_locations+' lokasi'} onClick={()=>first?onZone('pick'):onSelect(rack.id)}/>}
      <Pin at={point(nodes.get(handoffId)??staging,.6)} kind={'site-tag handoff-tag'+(handoffId==='CC-13'?' east':'')} text="Staging" detail={handoffId} onClick={()=>onZone(handoff?'unload':'storage')}/>
      {packing&&<Pin at={[station(packing,packing.start).x,2,20]} text="Pengemasan" detail={packing.units+' unit'} kind="site-tag pack-tag" onClick={()=>onZone('pack')}/>}
      {loading&&<Pin at={[-35,2,29]} text="Pengiriman" detail={loading.actor} kind="site-tag ship-tag" onClick={()=>onZone('load')}/>}
    </>}
    {top && labels && (layer === 'route'||layer==='network') && zones.filter((_,i)=>view.mode==='top'||i===0||i===3||i===4).map(area =>
      <Pin key={area.title} at={[area.x, area.height, area.z]} text={area.title}
        detail={area===zones[0]?'7 blok rak':area===zones[4]&&loading?loading.actor:undefined} kind={'zone zone-'+zones.indexOf(area)} onClick={() => onView({mode: 'area', area})} />)}
    {labels && !cell && !overlay && (top || view.mode === 'orbit' || (view.mode === 'follow' && picker?.position.y > staging.y + 65)) &&
      <Pin at={point(staging, 0.3)} text={'Staging · '+staging.id} kind="staging" />}
    {top && labels && !overlay && 'waves' in bundle.summary.scenario && bundle.summary.scenario.second_staging &&
      <Pin at={point(bundle.layout.nodes.find(n=>n.id==='CC-13')!,0.3)} text="Staging · CC-13" kind="staging"/>}
    {top && layer === 'route' && labels && !report &&
      <Pin at={point(tasks.find(node => node.id === 'M-07-13') ?? selected, 4.5)} text="Blok M" active kind="block"
        onClick={() => onView({mode: 'follow'})} />}
    {focus && !cell && layer === 'route' && <Highlight node={selected} color="#13f3ff" />}
    {!cell && (view.mode === 'rack' || aisle) && labels && layer === 'route' &&
      <Pin at={rackPin} text={selected.id} kind={opposite ? 'rack left' : 'rack'} active
        onClick={() => onSelect(selected.id)} />}
    {(stock || layer==='activity') && tasks.map((node, index) => {
      // In a cutaway only the inspected slot is guaranteed to face the camera.
      if (focus && selected.id !== node.id) return null;
      const current = remaining.get(node.id)??[];
      const active = state.pickers.some(item => item.activeLocation === node.id);
      const complete = levels.get(node.id)?.some(item =>
        item.location_id === node.id && current.some(c=>c.size===item.size && c.reference===item.reference && c.quantity<item.quantity));
      const color = stock ? '#39e2f9' : active ? '#ffc036' : complete ? '#38dfae' : '#afc4dd';
      return <group key={node.id}>
        <Highlight node={node} color={color} />
        {top && <mesh position={point(node, 6.25)} rotation-x={-Math.PI/2}>
          <circleGeometry args={[0.49, 24]} /><meshBasicMaterial color={color} />
        </mesh>}
        {labels && stock && current.length>0 && (focus || tasks.length<=8 || node.id===selected.id) && <Pin at={point(node, top ? 6.45 : shelfBase[node.level]+1.1)} text={current.reduce((n,row)=>n+row.quantity,0) + ' unit'}
          kind={focus ? 'inventory' : 'inventory item-' + index} active={node.id === selected.id} onClick={() => onSelect(node.id)} />}
      </group>;
    })}
    {state.pickers.map((item, i) => {
      const [x, , z] = point(item.position);
      const together = state.pickers.filter(other=>Math.abs(other.position.x-item.position.x)<8 && Math.abs(other.position.y-item.position.y)<8);
      const offset = (together.indexOf(item) - (together.length-1)/2) * Math.min(.58,1.7/together.length);
      if (report && item.phase==='done' && item.id!==pickerId) return null;
      const foot: Point = [x + Math.cos(item.heading)*offset, .077, z-Math.sin(item.heading)*offset];
      return <group key={item.id}>
        <Picker bundle={bundle} picker={item} index={i} time={time} offset={offset} />
        {item.phase==='picking' && labels && !guided && focus && item.id===pickerId &&
          <Pin at={[x,2.6,z]} text={(report?.flow?.picks.some(p=>p.picker===item.id&&time>=p.scan&&time<p.end)?'Pindai · ':'Ambil · ')+item.activeLocation}
            active kind="mini"/>}
        <mesh position={foot}
          rotation-x={-Math.PI/2}>
          <ringGeometry args={top ? [0.51, 0.71, 32] : [0.4, 0.44, 32]} />
          <meshBasicMaterial color={item.phase==='waiting'?'#ffb834':'#25e7fa'} />
        </mesh>
        {top&&!overlay&&layer==='route'&&item.phase!=='done'&&
          <group position={foot} rotation-x={-Math.PI/2}>
            <mesh renderOrder={3}><circleGeometry args={[.93,24]}/>
              <meshBasicMaterial color="#0a334a" depthTest={false} depthWrite={false} transparent/></mesh>
            <mesh renderOrder={4}><circleGeometry args={[.58,24]}/>
              <meshBasicMaterial color={item.phase==='waiting'?'#ffbc52':routeColor(item.id)} depthTest={false} depthWrite={false} transparent/></mesh>
          </group>}

        {item.phase!=='picking' && !cell && labels && !stock && !overlay && ((view.mode === 'follow' && item.id===picker?.id) ||
          (top && !!report && (item===queueLabel || (!queueLabel&&item.position.x!==403&&
            (item.id===picker?.id||state.pickers.length<=5)))) ||
          (top && layer==='activity' && item.id===picker?.id)) &&
          <Pin at={[foot[0],1.9,foot[2]]} text={pickerName(item.id)+(item.phase==='waiting'?' · Antre':'')}
            kind={item.phase==='waiting'?'worker waiting':opposite?'worker right':'worker'} />}
      </group>;
    })}
  </>;
}

const outline=[...slots.values()].filter(s=>s.level===1).map(s=>'M'+s.y+' '+s.x+'h14v12h-14z').join('');
function FloorPlan({bundle,state,onSelect}:Props){
  return <div className="scene-error">
    <svg className="plan" viewBox="-50 0 1560 800" role="img" aria-label="Denah gudang dan posisi picker">
      <path d={outline} fill="#45627b"/>
      <text x="90" y="50">A – G</text><text x="830" y="50">H – R</text>
      <text x="550" y="440">Staging CC-08</text><text x="100" y="690">Pengiriman</text>
      {bundle.layout.locations.filter(l=>l.access_node_id).map(l=><circle key={l.id} cx={l.y} cy={l.x} r="10" fill="#efb53d" onClick={()=>onSelect(l.id)}><title>{l.id}</title></circle>)}
      {state.pickers.map(p=><circle key={p.id} cx={p.position.y} cy={p.position.x} r="13" fill="#45f4ed" stroke="#073243" strokeWidth="4"/>)}
    </svg>
    <span role="status">Mode 2D · WebGL tidak tersedia. Biru muda menunjukkan picker, kuning menunjukkan rak tujuan.</span>
  </div>;
}

class SceneBoundary extends Component<{ children: ReactNode;fallback:ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ?
    this.props.fallback : this.props.children; }
}

export function WarehouseScene(props: Props) {
  const supported=useMemo(()=>{
    try{
      const context=document.createElement('canvas').getContext('webgl2');
      context?.getExtension('WEBGL_lose_context')?.loseContext();
      return !!context;
    }catch{return false}
  },[]);
  if(!supported)return <FloorPlan {...props}/>;
  const tracked=props.state.pickers.find(p=>p.id===props.pickerId);
  return <SceneBoundary fallback={<FloorPlan {...props}/>}>
    {tracked&&props.guided&&props.view.mode==='follow'&&!props.expanded&&<RouteInset bundle={props.bundle}
      picker={tracked} focus={props.stationFocus} time={props.time} open={()=>props.onView({mode:'top'})}/>}
    <Canvas aria-label="Model gudang tiga dimensi" dpr={props.eco?.8:props.preview?1:[1, 1.4]} flat frameloop="demand"
      gl={{ antialias: true, powerPreference: 'high-performance' }} shadows={{type: PCFShadowMap, autoUpdate: false, needsUpdate: true}}
      camera={{ position: [0, 130, 24], fov: 36, near: 0.12, far: 4200 }}>
      <color attach="background" args={['#0e1522']} />
      <Suspense fallback={null}><Twin {...props} /></Suspense>
    </Canvas>
  </SceneBoundary>;
}
