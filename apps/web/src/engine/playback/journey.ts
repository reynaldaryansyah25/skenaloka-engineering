import type {Flow, Stage, StageName, PickLine} from '../../types/shift';

export const labels:Record<StageName,string>={
  fetch:'Jemput troli',return_cart:'Kembalikan troli',unload:'Serah terima',transfer:'Transfer troli',sort:'Konsolidasi',qc:'Periksa isi',
  pack:'Kemas pesanan',stage:'Siap dimuat',load:'Muat ke truk',shipped:'Dikirim'
};

export type Activity = Stage | PickLine;

export function track(flow:Flow, selected:string, time:number,focus?:Activity) {
  const order=flow.orders.find(o=>o.id===selected)??flow.orders[0];
  const picks=flow.picks.filter(p=>p.order===order.id).sort((a,b)=>a.start-b.start);
  const trips=new Set(picks.map(p=>p.trip));
  const stages=flow.stages.filter(s=>s.stage!=='return_cart'&&(s.order===order.id||(!s.order&&trips.has(s.trip))));
  const complete=(s:Stage)=>s.end<=time;
  const selectedActivity=focus&&focus.start<=time&&time<focus.end?focus:undefined;
  const selectedPick=selectedActivity&&'scan' in selectedActivity&&picks.includes(selectedActivity)?selectedActivity:undefined;
  const selectedStage=selectedActivity&&'stage' in selectedActivity&&stages.includes(selectedActivity)?selectedActivity:undefined;
  const now=selectedPick?undefined:selectedStage??stages.find(s=>s.start<=time&&time<s.end);
  const last=stages.filter(complete).reduce<Stage|undefined>((a,b)=>!a||a.end<=b.end?b:a,undefined);
  const active=selectedPick??picks.find(p=>p.start<=time&&time<p.end);
  const next=picks.find(p=>p.start>time);
  const unfinishedTrips=new Set(picks.filter(p=>p.end>time).map(p=>p.trip));
  const back=picks.find(p=>p.end<=time&&p.handoff>time&&!unfinishedTrips.has(p.trip));
  const pick=(now?.trip?picks.find(p=>p.trip===now.trip):undefined)??active??back??next??picks.at(-1);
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
export type CameraLock={kind:'picker'|'cart';target:PickLine}|{kind:'carrier'};

export function cameraTarget(j:JourneyState,flow:Flow,time:number,lock?:CameraLock){
  if(lock?.kind==='carrier'){
    const live=flow.stages.find(s=>['fetch','transfer','sort','return_cart'].includes(s.stage)&&s.start<=time&&time<s.end);
    return {station:live,parked:!live};
  }
  if(lock){
    const {picker,trip}=lock.target;
    if(lock.kind==='picker')return {picker};
    const handover=flow.stages.find(s=>s.stage==='unload'&&s.trip===trip);
    if(!handover||time<handover.start)return {picker};
    const station=flow.stages.filter(s=>s.trip===trip&&s.start<=time&&s.stage!=='fetch').at(-1);
    return {picker,station};
  }
  return {picker:j.pick?.picker,station:j.now??(!j.next&&!j.back&&!j.active?j.last:undefined)};
}
