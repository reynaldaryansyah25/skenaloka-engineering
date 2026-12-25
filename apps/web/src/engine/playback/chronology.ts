import type { ReplayBundle, ReplayEvent } from '../../types/replay';
import type { PickLine, Stage } from '../../types/shift';

export type Moment = {time:number} & ({event:ReplayEvent} | {scan:PickLine} | {stage:Stage;done:boolean});

// Keep Python timestamps intact. Unloading already has two native events.
export function chronology(bundle:ReplayBundle) {
  const flow=bundle.summary.report?.flow;
  const rows:Moment[]=bundle.events.map(event=>({event,time:event.sim_time_s}));
  for(const scan of flow?.picks??[])rows.push({time:scan.scan,scan});
  for(const stage of flow?.stages??[]){
    if(stage.stage==='unload')continue;
    rows.push({stage,done:false,time:stage.start});
    if(stage.end>stage.start)rows.push({stage,done:true,time:stage.end});
  }
  return rows.sort((a,b)=>a.time-b.time);
}

export function position(rows:Moment[],time:number){
  let lo=0,hi=rows.length;
  while(lo<hi){
    const mid=(lo+hi)>>>1;
    if(rows[mid].time<=time+1e-7)lo=mid+1;
    else hi=mid;
  }
  return lo-1;
}

export function adjacent(rows:Moment[],time:number,direction:number){
  const i=position(rows,direction>0?time:time-1e-5);
  return rows[direction>0?i+1:i];
}
