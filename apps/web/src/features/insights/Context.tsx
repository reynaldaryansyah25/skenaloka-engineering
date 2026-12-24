import { useMemo } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { pages, type Page } from '../../app/Navigation';
import { timestamp } from '../../app/Playback';
import { format } from '../../app/Workspace';
import { pickerName } from '../../engine/scene/facility';
import type { ReplayBundle } from '../../types/replay';
import type { Study } from './Experiments';
import { studies } from './Experiments';
import { timeline, type Insights } from './metrics';

export function Context({bundle,page,time,study,data,locate,compare}:{
  bundle:ReplayBundle;page:Page;time:number;study:Study;data?:Insights;
  locate:(id:string,t:number)=>void;compare:()=>void
}){
  const {waits}=useMemo(()=>timeline(bundle),[bundle]);
  const w=waits[0],k=bundle.summary.kpis;
  const ops=bundle.summary.report?.operations;
  const studyName=studies.find(s=>s.id===study)?.label;
  return <div className="context-summary">
    <small>{pages[page].label} · {page==='eksperimen'?studyName:page==='data'?'Katalog':timestamp(time)}</small>
    {page==='data'&&data?<p>{format.format(data.catalog.statuses.blocked)} wave tertahan saat validasi.
      Periksa kesesuaian SKU dan lokasi sebelum memilih wave. {data.catalog.statuses.ready} wave memiliki stok cukup saat diuji terpisah.</p>:
    page==='eksperimen'&&data?<p>{study==='inventory'?data.stock.backlog+' unit tertunda pada uji stok bersama.':
      study==='staff'?'Durasi rute 2-opt sama untuk 3 dan 4 picker pada studi kasus.':
      study==='slot'?'Periksa jarak dan durasi secara terpisah. Waktu relokasi belum dihitung.':
      'Gunakan volume pesanan yang sama untuk membandingkan waktu antre dan durasi. Pada studi kasus, rute 2-opt selesai dalam '+format.format(data.trials[2].duration_s)+' detik.'}</p>:
      <><p>{k.delivered_units} dari {k.ordered_units} unit diserahkan dalam {format.format(k.makespan_s)} detik simulasi.
        {k.backlog_units>0?' '+k.backlog_units+' unit tertunda.':''}</p>
        {ops?.constraint&&<p>Antrean kumulatif terbesar di {ops.constraint} · {format.format(ops.capacity[ops.constraint].wait_s)} detik.</p>}
        {w?<><p>{pickerName(w.picker)} mencatat antrean terlama di {w.resource} selama {format.format(w.duration)} detik.</p>
          <button className="text-btn" onClick={()=>locate(w.picker,w.start)}>Tinjau {timestamp(w.start)} <ArrowUpRight/></button></>:
          <button className="text-btn" onClick={compare}>Tinjau studi kasus rute <ArrowUpRight/></button>}</>}
  </div>;
}
