import {useLayoutEffect,useMemo,useState,type ReactNode} from 'react';
import {Activity,Box,ChartNoAxesCombined,Clock3,Expand,Focus,Layers,Map as MapIcon,Package,Play,ScanBarcode,Truck,Warehouse,Boxes,ArrowDown,Route,CheckCheck,type LucideIcon} from 'lucide-react';
import type {Insights} from './metrics';
import type {ReplayBundle} from '../../types/replay';
import {orderChapters,type Chapter} from '../../engine/playback/chapters';
import {facility,slots} from '../../engine/scene/facility';
import {waveTargets} from '../../app/Workspace';
import {timestamp} from '../../app/Playback';

const fmt=new Intl.NumberFormat('id-ID').format;
type Catalog=Insights['catalog'];
function Panel({icon:Icon,title,action,children}:{icon:LucideIcon;title:string;action?:ReactNode;children:ReactNode}){
  return <section className="dash-panel"><header><h2><Icon/>{title}</h2>{action}</header>{children}</section>
}
function Volume({catalog}:{catalog:Catalog}){
  const [byBlock,group]=useState(false);
  const entries=byBlock?catalog.blocks:catalog.months;
  const [point,hover]=useState<number>();
  const max=Math.max(1,...entries.map(e=>e[1]));
  const x=(i:number)=>4+232*i/Math.max(1,entries.length-1);
  const y=(v:number)=>101-v/max*90;
  const coords=entries.map(([,n],i)=>x(i)+','+y(n)).join(' ');
  const label=(value:string)=>byBlock?value:/^\d{4}-\d{2}$/.test(value)?new Date(value+'-01T12:00').toLocaleDateString('id-ID',{month:'short'}):value;
  return <Panel title="Volume historis" icon={ChartNoAxesCombined} action={<select value={byBlock?'block':'time'} aria-label="Kelompokkan volume" onChange={e=>{group(e.target.value==='block');hover(undefined)}}>
    <option value="time">Bulan</option><option value="block">Blok</option></select>}>
    <div className="volume-note">{point===undefined?(byBlock?'Unit per blok rak':'Unit per bulan · '+entries[0]?.[0].slice(0,4)):entries[point]?.[0]+' · '+fmt(entries[point]?.[1])+' unit'}</div>
    <svg className="volume-plot" viewBox="0 0 240 106" preserveAspectRatio="none" role="img" aria-label={entries.map(([k,n])=>k+' '+n+' unit').join(', ')}>
      <defs><linearGradient id="fillWave" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#33e6ff" stopOpacity=".38"/><stop offset="1" stopColor="#33e6ff" stopOpacity="0"/></linearGradient></defs>
      {[11,41,71,101].map(v=><path key={v} d={'M0 '+v+'h240'} stroke="#274158" strokeDasharray="3 4"/>)}
      <polygon points={'4,101 '+coords+' 236,101'} fill="url(#fillWave)"/>
      <polyline points={coords} stroke="#3edeee" strokeWidth="2" strokeLinejoin="round" fill="none"/>
      {entries.map(([key,n],i)=><circle key={key} cx={x(i)} cy={y(n)} r={point===i?5:2.8} fill="#56eefe"/>)}
    </svg>
    <div className="volume-axis">
      <div aria-hidden="true">{entries.map(([k],i)=><span key={k} style={{left:(x(i)/2.4)+'%'}}>{label(k).slice(0,3)}</span>)}</div>
      <input aria-label="Periksa volume" type="range" min={0} max={entries.length-1} value={point??0}
        aria-valuetext={entries[point??0]?.join(' · ')+' unit'} onFocus={()=>hover(point??0)} onBlur={()=>hover(undefined)}
        onChange={e=>hover(Number(e.target.value))} onPointerMove={e=>{const rect=e.currentTarget.getBoundingClientRect();
          if(e.pointerType==='mouse')hover(Math.round((entries.length-1)*Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width))))}}
        onPointerLeave={e=>{if(document.activeElement!==e.currentTarget)hover(undefined)}}/>
    </div>
  </Panel>
}

