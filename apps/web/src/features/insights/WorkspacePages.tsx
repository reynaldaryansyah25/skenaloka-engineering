import { ChevronDown, FlaskConical, Play, Settings2 } from 'lucide-react';
import { useRef, type ComponentProps, type ReactNode } from 'react';
import { OperationsView } from './OperationsView';
import {pages, type Page} from '../../app/Navigation';
import type { DemoRun } from '../../services/demo/client';
import {Investigation, SupplyStudy} from './Investigation';
import {SensitivityPanel} from './SensitivityPanel';
import type {Chapter} from '../../engine/playback/chapters';
import {Zones} from '../../app/Zones';
import { Gallery } from './Gallery';
import {DurationStudy} from '../intelligence/Picking';
import {OrderExperiments} from '../intelligence/OrderInvestigation';
import type {ReplayBundle} from '../../types/replay';
import { Overview } from './Overview';
import { DataPage } from './DataPage';
import { Experiments, type Study } from './Experiments';
import { trialLabel } from './metrics';
import { strategyNames } from '../../types/replay';

type Props=ComponentProps<typeof Overview>&{
  model:ReactNode;camera:string;changePreview:(mode:'top'|'overview')=>void;tour:(key?:Chapter)=>void;zone:(key:Chapter)=>void;topic:string;changeTopic:(value:string)=>void;page:Page;study:Study;setStudy:(study:Study)=>void;
  demo:DemoRun;engineering:boolean;live:boolean;available:boolean;studio:boolean;singleStudio:boolean;error:string;
  select:(key:DemoRun,where:Page,queue?:boolean,tour?:boolean,options?:{order?:string})=>void;
  start:(id?:Study|'catalog'|'durasi')=>void;single:()=>void; forecast:()=>void; close:()=>void;
  replay:(run:ReplayBundle,order?:string)=>void;currentOrder:string;
};
export function WorkspacePages(props:Props){
  const {topic,changeTopic}=props;
  const review=useRef<HTMLButtonElement>(null);
  const {page,data,study,setStudy,available,engineering,studio,start,single,close,select,navigate,bundle,live}=props;
  const {summary}=bundle;
  const info=page==='ringkasan', lab=page==='eksperimen'||studio;
  const staticLab=page==='simulasi'&&!studio;
  const gallery=page==='galeri';
  const shiftTitle='Shift Simulation';
  const waveTitle='Single-Wave Simulation';
  const studyTitle='Case Studies';
  const title=staticLab?'Simulation Demo'
    :studio?(props.singleStudio?waveTitle:shiftTitle)
    :gallery?'Warehouse Operations'
    :info?'Picking Performance'
    :lab?studyTitle:pages.data.label;
  const section=staticLab||studio?pages.simulasi.label
    :gallery?'Zone Tour'
    :info?'Simulation Details'
    :lab?pages.eksperimen.label:'Historical Data';
  return <>
    {info&&<OperationsView {...props} investigate={()=>review.current?.click()} selector={live?null:<label className="sample-select"><select aria-label="Pilih replay" value={props.demo} onChange={e=>select(e.target.value as DemoRun,'ringkasan')}>
          <option value="order">Pesanan #92053</option><option value="deficit">Stok · Lokasi awal</option><option value="recovery">Stok · Rak alternatif</option>
          <option value="consolidation">Konsolidasi · dua wave</option><option value="manual">Transfer manual</option>
          <option value="incident">Gangguan packing</option><option value="automated">Transfer AGV</option>
          <option value="shortfall">#92489 · Stok awal</option><option value="redistribute">#92489 · Alternatif</option>
          <option value="replenish">#92489 · Pengisian stok</option>
          <option value="suggestion">Stock shortage analysis</option>
          <option value="picking-ml">Durasi picking · 42857</option>
          <option value="wave-lengkap">#89518 · Wave lengkap</option>
          <option value="pesanan-lengkap">#89518 · Stok tambahan</option>
          <option value="baseline">33871 · Urutan sumber</option><option value="alternative">33871 · Alternatif</option>
          {data?.trials.map(row=><option key={row.key} value={row.key}>3 wave · {trialLabel(row)}</option>)}
        </select><ChevronDown/></label>}/>}
    <div className="page-body" id={info?'run-details':undefined}>
    <div className="page-title">
      <div><div className="eyebrow" lang="en">{section}</div>
        {info?<h2 lang="en">{title}</h2>:<h1 lang="en">{title}</h1>}
        {info&&<p>{summary.report&&summary.report.waves.length>1?summary.report.waves.length+' wave':'Wave '+summary.wave_number} · {summary.scenario.picker_count} picker · {strategyNames[summary.scenario.strategy]}{summary.report?.provisioned.length?' · Stok asumsi':''}</p>}
      </div>
      <div className="page-actions" lang="en">
        {info&&<button className="page-button" onClick={()=>document.querySelector('.page-scroll')?.scrollTo(0,0)}>Back to Map</button>}
        {info&&engineering&&<button className="page-button" onClick={single}><Settings2/> Wave Scenario</button>}
        {info&&<button className="page-button emphasis" onClick={()=>navigate('gudang')}>Open Warehouse</button>}
        {lab&&available&&<>
          {!props.singleStudio&&<button className="page-button" onClick={single}>{waveTitle}</button>}
          {props.singleStudio&&<button className="page-button" onClick={()=>start()}>{shiftTitle}</button>}
          {studio?<button className="page-button" onClick={close}><FlaskConical/> {studyTitle}</button>:
            <button className="page-button emphasis" onClick={()=>start()}><Play/> {shiftTitle}</button>}
        </>}
        {page==='data'&&available&&<button className="page-button emphasis" onClick={()=>start('catalog')}>Engineering Catalog</button>}
      </div>
    </div>
    {staticLab?<section className="sheet sample-lab"><h2 lang="en">Recorded Simulations</h2><p>Mode publik memutar hasil perhitungan Python. Untuk mengubah parameter, gunakan aplikasi Engineering lokal.</p><div className="demo-scenes"><button className="zone-card" onClick={()=>select('order','gudang',false,true)}><span className="zone-photo z3"/><span className="zone-label">Pengiriman · 4 unit</span></button><button className="zone-card" onClick={()=>select('picking-ml','ringkasan')}><span className="zone-photo z1"/><span className="zone-label">Durasi · 24 unit</span></button><button className="zone-card" onClick={()=>select('shift','ringkasan')}><span className="zone-photo z0"/><span className="zone-label">Tiga wave · 72 unit</span></button></div></section>:info?<Overview {...props} review={review}/>:studio?null:!data?<p role="status">{props.error||'Memuat data…'}</p>:
      gallery?null:lab?<>
        <label className="study-picker" lang="en">Scenario type
          <select value={topic} onChange={event=>changeTopic(event.target.value)}>
            <option value="picking">Picking strategy</option>
            <option value="durasi">Picking time estimate</option>
            <option value="pesanan">Order fulfillment</option>
            <option value="transfer">Manual vs. AGV transfer</option>
            <option value="stock">Stock replenishment</option>
            <option value="evidence">Analisis kekurangan stok</option>
          </select>
        </label>
        {topic==='picking'&&<Experiments key={study} data={data} study={study} change={setStudy} available={available}
        open={(key,queue)=>select(key,'gudang',queue)} start={()=>start(study)} runId={summary.run_id}/>}
        {topic==='durasi'&&<DurationStudy open={()=>select('picking-ml','gudang')}
          configure={available?()=>start('durasi'):undefined}/>}
        {topic==='pesanan'&&<OrderExperiments key={summary.run_id+String(engineering)} live={live?bundle:null}
          engineering={engineering} currentOrder={props.currentOrder} replay={props.replay}
          showDemo={(key,order)=>select(key,'gudang',false,true,{order})}/>}
      </>:
      <DataPage engineering={engineering} data={data} available={available} open={target=>{
        if(target==='forecast')props.forecast();
        else if(target==='catalog'&&available)start('catalog');
        else if(target==='catalog')select('shift','ringkasan');
        else {changeTopic('picking');setStudy('inventory');navigate('eksperimen')}
      }}/>}
    {lab&&!studio&&data&&topic==='transfer'&&<>
      <section className="sheet"><SensitivityPanel result={data.sensitivity}/>
        <div className="case-actions"><button onClick={()=>select('manual','gudang',false,true)}>Transfer manual</button>
        <button onClick={()=>select('automated','gudang',false,true)}>AGV 14 detik</button></div>
      </section>
    </>}
    {lab&&!studio&&data&&topic==='stock'&&<section className="sheet"><SupplyStudy data={data} open={id=>select(id,'gudang',false,true)}/></section>}
    {lab&&!studio&&data&&topic==='evidence'&&<section className="sheet"><Investigation data={data} open={id=>select(id,'gudang',false,true)}/></section>}
    {gallery&&<><div className="zone-grid"><Zones open={props.zone}/></div>
      <div className="tour-sequence" aria-label="Demo portofolio">
        <button onClick={()=>select('order','gudang',false,true)}><small>01 · Ikuti</small>Perjalanan empat unit</button>
        <button onClick={()=>select('automated','ringkasan')}><small>02 · Selidiki</small>Mengapa hanya 5 dari 6 terkirim?</button>
        <a href="#eksperimen/pesanan"><small>03 · Bandingkan</small>Wave tambahan atau stok?</a>
      </div><h2>Studi kasus</h2></>}
    {gallery&&data&&<Gallery data={data} open={(id,queue,tour)=>select(id,'gudang',queue,tour)}/>}
  </div></>;
}
