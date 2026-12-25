import { Clock3, PackageOpen } from 'lucide-react';
import { useMemo } from 'react';
import { pages, type Page } from '../../app/Navigation';
import { timestamp } from '../../app/Playback';
import { format } from '../../app/Workspace';
import { pickerName } from '../../engine/scene/facility';
import type { ReplayBundle } from '../../types/replay';
import type { Study } from './Experiments';
import { studies } from './Experiments';
import { timeline, type Insights } from './metrics';

export function Context({bundle,page,time,study,data,topic,locate,compare}:{
  bundle:ReplayBundle;page:Page;time:number;study:Study;topic:string;data?:Insights;
  locate:(id:string,t:number)=>void;compare:()=>void
}){
  const {waits}=useMemo(()=>timeline(bundle),[bundle]);
  const w=waits[0],k=bundle.summary.kpis;
  const incomplete=bundle.summary.report?.flow?.orders.find(o=>o.required>o.planned);
  const ops=bundle.summary.report?.operations;
  const extra:Record<string,[string,string]>={
    transfer:['Transfer','Bandingkan laju pengiriman, jumlah pesanan dikirim, lalu durasi untuk transfer manual dan AGV.'],
    stock:['Pengisian stok','Periksa pemenuhan pesanan #92489 setelah pencarian di rak lain dan penambahan stok.'],
    evidence:['Investigasi','Periksa alokasi SKU dan dampak setiap opsi pada unit yang diserahkan dan dikirim.'],
  };
  const studyName=extra[topic]?.[0]??studies.find(s=>s.id===study)?.label;
  if (data && (page==='data'||page==='eksperimen')) return <div className="context-summary">
    <small>{pages[page].label} · {page==='eksperimen'?studyName:'Katalog'}</small>
    {page==='data'?<p>{format.format(data.catalog.statuses.blocked)} wave tertahan saat validasi.
      Periksa kesesuaian SKU dan lokasi sebelum memilih wave. {data.catalog.statuses.ready} wave memiliki stok cukup saat diuji terpisah.</p>:
    <p>{extra[topic]?.[1]??(study==='inventory'?data.stock.backlog+' unit tertunda pada uji stok bersama.':
      study==='staff'?'Durasi rute 2-opt sama untuk 3 dan 4 picker pada studi kasus.':
      study==='slot'?'Periksa jarak dan durasi secara terpisah. Waktu relokasi belum dihitung.':
      'Gunakan volume pesanan yang sama untuk membandingkan waktu antre dan durasi. Pada studi kasus, rute 2-opt selesai dalam '+format.format(data.trials[2].duration_s)+' detik.')}</p>}
  </div>;

  const waves=bundle.summary.report?.waves;
  const waveLabel=waves?.length ? (waves.length===1?'Wave '+waves[0].number:waves.length+' wave') : 'Wave '+bundle.summary.wave_number;
  const totalWait=ops?.constraint ? ops.capacity[ops.constraint]?.wait_s : undefined;
  const distinctWait=totalWait!==undefined && (!w || w.resource!==ops?.constraint || format.format(w.duration)!==format.format(totalWait));
  return <div className="context-summary">
    <div className="analysis-caption">
      <h3>Hasil akhir</h3>
      <span>{waveLabel} · {bundle.summary.scenario.picker_count} picker</span>
    </div>
    <dl className="analysis-metrics">
      <div><dt>Unit diserahkan</dt><dd>{format.format(k.delivered_units)} <span>/ {format.format(k.ordered_units)}</span></dd></div>
      <div><dt>Durasi simulasi</dt><dd>{format.format(k.makespan_s)} <span>dtk</span></dd></div>
    </dl>
    {k.backlog_units>0&&<p>{format.format(k.backlog_units)} unit tertunda dalam simulasi.</p>}
    {incomplete&&<div className="analysis-finding order">
      <PackageOpen aria-hidden="true"/>
      <div><strong>Pesanan #{incomplete.id}</strong>
        <p>Masih menunggu {format.format(incomplete.required-incomplete.planned)} unit dari wave di luar shift.</p>
      </div>
    </div>}
    {distinctWait&&<p>Total antrean terbesar di {ops?.constraint} · {format.format(totalWait)} detik.</p>}
    {w?<div className="analysis-finding">
      <Clock3 aria-hidden="true"/>
      <div><strong>Antrean terlama</strong>
        <p>{pickerName(w.picker)} · {w.resource} · {format.format(w.duration)} detik</p>
        <button className="text-btn" onClick={()=>locate(w.picker,w.start)}>Tinjau {timestamp(w.start)}</button>
      </div>
    </div>:<button className="text-btn" onClick={compare}>Tinjau studi kasus rute</button>}
    {page==='gudang'&&<small>Posisi pemutaran · {timestamp(time)}</small>}
  </div>;
}
