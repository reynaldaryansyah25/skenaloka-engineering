import {useState} from 'react';
import {api} from '../../services/api/client';
import type {ShiftInput} from '../../types/shift';
import type {FieldReport} from '../../types/studies';

const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2}).format;
export function FieldCheck({config}:{config:ShiftInput}){
  const [csv,setCsv]=useState('');
  const [limit,setLimit]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [report,setReport]=useState<FieldReport>();
  async function compare(){
    setBusy(true);setError('');setReport(undefined);
    try{setReport(await api.field({scenario:config,content:csv,tolerance_s:limit?Number(limit):null}))}
    catch(e){setError((e as Error).message)}
    finally{setBusy(false)}
  }
  return <details className="plan-study">
    <summary>Validasi WMS · hingga staging</summary>
    <p>Gunakan berkas pilot satu blok dari langkah sebelumnya. Kemudian pilih log peristiwa anonim untuk pengulangan pekerjaan yang sama. Data diperiksa di backend lokal tanpa disimpan.</p>
    <a className="text-btn" download href={import.meta.env.BASE_URL+'demo/wms-synthetic.csv'}>Contoh peristiwa sintetis · pasangan CSV pilot</a>
    <fieldset disabled={busy}>
      <label>Peristiwa WMS<input type="file" accept=".csv" onChange={async e=>{
        const file=e.target.files?.[0];setReport(undefined);setCsv('');setError('');
        if(!file)return;
        if(file.size>100000){setError('Batas ukuran CSV 100 KB.');return}
        try{setCsv(await file.text())}catch{setError('Berkas tidak dapat dibaca.')}
      }}/></label>
      <label>Batas galat yang disepakati · detik, opsional<input value={limit} inputMode="decimal" onChange={e=>{setLimit(e.target.value.replace(',','.'));setReport(undefined)}}/></label>
      <button type="button" className="secondary-action" disabled={!csv||!config.pilot.length||!!config.outbound_enabled} onClick={()=>void compare()}>Cocokkan peristiwa</button>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    {report&&<div role="status">
      <strong>Simulasi {f(report.duration_s)} dtk · {report.rows.length} batch</strong>
      <p>MAE validasi {f(report.validation_mae_s)} dtk · setelah koreksi median {f(report.bias_s)} dtk menjadi {f(report.adjusted_mae_s)} dtk.</p>
      <p>{report.within_tolerance===null?'Belum ada batas penerimaan.':report.within_tolerance?'Galat terkoreksi dalam batas.':'Galat terkoreksi di atas batas.'} Koreksi hanya untuk evaluasi. {report.reordered?'Waktu diurutkan ulang.':''}</p>
      {report.rows.slice(0,8).map(row=><div className="status-line" key={row.batch}><span>{row.batch} · {row.phase==='validation'?'Validasi':'Kalibrasi'}</span><b>{f(row.observed_s)} dtk</b></div>)}
      <a download="validasi-wms.json" className="text-btn" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(report,null,2))}>Unduh hasil per batch</a>
    </div>}
  </details>
}