const blocks=[...new Set([...slots.keys()].map(id=>id.split('-')[0]))].sort();
function StorageMatrix({bundle,rack}:{bundle:ReplayBundle;rack:(id:string)=>void}){
  const cells=useMemo(()=>{
    const cells=new Map<string,{location:string;units:number}>();
    for(const {id,quantity} of waveTargets(bundle)){
      const key=id.split('-')[0]+slots.get(id)?.level;
      cells.set(key,{location:cells.get(key)?.location??id,units:(cells.get(key)?.units??0)+quantity});
    }
    return cells;
  },[bundle]);
  const max=Math.max(...Array.from(cells.values(),cell=>cell.units),1);
  return <Panel title="Blok picking" icon={Boxes} action={<select className="rack-menu" aria-label="Pilih rak aktif" value="" onChange={e=>rack(e.target.value)}>
    <option value="" disabled>{bundle.summary.kpis.picked_units} unit</option>
    {waveTargets(bundle).map(({id,quantity})=><option key={id} value={id}>{id} · {quantity} unit</option>)}
  </select>}>
    <div className="storage-matrix" aria-label="Sebaran unit per blok dan level" role="img">{[4,3,2,1,0].map(level=><div key={level}>
      <span>{level||''}</span>{blocks.map(block=>{
        const cell=cells.get(block+level);
        if(!level)return <span key={block}>{block}</span>;
        return cell?<i key={block} className="hot-rack" title={'Blok '+block+' · level '+level+' · '+cell.units+' unit'}
          aria-hidden="true" onClick={()=>rack(cell.location)}
          style={{backgroundColor:'rgb(255 193 67 / '+(.46+.54*cell.units/max)+')'}}/>:<i key={block}/>;
      })}
    </div>)}</div>
    <small>Level 1–4 · Pilih rak di daftar unit</small>
  </Panel>
}

