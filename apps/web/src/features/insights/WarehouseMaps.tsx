import {useEffect,useMemo,useState} from 'react';
import {Route,Boxes} from 'lucide-react';
import {floorX,floorZ,slots,pickerName,routeColor} from '../../engine/scene/facility';
import {demo} from '../../services/demo/client';
import type {ReplayBundle,LayoutNode} from '../../types/replay';
import {trialLabel,type DemoTrial,type Series} from './metrics';

// Use the same floor and axes as the 3D scene. One footprint per ground slot.
const format=new Intl.NumberFormat('id-ID').format;
const coord=(n:Pick<LayoutNode,'x'|'y'>)=>[+floorX(n.y).toFixed(3),+floorZ(n.x).toFixed(3)];
const blocks=[...new Set([...slots.keys()].map(id=>id.split('-')[0]))].sort().map(id=>{
  const rows=[...slots.values()].filter(n=>n.id.split('-')[0]===id);
  const bases=rows.filter(n=>n.level===1);
  const path=bases.map(n=>'M'+coord(n).join(' ')+'m-.82 -.57h1.64v1.14h-1.64Z').join('');
  const back=bases.filter(n=>n.x<403);
  const x=back.reduce((sum,n)=>sum+floorX(n.y),0)/back.length;
  return {id,count:rows.length,path,x};
});

function Floor({values,selected,choose}:{values?:Map<string,number>;selected?:string;choose?:(id:string)=>void}){
  const max=values?Math.max(...values.values(),1):1;
  return <>
    <rect x="-50" y="-29" width="100" height="57" rx="1" fill="#121d31" stroke="#38506a" strokeWidth=".2"/>
    <path d="M-48 1.4H48 M-48 -25H48 M-48 23H48" stroke="#7a91b2" strokeWidth=".15" strokeDasharray="1 .8"/>
    <g fill="#293c55" stroke="#5e7691" strokeWidth=".13">
      <path d="M-46 5h10v4h-10zM-46 11h10v4h-10zM-46 17h10v4h-10zM-33 5h13v4h-13zM-33 11h13v4h-13zM-33 17h13v4h-13z"/>
      <path d="M-45 24h4v3h-4zM-37 24h4v3h-4zM-29 24h4v3h-4z"/>
    </g>
    {blocks.map(({id,x,path})=>{
      const n=values?.get(id);
      return <g key={id} className={choose?'map-block':''} onClick={()=>choose?.(id)}>
        <path d={path} stroke={selected===id?'#ffe596':'#111b2c'} strokeWidth=".1"
          fill={selected===id?'#ffcb52':n!==undefined?'hsl('+(203-45*n/max)+' 80% '+(32+28*n/max)+'%)':'#34465f'}/>
        <text x={x} y="-25.9" fontSize="1.86" fill={selected===id?'#ffdc6a':'#d3e1f8'} textAnchor="middle">{id}</text>
        {choose&&<title>Blok {id} · {n===undefined?'Tanpa catatan picking':format(n)+' unit'}</title>}
      </g>
    })}
    <text x="-33" y="13.7" fontSize="1.86" fill="#d2e2fb" textAnchor="middle" stroke="#15233b" strokeWidth=".7" paintOrder="stroke">Pengemasan</text>
    <text x="-33" y="26.3" fontSize="1.8" fill="#d2e2fb" textAnchor="middle" stroke="#15233b" strokeWidth=".7" paintOrder="stroke">Dok pengiriman</text>
  </>
}

export function DemandMap({series}:{series:Series}){
  const values=new Map(series);
  const [selected,select]=useState(()=>series.reduce((a,b)=>a[1]>b[1]?a:b)[0]);
  const count=values.get(selected);
  const total=series.reduce((sum,[,v])=>sum+v,0);
  return <section className="sheet floor-map demand">
    <header><h2><Boxes/>Permintaan per blok</h2><small>Historis · semua bulan</small></header>
    <svg viewBox="-51 -30 102 59" role="img" aria-label="Peta blok rak A sampai R. Pilih huruf blok untuk melihat jumlah unit.">
      <Floor values={values} selected={selected} choose={select}/>
    </svg>
    <div className="block-index">{blocks.map(({id})=><button key={id} aria-pressed={id===selected} data-recorded={values.has(id)} onClick={()=>select(id)}>{id}</button>)}</div>
    <div className="map-reading" aria-live="polite"><strong>Blok {selected}</strong>
      <span>{format(blocks.find(b=>b.id===selected)!.count)} lokasi</span>
      <b>{count===undefined?'Tanpa catatan picking':format(count)+' unit · '+(100*count/total).toLocaleString('id-ID',{maximumFractionDigits:1})+'%'}</b>
    </div>
    <small>Biru ke hijau menunjukkan permintaan rendah hingga tinggi. Abu-abu menandai blok tanpa catatan picking.</small>
  </section>
}

