import {HistoryProvider} from '../features/simulation/HistoryActions';
import { ArrowDownToLine, Box, ChartColumn, ClipboardList, Layers3, Scan, LocateFixed } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { replayAt } from '../engine/playback/replay';
import { pickerName, slots, type Layer, type View } from '../engine/scene/facility';
import { ComparisonReadout, SimulationPanel } from '../features/simulation/SimulationPanel';
import { ShiftLab } from '../features/simulation/ShiftLab';
import { ShiftMetrics } from '../features/simulation/ShiftMetrics';
import { Journey } from '../features/simulation/Journey';
import { track, labels as stageLabels } from '../engine/playback/journey';
import { CalendarClock, Route, PackageSearch } from 'lucide-react';
import { demo, demoFile, type DemoRun } from '../services/demo/client';
import { strategyNames, type Comparison, type ReplayBundle, type ReplayEvent } from '../types/replay';
import { Playback, timestamp, usePlayback } from './Playback';
import { Drawer, Finder, format, Summary, UnitChart, waveTargets } from './Workspace';

import { Navigation, pages, readPage, type Page } from './Navigation';
import { timeline, type Insights } from '../features/insights/metrics';
import type { Study } from '../features/insights/Experiments';
import { Context } from '../features/insights/Context';

const WorkspacePages = lazy(()=>import('../features/insights/WorkspacePages').then(m=>({default:m.WorkspacePages})));
const apiEnabled = import.meta.env.MODE !== 'demo';
const previewView:View={mode:'overview'};
const WarehouseScene = lazy(() => import('../engine/scene/WarehouseScene').then(module => ({ default: module.WarehouseScene })));
const eventLabels: Record<ReplayEvent['event_type'], string> = {
  TRIP_ASSIGNED:'Tugas diterima', TRIP_DELIVERED:'Troli diserahkan', UNLOADING:'Bongkar troli',
  WAIT_STARTED:'Masuk antrean', WAIT_ENDED:'Selesai antre', BREAK_STARTED:'Istirahat',
  BREAK_ENDED:'Selesai istirahat', LIFT_STARTED:'Alat angkat',
  WAVE_ASSIGNED: 'Wave diterima', MOVE_STARTED: 'Berangkat', MOVE_COMPLETED: 'Tiba di simpul',
  PICK_STARTED: 'Mulai picking', PICK_COMPLETED: 'Stok diambil', WAVE_COMPLETED: 'Tiba di staging',
};
const tools = [
  {id:'overview',icon:Box,label:'Perspektif'},
  {id:'follow', icon:LocateFixed, label:'Ikuti picker'},
  {id:'top', icon:Layers3, label:'Tampak atas'},
  {id:'wave', icon:ClipboardList, label:'Skenario wave'},
  {id:'shift', icon:CalendarClock, label:'Simulasi shift'},
  {id:'metrics', icon:ChartColumn, label:'Analitik'},
  {id:'network',icon:Route,label:'Jaringan jalur'},
  {id:'labels', icon:Scan, label:'Label lokasi'},
] as const;

type Panel = 'wave' | 'events' | 'metrics' | 'settings' | 'about' | 'assistant' | 'forecast' | 'stock' | 'lab' | 'shift';

