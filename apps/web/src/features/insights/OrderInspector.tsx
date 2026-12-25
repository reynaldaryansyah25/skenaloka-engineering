import {useRef,useState,useContext} from 'react';
import {X} from 'lucide-react';
import type {Flow,Order} from '../../types/shift';
import {OrderIssue,OrderContext,SolutionAction} from './OrderIssue';

function OrderDetails({flow,order,selected}:{flow:Flow;order:Order;selected:string[]}){
  const context=useContext(OrderContext);
  const lines=flow.picks.filter(l=>l.order===order.id);
  const outside=order.required-order.planned;
  const held=order.planned-order.delivered;
  return <>
    <p>Hasil akhir #{order.id} · {order.shipped?'Dikirim':!order.verified?'Validasi sumber diperlukan':outside||held?'Belum lengkap':'Lengkap di staging'}</p>
    {Object.entries(order.waves).map(([wave,units])=>{
      const arrived=lines.filter(l=>l.wave===wave).reduce((v,l)=>v+l.units,0);
      return <div key={wave} className="balance-line"><span>Wave {wave}</span><b>{selected.includes(wave)?arrived+'/'+units:units+' di luar shift'}</b></div>
    })}
    {outside>0&&<p>{outside} unit di luar shift ini.</p>}
    {flow.source==='pilot'&&(order.unfilled??[]).map((line,i)=><p className="alert" key={i}>Wave {line.wave} · {line.reference} / US {line.size} · kurang {line.units} unit</p>)}
    {held>0&&flow.source==='pilot'&&<p>Periksa stok dan akses rak untuk {held} unit tertahan.</p>}
    {flow.source==='catalog'&&(outside>0||held>0||!order.verified)&&<OrderIssue key={order.id} order={order}/>}
    {flow.source==='catalog'&&context?.live&&order.verified&&!outside&&!held&&<SolutionAction order={order}/>}
    <p>{order.consolidated} unit dikonsolidasikan · {order.shipped} dikirim.</p>
  </>
}

type Props={flow:Flow;selected:string[]};
function status(order:Order) {
  if(order.shipped)return 'Dikirim';
  if(!order.verified)return 'Perlu validasi';
  if(order.required>order.planned)return 'Menunggu wave lain';
  if(order.planned>order.delivered)return 'Unit tertahan';
  return 'Lengkap di staging';
}
export function OrderInspector(props:Props&{order:Order}){
  return <details className="order-inspector">
    <summary>{props.order.delivered<props.order.required?'Periksa penyebab':'Rincian'} #{props.order.id} · {props.order.delivered}/{props.order.required}</summary>
    <OrderDetails {...props}/>
  </details>
}

export function OrderResults({flow,selected,outbound,review}:Props&{outbound:boolean;review?: React.RefObject<HTMLButtonElement|null>}) {
  const [all,setAll]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const [current,setCurrent]=useState<Order>();
  const needsReview=(o:Order)=>!o.verified||o.delivered<o.required||(outbound&&!o.shipped);
  const orders=[...flow.orders].sort((a,b)=>Number(needsReview(b))-Number(needsReview(a)));
  const count=orders.filter(o=>outbound?o.shipped>0:o.verified&&o.delivered===o.required).length;
  const first=orders[0];
  const subject=flow.source==='pilot'?'lot':'pesanan';
  function inspect(order:Order){
    setCurrent(order);
    dialog.current?.showModal();
  }
  return <section className="sheet order-results">
    <div className="result-lead">
      <div>
        <small>Hasil akhir shift</small>
        <h2>{count} dari {orders.length} {subject} {outbound?'dikirim':'lengkap di staging'}</h2>
        {outbound&&<p>{orders.reduce((sum,o)=>sum+o.shipped,0)} unit dikirim. {flow.waiting>0&&<>{flow.waiting} unit menunggu konsolidasi.</>}</p>}
        {first&&needsReview(first)&&<p className="exception">#{first.id} · {status(first)}
          {first.required>first.planned&&<> · {first.required-first.planned} unit di luar shift ini</>}</p>}
      </div>
      {first&&needsReview(first)&&<button ref={review} className="page-button" onClick={()=>inspect(first)}>Telusuri #{first.id}</button>}
    </div>
    <div className="order-table">
      <table><thead><tr><th>Pesanan / lot</th><th>Terkumpul</th><th>Status</th><th>Rincian</th></tr></thead>
        <tbody>{orders.slice(0,all?undefined:3).map(o=><tr key={o.id} className={needsReview(o)?'exception':''}>
          <th scope="row">#{o.id}</th><td>{o.delivered} / {o.required}</td><td>{status(o)}</td>
          <td><button className="text-btn" onClick={()=>inspect(o)} aria-label={'Detail pesanan #'+o.id}>Detail</button></td>
        </tr>)}</tbody></table>
    </div>
    {orders.length>3&&<button className="text-btn" aria-expanded={all} onClick={()=>setAll(!all)}>
      {all?'Ringkas daftar':'Lihat semua '+orders.length+' '+subject}
    </button>}
    <dialog ref={dialog} className="order-dialog" aria-labelledby="order-detail-heading" onClose={()=>setCurrent(undefined)}>
      <div className="card-heading"><h2 id="order-detail-heading">Rincian #{current?.id}</h2>
        <button className="header-icon" onClick={()=>dialog.current?.close()} aria-label="Tutup rincian"><X/></button></div>
      {current&&<OrderDetails order={current} flow={flow} selected={selected}/>}
    </dialog>
  </section>
}