type Props={
  assistant:()=>void;investigate:()=>void;model:ReactNode;data?:Insights;error:string;bundle:ReplayBundle;selector:ReactNode;currentOrder:string;
  tour:(key?:Chapter)=>void;camera:string;changePreview:(mode:'top'|'overview')=>void;
  rack:(id:string)=>void;time:number;live:boolean;
};
export function OperationsView({assistant,investigate,model,data,error,bundle,selector,currentOrder,tour,camera,changePreview,rack,time,live}:Props){
  const {summary:{report,scenario,kpis:k,wave_number}}=bundle;
  const c=data?.catalog;
  const flow=report?.flow;
  const order=flow?.orders.find(o=>o.id===currentOrder)??flow?.orders[0];
  const issue='outbound_enabled' in scenario&&scenario.outbound_enabled
    ?flow?.orders.find(o=>!o.verified||o.delivered<o.required||!o.shipped):undefined;
  const steps=useMemo(()=>flow&&orderChapters(flow,currentOrder),[flow,currentOrder]);
  const first=steps?.pick;
  const outside=order?order.required-order.planned:0;
  const held=order?order.planned-order.delivered:0;
  const [tags,label]=useState(true);
  const events: {name:string;note:string;start:number;key:Chapter;icon:LucideIcon}[]=[];
  if(first)events.push({name:'Pindai barang',note:first.location,start:first.scan,key:'pick',icon:ScanBarcode});
  for(const [key,name,icon] of [['unload','Serah terima',Boxes],['pack','Pengemasan',Package],['load','Muat ke truk',Truck]] as const){
    const event=steps?.[key];
    if(event)events.push({name,note:key==='unload'?event.staging??first?.staging??'Staging':event.actor,start:event.start,key,icon});
  }
  const showDetails=()=>document.querySelector('#run-details')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  useLayoutEffect(()=>{
    if(window.history.state?.detail){
      const {detail,...state}=window.history.state;
      window.history.replaceState(state,'',location.hash);
      document.querySelector('#run-details')?.scrollIntoView();
    }
  },[]);
  const wave=report?.waves??[];
  return <section className="dashboard" aria-label="Operations overview">
    <div className="spatial-hall" data-camera={camera}>
      <div className={'dash-twin'+(tags?'':' hide-callouts')}>{model}</div>
      <div className="site-heading" lang="en"><span><i/>{live?'Saved simulation':'Simulation replay'}</span><h1>Main Warehouse</h1></div>
      <div className="site-toolbar">
        <button className="dash-start" onClick={()=>tour()}><Play fill="currentColor"/>{order?'Ikuti pesanan #'+order.id:'Putar simulasi'}</button>
        <div className="site-tools">
          <button aria-pressed={camera==='top'} title="Tampak atas" onClick={()=>changePreview(camera==='top'?'overview':'top')}><MapIcon/><span>Denah</span></button>
          <button aria-label="Label zona" aria-pressed={tags} title="Label zona" onClick={()=>label(!tags)}><Layers/></button>
          <button aria-label="Atur ulang kamera" title="Atur ulang kamera" onClick={()=>changePreview('overview')}><Focus/></button>
          <button aria-label="Jelajahi gudang" title="Jelajahi gudang" onClick={()=>tour('storage')}><Expand/></button>
        </div>
      </div>
    </div>
    <div className="operations-rail">
      <Panel icon={Layers} title="Skenario aktif" action={<button onClick={showDetails}>Rincian</button>}>
        {selector}
        <div className="dash-wave"><strong>{wave.length>1?wave.length+' wave':'Wave '+(wave[0]?.number??wave_number)}</strong><span>{report?.provisioned.length?'Stok asumsi · ':''}{report?.operations?.shipped_orders!=null?'Pengiriman':'Picking'}</span></div>
        <div className="dash-count">{[[k.ordered_units,'Unit'],[k.visited_picking_locations,'Lokasi'],[scenario.picker_count,'Picker']].map(([n,v])=><div key={v}><b>{n}</b>{v}</div>)}</div>
      </Panel>
      <Panel icon={Route} title={order?'Perjalanan pesanan':'Lokasi picking'} action={<small className="dash-order">{order?'#'+order.id:''}</small>}>
        <div className="dash-events">
          {events.map(({key,icon:Icon,name,note,start})=><button key={key} onClick={()=>tour(key)} data-done={time>=start}><Icon/><span>{name}<small>{note}</small></span><time>{timestamp(start)}</time></button>)}
          {!order&&waveTargets(bundle).slice(0,6).map(row=><button key={row.id} onClick={()=>rack(row.id)}><ScanBarcode/>{row.id}<time>{row.quantity} unit</time></button>)}
          {order&&order.required>order.delivered&&<button className="site-issue" onClick={showDetails}>{[outside>0?outside+' unit di luar shift':'',held>0?held+' unit tertahan':''].filter(Boolean).join(' · ')} · Periksa</button>}
        </div>
      </Panel>
    </div>
    <div className="site-instruments">
      <Panel icon={Warehouse} title="Cakupan data" action={<small>Historis</small>}>
        {c?<><div className="facts">{[[c.quality.orders,'Pesanan'],[c.waves,'Wave'],[facility.locations,'Lokasi'],[facility.blocks,'Blok rak']].map(([n,name])=><div key={name}><b>{fmt(Number(n))}</b>{name}</div>)}</div>
        <div className="audit-track" title={'Stok cukup '+c.statuses.ready+', stok kurang '+c.statuses.scenario+', tertahan '+c.statuses.blocked}>{[c.statuses.ready,c.statuses.scenario,c.statuses.blocked].map((n,i)=><i key={i} style={{flex:n}}/>)}</div>
        <small>{fmt(c.waves-c.statuses.blocked)} wave lolos rekonsiliasi</small></>:<p>{error||'Memuat katalog…'}</p>}
      </Panel>
      <StorageMatrix bundle={bundle} rack={rack}/>
      {c?<Volume catalog={c}/>:<Panel icon={Activity} title="Volume historis">{error||'Memuat…'}</Panel>}
      <Panel icon={Clock3} title="Hasil simulasi" action={<button className="ask-summary" onClick={assistant}>Tanya hasil</button>}>
        <div className="outcome duration-line"><span>Durasi</span><strong>{timestamp(k.makespan_s)}</strong></div>
        <div className="outcome"><span><CheckCheck/> Diserahkan</span><strong>{k.delivered_units} / {k.ordered_units} unit</strong></div>
        <div className="outcome">{report?.operations?.shipped_orders!=null?<><span><Truck/> Dikirim</span><strong>{report.operations.shipped_orders} / {report.operations.orders} pesanan</strong></>:<><span><Box/> Tertunda</span><strong>{k.backlog_units} unit</strong></>}</div>
        {issue?<button className="site-report review-now" onClick={investigate}>
          Periksa #{issue.id} · {!issue.verified?'Validasi':issue.required>issue.planned?'Menunggu wave':issue.delivered<issue.required?'Unit tertahan':'Belum dikirim'}
        </button>:<button className="site-report" onClick={showDetails}>Analisis lengkap <ArrowDown/></button>}
      </Panel>
    </div>
  </section>
}
