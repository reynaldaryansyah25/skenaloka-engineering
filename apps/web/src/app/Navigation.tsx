import {useEffect, useState} from 'react';
import { Box, Route, LayoutDashboard, SlidersHorizontal, Maximize, Minimize, ChevronDown, X, Database, ChartNoAxesCombined, Menu, PanelRightOpen, Settings2 } from 'lucide-react';

export const pages = {
  ringkasan: {label:'Overview', icon:LayoutDashboard},
  gudang: {label:'3D Warehouse', icon:Box},
  galeri: {label:'Guided Tour', icon:Route},
  eksperimen: {label:'Scenario Analysis', icon:ChartNoAxesCombined},
  simulasi: {label:'Simulation', icon:SlidersHorizontal},
  data: {label:'Data Catalog', icon:Database},
};
export type Page = keyof typeof pages;
export function readPage():Page {
  const path = window.location.hash.slice(1).split('/')[0];
  if(!path)return 'ringkasan';
  return Object.hasOwn(pages,path) ? path as Page : 'gudang';
}
export function Navigation({page,home,engineering,menu,open,changeMode,navigate,settings,info,api}:{
  page:Page;home:()=>void;engineering:boolean;menu:boolean;open:(value:boolean)=>void;changeMode:(value:boolean)=>void;
  navigate:(where:Page)=>void;settings:()=>void;info?:()=>void;api:boolean;
}) {
  const demoLabel='Demo Mode';
  const modeLabel=engineering?'Engineering':demoLabel;
  const [mobile,setMobile]=useState(false);
  const [full,setFull]=useState(!!document.fullscreenElement);
  const fullscreenLabel=full?'Exit full screen':'Full screen';
  useEffect(()=>{
    const sync=()=>setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange',sync);
    return ()=>document.removeEventListener('fullscreenchange',sync);
  },[]);
  return <header className="app-header" lang="en" onKeyDown={event=>{
    if(event.key==='Escape'&&mobile){setMobile(false);event.currentTarget.querySelector<HTMLButtonElement>('.nav-toggle')?.focus()}
  }} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setMobile(false)}}>
    <button className="brand" aria-label="Skenaloka · Home" onClick={()=>{setMobile(false);home()}}>
      <img src={import.meta.env.BASE_URL+'mark.svg'} alt=""/><span><strong>SKENALOKA</strong><small>Warehouse Digital Twin</small></span>
    </button>
    <button className="nav-toggle" aria-label="Navigation menu" aria-expanded={mobile} aria-controls="sections" onClick={()=>{open(false);setMobile(!mobile)}}>
      {mobile?<X/>:<Menu/>}
    </button>
    <nav aria-label="Main navigation" id="sections" className={'global-nav'+(mobile?' shown':'')}>
      {(Object.keys(pages) as Page[]).map(key=>{
        const {icon:Icon,label}=pages[key];
        return <a key={key} aria-current={page===key?'page':undefined} href={'#'+key}
          onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();setMobile(false);navigate(key)}}}>
          <Icon/>{label}
        </a>;
      })}
    </nav>
    <div className="mode" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))open(false)}}>
      <button className="mode-toggle" aria-expanded={menu} aria-label={modeLabel} onClick={()=>{setMobile(false);open(!menu)}}>
        <i className="dot"/><span>{modeLabel}</span><ChevronDown/>
      </button>
      {menu&&<div className="glass menu">
        <button aria-pressed={!engineering} onClick={()=>changeMode(false)}>{demoLabel}</button>
        {api && <button aria-pressed={engineering} onClick={()=>changeMode(true)}>Engineering</button>}
        {!api&&<p>Live simulation is available in the local version.</p>}
      </div>}
    </div>
    <button className="header-icon" aria-label="Settings" title="Settings" onClick={()=>{setMobile(false);settings()}}><Settings2/></button>
    {document.fullscreenEnabled&&<button className="header-icon full-toggle" title={fullscreenLabel} aria-label={fullscreenLabel} onClick={()=>void (full?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>setFull(!!document.fullscreenElement))}>{full?<Minimize/>:<Maximize/>}</button>}
    {info&&<button className="header-icon mobile-only" aria-label="Information panel" onClick={info}>
      <PanelRightOpen/></button>}
  </header>;
}