export default function App() {
  const [forecastTab,setForecastTab]=useState(false);
  const [page,setPage]=useState<Page>(readPage);
  const [study,setStudy]=useState<Study>('route');
  const [preset,setPreset]=useState<{id:Study|'catalog'}>();
  const [data,setData]=useState<Insights>();
  const [dataError,setDataError]=useState('');
  const [engineering, setEngineering] = useState(false);
  const [demoRun, setDemoRun] = useState<DemoRun>('baseline');
  const [switching, setSwitching] = useState(false);
  const [publicReplay, setPublicReplay] = useState<ReplayBundle | null>(null);
  const [liveReplay, setLiveReplay] = useState<ReplayBundle | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<View>({mode:'overview'});
  const [guide,setGuide]=useState(false);
  const [auto,setAuto]=useState(false);
  const [highlight,setHighlight]=useState<import('../types/shift').Stage>();
  const [orderId,chooseOrder]=useState('');
  const [rackId, setRackId] = useState('M-07-13');
  const [pickerId, setPickerId] = useState('picker-1');
  const [layer, setLayer] = useState<Layer>('route');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [modeMenu, setModeMenu] = useState(false);
  const [mobilePanel, setMobilePanel] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [eco,setEco]=useState(false);
  const [labels, setLabels] = useState(true);
  const bundle = engineering ? liveReplay ?? publicReplay : publicReplay;
  const playback = usePlayback(bundle?.summary.kpis.makespan_s ?? 0,page==='gudang');
  const state = useMemo(() => bundle && replayAt(bundle, playback.time), [bundle, playback.time]);
  const targets = useMemo(() => bundle ? waveTargets(bundle) : [], [bundle]);

  useEffect(() => {
    let active = true;
    demo.replay('baseline').then(replay => {
      if (active) { setPublicReplay(replay); setLoadError(''); }
    }).catch(reason => { if (active) setLoadError(reason.message); });
    return () => { active = false; };
  }, []);

  const flow=bundle?.summary.report?.flow;
  const journey=useMemo(()=>guide&&flow?track(flow,orderId,playback.time,highlight):null,[guide,flow,orderId,playback.time,highlight]);
  const following=auto&&journey?journey.pick?.picker??pickerId:pickerId;
  const pickerStops=useMemo(()=>bundle?.events.filter(e=>e.entity_id===following&&e.event_type==='PICK_STARTED')??[],[bundle,following]);
  useEffect(()=>{
    let active=true;
    demo.insights().then(d=>{if(active)setData(d)}).catch(()=>{if(active)setDataError('Data studi kasus gagal dimuat. Muat ulang halaman.')});
    const onHash=()=>{setPage(readPage());setPanel(null);setMobilePanel(false);setExpanded(false);setLayer('route');setModeMenu(false)};
    window.addEventListener('hashchange',onHash);
    return ()=>{active=false;window.removeEventListener('hashchange',onHash)};
  },[]);

  useEffect(() => {
    demo.comparison().then(setComparison).catch(() => setComparison(null));
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setExpanded(false);
      setPanel(null);
      setLayer('route');
      setMobilePanel(false);
      setModeMenu(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);

  const onView = useCallback((next: View) => {
    setAuto(false);setView(next);
    setPanel(null);
    setMobilePanel(false);
    setLayer('route');
  }, []);
  const onSelect = useCallback((id: string) => {
    setRackId(id);
    onView({mode: 'rack'});
  }, [onView]);
  const onPicker = useCallback((id: string) => {
    setPickerId(id);
    onView({mode:'follow'});
  }, [onView]);

  function showPanel(next: Panel | null) {
    setModeMenu(false);
    setPanel(next);
    setForecastTab(false);
    setMobilePanel(next !== null);
    setExpanded(false);
    setLayer(next === 'stock' ? 'stock' : next === 'events' ? 'activity' : 'route');
  }
  const warehouse=page==='gudang';
  const studio=page==='eksperimen'&&panel==='shift';
  function navigate(next:Page) {
    if(next!==page) {
      window.history.pushState(null,'','#'+next);
      setPage(next);
    }
    showPanel(null);
    if(next==='gudang'&&warehouse)onView({mode:'overview'});
  }

  function switchMode(next:boolean) {
    setGuide(false);setAuto(false);
    if (next!==engineering) {
      playback.seek(0);setEngineering(next);setPickerId('picker-1');
      setView({mode:'overview'});
      setRackId((next?liveReplay??publicReplay:publicReplay)?.summary.initial_stock[0]?.location_id??'M-07-13');
    }
    navigate(next?'ringkasan':'gudang');
  }
  function locate(id:string,t=playback.time){
    setGuide(false);navigate('gudang');playback.seek(t);onPicker(id);
  }
  function openStudio(id?:Study|'catalog') {
    if(!apiEnabled)return;
    if(id)setPreset({id});
    if(!engineering&&liveReplay)setLiveReplay(null);
    setEngineering(true);navigate('eksperimen');showPanel('shift');
  }
  function openSingle(){
    if(!engineering&&liveReplay)setLiveReplay(null);
    setEngineering(true);showPanel('lab');
  }
  function replayRun(run:ReplayBundle,keepPanel=false){
    setHighlight(undefined);setGuide(false);setAuto(false);setLiveReplay(run);playback.seek(0);setPickerId('picker-1');
    setRackId(waveTargets(run)[0]?.id??'M-07-13');
    navigate('gudang');setView({mode:'overview'});
    if(keepPanel)showPanel('lab');
  }
  async function selectDemo(run:DemoRun,where?:Page,queue=false,tour=false) {
    if(switching)return;
    setSwitching(true);
    try {
      const replay=run===demoRun&&publicReplay?publicReplay:await demo.replay(run);
      setPublicReplay(replay);setLoadError('');setDemoRun(run);setPickerId('picker-1');
      if(engineering&&liveReplay)setEngineering(false);
      setView({mode:'overview'});setRackId(waveTargets(replay)[0]?.id??'M-07-13');
      playback.seek(0);setHighlight(undefined);setGuide(tour);setAuto(tour);chooseOrder('');
      if(where)navigate(where);
      if(tour){setAuto(true);setEngineering(false);setView({mode:'follow'});playback.start();}
      if(queue){
        const first=timeline(replay).waits[0];
        if(first)locate(first.picker,first.start);
      }
    } catch {setLoadError('Skenario gagal dimuat. Pilih lagi untuk mencoba kembali.')}
    finally {setSwitching(false)}
  }
  if (!bundle || !state) return <div className="loading" role="status">
    {loadError || 'Memuat gudang…'}
    {loadError && <button className="primary-action" onClick={() => window.location.reload()}>Muat ulang</button>}
  </div>;

  const { summary, events } = bundle;
  const { kpis } = summary;
  const title = summary.report ? 'Shift · '+summary.wave_number : 'Wave '+summary.wave_number;
  const picker = state.pickers.find(item => item.id === following) ?? state.pickers[0];
  const lastPick = picker?.movement?.payload.phase === 'to_pick'
    ? pickerStops.find(event=>event.sim_time_s>=playback.time)
    : pickerStops.filter(event => event.sim_time_s <= playback.time).at(-1) ?? pickerStops[0];
  const tracking = lastPick?.event_type === 'PICK_STARTED' ? lastPick.payload.location_id : targets[0]?.id;
  const selected = view.mode === 'follow' ? tracking ?? rackId : rackId;
  const selectedNode = bundle.layout.locations.find(node => node.id === selected) ?? slots.get(selected)!;
  const focus = view.mode === 'follow' || view.mode === 'rack';
  const selection = {bundle, state, onView, onSelect, onPicker, engineering};
  const close = () => showPanel(null);
  function changeCamera(next: View) {
    if (next.mode === 'rack') setRackId(selected);
    onView(next);
  }

  function inspectConstraint(){
    const id=summary.report?.operations?.constraint;
    if(!id||!flow||!bundle)return;
    const pickerWait=timeline(bundle).waits.find(w=>w.resource===id);
    if(pickerWait){locate(pickerWait.picker,pickerWait.start);return}
    const pools:Record<string,string>={transfer:'Transfer',fetch:'Transfer',pack:'Packing',qc:'Pemeriksaan',stage:'Dock 02'};
    const peak=flow.stages.filter(s=>s.wait>0&&pools[s.stage]===id).sort((a,b)=>b.wait-a.wait)[0];
    if(!peak)return;
    const order=peak.order||flow.picks.find(p=>p.trip===peak.trip)?.order;
    if(!order)return;
    setHighlight(peak);chooseOrder(order);navigate('gudang');setGuide(true);setAuto(true);setView({mode:'follow'});
    playback.seek((peak.start+peak.end)/2);
  }

  function toggleTool(id: typeof tools[number]['id']) {
    if (id === 'follow' || id === 'top' || id==='overview') return onView({mode:id});
    if(id==='network'){
      const toggle=layer!=='network'; onView({mode:'top'});setLayer(toggle?'network':'route');return;
    }
    if(id==='labels'){setLabels(!labels);return}
    if (id === 'shift') return openStudio();
    const next = id === 'wave' && engineering ? 'lab' : id;
    showPanel(panel === next ? null : next);
  }

  const assistant=()=>{playback.seek(playback.time);showPanel(panel==='assistant'?null:'assistant')};
  const context=[pages[page].label, page==='data'?'Katalog · '+data?.catalog.waves+' wave':page==='eksperimen'?'Kasus '+study:'',title,summary.run_id,strategyNames[summary.scenario.strategy],
    kpis.delivered_units+'/'+kpis.ordered_units+' unit',format.format(kpis.makespan_s)+' dtk'].filter(Boolean).join(' · ');
  const scene=(preview:boolean)=><Suspense fallback={<div className="scene-loading">Memuat gudang…</div>}>
    <WarehouseScene eco={eco} {...selection}
      stationFocus={auto&&journey&&!preview ? journey.now??(!journey.next&&!journey.back&&!journey.active?journey.last:undefined) : undefined} time={playback.time} view={preview?previewView:view} selected={selectedNode}
      pickerId={following} expanded={expanded} layer={preview?'route':layer} labels={labels&&!preview} preview={preview}/>
  </Suspense>;
  function archived(ids?:string[]){
    if(!liveReplay||(ids&&!ids.includes(liveReplay.summary.run_id)))return;
    setLiveReplay(null);
    if(!engineering)return;
  }
  return <HistoryProvider onArchive={archived}><main className={`workspace ${warehouse?'warehouse':'analytics'} ${focus?'focused':''} ${expanded?'expanded':''} ${studio?'studio':''}`}>
    {!expanded&&<Navigation page={page} api={apiEnabled} engineering={engineering} menu={modeMenu} open={setModeMenu}
      changeMode={switchMode} navigate={navigate} assistant={assistant} settings={()=>showPanel(panel==='settings'?null:'settings')}
      info={warehouse?()=>{if(mobilePanel)close();else setMobilePanel(true)}:undefined}/>}
    {loadError&&<div className="app-error" role="alert">{loadError}</div>}
    {warehouse?<><h1 className="sr-only">Warehouse Digital Twin</h1>
      <div className="viewport" data-testid="warehouse-viewport">{scene(false)}</div></>:
      <div className="page-scroll" key={page+String(studio)}>
        <Suspense fallback={<div className="scene-loading">Memuat halaman…</div>}>
          <WorkspacePages {...{page,study,setStudy,bundle,state,data,engineering,studio,locate,navigate,assistant,close}}
            inspect={inspectConstraint}
            mapLayer={value=>{navigate('gudang');setAuto(false);setGuide(false);setLayer(value);setView({mode:'top'})}}
            available={apiEnabled} live={!!liveReplay&&engineering} demo={demoRun} error={dataError}
            time={playback.time} mini={scene(true)} seek={playback.seek} rack={id=>{navigate('gudang');onSelect(id)}}
            sample={key=>selectDemo(key,'ringkasan')} select={selectDemo} single={openSingle} start={openStudio}
            forecast={()=>showPanel('forecast')}/>
        </Suspense>
      </div>}
    {!expanded && <>
      {warehouse&&<>
      {!panel&&(['heat','traffic','queue'].includes(layer)?<button className="glass tour-launch" onClick={()=>setLayer('route')}>
        {layer==='heat'?'Unit per rak':layer==='traffic'?'Kunjungan lorong':Object.entries(summary.report?.resources??{}).some(([key,v])=>summary.report?.corridors[key]&&v.wait_s>0)?'Antrean lorong':'Lorong tanpa antrean'} · Tutup peta ×</button>:<button className="glass tour-launch" onClick={()=>{
        if(journey){setMobilePanel(!mobilePanel);return}
        if(flow){chooseOrder('');onView({mode:'follow'});setAuto(true);setGuide(true);playback.seek(0)}
        else void selectDemo('order','gudang',false,true);
      }}><PackageSearch size={17}/>{journey?'#'+journey.order.id+' · '+journey.status:flow?'Lacak pesanan':'Demo terpandu'}</button>)}
      <div className="scene-search"><Finder {...selection}/></div>
      <nav className="glass rail" aria-label="Alat gudang">
        {tools.filter(tool=>apiEnabled||tool.id!=='shift').map(({ id, icon: Icon, label }) =>
          <button key={id} aria-label={label} aria-pressed={id==='network'?layer==='network':id==='labels'?labels:panel?id===panel||(id==='wave'&&panel==='lab'):id===view.mode}
            onClick={()=>toggleTool(id)}>
            <Icon /><span>{label}</span>
          </button>)}
      </nav></>}
      {!warehouse&&panel&&!studio&&<button aria-label="Kembali ke halaman" className="scrim" onClick={close}/>}
      <aside hidden={!warehouse&&!panel} className={`sidebar ${mobilePanel?'mobile-open':''}`}>
        {warehouse&&!panel&&journey&&flow&&<Journey scenario={'waves' in summary.scenario?summary.scenario:undefined} flow={flow} j={journey} time={playback.time} auto={auto}
          choose={id=>{setHighlight(undefined);chooseOrder(id);setAuto(true);setView({mode:'follow'});setMobilePanel(false)}}
          follow={()=>{if(!auto)setView({mode:'follow'});setAuto(!auto);setMobilePanel(false)}}
          seek={(t,stage)=>{setHighlight(stage);setMobilePanel(false);setAuto(true);setView({mode:'follow'});playback.seek(t)}}
          close={()=>{setGuide(false);onView({mode:'overview'})}}
          demo={engineering?undefined:run=>void selectDemo(run,'gudang',false,true)}/>}
        {warehouse&&!panel&&!journey&&<Summary {...selection} onView={changeCamera} view={view} selected={selected} pickerId={pickerId} targets={targets}
          overview={()=>navigate('ringkasan')} switchDemo={engineering?undefined:()=>selectDemo(summary.report?'baseline':'shift')}
          finished={playback.ended}/>}
        {panel === 'wave' && <Drawer title="Skenario wave" onClose={close}>
          <p>{title} · {kpis.ordered_units} unit</p>
          <button className="primary-action" onClick={()=>selectDemo('order','gudang',false,true)}>Ikuti pesanan #92053</button>
          <button className="secondary-action" onClick={()=>selectDemo('recovery','gudang',false,true)}>Rak alternatif · 48 unit</button>
          {(['baseline', 'alternative', 'shift'] as const).map(run =>
            <button key={run} className={`scenario-choice ${demoRun === run ? 'active' : ''}`}
              disabled={switching} aria-pressed={demoRun === run} onClick={() => selectDemo(run)}>
              <span><strong>{run === 'baseline' ? 'Baseline' : run === 'shift' ? 'Shift multi-zona' : 'Alternatif'}</strong>
              <small>{run === 'baseline' ? 'Urutan sumber' : run === 'shift' ? '3 wave · 3 picker · 72 unit' : 'Sapuan dari ujung'}</small></span><span className="radio-dot" />
            </button>)}
          {summary.report&&<button className="secondary-action" onClick={()=>navigate('eksperimen')}>Bandingkan enam strategi</button>}
          {comparison && !summary.report && <ComparisonReadout result={comparison} />}
          <code>{summary.run_id}</code>
          <a className="secondary-action" href={`${import.meta.env.BASE_URL}demo/${demoFile(demoRun)}.json`} download>
            <ArrowDownToLine size={16}/>Unduh data replay</a>
          {apiEnabled&&<button className="primary-action" onClick={() => switchMode(true)}>Buka Engineering</button>}
        </Drawer>}
        {panel === 'stock' && <Drawer title="Stok per lokasi" onClose={close}>
          <p>{title} · {timestamp(playback.time)}</p>
          {state.remainingStock.map(item => <button className="row" key={[item.location_id,item.reference,item.size].join('/')} onClick={() => onSelect(item.location_id)}>
            <span>{item.location_id}<small>{item.reference} · ukuran {item.size}</small></span><b>{item.quantity} unit</b>
          </button>)}
        </Drawer>}
        {panel === 'events' && <Drawer title="Jejak event" onClose={close}>
          {flow?.stages.some(s=>s.stage==='transfer')&&<details><summary>Aktivitas pengiriman simulasi</summary>
            {flow.stages.filter(s=>s.stage!=='unload').map((s,i)=><button key={i} className="row event" onClick={()=>playback.seek(s.start)}>
              <span>{stageLabels[s.stage]}<small>{s.actor} · {s.order?'#'+s.order:s.trip} · {s.units} unit</small></span><b>{timestamp(s.start)}</b>
            </button>)}</details>}
          <p>{events.length} event · {strategyNames[summary.scenario.strategy]}</p>
          {events.length>300 && <p>Menampilkan event di sekitar posisi waktu yang dipilih.</p>}
          {events.slice(Math.max(0,(state.currentEvent?.sequence ?? 0)-150),Math.max(300,(state.currentEvent?.sequence ?? 0)+150)).map(event => <button className="row event" key={event.sequence}
            aria-current={event.sequence === state.currentEvent?.sequence} onClick={() => playback.seek(event.sim_time_s)}>
            <span>{eventLabels[event.event_type]}<small>{pickerName(event.entity_id)}
              {'location_id' in event.payload && ' · ' + event.payload.location_id}
              {'resource' in event.payload && ' · ' + (event.payload.resource || event.payload.wave_number)}
              {event.event_type === 'PICK_COMPLETED' && ' · ' + event.payload.quantity + ' unit'}</small></span>
            <b>{format.format(event.sim_time_s)} s</b>
          </button>)}
        </Drawer>}
        {panel === 'metrics' && <Drawer title="Hasil simulasi" onClose={close}>
          <p>{title} · {strategyNames[summary.scenario.strategy]}</p>
          {summary.report && engineering && liveReplay && <a className="secondary-action"
            href={`${import.meta.env.VITE_ENGINEERING_API_BASE || '/api/v1'}/shifts/${summary.run_id}`}
            download={`shift-${summary.run_id}.json`}>Unduh replay shift</a>}
          {summary.report?.operations&&<button className="primary-action" onClick={()=>navigate('ringkasan')}>Lihat kapasitas & pemenuhan</button>}
          {summary.report && <ShiftMetrics report={summary.report} layer={layer} setLayer={value=>{setView({mode:'top'});setLayer(value);}} onPicker={onPicker}/>}
          <dl>{[
            ['Unit diserahkan', kpis.delivered_units + ' / ' + kpis.ordered_units], ['Backlog', kpis.backlog_units + ' unit'],
            ['Durasi', format.format(kpis.makespan_s) + ' s'], ['Jarak tempuh', format.format(kpis.distance_source_units)],
            ['Berjalan', format.format(kpis.walking_time_s) + ' s'], ['Picking', format.format(kpis.picking_time_s) + ' s'],
            ['Produktivitas', format.format(kpis.throughput_units_per_hour) + ' unit/jam'],
          ].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
          <p>Jarak memakai satuan koordinat sumber. Durasi mengikuti asumsi simulasi.</p>
          <code>{summary.run_id}</code>
        </Drawer>}
        {panel === 'settings' && <Drawer title="Pengaturan" onClose={close}>
          <label className="row">Mode hemat GPU<input type="checkbox" checked={eco} onChange={e=>setEco(e.target.checked)}/></label>
          <p>Mode hemat menurunkan resolusi tampilan 3D. Waktu simulasi dan perhitungan tetap sama.</p>
          <label className="row">Label lokasi<input type="checkbox" checked={labels} onChange={() => setLabels(!labels)} /></label>
          <button className="row" onClick={() => {navigate('gudang');onView({mode:'orbit'})}}>Kamera orbit</button>
          <button className="row" onClick={() => { playback.seek(0); playback.setSpeed(1); navigate('gudang'); onView({mode:'top'}); }}>Kembali ke awal</button>
          <button className="row" onClick={() => showPanel('about')}>Tentang Skenaloka</button>
        </Drawer>}
        {panel === 'about' && <Drawer title="Skenaloka" onClose={close}>
          <p>Warehouse Digital Twin · Versi 2.0 · {title}</p>
          <p>Denah menggunakan koordinat penyimpanan A–R. Area bongkar muat dan isi visual rak merupakan ilustrasi.
            Baseline memakai empat lokasi Blok M. Mode shift memakai lokasi dari wave terpilih.</p>
          <p>Data order picking v1 · Rodrigo Furlan de Assis · <a href="https://doi.org/10.17632/pf2w725pw3.1" target="_blank" rel="noreferrer">Mendeley Data</a>
            {' · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Koordinat diputar dan disesuaikan untuk visualisasi.</p>
          <p>Tekstur beton · <a href="https://polyhaven.com/a/hangar_concrete_floor" target="_blank" rel="noreferrer">Dimitrios Savva, Poly Haven</a> · CC0</p>
        </Drawer>}
        {panel==='forecast'&&<Drawer title="Kelayakan ML" onClose={close}>
          <p>Prediksi harian memerlukan kalender operasional yang terverifikasi. {data&&<>Data contoh memiliki {data.catalog.calendar.observed} hari dengan catatan dan {data.catalog.calendar.missing} hari yang belum terkonfirmasi.</>}</p>
          {apiEnabled&&<button className="primary-action" onClick={()=>{openSingle();setForecastTab(true)}}>Evaluasi model di Engineering</button>}
        </Drawer>}
        {panel==='assistant'&&!engineering&&<Drawer title="Asisten AI" onClose={close}>
          <p>Ringkasan otomatis dari data demo</p>
          <Context {...{page,bundle,data,study,locate}} time={playback.time} compare={()=>navigate('eksperimen')}/>
          {apiEnabled&&<button className="primary-action" onClick={()=>{setLiveReplay(null);setEngineering(true);showPanel('assistant')}}>Buka asisten di Engineering</button>}
        </Drawer>}
        {engineering&&<div hidden={panel!=='shift'} className="lab">
          <Drawer title="Simulasi shift" onClose={close}>
            <ShiftLab preset={preset} wide={studio} onReplay={run=>replayRun(run)}/>
          </Drawer>
        </div>}
        {engineering&&<div hidden={panel!=='lab'&&panel!=='assistant'} className="lab">
          <Drawer title={panel==='assistant'?'Asisten AI':'Engineering'} onClose={close}>
            {liveReplay && <p className="run-state">Run tersimpan</p>}
            {panel==='assistant'&&<Context {...{page,bundle,data,study,locate}} time={playback.time} compare={()=>navigate('eksperimen')}/>}
            <button className="secondary-action" onClick={()=>openStudio()}>Simulasi shift & katalog</button>
            <SimulationPanel activeTab={panel==='assistant'?'assistant':panel==='lab'?forecastTab?'forecast':'run':undefined}
              context={context} sampleShift={!liveReplay&&summary.report&&'waves' in summary.scenario?summary.scenario:undefined} shiftId={liveReplay?.summary.report?liveReplay.summary.run_id:undefined}
              onReplay={run=>replayRun(run,!run.summary.report)}/>
          </Drawer>
        </div>}
      </aside>
      {warehouse&&!mobilePanel&&!journey && <section className="glass mobile-status">
        <div>
          <strong>{view.mode==='follow'&&picker?.phase==='waiting'?pickerName(picker.id)+' · Antre':focus ? selected : title}</strong>
          <p>{playback.ended ? state.deliveredUnits + ' unit diserahkan' : state.pickedUnits + ' / ' + kpis.ordered_units + ' unit diambil'}</p>
          <progress value={state.pickedUnits} max={kpis.ordered_units} aria-label="Unit diambil" />
        </div>
        {!focus&&!engineering&&<button className="phone-demo" aria-label={summary.report?'Muat wave 33871':'Muat demo 3 wave'}
          onClick={()=>selectDemo(summary.report?'baseline':'shift')}>{summary.report?'33871':'3 wave'}</button>}
        <button className="primary-action" onClick={() => changeCamera({mode: focus ? 'top' : 'follow'})}>
          {focus ? 'Denah gudang' : 'Fokus ke picker'}
        </button>
      </section>}
      {warehouse&&focus&&!journey && <UnitChart targets={targets} selected={selected} onSelect={onSelect} />}
    </>}
    {warehouse&&<Playback bundle={bundle} playback={playback} view={view} layer={layer} expanded={expanded} onView={changeCamera}
      onLayer={next => showPanel(next === 'route' ? null : next === 'stock' ? 'stock' : 'events')}
      onExpand={() => { setExpanded(!expanded); setPanel(null); setMobilePanel(false); }} />}
  </main></HistoryProvider>;
}
