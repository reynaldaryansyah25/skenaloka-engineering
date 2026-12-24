import {useEffect,useRef} from 'react';
import {Box, Check, ScanLine, X} from 'lucide-react';
import {timestamp} from '../../app/Playback';
import {labels, type JourneyState} from '../../engine/playback/journey';
import {pickerName} from '../../engine/scene/facility';
import type {Flow,Stage,ShiftInput} from '../../types/shift';
import type {Tour} from '../../services/demo/client';

export function Journey({flow,j,scenario,time,choose,seek,close,demo,auto,follow}:{
  scenario?:ShiftInput;flow:Flow;j:JourneyState;time:number;choose:(v:string)=>void;seek:(s:number,stage?:Stage)=>void;
  close:()=>void;demo?:(name:Tour)=>void;auto:boolean;follow:()=>void;
}){
  const {order,picks,stages,pick,active,now}=j;
  const pause=scenario?.packing_stop_s??0, resume=pause+(scenario?.packing_resume_after_s??0);
  const inTrip=now&&!now.order&&now.units?picks.filter(p=>p.trip===now.trip).reduce((sum,p)=>sum+p.units,0):0;
  const steps=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const list=steps.current, item=list?.querySelector<HTMLElement>('[aria-current="true"]');
    if(list&&item)list.scrollTop=item.offsetTop-list.clientHeight*.35;
  },[order.id,now,pick,j.dispatched]);
  const outbound=flow.stages.some(s=>s.stage==='transfer');
  const missing=order.required-order.planned;
  return <section className="glass journey">
    <header><small>{flow.source==='pilot'?'LOT SIMULASI':'PERJALANAN PESANAN'}</small>
      <button title="Tutup panduan" onClick={close}><X size={18}/></button></header>
    <select aria-label="Ikuti pesanan" value={order.id} onChange={e=>choose(e.target.value)}>
      {flow.orders.map(o=><option key={o.id} value={o.id}>#{o.id} · {o.required} unit</option>)}
    </select>
    <div className="journey-status" data-testid="order-status">
      {j.dispatched?<Check/>:active?<ScanLine/>:<Box/>}
      <div><strong>{j.status}</strong>
        {j.dispatched?<p>CT-{order.id} · {order.shipped} unit</p>:now?<p>{now.actor.startsWith('picker-')?pickerName(now.actor):now.actor} · {now.units?now.units+' unit':'Troli kosong'}</p>:
          pick&&!j.dispatched&&time<pick.handoff?<p>{pickerName(pick.picker)} · {pick.trip} · {pick.wave}</p>:null}</div>
    </div>
    {!!inTrip&&inTrip!==now?.units&&<p>{inTrip} unit dari muatan ini untuk pesanan #{order.id}.</p>}
    {!!now?.wait&&<p className="alert">Waktu antre tahap ini · {now.wait.toFixed(1)} s</p>}
    {resume>pause&&<p className="alert">{time>=pause&&time<resume?'Packing terhenti':'Jeda packing'} · {timestamp(pause)} – {timestamp(resume)}</p>}
    <div className="journey-progress">Diambil <b>{j.picked}/{order.required}</b> Diserahkan <b>{j.received}</b></div>
    <progress value={j.picked} max={order.required}/>
    {missing>0&&<p>{missing} unit di wave lain. Pesanan menunggu kelengkapan.</p>}
    {order.delivered<order.planned&&<p className="alert">{order.planned-order.delivered} unit tertahan dalam simulasi ini.</p>}
    {!order.verified&&<p className="alert">Data sumber tidak lengkap. Pengiriman ditahan.</p>}
    <button className="secondary-action" aria-pressed={auto} onClick={follow}>{auto?'Kamera otomatis aktif':'Ikuti otomatis'}</button>
    <div className="steps" ref={steps}>
      <button onClick={()=>seek(0)}><b>{picks[0]?.staging??'CC-08'} · Mulai shift</b><time>00:00</time></button>
      {picks.map((p,i)=><button key={i} aria-current={p===pick&&time<p.handoff&&!now} onClick={()=>seek(p.scan)}>
        <span><b>{p.location} · {p.units} unit</b><small>{p.reference} · US {p.size} · {p.trip}</small></span><time>{timestamp(p.scan)}</time></button>)}
      {stages.map((s,i)=><button key={'s'+i} aria-current={s===now||s===j.last&&!now&&j.dispatched}
        onClick={()=>seek((s.start+s.end)/2,s)}>
        <span><b>{labels[s.stage]}</b><small>{s.stage==='unload'?s.staging:s.stage==='transfer'?s.actor:''} {s.trip} {s.order?'#'+s.order:''} · {s.units} unit</small></span>
        <time>{timestamp(s.start)}</time></button>)}
    </div>
    <p>{outbound?'Waktu, pemindaian dan pengiriman disimulasikan.':'Proses berakhir saat serah terima.'} Ketuk langkah untuk memeriksa proses.</p>
    {flow.orders.length>1&&<p>Hasil akhir · {flow.orders.reduce((n,o)=>n+o.delivered,0)}/{flow.orders.reduce((n,o)=>n+o.planned,0)} unit diserahkan
      {outbound&&<> · {flow.orders.filter(o=>o.shipped>0).length}/{flow.orders.length} dikirim · {flow.waiting} unit menunggu</>}</p>}
    {demo&&<div className="tour-switch">
      <button onClick={()=>demo('order')}>1 pesanan</button>
      <button onClick={()=>demo('deficit')}>Stok awal</button>
      <button onClick={()=>demo('recovery')}>Rak alternatif</button>
    </div>}
  </section>
}
