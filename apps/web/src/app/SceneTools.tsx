import {useRef, useState, type ComponentProps} from 'react';
import {Camera, Layers3, Search, SlidersHorizontal} from 'lucide-react';
import type {CameraLock, JourneyState} from '../engine/playback/journey';
import type {Layer, View} from '../engine/scene/facility';
import {Finder} from './Workspace';

const views = {overview:'Perspective', top:'Top View', orbit:'Orbit', follow:'Follow Picker', rack:'Focus on Rack'};
const layers = {route:'Route',stock:'Inventory',activity:'Activity'};
const tools = {wave:'Wave Scenario',shift:'Shift Simulation',metrics:'Analytics'};
type Props = {
  selection:ComponentProps<typeof Finder>; view:View; layer:Layer; labels:boolean; available:boolean;
  onLayer:(id:keyof typeof layers)=>void;
  action:(id:keyof typeof tools|'network'|'labels')=>void;
  journey:JourneyState|null; auto:boolean; lock?:CameraLock; agv:boolean; pin:(value?:CameraLock)=>void;
};
const groups=[['Camera',Camera],['Layers',Layers3],['Search',Search],['Tools',SlidersHorizontal]] as const;

export function SceneTools({selection,view,layer,labels,available,action,onLayer,journey,auto,lock,agv,pin}:Props){
  const [open,setOpen]=useState<string>();
  const owner=useRef<HTMLButtonElement|null>(null);
  const pick=journey?.pick;
  const outbound=selection.bundle.summary.report?.flow?.stages.some(s=>s.stage==='transfer');
  function close(){setOpen(undefined);owner.current?.focus()}
  return <nav lang="en" className="scene-tools glass" aria-label="Warehouse tools"
    onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOpen(undefined)}}
    onKeyDown={e=>{if(e.key==='Escape'&&open){e.stopPropagation();close()}}}>
    {groups.map(([name,Icon])=><div key={name} className="tool-group">
      <button className="tool-toggle" aria-label={name} title={name} aria-expanded={open===name}
        onClick={e=>{owner.current=e.currentTarget;setOpen(open===name?undefined:name)}}>
        <Icon/><span>{name}</span>
      </button>
      {open===name&&(name==='Search'?<div className="tool-search">
        <Finder {...selection} onPicker={id=>{close();selection.onPicker(id)}} onSelect={id=>{close();selection.onSelect(id)}}
          onView={next=>{close();selection.onView(next)}}/>
      </div>:<div className="glass menu" onClick={e=>{if((e.target as Element).closest('button'))close()}}>
        {name==='Camera'&&<>
          {journey&&<><small>Auto Follow</small>
            <button aria-pressed={auto&&!lock} onClick={()=>pin()}>Order</button>
            {pick&&<>
              <button aria-pressed={auto&&lock?.kind==='picker'} onClick={()=>pin({kind:'picker',target:pick})}>Picker</button>
              <button aria-pressed={auto&&lock?.kind==='cart'} onClick={()=>pin({kind:'cart',target:pick})}>Cart</button>
            </>}
            {outbound&&<button aria-pressed={auto&&lock?.kind==='carrier'} onClick={()=>pin({kind:'carrier'})}>{agv?'AGV':'Operator'}</button>}
            <small>Viewpoint</small></>}
          {(Object.keys(views) as (keyof typeof views)[]).filter(id=>!journey||id!=='follow').map(id=>
            <button key={id} aria-pressed={!auto&&view.mode===id} onClick={()=>selection.onView({mode:id})}>{views[id]}</button>)}
        </>}
        {name==='Layers'&&<>
          {(Object.keys(layers) as (keyof typeof layers)[]).map(id=>
            <button key={id} aria-pressed={layer===id} onClick={()=>onLayer(id)}>{layers[id]}</button>)}
          <button aria-pressed={layer==='network'} onClick={()=>action('network')}>Route Network</button>
          <button aria-pressed={labels} onClick={()=>action('labels')}>Location Labels</button>
        </>}
        {name==='Tools'&&(Object.keys(tools) as (keyof typeof tools)[]).filter(id=>available||id!=='shift').map(id=>
          <button key={id} onClick={()=>action(id)}>{tools[id]}</button>)}
      </div>)}
    </div>)}
  </nav>
}
