import {OrderResults} from './OrderInspector';
import {OperationalFindings} from './OperationalFindings';
import { OperationsBoard } from './OperationsBoard';
import { memo, useMemo, useState, type CSSProperties } from 'react';
import { ArrowRight, Clock3, Crosshair, Hourglass, PackageCheck, Route, Sparkles, Users } from 'lucide-react';
import { format, waveTargets } from '../../app/Workspace';
import { timestamp } from '../../app/Playback';
import type { ReplayState } from '../../engine/playback/replay';
import { pickerName } from '../../engine/scene/facility';
import { strategyNames, type ReplayBundle } from '../../types/replay';
import type { Page } from '../../app/Navigation';
import { timeline, type Insights, type Sample, type Wait } from './metrics';

type Props = {
  review?: React.RefObject<HTMLButtonElement|null>;
  bundle:ReplayBundle; state:ReplayState; time:number; data?:Insights;
  seek:(t:number)=>void; locate:(id:string,t?:number)=>void; rack:(id:string)=>void;
  inspect:()=>void;
  mapLayer:(name:'traffic'|'queue'|'heat')=>void;
  navigate:(page:Page)=>void; assistant:()=>void; sample:(key:Sample)=>void;
};
const f=(n:number)=>format.format(n);

const Steps=memo(function Steps({picks,drops}:{picks:string;drops:string}){
  return <svg viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden>
    <defs><linearGradient id="steps-fill" x2="0%" y2="100%"><stop stopColor="#21dded" stopOpacity=".22"/><stop offset="100%" stopColor="#21dded" stopOpacity=".01"/></linearGradient></defs>
    <path d={picks+'V200Z'} fill="url(#steps-fill)"/>
    <path d={picks} stroke="var(--accent)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" fill="none"/>
    <path d={drops} stroke="var(--violet)" strokeDasharray="5 4" strokeWidth="2.5" vectorEffect="non-scaling-stroke" fill="none"/>
  </svg>;
});
function Queue({waits,time,locate}:{waits:Wait[];time:number;locate:Props['locate']}) {
  const [all,show]=useState(false);
  return <><div className="card-heading"><h2>Antrean terlama</h2><small>{waits.length} kejadian</small></div>
    <div className="rows">
      {waits.slice(0,all?undefined:4).map(w=>
        <button key={w.picker+w.start+w.resource} className="wait-row" onClick={()=>locate(w.picker,w.start)}
          aria-current={time>=w.start&&time<w.start+w.duration}>
          <b>{w.resource}</b><span>{pickerName(w.picker)}</span>
          <div className="meter"><i style={{width:100*w.duration/waits[0].duration+'%'}}/></div>
          <b>{f(w.duration)} dtk</b><span className="go">{timestamp(w.start)}</span>
        </button>)}
    </div>
    {waits.length>4&&<button className="text-btn" onClick={()=>show(!all)}>{all?'Ringkas':'Tampilkan semua'}</button>}
  </>;
}
export function Overview({review,bundle,state,time,data,seek,locate,rack,mapLayer,inspect,navigate,assistant,sample}:Props) {
  const {report,scenario,kpis:k,run_id}=bundle.summary;
  const {waits,units,picks,drops}=useMemo(()=>timeline(bundle),[bundle]);
  const targets=useMemo(()=>waveTargets(bundle).sort((a,b)=>b.quantity-a.quantity),[bundle]);
  const duration=k.makespan_s;
  const trial=data?.trials.find(row=>row.run_id===run_id);
  const baseline=data?.trials[0];
  const reduction=trial&&baseline ? 100*(baseline.duration_s-duration)/baseline.duration_s : null;
  const stats=[
    {icon:PackageCheck,title:'Unit diserahkan',value:f(k.delivered_units),unit:'/ '+f(k.ordered_units),note:k.backlog_units?f(k.backlog_units)+' tertunda':'Seluruh unit di shift ini'},
    {icon:Clock3,title:'Durasi simulasi',value:timestamp(duration),note:reduction&&Math.abs(reduction)>.01?f(Math.abs(reduction))+'% '+(reduction>0?'lebih cepat':'lebih lama')+' dari urutan sumber':f(duration)+' detik'},
    {icon:Route,title:'Jarak tempuh',value:f(k.distance_source_units),note:'Satuan koordinat sumber'},
    report?{icon:Hourglass,title:'Antrean picker',value:f(report.wait_s),unit:'dtk',note:waits.length+' kejadian'}:
      {icon:Users,title:'Produktivitas',value:f(k.throughput_units_per_hour),unit:'unit/jam',note:scenario.picker_count+' picker'},
  ];
  const ratio=time/Math.max(.001,duration)*100;
  const max=Math.max(1,k.ordered_units);
  const ticks=[...new Set([max,Math.round(max*2/3),Math.round(max/3),0])];

  return <>
    {report?.provenance&&<details className="sheet">
      <summary>Jejak simulasi · {report.provenance.engine} · {bundle.events.length} peristiwa</summary>
      <p>{report.dataset} · {report.flow?.source==='pilot'?'Saldo CSV pilot':'Saldo Random Storage'} · {report.provisioned.length?'Dengan tambahan stok':'Tanpa tambahan stok'}</p>
      <p>Waktu dihitung sejak awal simulasi. Urutan peristiwa, serah terima dan jumlah pesanan telah diperiksa.</p>
      <a className="text-btn" download="bukti-simulasi.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify({run:run_id,scenario,kpis:k,provenance:report.provenance},null,2))}>Unduh parameter, KPI dan sidik data</a>
    </details>}
    {report?.flow&&<OrderResults review={review} key={'orders-'+run_id} flow={report.flow} selected={report.waves.map(w=>w.number)} outbound={'outbound_enabled' in scenario&&!!scenario.outbound_enabled}/>}
    <div className="kpis">{stats.map(({icon:Icon,title,value,unit,note})=><article key={title}>
      <span><Icon/>{title}</span><strong>{value} <em>{unit}</em></strong><small>{note}</small>
    </article>)}</div>
    {report&&<OperationalFindings key={'findings-'+run_id} summary={bundle.summary} analyze={assistant}/>}
    {report?.operations&&<OperationsBoard report={report} locate={locate} mapLayer={mapLayer} inspect={inspect}/>}
    <div className="report-grid detailed-grid">
      <section className="sheet">
        <div className="card-heading"><h2>Progres picking</h2><time>{timestamp(time)}</time></div>
        <div className="chart-keys"><span>Diambil <b>{f(state.pickedUnits)}</b></span><span>Diserahkan <b>{f(state.deliveredUnits)}</b></span></div>
        <div className="timeline-plot" onClick={e=>{const r=e.currentTarget.getBoundingClientRect();seek(Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))*duration)}}>
          {ticks.map(n=><div className="guide" key={n} style={{bottom:n/max*100+'%'}}><span>{f(n)}</span></div>)}
          <Steps picks={picks} drops={drops}/>
          <div className="time-cursor" style={{left:ratio+'%'}}>
            <i style={{bottom:100*state.pickedUnits/max+'%'}}/><i style={{bottom:100*state.deliveredUnits/max+'%'}}/>
          </div>
          <div className="plot-times">{[0,.25,.5,.75,1].map(r=><span key={r}>{timestamp(duration*r)}</span>)}</div>
        </div>
        <input className="chart-range" type="range" min={0} max={duration} value={Number(time.toFixed(6))} step="any"
          aria-label="Waktu grafik" aria-valuetext={timestamp(time)} onChange={e=>seek(e.target.valueAsNumber)}
          style={{'--progress':ratio+'%'} as CSSProperties}/>
      </section>

      <section className="sheet">
        {waits.length?<Queue waits={waits} locate={locate} time={time}/>:<>
          <div className="card-heading"><h2>Unit per lokasi</h2><small>{targets.length} lokasi</small></div>
          <div className="rows">{targets.slice(0,5).map(row=><button className="location-row" key={row.id} onClick={()=>rack(row.id)}>
            <b>{row.id}</b><div className="meter"><i style={{width:100*row.quantity/targets[0].quantity+'%'}}/></div>
            <span>{row.quantity} unit</span></button>)}</div></>}
      </section>
      <section className="sheet">
        <div className="card-heading"><h2>Beban per picker</h2><small>Seluruh simulasi</small></div>
        <div className="rows workers">
          {state.pickers.map(p=>{
            const worker=report?.workers[p.id],count=worker?.units??units.get(p.id)??0;
            return <button className="worker-row" key={p.id} onClick={()=>locate(p.id)}>
              <span><b>{pickerName(p.id)}</b><small>{worker?'Utilisasi '+f(worker.utilization*100)+'%':strategyNames[scenario.strategy]}</small></span>
              <div className="meter"><i style={{width:count/max*100+'%'}}/></div><span>{count} unit</span><Crosshair/>
            </button>})}
        </div>
        <button className="text-btn" onClick={()=>navigate('eksperimen')}>Bandingkan strategi <ArrowRight/></button>
      </section>
    </div>
    {!report&&<div className="takeaway"><Sparkles/><div><h3>Studi kasus multi-zona</h3>
      <p>Telusuri antrean, pergerakan tiga picker, dan perbedaan enam strategi untuk 72 unit.</p></div>
      <button className="text-btn" onClick={()=>sample('shift')}>Buka 3 wave <ArrowRight/></button>
    </div>}
  </>;
}
