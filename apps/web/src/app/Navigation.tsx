import { Box, ChartNoAxesCombined, ChevronDown, Database, FlaskConical, Menu, Settings2, Sparkles } from 'lucide-react';

export const pages = {
  ringkasan: {label:'Ringkasan', icon:ChartNoAxesCombined},
  gudang: {label:'Gudang 3D', icon:Box},
  eksperimen: {label:'Eksperimen', icon:FlaskConical},
  data: {label:'Data & wave', icon:Database},
};
export type Page = keyof typeof pages;
export function readPage():Page {
  const path = window.location.hash.slice(1);
  return Object.hasOwn(pages,path) ? path as Page : 'gudang';
}
export function Navigation({page,engineering,menu,open,changeMode,navigate,settings,assistant,info,api}:{
  page:Page;engineering:boolean;menu:boolean;open:(value:boolean)=>void;changeMode:(value:boolean)=>void;
  navigate:(where:Page)=>void;settings:()=>void;assistant:()=>void;info?:()=>void;api:boolean;
}) {
  return <header className="app-header">
    <button className="brand" aria-label="Skenaloka · Kembali ke denah" onClick={()=>navigate('gudang')}>
      <img src={import.meta.env.BASE_URL+'mark.svg'} alt=""/><strong>SKENALOKA</strong>
    </button>
    <nav aria-label="Menu utama" className="global-nav">
      {(Object.keys(pages) as Page[]).map(key=>{
        const {icon:Icon,label}=pages[key];
        return <a key={key} aria-current={page===key?'page':undefined} href={'#'+key}
          onClick={e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();navigate(key)}}}>
          <Icon/>{label}
        </a>;
      })}
    </nav>
    <div className="mode" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))open(false)}}>
      <button className="mode-toggle" aria-expanded={menu} aria-label={engineering?'Engineering':'Mode Demo'} onClick={()=>open(!menu)}>
        <i className="dot"/><span>{engineering?'Engineering':'Mode Demo'}</span><ChevronDown/>
      </button>
      {menu&&<div className="glass menu">
        <button aria-pressed={!engineering} onClick={()=>changeMode(false)}>Mode Demo</button>
        {api && <button aria-pressed={engineering} onClick={()=>changeMode(true)}>Engineering</button>}
        {!api&&<p>Simulasi langsung tersedia di versi lokal.</p>}
      </div>}
    </div>
    <button className="ask-ai" onClick={assistant} aria-label="Asisten AI"><Sparkles/><span>Asisten AI</span></button>
    <button className="header-icon" aria-label="Pengaturan" title="Pengaturan" onClick={settings}><Settings2/></button>
    {info&&<button className="header-icon mobile-only" aria-label="Panel informasi" onClick={info}>
      <Menu/></button>}
  </header>;
}
