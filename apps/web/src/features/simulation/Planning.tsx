import {useState} from 'react';
import {api} from '../../services/api/client';
import type {ShiftInput} from '../../types/shift';
import type {Staffing} from '../../types/studies';
import {timestamp} from '../../app/Playback';

const rupiah=new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format;

export function Planning({config,apply}:{config:ShiftInput; apply:(n:number)=>void}){
  const [rate,setRate]=useState('');
  const [limit,setLimit]=useState(4);
  const [goal,setGoal]=useState('fastest');
  const [result,setResult]=useState<Staffing>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function compare(){
    setBusy(true);setError('');setResult(undefined);
    try{ setResult(await api.staffing({scenario:config,max_pickers:limit,hourly_idr:rate?Number(rate):null,objective:goal})) }
    catch(e){setError((e as Error).message)}
    finally{setBusy(false)}
  }
  const best=result?.options.find(row=>row.pickers===result.recommended);
  return <details className="plan-study">
    <summary>Bandingkan tenaga kerja dan biaya</summary>
    <p>Simulasi tanpa menyimpan hasil · hingga 8 wave. Prioritas pada pemenuhan dan batas shift, lalu tujuan pilihan Anda.</p>
    <fieldset disabled={busy} onChange={()=>setResult(undefined)}>
      <label>Tujuan<select value={goal} onChange={e=>setGoal(e.target.value)}>
        <option value="fastest">Waktu selesai terpendek</option><option value="economical">Jam kerja terendah</option></select></label>
      <label>Batas picker uji<select value={limit} onChange={e=>setLimit(Number(e.target.value))}>
        {[2,3,4,5,6,7,8].map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Rupiah per picker per jam · opsional<input type="text" inputMode="numeric" placeholder="Isi untuk menghitung biaya" value={rate}
        onChange={e=>setRate(e.target.value.replace(/\D/g,'').slice(0,8))}/></label>
      <button type="button" className="secondary-action" disabled={!config.waves.length} onClick={()=>void compare()}>{busy?'Menghitung…':'Bandingkan jumlah picker'}</button>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    {result&&best&&<div aria-live="polite">
      <strong>{best.pickers} picker · {timestamp(Math.round(best.duration_s))}</strong>
      {result.options.map(row=><div className="study-row" data-best={row===best} key={row.pickers}>
        <b>{row.pickers} picker · {row.duration_s.toLocaleString('id-ID')} dtk</b>
        <i style={{width:(100*row.duration_s/Math.max(...result.options.map(r=>r.duration_s)))+'%'}}/>
        <small>{row.used} bergerak · {row.late_units} unit tersisa saat batas shift · antre {row.queue_s} dtk</small>
        {row.on_time!=null&&<small>{row.on_time} tepat waktu · {row.shipped} pesanan terkirim</small>}
        <span>{(row.labor_s/3600).toFixed(2)} jam kerja {row.amount_idr!=null?' · '+rupiah(row.amount_idr):''}</span>
        {row.per_order_idr!=null&&<small>{rupiah(row.per_order_idr)} per pesanan dikirim</small>}
      </div>)}
      <p>Termasuk skenario aktif. Biaya picker dihitung sampai troli terakhir tiba, termasuk waktu menganggur. Belum termasuk biaya pengemasan atau lembur.</p>
      {best.pickers!==config.picker_count&&<button type="button" className="secondary-action" onClick={()=>apply(best.pickers)}>Terapkan {best.pickers} picker</button>}
    </div>}
  </details>
}

export function RiskPanel({config,apply}:{config:ShiftInput;apply:(s:ShiftInput)=>void}){
  const [seed,setSeed]=useState('33871');
  const [spread,setSpread]=useState(10);
  const [result,setResult]=useState<import('../../types/studies').Risk>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function evaluate(){
    setBusy(true);setError('');setResult(undefined);
    try{setResult(await api.risk({scenario:config,spread_pct:spread,seed:Number(seed)}))}
    catch(e){setError((e as Error).message)}
    finally{setBusy(false)}
  }
  return <details className="plan-study">
    <summary>Uji risiko keterlambatan</summary>
    <p>12 simulasi tanpa penyimpanan. Kecepatan jalan dan waktu picking{config.outbound_enabled?' serta pengemasan':''} diacak merata per simulasi dalam batas parameter. Hasil menunjukkan kepekaan skenario, belum dikalibrasi di lapangan.</p>
    <fieldset disabled={busy} onChange={()=>setResult(undefined)}>
      <label>Variasi<select value={spread} onChange={e=>setSpread(Number(e.target.value))}>
        {[0,5,10,20,30,40].map(n=><option value={n} key={n}>±{n}%</option>)}</select></label>
      <label>Seed untuk mengulang uji<input inputMode="numeric" value={seed} onChange={e=>setSeed(e.target.value.replace(/\D/g,'').slice(0,9))}/></label>
      <button className="secondary-action" type="button" disabled={!seed||!config.waves.length} onClick={()=>void evaluate()}>{busy?'Menguji…':'Hitung risiko'}</button>
    </fieldset>
    {error&&<p role="alert">{error}</p>}
    {result&&<div role="status">
      <strong>{result.incomplete}/{result.repeats} belum lengkap pada batas shift</strong>
      <div className="risk-strip" aria-hidden>{result.durations_s.map((t,i)=><i key={i} style={{height:(100*t/result.durations_s.at(-1)!)+'%',background:t>config.shift_duration_s?'var(--sun)':'var(--accent)'}}/>)}</div>
      <p>Median {timestamp(Math.round(result.median_s))} · P90 {timestamp(Math.round(result.p90_s))} · {result.overtime} melewati durasi shift.</p>
      <p>Pesanan yang menunggu wave lain atau kekurangan stok bisa tetap tertahan meski waktu mencukupi.</p>
      <button className="secondary-action" type="button" onClick={()=>apply(result.worst)}>Pakai parameter terlama</button>
    </div>}
  </details>
}
