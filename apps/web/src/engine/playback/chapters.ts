import type {Flow,PickLine} from '../../types/shift';

export type Chapter='storage'|'pick'|'unload'|'pack'|'load';

/** A later cart may reach staging sooner. Follow the cart of the first scan. */
export function orderChapters(flow:Flow,order?:string){
  const id=flow.orders.find(o=>o.id===order)?.id??flow.orders[0]?.id;
  let pick:PickLine|undefined;
  for(const row of flow.picks){
    if(row.order===id&&(!pick||row.scan<pick.scan))pick=row;
  }
  return {
    pick,
    unload:pick&&flow.stages.find(s=>s.stage==='unload'&&s.trip===pick.trip),
    pack:flow.stages.find(s=>s.stage==='pack'&&s.order===id),
    load:flow.stages.find(s=>s.stage==='load'&&s.order===id),
  };
}

export function chapterTime(flow:Flow,key:Chapter,order?:string) {
  if(key==='storage')return 0;
  const steps=orderChapters(flow,order);
  return key==='pick'?steps.pick?.scan??0:steps[key]?.start??0;
}
