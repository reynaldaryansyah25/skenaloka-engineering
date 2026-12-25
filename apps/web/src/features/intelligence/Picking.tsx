import {timestamp} from '../../app/Playback';
import {useEffect, useState} from 'react';
import {demo} from '../../services/demo/client';
import {api} from '../../services/api/client';
import type {Evaluation,Verification} from '../../types/intelligence';

const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2}).format;
const modelNames:Record<string,string>={ridge:'Ridge',lightgbm:'LightGBM',stops:'Jumlah lokasi',
  distance_stops:'Jarak + lokasi',median:'Median latih'};

function EvaluationPanel({model:m}:{model:Evaluation}){
  const scores=Object.entries(m.scores).sort(([,a],[,b])=>a.validation_mae_s-b.validation_mae_s);
  const max=Math.max(...scores.map(([,s])=>s.test_mae_s));
  const selected=m.scores[m.selected];
  return <section className="sheet ai-eval">
    <div className="eyebrow">Durasi picking · hingga staging</div>
    <h2>Galat durasi pada {f(m.counts.test)} wave uji</h2>
    <p>Targetnya adalah waktu simulasi satu picker untuk 24 unit, tanpa pengiriman. Rata-rata selisih absolut (MAE) dalam detik. Lebih kecil lebih baik.</p>
    <div className="ai-bars">
      {scores.map(([key,s])=><div key={key} data-selected={key===m.selected}>
        <span>{modelNames[key]}</span>
        <div><i style={{width:s.test_mae_s/max*100+'%'}}/></div>
        <b>{f(s.test_mae_s)}</b>
      </div>)}
    </div>
    <p>{modelNames[m.selected]} dipilih sebelum pengujian karena galat validasinya terendah. Pada data uji, 90% selisih absolut berada di bawah sekitar {f(selected.test_p90_s)} detik.</p>
    <details>
      <summary>Metode & seluruh metrik</summary>
      {m.interval&&<section><h3>Ketidakpastian menurut jumlah lokasi</h3>
      <p>Rentang empiris ditargetkan mencakup 90% simulasi. Dari set uji yang sama, {m.interval.calibration} wave untuk kalibrasi dan {m.interval.tested} wave sejak {m.interval.cutoff} untuk pemeriksaan lanjutan.</p>
      {Object.entries(m.interval.segments).map(([label,v])=><p key={label}>{label} lokasi · ±{f(v.radius_s)} dtk · MAE {f(v.mae_s)} dtk · {v.covered}/{v.count} tercakup ({f(100*v.covered/v.count)}%){v.covered/v.count<.9?' · di bawah target':''}</p>)}
      <p>Dua kandidat dengan estimasi terlama mencakup perjalanan terlama dalam {m.interval.hits} dari {m.interval.groups} kelompok berisi delapan wave. Rata-rata selisih terhadap pemeriksaan lengkap {f(m.interval.regret_s)} dtk.</p>
      </section>}
      <p>Data dibagi menurut tanggal pesanan tanpa pesanan bersama antarpartisi. Setiap wave disimulasikan terpisah. WAPE membagi total galat absolut dengan total durasi simulasi.</p>
      {Object.entries({train:'Latih',validation:'Validasi',test:'Uji'}).map(([key,label])=>
        <p key={key}>{label} · {f(m.counts[key])} wave · {m.dates[key].join(' – ')}</p>)}
      <p>Dikecualikan · {f(m.excluded.blocked)} tertahan · {f(m.excluded.outside_scope)} di luar cakupan · {f(m.excluded.shared_order??0)} pesanan berulang antarpartisi.</p>
      <div className="evidence-table"><table><thead><tr><th>Model</th><th>MAE validasi</th><th>MAE uji</th><th>P90 uji</th><th>WAPE uji</th></tr></thead>
        <tbody>{scores.map(([key,s])=><tr key={key}><td>{modelNames[key]}</td>
          <td>{f(s.validation_mae_s)}</td><td>{f(s.test_mae_s)}</td><td>{f(s.test_p90_s)}</td>
          <td>{f(100*s.test_wape)}%</td></tr>)}</tbody></table></div>
      <p>{m.version} · Dataset {m.dataset_sha256.slice(0,12)}</p>
    </details>
  </section>;
}

export function PickingEvaluation({engineering}:{engineering:boolean}){
  const [model,setModel]=useState<Evaluation>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let current=true;
    const source=engineering?api.pickingModel():demo.intelligence().then(p=>p.evaluation);
    source.then(m=>{if(current)setModel(m)}).catch(()=>{if(current)setFailed(true)});
    return ()=>{current=false};
  },[engineering]);
  if(failed)return <p role="alert">Evaluasi durasi picking tidak dapat dimuat. Muat ulang untuk mencoba lagi.</p>;
  if(!model)return <p role="status">Memuat evaluasi durasi picking…</p>;
  return <div className="intelligence"><EvaluationPanel model={model}/></div>;
}

export function DurationStudy({open,configure}:{open:()=>void;configure?:()=>void}){
  const [result,setResult]=useState<Verification>();
  const [error,setError]=useState(false);
  useEffect(()=>{
    let current=true;
    demo.intelligence().then(p=>{if(current)setResult(p.verification)}).catch(()=>{if(current)setError(true)});
    return ()=>{current=false};
  },[]);
  if(error)return <p role="alert">Rekaman durasi tidak dapat dimuat. Muat ulang untuk mencoba lagi.</p>;
  if(!result)return <p role="status">Memuat durasi picking…</p>;
  const p=result.prediction;
  return <div className="intelligence">
    <section className="sheet duration-study">
      <div className="duration-hero"><div className="eyebrow">Rekaman · Wave {p.number}</div>
      <h2>Berapa lama picking 24 unit?</h2>
      <p>Satu picker mengunjungi {p.inputs.locations} lokasi di {p.inputs.blocks} blok sesuai urutan sumber lalu kembali ke staging.</p></div>
      <div className="ai-readings">
        <div><small>Estimasi awal</small><strong>{timestamp(Math.round(p.estimated_s))}</strong><span>{f(p.estimated_s)} detik</span>{p.range_s&&<small>Rentang simulasi {p.range_s.map(f).join('–')} dtk</small>}</div>
        <div><small>Hasil simulasi</small><strong>{timestamp(Math.round(result.duration_s))}</strong><span>{f(result.duration_s)} detik</span></div>
        <div><small>Selisih absolut</small><strong>{f(result.absolute_error_s)} <em>dtk</em></strong></div>
      </div>
      <p className="ai-note">Simulasi mengasumsikan tambahan {p.added_units} unit di rak asal sebelum shift. Estimasi berlaku sampai staging dan belum dikalibrasi dengan waktu kerja lapangan.</p>
      <div className="ai-actions">
        <button className="page-button emphasis" onClick={open}>Buka replay 3D</button>
        {configure&&<button className="page-button" onClick={configure}>Atur skenario di Engineering</button>}
      </div>
    </section>
  </div>;
}
