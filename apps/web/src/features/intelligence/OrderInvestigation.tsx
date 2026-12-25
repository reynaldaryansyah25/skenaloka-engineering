import {useContext, useEffect, useRef, useState} from 'react';
import {OrderContext} from '../insights/OrderIssue';
import {timestamp} from '../../app/Playback';
import {demo,type DemoRun} from '../../services/demo/client';
import {api} from '../../services/api/client';
import type {Gap, OrderStudy, Outcome, Packet} from '../../types/intelligence';
import type {ReplayBundle} from '../../types/replay';

const format=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format;
const labels={stock:'Stok',access:'Akses',mixed:'Stok / akses',unknown:'Belum pasti'};

function Gaps({rows}:{rows:Gap[]}){
  if(!rows.length)return null;
  return <details>
    <summary>Rincian kekurangan SKU</summary>
    {rows.map((g,i)=><p key={i}>{labels[g.cause]} · Wave {g.wave} · {g.reference} / US {g.size} × {g.units} · {g.locations.join(', ')||'Lokasi belum pasti'}</p>)}
  </details>;
}

interface Props {
  packet?:Packet;
  live:ReplayBundle|null;
  currentOrder:string;
  open:(id:string,order?:string)=>Promise<void>;
}

function Results({study,packet,open,allow}:{study:OrderStudy;packet?:Packet;open:Props['open'];allow:boolean}){
  const actions=useContext(OrderContext);
  const panel=useRef<HTMLElement>(null);
  const details=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    panel.current?.focus({preventScroll:true});
    panel.current?.scrollIntoView({block:'start'});
  },[]);
  const [selected,setSelected]=useState(actions?.previous?.study===study?actions.previous.selected:study.recommended_id);
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const current=study.trials.find(t=>t.run_id===selected)??study.trials[0];
  const {order}=study.diagnosis;
  const groups=Array.from(new Set(study.trials.map(r=>r.group)));
  const available=(r:Outcome)=>!packet||packet.replays[r.run_id];
  const jump=async()=>{
    setLoading(true);setError('');
    try{
      actions?.remember({study,selected:current.run_id,allow});
      await open(current.run_id,order.order_id);
    }
    catch(e){setError((e as Error).message)}
    finally{setLoading(false)}
  };
  return <section className="sheet ai-results" ref={panel} tabIndex={-1} aria-label="Hasil perbandingan">
    <div className="eyebrow">{study.trials.length} hasil SimPy · {packet?'Rekaman':'Riwayat shift'}</div>
    <h2>Rekomendasi untuk #{order.order_id}</h2>
    <p>{study.verdict}</p>
    <p className="ai-note">Bandingkan durasi pada beban yang sama. Waktu dan biaya pengadaan stok belum dimodelkan.</p>
    <div className="ai-results-grid">
      <div>
        {groups.map(group=>{
          const rows=study.trials.filter(t=>t.group===group);
          const r=rows[0];
          return <div key={group} className="ai-group">
            <div className="ai-line"><b>{group}</b><small>{r.waves} wave · {r.ordered} unit shift</small></div>
            {rows.map(row=><button key={row.run_id} aria-pressed={current.run_id===row.run_id} onClick={()=>{
                setSelected(row.run_id);setError('');
                if(window.matchMedia('(max-width: 900px)').matches)details.current?.scrollIntoView({block:'nearest'});
              }}>
              <span>{row.transfer==='agv'?'AGV · ':row.transfer?'Manual · ':''}{row.picker_count} picker
                {row.run_id===study.recommended_id&&<em>Terpilih</em>}</span>
              <span>{row.delivered}/{order.required} unit</span><span>{timestamp(Math.round(row.duration_s))}</span>
            </button>)}
          </div>;
        })}
      </div>
      <div ref={details} className="ai-selected" aria-live="polite">
        <h2>{current.group}</h2>
        <p>{current.picker_count} picker · {current.transfer?.toUpperCase()??'Hingga staging'} · {current.waves} wave</p>
        <div className="ai-readings">
          <div><small>Pesanan #{order.order_id}</small><strong>{current.delivered}<em> / {order.required}</em></strong>
            <span>{current.shipped_orders===null?'Unit di staging':current.shipped_s===null?'Tertahan':'Terkirim · '+timestamp(Math.round(current.shipped_s))}</span></div>
          {current.shipped_orders!==null&&<div><small>Pesanan terkirim</small><strong>{current.shipped_orders}<em> / {current.orders}</em></strong><span>{current.on_time} tepat waktu</span></div>}
        </div>
        <p>Durasi shift {format(current.duration_s)} dtk · total antre {format(current.queue_s)} dtk · tambahan stok {current.added} unit</p>
        <Gaps rows={current.gaps}/>
        {available(current)?<div className="ai-actions"><button className="page-button emphasis" disabled={loading} onClick={()=>void jump()}>Lacak pesanan di 3D</button></div>:
        <p>Replay demo tersedia untuk acuan, wave lengkap, dan hasil terpilih dengan 3 picker AGV.</p>}
        <small>Run {current.run_id}</small>
        {error&&<p role="alert">{error}</p>}
      </div>
    </div>
    {study.skipped.map((item,i)=><p key={i} className="ai-note">{item}</p>)}
    <details><summary>Dasar rekomendasi</summary>
      <p>Sistem menjaga pengiriman pesanan awal, lalu mengutamakan ketepatan waktu dan kelengkapan pesanan yang dipilih. Jika setara, stok tambahan dan jumlah wave yang lebih rendah diutamakan sebelum KPI shift serta durasi. Antrean dijumlahkan lintas sumber daya dan dapat melebihi durasi shift.</p>
    </details>
  </section>;
}

