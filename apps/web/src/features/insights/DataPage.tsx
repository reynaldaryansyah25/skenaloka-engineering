import {DemandMap} from './WarehouseMaps';
import {PickingEvaluation} from '../intelligence/Picking';
import {ModelEvaluation} from './ModelEvaluation';
import { useState } from 'react';
import { ArrowRight, Database, FileWarning, PackageOpen, Boxes } from 'lucide-react';
import { format } from '../../app/Workspace';
import type { Insights, Series } from './metrics';

const f=(n:number)=>format.format(n);
function Distribution({title,series,unit}:{title:string;series:Series;unit:string}) {
  const max=Math.max(...series.map(row=>row[1]),1);
  return <section className="sheet"><div className="card-heading"><h2>{title}</h2><small>{unit}</small></div>
    <div className="rows">{series.map(([label,n])=><div key={label} className="dist-row">
      <b>{label}</b><div className="meter"><i style={{width:n/max*100+'%'}}/></div><span>{f(n)}</span>
    </div>)}</div></section>;
}

export function DataPage({data,open,available,engineering}:{data:Insights;engineering:boolean;available:boolean;open:(target:'forecast'|'catalog'|'inventory')=>void}){
  const {catalog:c,stock}=data;
  const [tab,setTab]=useState('Catalog');
  const [frequency,setFrequency]=useState(true);
  const [month,setMonth]=useState(()=>c.months.reduce((a,b)=>b[1]>a[1]?b:a)[0]);
  const max=Math.max(...c.months.map(([,n])=>n));
  const status=[['Stok cukup',c.statuses.ready],['Stok kurang',c.statuses.scenario],['Tertahan',c.statuses.blocked]] as const;
  const period=(ym:string)=>new Date(ym+'-01T00:00:00').toLocaleDateString('id-ID',{month:'short',year:'numeric'});
  return <>
    <div className="kpis">{([
      [Database,'Wave diaudit',c.waves,'Seluruh katalog'],[PackageOpen,'Unit pesanan',c.units,f(c.waves-c.statuses.blocked)+' wave lolos rekonsiliasi'],
      [Boxes,'Lokasi penyimpanan',c.locations,c.references+' referensi produk'],[FileWarning,'Wave tertahan',c.statuses.blocked,c.withoutPicks+' tanpa picking'],
    ] as const).map(([Icon,title,n,label])=>
      <article key={title}><span><Icon/>{title}</span><strong>{f(n)}</strong><small>{label}</small></article>)}</div>
    <div className="study-tabs" role="group" lang="en" aria-label="Data sections">
      {['Catalog','Data Quality','Model Evaluation'].map(label=><button key={label} aria-pressed={tab===label} onClick={()=>setTab(label)}>{label}</button>)}
    </div>
    {tab==='Catalog'&&<div className="report-grid data-grid">
      <DemandMap series={c.blocks}/>
      <section className="sheet">
        <div className="card-heading"><h2>Volume pesanan</h2><small>Unit per bulan</small></div>
        <div className="month-readout" aria-live="polite">{period(month)} <b>{f(c.months.find(([id])=>id===month)![1])} unit</b></div>
        <div className="months">{c.months.map(([label,n])=>
          <button key={label} onClick={()=>setMonth(label)} aria-pressed={month===label} aria-label={period(label)+' · '+f(n)+' unit'}>
            <i style={{height:n/max*82+'%'}}/><span>{period(label).slice(0,3)}</span></button>)}</div>
        <p>Menurut bulan pesanan pertama setiap wave yang lolos rekonsiliasi. Hari tanpa catatan belum tentu tanpa aktivitas.</p>
      </section>
      <section className="sheet"><div className="card-heading"><h2>Kelayakan wave</h2><small>Stok terpisah</small></div>
        <div className="splitbar">{status.map(([name,n])=><i key={name} style={{flex:n}}/>)}</div>
        {status.map(([name,n])=><div key={name} className="status-line"><span>{name}</span><b>{f(n)}</b></div>)}
        <p>{f(c.missingRows)} baris picking tidak memiliki lokasi valid. Stok menggunakan konfigurasi Random Storage.</p>
        <button className="text-btn" onClick={()=>open('catalog')}>{available?'Jelajahi wave':'Buka contoh 3 wave'} <ArrowRight/></button>
      </section>

      <div className="sheet ref-sheet"><div className="metric-switch">
        <button aria-pressed={frequency} onClick={()=>setFrequency(true)}>Frekuensi per wave</button>
        <button aria-pressed={!frequency} onClick={()=>setFrequency(false)}>Jumlah unit</button>
      </div>
        <Distribution title="Referensi teratas" series={frequency?c.frequency:c.products} unit={frequency?'Wave berbeda':'Unit dipesan'}/>
      </div>
      <Distribution title="Ukuran wave" series={c.sizes} unit="Unit → jumlah wave"/>
      <section className="sheet"><div className="card-heading"><h2>Uji stok bersama</h2><small>Simulasi sintetis</small></div>
        <div className="month-readout"><b>{f(stock.backlog)} unit</b> tertunda</div>
        <p>{f(stock.delivered)} dari {f(stock.ordered)} unit diserahkan ketika {stock.waves} wave berbeda tanggal memakai saldo awal yang sama.</p>
        <button className="text-btn" onClick={()=>open('inventory')}>Buka studi kasus <ArrowRight/></button>
      </section>
    </div>}
    {tab==='Data Quality'&&<section className="sheet inspector"><div className="card-heading"><h2>Inspeksi kualitas data</h2><small>Sumber historis</small></div>
      <p>{f(c.quality.invalid)} dari {f(c.quality.orders)} pesanan bermasalah. {f(c.statuses.blocked)} wave ditahan dari simulasi.
      Baris tanpa koordinat valid tetap dikecualikan sampai kode lokasi dipetakan.</p>
      <h3>Verifikasi lokasi RC-01</h3>
      <p>{f(c.quality.rc.rows)} baris di {f(c.quality.rc.waves)} wave. Untuk {f(c.quality.rc.review.length)} wave, hanya kode ini yang belum terpetakan. {f(c.quality.rc.other)} wave juga memiliki kendala lain.</p>
      <p>Konfirmasi jenis area, posisi, akses dan saldo dengan pengelola gudang sebelum menghitung ulang kelayakan. Belum ada lokasi pengganti.</p>
      <a className="text-btn" download="tinjauan-RC-01.csv" href={'data:text/csv;charset=utf-8,'+encodeURIComponent('wave,location,status\n'+c.quality.rc.review.map(id=>id+',RC-01,blocked').join('\n'))}>Unduh daftar verifikasi RC-01</a>
      <details><summary>Periksa {f(c.missingRows)} baris tanpa lokasi valid</summary>
        <div className="quality-grid">{c.quality.unmapped.map(([id,n])=><div key={id}><b>{id}</b><span>{f(n)} baris</span></div>)}</div>
      </details>
      {available&&<button className="text-btn" onClick={()=>open('catalog')}>Periksa pesanan per wave <ArrowRight/></button>}
    </section>}
    {tab==='Model Evaluation'&&<>
      <PickingEvaluation key={String(engineering)} engineering={engineering}/>
      <section className="sheet">
      <h2>Permintaan harian</h2>
      <p className="data-note">Evaluasi historis · {c.calendar.missing} hari tanpa catatan. Konfirmasi kalender operasional sebelum menggunakan prediksi.</p>
      <ModelEvaluation report={data.forecast}/>
      </section>
    </>}
    <div className="takeaway"><Database/><div><h3>Sumber dan cakupan data</h3>
      <p><a href={'https://doi.org/'+c.source} target="_blank" rel="noreferrer">Mendeley Data v1 · Rodrigo Furlan de Assis</a> · CC BY 4.0. Grafik permintaan mencakup wave yang lolos rekonsiliasi, termasuk yang memerlukan tambahan stok.</p></div>
      <button className="text-btn" onClick={()=>open('forecast')}>Kelayakan prediksi harian <ArrowRight/></button>
    </div>
  </>;
}
