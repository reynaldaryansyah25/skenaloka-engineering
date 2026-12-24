import { ArrowUpRight, ChevronDown, FlaskConical, Play, Settings2 } from 'lucide-react';
import { type ComponentProps } from 'react';
import type { Page } from '../../app/Navigation';
import type { DemoRun } from '../../services/demo/client';
import { Gallery } from './Gallery';
import { Overview } from './Overview';
import { DataPage } from './DataPage';
import { Experiments, type Study } from './Experiments';
import { trialLabel } from './metrics';
import { strategyNames } from '../../types/replay';

type Props=ComponentProps<typeof Overview>&{
  page:Page;study:Study;setStudy:(study:Study)=>void;
  demo:DemoRun;engineering:boolean;live:boolean;available:boolean;studio:boolean;error:string;
  select:(key:DemoRun,where:Page,queue?:boolean,tour?:boolean)=>void;
  start:(id?:Study|'catalog')=>void;single:()=>void; forecast:()=>void; close:()=>void;
};
export function WorkspacePages(props:Props){
  const {page,data,study,setStudy,available,engineering,studio,start,single,close,select,navigate,bundle,live}=props;
  const {summary}=bundle;
  const info=page==='ringkasan', lab=page==='eksperimen';
  const title=info?'Kinerja picking':lab?studio?'Simulasi shift':'Studi kasus':'Data & wave';
  return <div className="page-body">
    <div className="page-title">
      <div><div className="eyebrow">{info?'Hasil simulasi':lab?'Eksperimen':'Dataset historis'}</div>
        <h1>{title}</h1>
        {info&&<p>{summary.report?summary.wave_number:'Wave '+summary.wave_number} · {summary.scenario.picker_count} picker · {strategyNames[summary.scenario.strategy]}{summary.report?.provisioned.length?' · Stok asumsi':''}</p>}
      </div>
      <div className="page-actions">
        {info&&!live&&<label className="sample-select"><select aria-label="Pilih replay" value={props.demo} onChange={e=>select(e.target.value as DemoRun,'ringkasan')}>
          <option value="order">Pesanan #92053</option><option value="deficit">Stok · Lokasi awal</option><option value="recovery">Stok · Rak alternatif</option>
          <option value="consolidation">Konsolidasi · dua wave</option><option value="manual">Transfer manual</option>
          <option value="incident">Gangguan packing</option><option value="automated">Transfer AGV</option>
          <option value="suggestion">Investigasi asisten</option>
          <option value="baseline">33871 · Urutan sumber</option><option value="alternative">33871 · Alternatif</option>
          {data?.trials.map(row=><option key={row.key} value={row.key}>3 wave · {trialLabel(row)}</option>)}
        </select><ChevronDown/></label>}
        {info&&engineering&&<button className="page-button" onClick={single}><Settings2/> Skenario wave</button>}
        {info&&<button className="page-button emphasis" onClick={()=>navigate('gudang')}>Buka gudang <ArrowUpRight/></button>}
        {lab&&!studio&&<button className="page-button" onClick={()=>document.getElementById('gallery')?.scrollIntoView({block:'start'})}>Galeri demo 3D</button>}
        {lab&&available&&<>
          <button className="page-button" onClick={single}>Simulasi satu wave</button>
          {studio?<button className="page-button emphasis" onClick={close}><FlaskConical/> Studi kasus</button>:
            <button className="page-button emphasis" onClick={()=>start()}><Play/> Simulasi shift</button>}
        </>}
        {!info&&!lab&&available&&<button className="page-button emphasis" onClick={()=>start('catalog')}>Katalog Engineering <ArrowUpRight/></button>}
      </div>
    </div>
    {info?<Overview {...props}/>:studio?null:!data?<p role="status">{props.error||'Memuat data…'}</p>:
      lab?<Experiments data={data} study={study} change={setStudy} available={available}
        open={(key,queue)=>select(key,'gudang',queue)} start={()=>start(study)} runId={summary.run_id}/>:
      <DataPage data={data} available={available} open={target=>{
        if(target==='forecast')props.forecast();
        else if(target==='catalog'&&available)start('catalog');
        else if(target==='catalog')select('shift','ringkasan');
        else {setStudy('inventory');navigate('eksperimen')}
      }}/>}
    {lab&&!studio&&data&&<Gallery data={data} open={(id,queue,tour)=>select(id,'gudang',queue,tour)}/>}
  </div>;
}
