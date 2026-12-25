import type {DemoRun} from '../services/demo/client';
import {trialKeys} from '../features/insights/metrics';

const demos:DemoRun[]=['baseline','alternative','order','deficit','recovery','consolidation','manual','incident','automated','suggestion','shortfall','redistribute','replenish','picking-ml','wave-lengkap','pesanan-lengkap',...trialKeys];
export function route(hash:string) {
  const [page,slug]=hash.slice(1).split('/');
  const queue=slug==='antrean'&&page==='gudang';
  const run:DemoRun=queue?'shift':(page==='gudang'||page==='ringkasan')&&demos.includes(slug as DemoRun)?slug as DemoRun:'baseline';
  return {run,queue,tour:page==='gudang'&&!!slug&&!queue&&!['baseline','alternative','picking-ml',...trialKeys].includes(run)};
}
export function demoPath(run:DemoRun,queue=false){
  return '#gudang'+(queue?'/antrean':run==='baseline'?'':'/'+run);
}

// Keep only the replay reference in the URL. Private inputs stay in the local API.
export function engineeringRoute(hash:string){
  const [page,kind,id]=hash.slice(1).split('/');
  if(page==='eksperimen'&&kind==='pesanan'&&id&&/^[a-f0-9]{32}$/.test(id))
    return {kind:'shift' as const,id,studio:false as const};
  if(page==='simulasi')return {kind:kind==='wave'?'wave' as const:'shift' as const,studio:true as const};
  if(kind!=='shift'&&kind!=='wave')return;
  if(page==='eksperimen')return {kind,studio:true as const};
  if((page==='gudang'||page==='ringkasan')&&id&&/^[a-zA-Z0-9_-]+$/.test(id))
    return {kind,id,studio:false as const};
}

export function studyTopic(hash:string){
  const [page,slug]=hash.slice(1).split('/');
  return page==='eksperimen'&&['transfer','stock','evidence','durasi','pesanan'].includes(slug)?slug:'picking';
}
export function studyPath(topic:string,shift?:string){
  if(topic==='picking')return '#eksperimen';
  return '#eksperimen/'+topic+(topic==='pesanan'&&shift?'/'+shift:'');
}

/** Preserve existing bookmarks without reintroducing a separate intelligence workspace. */
export function contextualHash(hash:string,api:boolean){
  if(!/^#inteligensi(?:\/|$)/.test(hash))return hash;
  const saved=hash.replace('#inteligensi','#ringkasan');
  if(api&&engineeringRoute(saved))return saved;
  return api&&hash==='#inteligensi/lokal'?'#eksperimen/shift/durasi':'#eksperimen/durasi';
}
