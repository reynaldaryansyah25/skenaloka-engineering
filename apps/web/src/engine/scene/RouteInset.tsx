import {memo,useMemo} from 'react';
import type {ReplayBundle} from '../../types/replay';
import type {Stage} from '../../types/shift';
import type {PickerState} from '../playback/replay';
import {floorX,floorZ,slots} from './facility';
import {station} from './Dispatch';

const racks=[...slots.values()].filter(slot=>slot.level===1).map(slot=>
  'M'+floorX(slot.y)+' '+floorZ(slot.x)+'h1.6v1.1h-1.6z').join('');

export const RouteInset=memo(function RouteInset({bundle,picker,focus,time,open}:{
  bundle:ReplayBundle;picker:PickerState;focus?:Stage;time:number;open:()=>void
}){
  const lines=useMemo(()=>{
    const nodes=new Map(bundle.layout.nodes.map(n=>[n.id,n]));
    const edges=new Set<string>();
    for(const event of bundle.events){
      if(event.event_type!=='MOVE_STARTED'||event.entity_id!==picker.id)continue;
      const ids=event.payload.path_node_ids;
      for(let i=1;i<ids.length;i++){
        const [a,b]=[ids[i-1],ids[i]].sort().map(id=>nodes.get(id));
        if(a&&b)edges.add('M'+floorX(a.y)+' '+floorZ(a.x)+'L'+floorX(b.y)+' '+floorZ(b.x));
      }
    }
    return [...edges].join('');
  },[bundle,picker.id]);
  const current=focus?station(focus,time):{x:floorX(picker.position.y),z:floorZ(picker.position.x)};
  return <button className="route-inset glass" onClick={open} title="Buka denah gudang" aria-label="Buka denah gudang">
    <span>{focus?'Posisi proses':'Rute picker'}</span>
    <svg viewBox="-52 -28 104 58" aria-hidden="true">
      <path d={racks} fill="#486986"/>
      <path d="M-43 18H-26V21H-43zM-37 22H-33V28H-37z" fill="#597997"/>
      <path d={lines} fill="none" stroke="#50f4ff" strokeWidth="1" strokeLinecap="round"/>
      <circle cx={current.x} cy={current.z} r="3" fill="#ffb244" stroke="#ffebbe" strokeWidth=".7"/>
    </svg>
  </button>
})