export function routeLayers(bundle:ReplayBundle){
  const nodes=new Map(bundle.layout.nodes.map(n=>[n.id,n]));
  const layers=new Map<string,{path:string;stops:Set<string>;units:number}>();
  for(const event of bundle.events){
    if(event.event_type!=='MOVE_STARTED'&&event.event_type!=='PICK_COMPLETED')continue;
    const layer=layers.get(event.entity_id)??{path:'',stops:new Set<string>(),units:0};
    if(event.event_type==='MOVE_STARTED'){
      let start=true;
      for(const id of event.payload.path_node_ids){
        const node=nodes.get(id);
        if(!node){start=true;continue}
        layer.path+=(start?'M':'L')+coord(node).join(' ');
        start=false;
      }
    }else if(event.event_type==='PICK_COMPLETED'){
      layer.stops.add(event.payload.location_id);
      layer.units+=event.payload.quantity;
    }
    layers.set(event.entity_id,layer);
  }
  return [...layers].sort(([a],[b])=>a.localeCompare(b)).map(([id,{path,stops,units}])=>
    ({id,path,units,color:routeColor(id),locations:[...stops]}));
}

function Tracks({sample}:{sample:DemoTrial['key']}){
  const [run,setRun]=useState<ReplayBundle>();
  const [failed,fail]=useState(false);
  const [focus,select]=useState('');
  useEffect(()=>{
    let active=true;
    demo.replay(sample).then(r=>{if(active)setRun(r)}).catch(()=>{if(active)fail(true)});
    return ()=>{active=false};
  },[sample]);
  const layers=useMemo(()=>run?routeLayers(run):[],[run]);
  const active=layers.find(l=>l.id===focus);
  const moving=layers.filter(l=>l.path.includes('L')).length;
  const staging=run?.layout.nodes.find(n=>n.id===run.layout.staging_node_id);
  if(!run)return <p role="status">{failed?'Rekaman rute tidak tersedia.':'Memuat rute…'}</p>;
  return <>
    <svg viewBox="-51 -30 102 59" role="img" aria-label={'Jalur pengambilan · '+(active?pickerName(focus):'semua picker')}>
      <Floor/>
      {layers.slice().sort((a,b)=>Number(a===active)-Number(b===active)).map(layer=>
        <g key={layer.id} className="map-track" opacity={active&&active!==layer ? .16:1} onClick={()=>select(layer.id)}>
          <path d={layer.path} fill="none" stroke={layer.color} strokeWidth="1.45" opacity=".18"/>
          <path d={layer.path} fill="none" stroke={layer.color} strokeWidth=".38" strokeLinejoin="round" strokeLinecap="round"/>
          {layer.locations.map(id=>{
            const node=slots.get(id);
            return node&&<circle key={id} cx={floorX(node.y)} cy={floorZ(node.x)} r=".7" fill={layer.color} stroke="#132338" strokeWidth=".22"><title>{pickerName(layer.id)} · {id}</title></circle>
          })}
        </g>)}
      {staging&&<g transform={'translate('+coord(staging).join(' ')+')'}>
        <circle r="1" fill="white" stroke="#162d4a" strokeWidth=".3"/>
        <text textAnchor="end" x="-2" y=".7" fontSize="2" fill="#fff" stroke="#0b131f" strokeWidth=".8" paintOrder="stroke">{staging.id}</text>
      </g>}
    </svg>
    <div className="track-select">
      <button aria-pressed={!focus} onClick={()=>select('')}>Semua</button>
      {layers.map(l=><button key={l.id} aria-pressed={focus===l.id} onClick={()=>select(l.id)}><i style={{background:l.color}}/>{pickerName(l.id)}</button>)}
    </div>
    <div className="map-reading" aria-live="polite"><strong>{active?pickerName(active.id):moving+' dari '+run.summary.scenario.picker_count+' picker bergerak'}</strong>
      <span>{active?active.locations.length:run.summary.kpis.visited_picking_locations} lokasi</span><b>{active?.units??run.summary.kpis.picked_units} unit diambil</b>
    </div>
  </>
}

export function RouteMap({trials,selected,select}:{trials:DemoTrial[];selected:DemoTrial['key'];select:(sample:DemoTrial['key'])=>void}){
  return <section className="sheet floor-map">
    <header><h2><Route/>Jalur picker</h2>
      <select aria-label="Strategi pada peta" value={selected} onChange={e=>select(e.target.value as DemoTrial['key'])}>
        {trials.map(t=><option key={t.key} value={t.key}>{trialLabel(t)}</option>)}
      </select>
    </header>
    <Tracks key={selected} sample={selected}/>
  </section>
}
