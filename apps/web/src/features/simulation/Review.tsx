import {strategyNames,type RunInput} from '../../types/replay';
import type {ShiftInput} from '../../types/shift';
import {useEffect,useState} from 'react';
import {api} from '../../services/api/client';
import {timestamp} from '../../app/Playback';

type Preview=Awaited<ReturnType<typeof api.previewShift>>;

function Estimate({config}:{config:ShiftInput}){
  const [preview,setPreview]=useState<{config:ShiftInput;result?:Preview}>();
  useEffect(()=>{
    if(!config.waves.length)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const result=await api.previewShift(config,controller.signal);
        if(!controller.signal.aborted)setPreview({config,result});
      }catch{
        if(!controller.signal.aborted)setPreview({config});
      }
    },320);
    return ()=>{controller.abort();clearTimeout(timer)};
  },[config]);
  if(!config.waves.length)return <p>Pilih wave untuk memeriksa kebutuhan stok.</p>;
  if(preview?.config!==config)return <p role="status" className="shift-estimate">Memeriksa skenario…</p>;
  const result=preview.result;
  if(!result)return <p className="shift-estimate" role="status">Tinjauan belum tersedia. Periksa parameter atau koneksi.</p>;
  const {prediction:p,reason,plan,plan_error,test_mae_s}=result;
  if(plan_error)return <p role="status" className="shift-estimate plan-alert">{plan_error}</p>;
  return <div role="status" className="plan-check">
    {plan&&<>
      <div><b>{plan.reserved}/{plan.requested} unit</b> dialokasikan · {plan.trips} perjalanan</div>
      {plan.short_stock>0&&<p className="plan-alert">Stok kurang {plan.short_stock} unit. Periksa rak alternatif atau uji pengisian stok.</p>}
      {plan.blocked_access>0&&<p className="plan-alert">{plan.blocked_access} unit di luar jangkauan. Periksa lorong dan alat angkat.</p>}
      {plan.added>0&&!p&&<p>Tambahan stok asumsi · {plan.added} unit</p>}
    </>}
    <div className="shift-estimate" data-available={!!p}>
      {p?'Estimasi hingga staging · '+timestamp(Math.round(p.estimated_s))+
        ' · 24 unit'+(p.added_units?' · tambahan stok asumsi '+p.added_units+' unit':''):reason}
      {p?.range_s&&<small>Rentang empiris {p.range_s.map(n=>timestamp(Math.round(n))).join(' – ')} · simulasi</small>}
      {p&&test_mae_s!=null&&<small>Galat rata-rata pada simulasi uji · {test_mae_s.toLocaleString('id-ID',{maximumFractionDigits:1})} detik</small>}
    </div>
  </div>;
}

export function PlanStrip({config}:{config:RunInput|ShiftInput}){
  const outbound='waves' in config&&config.outbound_enabled;
  const stages=[['Rak','z0',('waves' in config?config.waves.length:1)+' wave'],['Picking','z1',config.picker_count+' picker'],['Staging','z2',('waves' in config&&config.second_staging?2:1)+' titik'],
    ...(outbound?[['Pengemasan','z2',config.packers+' pengemas'],['Pengiriman','z3',config.load_s+' dtk muat']]:[])];
  return <div className="plan-strip" aria-label="Tahap skenario">
    {stages.map(([label,image,value])=><div key={label}>
      <span aria-hidden="true" className={'zone-photo '+image}/>
      <small>{label}<b>{value}</b></small>
    </div>)}
  </div>
}

export function Review({config,active=true}:{config:RunInput|ShiftInput;active?:boolean}){
  const shift='waves' in config;
  return <section className="review" aria-label="Tinjauan skenario">
    {!shift&&<PlanStrip config={config}/>}
    <strong>3 · Tinjau & jalankan</strong>
    {shift?<dl className="plan-readings">
      <div><dt>Wave dipilih</dt><dd>{config.waves.length}</dd></div>
      <div><dt>Tenaga kerja</dt><dd>{config.picker_count} picker</dd></div>
      <div><dt>Kapasitas troli</dt><dd>{config.cart_capacity_units} unit</dd></div>
      <div><dt>Durasi shift</dt><dd>{config.shift_duration_s%3600===0?config.shift_duration_s/3600+' jam':timestamp(config.shift_duration_s)}</dd></div>
      <div><dt>Rute</dt><dd>{strategyNames[config.strategy]}</dd></div>
    </dl>:<p>Wave 33871 · {config.picker_count} picker · {config.cart_capacity_units} unit per troli · {strategyNames[config.strategy]}</p>}
    <p>{shift&&config.outbound_enabled?'Hingga pengiriman · '+(config.transfer_mode==='agv'?'AGV':'Transfer manual'):'Hingga staging'} · Hasil tersimpan di riwayat lokal.</p>
    {shift&&active&&<Estimate config={config}/>}
  </section>
}
