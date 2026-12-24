import {useState} from 'react';
import {ArrowUpRight, Map} from 'lucide-react';
import type {ShiftReport} from '../../types/shift';
import {pickerName} from '../../engine/scene/facility';

const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format;
export function OperationsBoard({report,locate,mapLayer,inspect}:{
  inspect:()=>void;
  report:ShiftReport; locate:(id:string,t?:number)=>void; mapLayer:(name:'traffic'|'queue'|'heat')=>void
}) {
  const ops=report.operations!;
  const [pane,setPane]=useState<'capacity'|'workers'|'lanes'>('capacity');
  const pools=Object.entries(ops.capacity).sort(([,a],[,b])=>b.wait_s-a.wait_s||b.utilization-a.utilization);
  const routes=Object.entries(report.resources).filter(([id])=>id in report.corridors).sort(([,a],[,b])=>b.visits-a.visits);
  const top=Math.max(1,routes[0]?.[1].visits??0);
  const hotspot=ops.constraint;
  return <section className="sheet plant">
    <div className="card-heading"><h2>Pemenuhan & kapasitas</h2>
      <div className="plant-actions">{([['traffic','Lalu lintas'],['queue','Antrean'],['heat','Picking']] as const).map(([k,label])=>
        <button className="text-btn" key={k} onClick={()=>mapLayer(k)}><Map size={15}/>{label} 3D</button>)}</div>
    </div>
    <div className="plant-kpis">
      <div>Unit terpenuhi<b>{f(ops.fill_rate*100)}%</b></div>
      <div>Pesanan lengkap<b>{ops.complete} / {ops.orders}</b></div>
      {ops.fulfillment!==null?<><div>Pesanan dikirim<b>{ops.shipped_orders} / {ops.orders} · {f(ops.fulfillment*100)}%</b></div>
        <div>Dikirim sebelum batas shift<b>{ops.shipped_at_cutoff} pesanan</b></div>
        <div>Laju pengiriman<b>{f(ops.shipping_per_hour!)} unit/jam</b></div></>:
        <div>Tahap akhir<b>Serah terima</b></div>}
    </div>
    <p>{hotspot?<><strong>{hotspot}</strong> mencatat antrean terlama, {f(ops.capacity[hotspot].wait_s)} dari {f(ops.queue_s)} detik kumulatif.</>:
      'Tidak ada antrean terukur.'} {ops.traffic_peak&&<>Lalu lintas tertinggi di <strong>{ops.traffic_peak}</strong> dengan {top} kunjungan.</>}
      {report.flow?.source==='pilot'&&' Setiap wave CSV mewakili satu lot.'}</p>
    {hotspot&&<button className="text-btn" onClick={inspect}>Tinjau {hotspot} di gudang <ArrowUpRight/></button>}
    <details><summary>Analisis kapasitas dan produktivitas</summary>
      <div className="metric-switch">{([['capacity','Fasilitas'],['workers','Picker'],['lanes','Lorong']] as const).map(([key,name])=>
        <button key={key} aria-pressed={key===pane} onClick={()=>setPane(key)}>{name}</button>)}</div>
      {pane==='workers'?Object.entries(report.workers).map(([id,w])=>
        <button className="pool-row" key={id} onClick={()=>locate(id,report.flow?.picks.find(p=>p.picker===id)?.start)}>
          <strong>{pickerName(id)} <ArrowUpRight size={13}/></strong><progress value={w.utilization} max={1}/>
          <span>{f(w.utilization*100)}% aktif</span><span>{f(ops.productivity[id])} unit/jam</span></button>):
       pane==='lanes'?routes.map(([id,r])=><div className="pool-row" key={id}>
        <strong>{id}</strong><progress value={r.visits} max={top}/><span>{r.visits} kunjungan</span><span>{f(r.wait_s)} s antre</span></div>):
       pools.map(([id,r])=><div className="pool-row" key={id}>
         <strong>{id} × {r.servers}</strong><progress value={r.utilization} max={1}/><span>{f(r.utilization*100)}% aktif</span>
         <span>{f(r.wait_s)} s antre</span></div>)}
      <p>Utilisasi memakai waktu aktif dibagi kapasitas waktu yang tersedia. Produktivitas per picker memakai durasi penuh simulasi. Antrean dapat berlangsung bersamaan.</p>
    </details>
  </section>;
}
