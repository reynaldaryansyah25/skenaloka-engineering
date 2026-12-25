import {OrderInspector} from '../insights/OrderInspector';
import {useEffect,useRef,useState} from 'react';
import {Box, Check, ScanLine, X, ListOrdered} from 'lucide-react';
import {timestamp} from '../../app/Playback';
import {labels, type CameraLock, type Activity, type JourneyState} from '../../engine/playback/journey';
import {pickerName} from '../../engine/scene/facility';
import type {Flow,ShiftInput} from '../../types/shift';

export function Journey({flow,j,scenario,time,choose,seek,close,results,ended,auto,lock}:{
  lock?:CameraLock;results:()=>void;ended:boolean;
  scenario?:ShiftInput;flow:Flow;j:JourneyState;time:number;choose:(v:string)=>void;seek:(s:number,stage?:Activity)=>void;
  close:()=>void;auto:boolean;
}){
  const {order,picks,stages,pick,active,now}=j;
  const pause=scenario?.packing_stop_s??0, resume=pause+(scenario?.packing_resume_after_s??0);
  const inTrip=now&&!now.order&&now.units?picks.filter(p=>p.trip===now.trip).reduce((sum,p)=>sum+p.units,0):0;
  const [expanded,expand]=useState(false);
  const steps=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const list=steps.current, item=list?.querySelector<HTMLElement>('[aria-current="true"]');
    if(list&&item)list.scrollTop=item.offsetTop-list.clientHeight*.35;
  },[expanded,order.id,now,pick,j.dispatched]);
  const outbound=flow.stages.some(s=>s.stage==='transfer');
  const missing=order.required-order.planned;
  const upcoming=stages.reduce<typeof stages[number]|undefined>((first,item)=>
    item.start>time&&(!first||item.start<first.start)?item:first,undefined);
  const next=j.next&&(!upcoming||j.next.start<upcoming.start)?'Ambil '+j.next.units+' unit di '+j.next.location:
    upcoming?labels[upcoming.stage]+' · '+timestamp(upcoming.start):undefined;
  return <section aria-label="Perjalanan pesanan" className={'glass journey'+(expanded?' show-steps':'')}>
    <header><small>{flow.source==='pilot'?'LOT SIMULASI':'PERJALANAN PESANAN'}</small>
      <button title="Tutup panduan" onClick={close}><X size={18}/></button></header>
    <select aria-label="Ikuti pesanan" value={order.id} onChange={e=>choose(e.target.value)}>
      {flow.orders.map(o=><option key={o.id} value={o.id}>#{o.id} · {o.required} unit</option>)}
    </select>
    <div className="journey-status" data-testid="order-status">
      {j.dispatched?<Check/>:active&&!now?<ScanLine/>:<Box/>}
      <div><strong>{j.status}{active&&!now?' · '+active.location:''}</strong>
        {j.dispatched?<p>CT-{order.id} · {order.shipped} unit</p>:now?<p>{now.actor.startsWith('picker-')?pickerName(now.actor):now.actor} · {now.units?now.units+' unit':'Troli kosong'}</p>:
          pick&&!j.dispatched&&time<pick.handoff?<p>{pickerName(pick.picker)}{flow.picks.some(row=>row.trip!==pick.trip)?' · '+pick.trip:''} · {j.back?'Menuju staging':'Blok '+pick.location.split('-')[0]}</p>:null}</div>
    </div>
    {!!inTrip&&inTrip!==now?.units&&<p>{inTrip} unit dari muatan ini untuk pesanan #{order.id}.</p>}
    {!!now?.wait&&<p className="alert">Waktu antre tahap ini · {now.wait.toFixed(1)} s</p>}
    {resume>pause&&<p className="alert">{time>=pause&&time<resume?'Packing terhenti':'Jeda packing'} · {timestamp(pause)} – {timestamp(resume)}</p>}
    <div className="journey-progress">Diambil <b>{j.picked}/{order.required}</b> Diserahkan <b>{j.received}</b></div>
    <progress aria-label="Unit diambil untuk pesanan ini" value={j.picked} max={order.required}/>
    {missing>0&&<p>{missing} unit di wave lain. Pesanan menunggu kelengkapan.</p>}
    {ended&&order.delivered<order.required&&<p className="alert">Terkumpul {order.delivered}/{order.required} unit · kurang {order.required-order.delivered} unit</p>}
    {ended&&order.delivered<order.planned&&<p className="alert">{order.planned-order.delivered} unit tertahan dalam simulasi ini.</p>}
    {!order.verified&&<p className="alert">Data sumber tidak lengkap. Pengiriman ditahan.</p>}
    {ended?<button className="primary-action" onClick={results}>Lihat hasil simulasi</button>:
      next&&<div className="next-stop"><small>Berikutnya</small><b>{next}</b></div>}
    {lock&&auto&&<p>Kamera · {lock.kind==='carrier'?scenario?.transfer_mode==='agv'?'AGV-01':'Petugas transfer':lock.kind==='picker'?pickerName(lock.target.picker):'Troli '+lock.target.trip}</p>}
    {outbound&&!expanded&&<div className="journey-chapters" role="group" aria-label="Tahap pesanan">
      {([['pick','Picking'],['unload','Serah terima'],['pack','Kemas'],['load','Muat']] as const).map(([key,label])=>{
        const event=key==='pick'?picks[0]:stages.find(s=>s.stage===key);
        if(!event)return null;
        const at='scan'in event?event.scan:event.start;
        const current=now?('stage'in event&&now.stage===event.stage):key==='pick'&&j.received<order.planned&&!j.dispatched;
        return <button key={key} aria-current={current?'step':undefined} data-reached={time>=at}
          onClick={()=>seek(at,event)}><i/>{label}</button>
      })}
    </div>}
    <button className="step-toggle secondary-action" aria-controls="journey-steps" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
      <ListOrdered/>{expanded?'Ringkas langkah':'Lihat semua langkah'}
    </button>
    <div id="journey-steps" hidden={!expanded} className="steps" ref={steps}>
      <button onClick={()=>seek(0)}><b>{scenario?.adaptive_staging?'Dua staging':picks[0]?.staging??'CC-08'} · Mulai shift</b><time>00:00</time></button>
      {[...picks,...stages].sort((a,b)=>('scan'in a?a.scan:a.start)-('scan'in b?b.scan:b.start)).map((s,i)=>{
        if('scan'in s){const p=s;return <button key={i} aria-current={p===pick&&time<p.handoff&&!now} onClick={()=>seek(p.scan,p)}>
        <span><b>{p.location} · {p.units} unit</b><small>{p.reference} · US {p.size} · {p.trip}</small></span><time>{timestamp(p.scan)}</time></button>}
        return <button key={'s'+i} aria-current={s===now||s===j.last&&!now&&j.dispatched}
        onClick={()=>seek(s.start,s)}>
        <span><b>{labels[s.stage]}</b><small>{s.stage==='unload'?s.staging:s.stage==='transfer'?s.actor:''} {s.trip} {s.order?'#'+s.order:''} · {s.units} unit</small></span>
        <time>{timestamp(s.start)}</time></button>})}
    </div>
    <p>{outbound?'Waktu, pemindaian dan pengiriman disimulasikan.':'Proses berakhir saat serah terima.'} Ketuk langkah untuk memeriksa proses.</p>
    {ended&&<OrderInspector order={order} flow={flow} selected={scenario?.waves??[]}/>}
    {ended&&flow.orders.length>1&&<p>Hasil akhir · {flow.orders.reduce((n,o)=>n+o.delivered,0)}/{flow.orders.reduce((n,o)=>n+o.planned,0)} unit diserahkan
      {outbound&&<> · {flow.orders.filter(o=>o.shipped>0).length}/{flow.orders.length} dikirim · {flow.waiting} unit menunggu</>}</p>}
  </section>
}
