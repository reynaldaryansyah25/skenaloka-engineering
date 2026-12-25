import { Edges, Line } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, Suspense, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { PCFShadowMap, Vector3 } from 'three';
import type { ShiftReport } from '../../types/shift';
import network from './network.json';
import { slots } from './facility';
import type { LayoutNode, ReplayBundle } from '../../types/replay';
import type { ReplayState } from '../playback/replay';
import { CameraRig } from './CameraRig';
import { FacilityModel } from './FacilityModel';
import { Dispatch, station } from './Dispatch';
import { labels as stageLabels } from '../playback/journey';
import type { Stage } from '../../types/shift';
import { Picker } from './Picker';
import { cutaway, faceSide, pickerName, point, shelfBase, slotSize, zones, type Point, type Layer, type View } from './facility';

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
  preview?:boolean;
  eco?:boolean;
  stationFocus?: Stage;
  onSelect: (id: string) => void;
  onView: (view: View) => void;
}

function Pin({ at, text, active, onClick, kind = '' }: {
  at: Point; text: string; active?: boolean; onClick?: () => void; kind?: string;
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
    label.onclick=onClick??null;
  },[pin,active,kind,text,onClick]);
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
  // Draw each traversed edge once, even when several pickers share a route.
  const paths = useMemo(() => {
    const nodes = new Map(bundle.layout.nodes.map(node => [node.id, node]));
    const segments = new Map<string, Point[]>();
    for (const event of bundle.events) {
      if (event.event_type !== 'MOVE_STARTED') continue;
      const path = event.payload.path_node_ids;
      for (let i = 1; i < path.length; i++) {
        const ids = [path[i - 1], path[i]].sort();
        segments.set(ids.join('/'), ids.map(id => point(nodes.get(id)!, 0.055)));
      }
    }
    return [...segments.values()].flat();
  }, [bundle]);
  if (!paths.length) return null;
  return <>
    <Line points={paths} segments color="#25efff" lineWidth={top ? 3.7 : 6}/>
    {top&&<Line points={paths} segments color="#29edff" lineWidth={2.7} transparent
      opacity={.55} depthTest={false} depthWrite={false} renderOrder={2}/>}
  </>;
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

function Twin({ bundle, state, time, view, selected, pickerId, layer, expanded, labels, preview, onSelect, onView, stationFocus }: Props) {
  const top = view.mode === 'top' || view.mode==='overview';
  const picker = state.pickers.find(item => item.id === pickerId) ?? state.pickers[0];
  const staging = bundle.layout.nodes.find(node => node.id === bundle.layout.staging_node_id)!;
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
  const cut = stationFocus?undefined:cutaway(view, selected, picker?.position);
  const cell = stationFocus?station(stationFocus,time):undefined;
  const outbound = 'waves' in bundle.summary.scenario && bundle.summary.scenario.outbound_enabled;
  const aisle = view.mode === 'follow' && picker?.position.x !== 403 && Math.abs(picker.position.y-selected.y)<65;
  const report = bundle.summary.report;
  const firstWaiting=state.pickers.find(item=>item.phase==='waiting');
  const queueLabel=picker?.phase==='waiting'?picker:firstWaiting;
  const overlay = layer==='heat'||layer==='traffic'||layer==='queue';
  const opposite = aisle && faceSide(selected.y) < 0;
  const rackPin = point(selected, shelfBase[selected.level] + 1.12);
  rackPin[0] += 0.94 * faceSide(selected.y);
  return <>
    <FacilityModel initial={bundle.summary.initial_stock} balances={state.remainingStock} onSelect={onSelect} cutX={cut?.x} upper={cut?.upper}
      showReserve={view.mode === 'orbit' || (view.mode === 'rack' && selected.x === 403)} />
    {outbound&&report?.flow&&!preview&&<Dispatch pickers={state.pickers} flow={report.flow} time={time}
      packers={'waves' in bundle.summary.scenario?bundle.summary.scenario.packers??1:1}/>}
    {cell&&stationFocus&&labels&&<Pin at={[cell.x,2.5,cell.z]} text={stageLabels[stationFocus.stage]+' · '+stationFocus.units+' unit'} active kind="mini"/>}
    <CameraRig station={cell} view={view} picker={picker?.position} selected={selected} expanded={expanded} preview={preview} />
    {layer==='network'&&<Network bundle={bundle}/>}
    {layer==='route'&&picker?.movement&&<Line points={[point(picker.position,.097),...picker.movement.payload.path_node_ids.slice(
      Math.max(1,picker.movement.payload.path_node_ids.indexOf(picker.position.id)+1)
    ).map(id=>point(bundle.layout.nodes.find(n=>n.id===id)!, .097))]} color="#ffb543" lineWidth={5} renderOrder={5} transparent depthTest={!top}/>}
    {layer === 'route' && <RouteLine bundle={bundle} top={top} />}
    {report && overlay && <Coverage report={report} layer={layer} select={onSelect}/>}
    {top && labels && (layer === 'route'||layer==='network') && zones.filter((_,i)=>view.mode==='top'||i===0||i===3||i===4).map(area =>
      <Pin key={area.title} at={[area.x, area.height, area.z]} text={area.title}
        kind={'zone zone-'+zones.indexOf(area)} onClick={() => onView({mode: 'area', area})} />)}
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
        {item.phase==='picking' && labels && focus && item.id===pickerId &&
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
              <meshBasicMaterial color={item.phase==='waiting'?'#ffbc52':'#49f5f8'} depthTest={false} depthWrite={false} transparent/></mesh>
          </group>}
        {preview && item.phase!=='done' && <Pin at={[foot[0]+offset*11,6.5,foot[2]]} kind={item.phase==='waiting'?'mini wait':'mini'} text={String(i+1)}/>}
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

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ?
    <div className="scene-error" role="alert">Tampilan 3D gagal dimuat. Periksa dukungan WebGL dan muat ulang.</div> : this.props.children; }
}

export function WarehouseScene(props: Props) {
  return <SceneBoundary>
    <Canvas aria-label="Model gudang tiga dimensi" dpr={props.eco?.8:props.preview?1:[1, 1.4]} flat frameloop="demand"
      gl={{ antialias: true, powerPreference: 'high-performance' }} shadows={{type: PCFShadowMap, autoUpdate: false, needsUpdate: true}}
      camera={{ position: [0, 130, 24], fov: 36, near: 0.12, far: 4200 }}>
      <color attach="background" args={['#45515d']} />
      <Suspense fallback={null}><Twin {...props} /></Suspense>
    </Canvas>
  </SceneBoundary>;
}