type StudyProps=Pick<Props,'live'|'currentOrder'>&{
  engineering:boolean;
  showDemo:(key:DemoRun,order?:string)=>void;
  replay:(run:ReplayBundle,order?:string)=>void;
};

export function OrderExperiments({engineering,live,currentOrder,showDemo,replay}:StudyProps){
  const [packet,setPacket]=useState<Packet>();
  const [error,setError]=useState('');
  useEffect(()=>{
    if(engineering)return;
    let valid=true;
    demo.intelligence().then(data=>{if(valid)setPacket(data)})
      .catch(()=>{if(valid)setError('Studi pesanan tidak dapat dimuat. Coba muat ulang.')});
    return ()=>{valid=false};
  },[engineering]);
  if(error)return <p role="alert">{error}</p>;
  if(!engineering&&!packet)return <p role="status">Memuat studi pesanan…</p>;
  async function open(id:string,order?:string){
    if(engineering)replay(await api.openShift(id),order);
    else if(packet?.replays[id])showDemo(packet.replays[id],order);
  }
  return <div className="intelligence">
    {packet&&<p className="ai-note">Rekaman studi #89518 · Acuan awal menggunakan AGV dan dua wave.</p>}
    <OrderInvestigation packet={packet} live={live} currentOrder={currentOrder} open={open}/>
  </div>;
}

function OrderInvestigation({packet,live,currentOrder,open}:Props){
  const flow=live?.summary.report?.flow;
  const orders=flow?.source==='catalog'?flow.orders:[];
  const [useLive,setLive]=useState(orders.length>0);
  const [selected,setOrder]=useState(orders.find(o=>o.id===currentOrder)?.id??orders.find(o=>o.required>o.delivered)?.id??orders[0]?.id);
  const order=useLive?selected:'89518';
  const id=useLive?live?.summary.run_id:undefined;
  const actions=useContext(OrderContext);
  const [previous]=useState(actions?.previous);
  const resume=previous?.study.diagnosis.run_id===(packet?.study.diagnosis.run_id??id)&&
    previous?.study.diagnosis.order.order_id===order?previous:undefined;
  const [allow,setAllow]=useState(resume?.allow??!!packet);
  const [returning,setReturning]=useState(!!resume);
  const [study,setStudy]=useState<OrderStudy>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  useEffect(()=>{
    let valid=true;
    setStudy(undefined);setError('');
    if(returning&&resume){setStudy(resume.study);return}
    if(packet){
      setStudy({...packet.study,trials:[],recommended_id:null,verdict:''});
      return;
    }
    api.investigateOrder(order,id,false,allow).then(s=>{if(valid)setStudy(s)})
      .catch(e=>{if(valid)setError(e.message)});
    return ()=>{valid=false};
  },[order,id,allow,packet,resume,returning]);

  async function execute(){
    setBusy(true);setError('');
    try{setStudy(packet?.study??await api.investigateOrder(order,id,true,allow))}
    catch(e){setError((e as Error).message)}
    finally{setBusy(false)}
  }
  const d=study?.diagnosis;
  return <div className="ai-study">
    {!packet&&<div className="ai-actions">
      <label>Acuan
        <select value={useLive?'live':'example'} disabled={busy} onChange={e=>{setReturning(false);setAllow(false);setLive(e.target.value==='live')}}>
          <option value="example">Contoh #89518 · 2 wave</option>
          {orders.length>0&&<option value="live">Shift aktif · {live?.summary.run_id.slice(0,8)}</option>}
        </select>
      </label>
      {useLive?<label>Pesanan
        <select value={order} disabled={busy} onChange={e=>{setReturning(false);setAllow(false);setOrder(e.target.value)}}>
          {orders.map(o=><option key={o.id} value={o.id}>#{o.id} · {o.delivered}/{o.required} unit</option>)}
        </select>
      </label>:<p>{flow?.source==='pilot'?'Data pilot hanya memiliki lot. ':''}Untuk memakai data sendiri, buka replay shift katalog dari riwayat lalu pilih Uji solusi di Overview.</p>}
    </div>}
    {error&&<p role="alert">{error}</p>}
    {!study&&!error&&<p role="status">Memeriksa manifest pesanan…</p>}
    {study&&d&&<>
      <div className="ai-grid">
        <section className="sheet">
          <div className="eyebrow">Diagnosis · #{order}</div>
          <h2>{d.delivered===d.order.required?'Apakah pesanan sudah terkirim?':'Mengapa pesanan belum lengkap?'}</h2>
          <div className="ai-readings">
            <div><small>Dibutuhkan</small><strong>{d.order.required}</strong></div>
            <div><small>Dalam shift</small><strong>{d.planned}</strong></div>
            <div><small>Di staging</small><strong>{d.delivered}</strong></div>
          </div>
          {d.findings.map(item=><p key={item}>{item}</p>)}
          <Gaps rows={d.gaps}/>
          {Object.entries(d.order.blocked).map(([n,issues])=><p key={n}>Wave {n} · {issues.join(', ')}</p>)}
          <details><summary>Telusuri wave, SKU & stok</summary>
            <p>Jumlah rak adalah stok awal pada lokasi sumber. SKU yang sama bisa diminta beberapa pesanan.</p>
            {Object.entries(d.order.waves).map(([number,units])=><details key={number}>
              <summary>{number} · {units} unit · {number in d.missing_waves?'Di luar shift':'Dalam shift'}</summary>
              {d.order.items.filter(i=>i.wave===number).map(i=><p key={i.reference+'-'+i.size}>{i.reference} / US {i.size} × {i.units}
                {i.bins.map(b=><span key={b.location}> · {b.location} (stok {b.on_hand??'?'})</span>)}</p>)}
            </details>)}
          </details>
        </section>
        <section className="sheet">
          <div className="eyebrow">Pemeriksaan skenario</div>
          <h2>Rencana eksperimen</h2>
          <ol>{study.plan.map(step=><li key={step}>{step}</li>)}</ol>
          {!packet&&d.order.verified&&<label className="ai-check"><input type="checkbox" checked={allow} disabled={busy}
            onChange={e=>{setReturning(false);setAllow(e.target.checked)}}/>Izinkan uji stok tambahan sebelum shift</label>}
          {study.trials.length?<p role="status">{study.trials.length} skenario dibandingkan di bawah.</p>:
            study.plan.length?<><p>{packet?'Termasuk pengisian stok asumsi.':'Maksimal 12 hasil termasuk acuan. Skenario baru disimpan ke riwayat shift.'}</p>
              <div className="ai-actions"><button className="page-button emphasis" disabled={busy} onClick={()=>void execute()}>
                {busy?'Menjalankan SimPy…':packet?'Lihat '+packet.study.trials.length+' eksperimen':'Jalankan & simpan eksperimen'}</button></div>
            </>:<p>{study.verdict}</p>}
        </section>
      </div>
      {!!study.trials.length&&<Results key={study.diagnosis.run_id+order} study={study} packet={packet} open={open} allow={allow}/>}
    </>}
  </div>;
}
