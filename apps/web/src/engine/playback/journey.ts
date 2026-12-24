import type {Flow, Stage, StageName} from '../../types/shift';

export const labels:Record<StageName,string>={
  fetch:'Jemput troli',return_cart:'Kembalikan troli',unload:'Serah terima',transfer:'Transfer troli',sort:'Konsolidasi',qc:'Periksa isi',
  pack:'Kemas pesanan',stage:'Siap dimuat',load:'Muat ke truk',shipped:'Dikirim'
};

export function track(flow:Flow, selected:string, time:number,focus?:Stage) {
  const order=flow.orders.find(o=>o.id===selected)??flow.orders[0];
  const picks=flow.picks.filter(p=>p.order===order.id);
  const trips=new Set(picks.map(p=>p.trip));
  const stages=flow.stages.filter(s=>s.stage!=='return_cart'&&(s.order===order.id||(!s.order&&trips.has(s.trip))));
  const complete=(s:Stage)=>s.end<=time;
  const now=focus&&stages.includes(focus)&&focus.start<=time&&time<focus.end?focus:stages.find(s=>s.start<=time && time<s.end);
  const last=stages.filter(complete).at(-1);
  const active=picks.find(p=>p.start<=time&&time<p.end);
  const next=picks.find(p=>p.start>time);
  const unfinishedTrips=new Set(picks.filter(p=>p.end>time).map(p=>p.trip));
  const back=picks.find(p=>p.end<=time&&p.handoff>time&&!unfinishedTrips.has(p.trip));
  const pick=active??back??next??picks.at(-1);
  const picked=picks.reduce((v,p)=>v+(p.end<=time?p.units:0),0);
  const received=picks.reduce((v,p)=>v+(p.handoff<=time?p.units:0),0);
  const dispatched=last?.stage==='shipped';
  const status=now?labels[now.stage]:active?time>=active.scan?'Pindai barcode':'Ambil barang':
    back?'Kembali ke '+(back.staging??'CC-08'):next?'Menuju rak':dispatched?'Dikirim':
    !order.verified?'Validasi diperlukan':received<order.required?'Menunggu barang':
    time===flow.pick_finish_s&&!flow.stages.some(s=>s.stage==='transfer')?'Diserahkan':'Menunggu proses';
  return {order,picks,stages,active,next,back,pick,now,last,status,picked,received,dispatched};
}
export type JourneyState=ReturnType<typeof track>;
