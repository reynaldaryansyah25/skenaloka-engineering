import {useContext,useEffect,useState} from 'react';
import {timestamp} from '../../app/Playback';
import {format} from '../../app/Workspace';
import type {RunSummary} from '../../types/replay';
import {OrderContext,SolutionAction,useOrderIssue} from './OrderIssue';
import {demo} from '../../services/demo/client';
import type {OrderStudy} from '../../types/intelligence';

function RecordedEvidence({run}:{run:string}){
  const [study,setStudy]=useState<OrderStudy>();
  useEffect(()=>{
    let current=true;
    demo.intelligence().then(data=>{
      if(current&&data.study.diagnosis.run_id===run)setStudy(data.study);
    }).catch(()=>{ /* The original shift remains inspectable without the optional study. */ });
    return ()=>{current=false};
  },[run]);
  if(!study)return null;
  const [base]=study.trials;
  const capacity=study.trials.find(r=>r.group===base.group&&r.transfer===base.transfer&&r.picker_count>base.picker_count);
  const best=study.trials.find(r=>r.run_id===study.recommended_id);
  return <>
    {capacity&&capacity.shipped_orders===base.shipped_orders&&<p>Dengan {base.picker_count} maupun {capacity.picker_count} picker, {base.shipped_orders} dari {base.orders} pesanan terkirim.</p>}
    {best&&<p>Dalam uji terpisah, {best.waves} wave dengan tambahan {best.added} unit sebelum shift menghasilkan {best.shipped_orders}/{best.orders} pesanan terkirim.</p>}
  </>;
}

export function OperationalFindings({summary,analyze}:{summary:RunSummary;analyze:()=>void}){
  const actions=useContext(OrderContext);
  const {report:r,kpis:k}=summary;
  const flow=r?.flow;
  const order=flow?.source==='catalog'?flow.orders.find(o=>!o.verified||o.delivered<o.required):undefined;
  const issue=useOrderIssue(order?.id);
  if(!r)return null;
  const estimate=r.picking_proof;
  const ops=r.operations;
  const hotspot=ops?.constraint;
  return <section className="sheet findings">
    <div className="card-heading">
      <h2>Temuan operasional</h2>
      <button className="text-btn" onClick={analyze}>Lihat analisis</button>
    </div>
    {estimate&&<p>Estimasi awal <b>{timestamp(Math.round(estimate.estimated_s))}</b> · simulasi hingga staging <b>{timestamp(Math.round(k.makespan_s))}</b> · selisih {format.format(estimate.absolute_error_s)} detik.</p>}
    {order&&<p><b>#{order.id}</b> · {issue?.data?.findings[0]??issue?.error??'Memeriksa alokasi…'}</p>}
    {actions&&!actions.live&&summary.run_id==='demo-automated'&&<RecordedEvidence run={summary.run_id}/>}
    {hotspot&&ops&&<p>Prioritas pemeriksaan antrean · <b>{hotspot}</b> dengan waktu tunggu kumulatif {format.format(ops.capacity[hotspot].wait_s)} detik.</p>}
    {r.at_cutoff_backlog>0&&<p>{r.at_cutoff_backlog} unit belum diserahkan pada batas shift.</p>}
    {!order&&!estimate&&k.backlog_units>0&&<p>{k.backlog_units} unit belum diserahkan pada akhir simulasi.</p>}
    {!order&&!hotspot&&!r.at_cutoff_backlog&&!estimate&&!k.backlog_units&&<p>Seluruh unit shift diserahkan ke staging.</p>}
    {r.provisioned.length>0&&<p>Asumsi awal · {r.provisioned.reduce((n,x)=>n+x.quantity,0)} unit tambahan. Waktu dan biaya pengadaan belum dihitung.</p>}
    {ops?.shipped_orders===null&&<p>Simulasi berakhir di staging. Pengiriman tidak diuji.</p>}
    {order&&issue?.data?.order.verified&&<SolutionAction order={order}/>}
  </section>;
}
