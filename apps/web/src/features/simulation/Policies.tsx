import {useState} from 'react';
import type {Policy,ShiftInput} from '../../types/shift';

const options:Record<Policy,string>={
  storage:'Penyimpanan', release:'Rilis terjadwal dan dinamis', staging:'Satu dan dua staging',
  adaptive:'Staging tetap dan adaptif', schedule:'Jadwal mulai picker', disruption:'Gangguan packing', transfer:'Manual dan AGV'
};
export function Policies({config:c,change,compare}:{
  config:ShiftInput;change:(d:Partial<ShiftInput>)=>void;compare:(p:Policy)=>void
}){
  const [test,setTest]=useState<Policy>('storage');
  const needsShipping=test==='transfer'||test==='disruption';
  const blocked=needsShipping&&!c.outbound_enabled?'Aktifkan pengiriman.':
    (test==='staging'||test==='adaptive'||test==='schedule')&&c.picker_count<2?'Gunakan minimal dua picker.':
    test==='release'&&c.waves.length<2?'Pilih minimal dua wave.':'';
  const notes={
    storage:c.stock_policy==='replenish'?'Bandingkan pencarian rak alternatif sebelum dan setelah tambahan stok simulasi.':c.stock_policy==='alternate'?'Rak asal dengan backlog dibandingkan pencarian SKU yang sama di rak alternatif.':'Posisi awal dibandingkan relokasi isi rak per level menurut volume permintaan.',
    adaptive:'Dua staging tetap dibandingkan pilihan tujuan berdasarkan jarak dan perkiraan beban sesudah picking.',
    staging:'Picker bernomor genap berangkat dan kembali di CC-13 pada skenario kedua.',
    schedule:'Mulai bersamaan dibandingkan selang '+(c.stagger_s||60)+' detik per picker.',
    release:'Rilis sesuai jadwal dibandingkan batas '+(c.active_wave_limit||1)+' wave aktif hingga troli terakhir diserahkan.',
    disruption:'Packing normal dibandingkan penghentian mulai detik '+(c.packing_stop_s??0)+' selama '+(c.packing_resume_after_s||300)+' detik.',
    transfer:'Transfer manual '+(c.transfer_s??24)+' detik dibandingkan AGV '+(c.agv_s??14)+' detik per arah di jalur utama.'
  };
  function field(k:'active_wave_limit'|'stagger_s'|'agv_s'|'packing_stop_s'|'packing_resume_after_s',label:string,max:number){
    return <label>{label}<input type="number" min={k==='agv_s'?1:0} max={max} step={k==='agv_s'?.1:1} required
      value={c[k]??(k==='agv_s'?14:0)} onChange={e=>change({[k]:Number(e.target.value)})}/></label>
  }
  return <details className="policies"><summary>Kebijakan & gangguan</summary>
    <div className="form-grid">
      {field('active_wave_limit','Batas wave aktif',100)}
      {field('stagger_s','Selang mulai picker · s',3600)}
    </div>
    <p>Nilai 0 menonaktifkan batas atau jeda. Sistem menunggu kapasitas tersedia setelah waktu rilis terjadwal.</p>
    <label className="check"><input type="checkbox" checked={!!c.second_staging}
      onChange={e=>change({second_staging:e.target.checked,adaptive_staging:false})}/>Staging kedua di CC-13</label>
    {c.second_staging&&<><label className="check"><input type="checkbox" checked={!!c.adaptive_staging}
      onChange={e=>change({adaptive_staging:e.target.checked})}/>Pilih staging secara adaptif</label>
      {c.adaptive_staging&&<p>Setelah pengambilan terakhir, bandingkan waktu berjalan dan beban bongkar. Trip berikutnya dimulai di titik serah terima terakhir.</p>}</>}
    {c.outbound_enabled&&<>
      <div className="form-grid">
        <label>Transfer<select value={c.transfer_mode??'manual'} onChange={e=>change({transfer_mode:e.target.value as 'manual'|'agv'})}>
          <option value="manual">Manual</option><option value="agv">AGV</option></select></label>
        {field('agv_s','AGV per arah · s',600)}
        {field('packing_stop_s','Packing berhenti pada · s',86400)}
        {field('packing_resume_after_s','Lama berhenti · s',86400)}
      </div>
      <p>Waktu asumsi. Durasi berhenti 0 berarti normal. Pekerjaan yang bertabrakan dengan penghentian ditunda.</p>
    </>}
    <label>Bandingkan kebijakan<select value={test} onChange={e=>setTest(e.target.value as Policy)}>
      {Object.entries(options).map(([id,label])=><option value={id} key={id}>{label}</option>)}
    </select></label>
    <p>{blocked||notes[test]} Kedua hasil disimpan untuk diperiksa kembali.</p>
    <button type="button" className="secondary-action" disabled={!!blocked||!c.waves.length}
      onClick={e=>{if(e.currentTarget.form?.reportValidity())compare(test)}}>Uji dua kebijakan</button>
  </details>
}
