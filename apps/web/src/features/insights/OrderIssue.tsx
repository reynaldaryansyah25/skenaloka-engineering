import {createContext,useContext,useEffect,useState} from 'react';
import {api} from '../../services/api/client';
import {demo} from '../../services/demo/client';
import {slots} from '../../engine/scene/facility';
import type {Issue,OrderStudy} from '../../types/intelligence';
import type {Order} from '../../types/shift';

export interface StudyReturn {
  study:OrderStudy;
  selected:string;
  allow:boolean;
}

interface Actions {
  previous?:StudyReturn;
  remember:(result:StudyReturn)=>void;
  run:string;
  live:boolean;
  focusRack:(rack:string)=>void;
  openStudy:(topic:string,order?:string)=>void;
}
export const OrderContext=createContext<Actions|null>(null);

export function SolutionAction({order}:{order:Order}){
  const context=useContext(OrderContext);
  if(!context||!order.verified)return null;
  const {run,live,openStudy}=context;
  const study=live||order.id==='89518'?'pesanan':order.id==='92489'?'stock':run==='demo-deficit'?'evidence':null;
  if(!study)return null;
  const label=live?'Uji solusi':run==='demo-automated'?'Lihat opsi solusi':study==='pesanan'?'Bandingkan studi #89518':
    study==='stock'?'Lihat studi stok #92489':'Bandingkan alternatif';
  return <button type="button" className="page-button" onClick={()=>openStudy(study,order.id)}>{label}</button>;
}

export function useOrderIssue(id:string|undefined){
  const context=useContext(OrderContext);
  const run=context?.run;
  const live=context?.live;
  const [state,setState]=useState<{run:string;id:string;data?:Issue;error?:string}>();
  useEffect(()=>{
    if(!run||!id)return;
    let current=true;
    const source=live?api:demo;
    source.orderIssue(run,id).then(data=>{
      if(current)setState({run,id,data,error:data?undefined:'Rincian alokasi tidak tersedia untuk rekaman ini.'});
    }).catch(e=>{if(current)setState({run,id,error:e.message})});
    return ()=>{current=false};
  },[run,id,live]);
  return state?.run===run&&state?.id===id?state:undefined;
}

const labels={access:'Akses rak terhalang',stock:'Stok kurang',mixed:'Periksa stok dan akses',unknown:'Alokasi belum lengkap'};
export function OrderIssue({order}:{order:Order}){
  const actions=useContext(OrderContext);
  const result=useOrderIssue(order.id);
  if(!result)return <p role="status">Memeriksa alokasi…</p>;
  const {data,error}=result;
  if(!data)return <p role="alert">{error}</p>;
  const locations=Array.from(new Set(data.gaps.flatMap(g=>g.locations))).filter(id=>slots.has(id));
  return <div className="order-issue">
    <b>Penyebab & tindakan</b>
    {data.findings.map(item=><p key={item}>{item}</p>)}
    {Object.entries(data.order.blocked).map(([n,issues])=><p key={n}>Wave {n} · {issues.join(', ')}</p>)}
    {data.gaps.map((g,i)=><p key={i}>{labels[g.cause]} · {g.reference} / US {g.size} · kurang {g.units} unit di wave {g.wave}</p>)}
    {locations.length>0&&<div className="case-actions">
      {locations.map(id=><button type="button" key={id} onClick={()=>actions?.focusRack(id)}>Sorot rak {id}</button>)}
    </div>}
    {data.order.verified&&<SolutionAction order={order}/>}
  </div>;
}
