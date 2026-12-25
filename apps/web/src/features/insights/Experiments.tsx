import {RouteMap} from './WarehouseMaps';
import { useState } from 'react';
import { Boxes, Clock3, PackageSearch, Route, Users } from 'lucide-react';
import { format } from '../../app/Workspace';
import type { Trial } from '../../types/shift';
import { metrics, metricUnit, trialLabel, type Insights, type Metric, type Sample } from './metrics';

export const studies=[
  {id:'route',label:'Rute',menuLabel:'Routes',icon:Route,question:'Rute mana yang menyelesaikan 72 unit paling cepat?',metric:'duration_s'},
  {id:'staff',label:'Tenaga kerja',menuLabel:'Staffing',icon:Users,question:'Apakah picker keempat mempercepat penyelesaian?',metric:'duration_s'},
  {id:'wait',label:'Antrean',menuLabel:'Queues',icon:Clock3,question:'Di mana picker harus menunggu?',metric:'wait_s'},
  {id:'inventory',label:'Stok',menuLabel:'Inventory',icon:PackageSearch,question:'Apa dampak pemakaian stok bersama?',metric:'backlog'},
  {id:'slot',label:'Relokasi',menuLabel:'Slotting',icon:Boxes,question:'Apakah memindahkan isi rak menghemat waktu?',metric:'distance'},
] as const;
export type Study=typeof studies[number]['id'];
const f=(n:number)=>format.format(n);
export function ComparisonBars({trials,open,initial='duration_s',selected}:{
  trials:Trial[];open:(row:Trial)=>void;initial?:Metric;selected?:string
}){
  const [metric,setMetric]=useState<Metric>(initial);
  const value=(t:Trial)=>metric==='wait_s'?(t.system_wait_s??t.wait_s):t[metric];
  const max=Math.max(.001,...trials.map(value));
  const min=Math.min(...trials.map(value));
  return <>
    <div className="metric-switch">{(Object.keys(metrics) as Metric[]).map(m=>
      <button key={m} aria-pressed={m===metric} onClick={()=>setMetric(m)}>{metrics[m]}</button>)}</div>
    <div className="trial-chart">
      {[...trials].sort((a,b)=>value(a)-value(b)).map(row=>
        <button className="compare-row" data-lowest={min<max&&value(row)===min} key={row.run_id} aria-pressed={selected===row.run_id} onClick={()=>open(row)}>
          <span>{trialLabel(row)}</span>
          <div className="meter"><i style={{width:100*value(row)/max+'%'}}/></div>
          <b>{f(value(row))} {metricUnit[metric]}</b>
        </button>)}
    </div>
    <p>{metric==='wait_s'?'Akumulasi antrean seluruh tahap aktif. ':metric==='backlog'?'Backlog dihitung pada batas waktu shift. ':metric==='distance'?'Jarak memakai satuan koordinat sumber. ':''}Pilih strategi untuk membuka replay di gudang 3D.</p>
  </>;
}

export function Experiments({data,study,change,open,start,available,runId}:{
  data:Insights;study:Study;change:(k:Study)=>void;open:(key:Sample,queue?:boolean)=>void;
  start:()=>void;available:boolean;runId:string
}){
  const {trials,stock}=data;
  const item=studies.find(s=>s.id===study)!;
  const [first,,opt,,extra,move]=trials;
  const filtered=trials.filter(row=>study==='staff'?['shift','four'].includes(row.key):
    study==='slot'?['shift','slotting'].includes(row.key):true);
  const [choice,setChoice]=useState<Sample>();
  const selected=filtered.find(t=>t.key===choice)?.key??(study==='slot'?'slotting':'shift');
  const findings={
    route:'Rute terdekat + 2-opt menghemat '+f(first.duration_s-opt.duration_s)+' detik dibanding urutan sumber dengan tiga picker.',
    staff:'Tiga dan empat picker sama-sama selesai dalam '+f(extra.duration_s)+' detik pada rute 2-opt. Pembagian tugas tetap mengikuti kapasitas troli.',
    wait:'Pada rute 2-opt, akumulasi waktu tunggu mencapai '+f(opt.system_wait_s??opt.wait_s)+' detik. Periksa lokasi dan waktu setiap antrean.',
    inventory:'Ketersediaan stok per wave berubah ketika semua wave mengambil barang dari saldo yang sama. '+stock.backlog+' unit tertunda.',
    slot:'Relokasi mengurangi jarak '+f(opt.distance-move.distance)+' satuan, tetapi menambah '+f(move.duration_s-opt.duration_s)+' detik. Waktu pemindahan stok belum dihitung.',
  };
  return <>
    <div className="study-tabs" lang="en">{studies.map(({id,menuLabel,icon:Icon})=><button key={id} aria-pressed={study===id} onClick={()=>change(id)}><Icon/>{menuLabel}</button>)}</div>
    <div className={study==='inventory'?'case-grid':'case-grid geographic'}>
      {study!=='inventory'&&<RouteMap trials={filtered} selected={selected} select={setChoice}/>}
      <section className="sheet">
        <div className="card-heading"><h2>{item.question}</h2></div>
        {study==='inventory'?<>
          <div className="month-readout"><b>{f(stock.delivered)} / {f(stock.ordered)}</b> unit diserahkan</div>
          <div className="splitbar"><i style={{flex:stock.delivered}}/><i style={{flex:stock.backlog}}/></div>
          <div className="status-line"><span>Diserahkan</span><b>{f(stock.delivered)}</b></div>
          <div className="status-line"><span>Kekurangan stok</span><b>{f(stock.backlog)}</b></div>
          <p>{stock.waves} wave dari tanggal berbeda · 10 picker · rilis tiap 300 detik · kebijakan backlog.</p>
        </>:<ComparisonBars key={study} trials={filtered} initial={item.metric} selected={filtered.find(t=>t.key===selected)?.run_id??runId}
          open={row=>open(trials.find(r=>r.run_id===row.run_id)!.key)}/>}
      </section>
      <section className="sheet case-finding">
        {study==='inventory'&&<div className="case-photo" aria-hidden="true"><div className="zone-photo z1"/></div>}
        <div><div className="eyebrow">Studi kasus · {item.label}</div>
        <h2>{study==='inventory'?'Stok bersama':'Picking multi-zona'}</h2>
        <p>{study==='inventory'?'Gabungan sintetis 75 wave.':'Wave 33871, 33168, dan 33169. Setiap troli memuat hingga 24 unit. Ketiga wave dirilis bersamaan.'}</p>
        </div><div><h3>Hasil simulasi</h3><p>{findings[study]}</p></div><div>
        {study!=='inventory'&&<button className="text-btn" onClick={()=>open(selected,study==='wait')}>
          {study==='wait'?'Telusuri antrean':'Lihat di gudang'}</button>}
        {available&&<button className="secondary-action" onClick={start}>Uji dengan parameter sendiri</button>}</div>
      </section>
    </div>
  </>;
}
