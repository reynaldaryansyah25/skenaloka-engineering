import {useState} from 'react';
import type {Sensitivity} from '../../types/shift';

const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format;
const metrics={duration:'Durasi',queue:'Total antre',shipped:'Unit dikirim',on_time:'Pesanan tepat waktu'};
export function SensitivityPanel({result}:{result:Sensitivity}){
  const [metric,set]=useState<keyof typeof metrics>('duration');
  const {manual,samples}=result;
  const rows=[manual,...samples];
  const max=Math.max(1,...rows.map(row=>row[metric]));
  const unit=metric==='duration'||metric==='queue'?' dtk':'';
  const same=samples.find(row=>row.seconds===manual.seconds);
  const faster=samples.filter(row=>row.duration<manual.duration-1e-6);
  return <div className="evidence sensitivity">
    <small>EKSPERIMEN TERKONTROL</small><h3>Sensitivitas transfer AGV</h3>
    <p>Berapa lama satu transfer boleh berlangsung? Setiap baris memakai permintaan, stok, pekerja dan kapasitas yang sama.</p>
    <div className="metric-switch">{(Object.keys(metrics) as (keyof typeof metrics)[]).map(m=>
      <button type="button" key={m} aria-pressed={metric===m} onClick={()=>set(m)}>{metrics[m]}</button>)}</div>
    {rows.map(row=><div className="measure" key={row.mode+row.seconds} title={'Antrean terbesar · '+(row.constraint??'tidak ada')}>
      <span>{row.mode==='manual'?'Manual':'AGV'} {f(row.seconds)} s</span>
      <div><i style={{width:row[metric]*100/max+'%'}}/></div><b>{f(row[metric])}{unit}</b>
      <small>{row===manual?'Acuan':(row[metric]>manual[metric]+1e-6?'+':'')+f(Math.abs(row[metric]-manual[metric])<1e-6?0:row[metric]-manual[metric])}</small>
    </div>)}
    <p>{same&&Math.abs(same.duration-manual.duration)<1e-6&&<>Pada {f(manual.seconds)} detik, durasi kedua metode setara. </>}
      {faster.length?'Durasi shift lebih singkat pada waktu transfer AGV '+faster.map(x=>f(x.seconds)).join(', ')+' detik.':'Tidak ada pengaturan AGV yang mempercepat shift ini.'}</p>
    <p>Angka terakhir menunjukkan selisih terhadap manual. Model mengubah waktu perjalanan pergi dan kembali. Biaya, pengisian daya, dan waktu menghindari pejalan kaki belum dihitung.</p>
  </div>;
}
