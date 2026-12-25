import {useState} from 'react';
import type {Forecast} from '../../types/replay';
const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format;
const label=(name:string)=>name==='mean_7'?'Rata-rata 7 observasi':name==='ridge'?'Ridge':'LightGBM';

export function ModelEvaluation({report:r}:{report:Forecast}){
  const [choice,set]=useState<string>();
  if(!r.history?.length||!r.selected_model)return null;
  const model=choice??r.selected_model;
  const max=Math.max(1,...r.history.flatMap(p=>[p.actual,...Object.values(p.estimates)]));
  const points=(actual:boolean)=>r.history.map((p,i)=>[8+704*i/Math.max(1,r.history.length-1),170-160*(actual?p.actual:p.estimates[model])/max].join(',')).join(' ');
  return <div className="evidence model-report">
    <small>EVALUASI HISTORIS · UNIT PESANAN</small><h3>Permintaan aktual dan estimasi</h3>
    <p>{r.observed_days} observasi · {r.validation_days} untuk pemilihan model · {r.test_days} terakhir untuk pengujian.</p>
    <div className="metric-switch">{r.scores.map(s=><button type="button" key={s.name} aria-pressed={s.name===model} onClick={()=>set(s.name)}>{label(s.name)}</button>)}</div>
    <div className="chart-label"><span>● Aktual</span><span>● {label(model)}</span><span>Skala 0 – {f(Math.ceil(max))}</span></div>
    <svg viewBox="0 0 720 180" role="img" aria-label={'Aktual dan estimasi '+label(model)}>
      {[10,50,90,130,170].map(y=><path key={y} d={'M8 '+y+'H712'} stroke="#2b4557"/>)}
      {[true,false].map(actual=><polyline key={String(actual)} points={points(actual)} stroke={actual?'#39e2e8':'#c4a3ff'} strokeWidth="3" fill="none" strokeLinejoin="round"/>)}
    </svg>
    <div className="chart-label"><span>{r.first_test_date}</span><span>{r.last_observation}</span></div>
    <div className="evidence-table"><table><thead><tr><th>Model</th><th>MAE validasi</th><th>MAE uji</th><th>WAPE uji</th></tr></thead>
      <tbody>{r.scores.map(s=><tr key={s.name}><td>{label(s.name)}{r.selected_model===s.name?' ✓':''}</td>
        <td>{f(r.validation_scores.find(v=>v.name===s.name)!.mae)}</td><td>{f(s.mae)}</td><td>{s.wape==null?'—':f(s.wape*100)+'%'}</td></tr>)}</tbody>
    </table></div>
    <p>{label(r.selected_model)} dipilih berdasarkan MAE validasi. MAE mengukur rata-rata selisih absolut dalam unit. WAPE membagi total selisih absolut dengan total permintaan aktual.</p>
    {r.blockers.map(reason=><p className="caution" key={reason}>{reason}</p>)}
    <details><summary>Metode dan rincian per tanggal</summary>
      <p>Uji satu observasi ke depan menggunakan data sebelumnya, tujuh observasi terakhir dan hari dalam minggu. Sumbu waktu melewati tanggal kosong. Data ini belum membuktikan kebutuhan picker per jam.</p>
      {!r.scores.some(s=>s.name==='lightgbm')&&<p>LightGBM tersedia sebagai pembanding tambahan di Engineering bila diaktifkan.</p>}
      <div className="evidence-table"><table><thead><tr><th>Tanggal</th><th>Aktual</th><th>Estimasi</th><th>Galat absolut</th></tr></thead>
        <tbody>{r.history.map(p=><tr key={p.day}><td>{p.day}</td><td>{p.actual}</td><td>{f(p.estimates[model])}</td><td>{f(Math.abs(p.actual-p.estimates[model]))}</td></tr>)}</tbody>
      </table></div></details>
  </div>
}
