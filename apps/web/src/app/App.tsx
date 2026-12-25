import { ArrowDownToLine, PackageSearch } from 'lucide-react';
import { SceneTools } from './SceneTools';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {Investigation,SupplyStudy} from '../features/insights/Investigation';
import {SensitivityPanel} from '../features/insights/SensitivityPanel';

import {chapterTime,type Chapter} from '../engine/playback/chapters';
import {api} from '../services/api/client';
import {demoPath,route,engineeringRoute,contextualHash,studyPath,studyTopic} from './routes';
import { replayAt } from '../engine/playback/replay';
import { pickerName, slots, type Layer, type View } from '../engine/scene/facility';
import { ComparisonReadout, SimulationPanel } from '../features/simulation/SimulationPanel';
import { ShiftLab } from '../features/simulation/ShiftLab';
import { ShiftMetrics } from '../features/simulation/ShiftMetrics';
import {HistoryButton, HistoryProvider} from '../features/simulation/HistoryActions';
import { Journey } from '../features/simulation/Journey';
import { track, labels as stageLabels, type Activity, cameraTarget, type CameraLock } from '../engine/playback/journey';

import { demo, demoFile, type DemoRun } from '../services/demo/client';
import { strategyNames, type Comparison, type ReplayBundle, type ReplayEvent } from '../types/replay';
import { chronology, position, type Moment } from '../engine/playback/chronology';
import { Playback, timestamp, usePlayback } from './Playback';
import { Drawer, format, Summary, UnitChart, waveTargets } from './Workspace';

import { Navigation, pages, readPage, type Page } from './Navigation';
import { timeline, type Insights } from '../features/insights/metrics';
import type { Study } from '../features/insights/Experiments';
import { Context } from '../features/insights/Context';
import {OrderContext,type StudyReturn} from '../features/insights/OrderIssue';

const WorkspacePages = lazy(()=>import('../features/insights/WorkspacePages').then(m=>({default:m.WorkspacePages})));
const apiEnabled = import.meta.env.MODE !== 'demo';

const WarehouseScene = lazy(() => import('../engine/scene/WarehouseScene').then(module => ({ default: module.WarehouseScene })));
const eventLabels: Record<ReplayEvent['event_type'], string> = {
  TRIP_ASSIGNED:'Tugas diterima', TRIP_DELIVERED:'Troli diserahkan', UNLOADING:'Bongkar troli',
  WAIT_STARTED:'Masuk antrean', WAIT_ENDED:'Selesai antre', BREAK_STARTED:'Istirahat',
  BREAK_ENDED:'Selesai istirahat', LIFT_STARTED:'Alat angkat',
  WAVE_ASSIGNED: 'Wave diterima', MOVE_STARTED: 'Berangkat', MOVE_COMPLETED: 'Tiba di simpul',
  PICK_STARTED: 'Mulai picking', PICK_COMPLETED: 'Stok diambil', WAVE_COMPLETED: 'Tiba di staging',
};

type Panel = 'wave' | 'events' | 'metrics' | 'settings' | 'about' | 'assistant' | 'forecast' | 'stock' | 'lab' | 'shift';

function readSetting(key:string,fallback:boolean){
  try{
    const stored=localStorage.getItem('skenaloka.'+key);
    return stored===null?fallback:stored==='true';
  }catch{return fallback}
}

export default function App() {
  const requestId=useRef(0);
  const [forecastTab,setForecastTab]=useState(false);
  const [page,setPage]=useState<Page>(readPage);
  const [lastStudy,setLastStudy]=useState<StudyReturn>();
  const [topic,setTopic]=useState('picking');
  const [study,setStudy]=useState<Study>('route');
  const [preset,setPreset]=useState<{id:Study|'catalog'|'durasi'}>();
  const [data,setData]=useState<Insights>();
  const [dataError,setDataError]=useState('');
  const [engineering, setEngineering] = useState(false);
  const [demoRun, setDemoRun] = useState<DemoRun>('baseline');
  const [switching, setSwitching] = useState(false);
  const [publicReplay, setPublicReplay] = useState<ReplayBundle | null>(null);
  const [liveReplay, setLiveReplay] = useState<ReplayBundle | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [loadError, setLoadError] = useState('');
  const [previewView, setPreviewView]=useState<View>({mode:'overview'});
  const [view, setView] = useState<View>({mode:'overview'});
  const [guide,setGuide]=useState(false);
  const [auto,setAuto]=useState(false);
  const [lock,setLock]=useState<CameraLock>();
  const [highlight,setHighlight]=useState<Activity>();
  const [orderId,chooseOrder]=useState('');
  const [rackId, setRackId] = useState('M-07-13');
  const [pickerId, setPickerId] = useState('picker-1');
  const [layer, setLayer] = useState<Layer>('route');
  const [panel, setPanel] = useState<Panel | null>(null);
  const [modeMenu, setModeMenu] = useState(false);
  const [mobilePanel, setMobilePanel] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [eco,setEco]=useState(()=>readSetting('eco',false));
  const [labels, setLabels] = useState(()=>readSetting('labels',true));
  useEffect(()=>{
    try{
      localStorage.setItem('skenaloka.eco',String(eco));
      localStorage.setItem('skenaloka.labels',String(labels));
    }catch{/* Some private browsing sessions disallow storage. */}
  },[eco,labels]);
  const opener=useRef<HTMLElement|null>(null);
  useEffect(()=>{
    if(!panel||panel==='lab'||panel==='shift'){
      if(opener.current?.isConnected)opener.current.focus({preventScroll:true});
      opener.current=null;
      return;
    }
    opener.current??=document.activeElement as HTMLElement;
    if(panel==='assistant') document.querySelector('.sidebar')?.scrollTo(0,0);
    document.querySelector<HTMLButtonElement>('.sidebar > .drawer .drawer-title button, .sidebar > .lab:not([hidden]) .drawer-title button')?.focus({preventScroll:true});
  },[panel]);
  const bundle = engineering ? liveReplay ?? publicReplay : publicReplay;
  const playback = usePlayback(bundle?.summary.kpis.makespan_s ?? 0,page==='gudang');
  const state = useMemo(() => bundle && replayAt(bundle, playback.time), [bundle, playback.time]);
  const targets = useMemo(() => bundle ? waveTargets(bundle) : [], [bundle]);

  useEffect(() => {
    function restore(event?:HashChangeEvent){
      const hash=contextualHash(window.location.hash,apiEnabled);
      if(hash!==window.location.hash)window.history.replaceState(null,'',hash);
      const home=!hash||hash==='#ringkasan';
      const {run,queue,tour}=route(home?'#ringkasan/order':hash);
      setPage(readPage());setPanel(null);setMobilePanel(false);setExpanded(false);setLayer('route');setModeMenu(false);
      const ref=apiEnabled?engineeringRoute(hash):undefined;
      if(readPage()==='eksperimen'&&!ref?.studio){
        setTopic(studyTopic(hash));
        if(!ref&&event)setEngineering(false);
      }
      if(hash==='#eksperimen/shift/durasi'||hash==='#simulasi/shift/durasi')setPreset({id:'durasi'});
      if(ref){
        const request=++requestId.current;
        setEngineering(true);setLoadError('');setSwitching(true);
        if(ref.studio){setPanel(ref.kind==='shift'?'shift':'lab');setForecastTab(false)}
        const saved=ref.studio?undefined:ref.kind==='shift'?api.openShift(ref.id):api.replay(ref.id);
        void Promise.all([demo.replay('baseline'),saved]).then(([base,replay])=>{
          if(requestId.current!==request)return;
          setPublicReplay(base);setDemoRun('baseline');
          if(replay){
            applyRun(replay);
            const order=window.history.state?.orderId;
            if(order&&readPage()==='gudang'){
              followOrder(order);
              const chapter=window.history.state?.chapter;
              if(chapter&&replay.summary.report?.flow)playback.seek(chapterTime(replay.summary.report.flow,chapter,order));
            }
            else chooseOrder(order??'');
          }
        }).catch(()=>{
          if(requestId.current!==request)return;
          setLiveReplay(null);setLoadError('Simulasi tidak tersedia. Periksa koneksi atau buka riwayat.');
        }).finally(()=>{if(requestId.current===request)setSwitching(false)});
        return;
      }
      if(readPage()==='gudang'||readPage()==='ringkasan'||!event)
        void selectDemo(run,undefined,queue,tour,{restoring:true,order:window.history.state?.orderId,chapter:window.history.state?.chapter});
    }
    restore();
    window.addEventListener('hashchange',restore);
    return ()=>{requestId.current++;window.removeEventListener('hashchange',restore)};
  }, []);

  const flow=bundle?.summary.report?.flow;
  const moments=useMemo(()=>bundle?chronology(bundle):[],[bundle]);
  const cursor=position(moments,playback.time);
  function visit(m:Moment,inspect=false){
    const focus='scan'in m?m.scan:'stage'in m&&!m.done?m.stage:undefined;
    const target=focus?.order||flow?.picks.find(p=>p.trip===focus?.trip)?.order;
    if(focus&&target&&(inspect||auto)){
      if(inspect) {setLock(undefined);chooseOrder(target);setAuto(true);setGuide(true);setView({mode:'follow'});showPanel(null)}
      setHighlight(focus);
    }else setHighlight(undefined);
    playback.seek(m.time);
  }
  const journey=useMemo(()=>guide&&flow?track(flow,orderId,playback.time,highlight):null,[guide,flow,orderId,playback.time,highlight]);
  const target=auto&&journey&&flow?cameraTarget(journey,flow,playback.time,lock):undefined;
  const following=target?.picker??pickerId;
  const pickerStops=useMemo(()=>bundle?.events.filter(e=>e.entity_id===following&&e.event_type==='PICK_STARTED')??[],[bundle,following]);
  useEffect(()=>{
    let active=true;
    demo.insights().then(d=>{if(active)setData(d)}).catch(()=>{if(active)setDataError('Data studi kasus gagal dimuat. Muat ulang halaman.')});
    return ()=>{active=false};
  },[]);

  useEffect(() => {
    demo.comparison().then(setComparison).catch(() => setComparison(null));
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape'||document.querySelector('dialog[open]')) return;
      const ref=apiEnabled?engineeringRoute(window.location.hash):undefined;
      if(ref?.studio&&!document.querySelector('.scrim'))return;
      setExpanded(false);
      setPanel(ref?.studio?ref.kind==='shift'?'shift':'lab':null);
      setLayer('route');
      setMobilePanel(false);
      setModeMenu(false);
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, []);

  const onView = useCallback((next: View) => {
    setLock(undefined);setAuto(false);setView(next);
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
  const studio=(page==='eksperimen'||page==='simulasi')&&(panel==='shift'||panel==='lab');
  const currentPage=studio?'simulasi':page;
  useEffect(()=>{
    document.title=pages[currentPage].label+' · Skenaloka';
    document.querySelector('title')?.setAttribute('lang','en');
  },[currentPage]);
  function changeTopic(value:string){
    setTopic(value);
    if(page==='eksperimen'&&!studio){
      const run=engineering&&liveReplay?.summary.report?liveReplay.summary.run_id:undefined;
      window.history.replaceState({orderId},'',studyPath(value,run));
    }
  }
  function openStudy(value:string,order=''){
    const run=engineering&&liveReplay?.summary.report?liveReplay.summary.run_id:undefined;
    window.history.pushState({orderId:order},'',studyPath(value,run));
    chooseOrder(order);setTopic(value);setPage('eksperimen');showPanel(null);
    document.querySelector('main.workspace')?.scrollTo(0,0);
  }
  function navigate(next:Page,run:DemoRun=demoRun,queue=false,live=engineering&&!!liveReplay,saved=liveReplay) {

    if(next==='eksperimen')setTopic('picking');
    if(next==='ringkasan'){setPreviewView({mode:'overview'});document.querySelector('.page-scroll')?.scrollTo(0,0)}
    const hash=live&&saved&&(next==='gudang'||next==='ringkasan')?
      '#'+next+'/'+(saved.summary.report?'shift':'wave')+'/'+saved.summary.run_id:
      next==='gudang'&&!live?demoPath(run,queue):'#'+next+(next==='ringkasan'&&!live?'/'+run:'');
    if(window.location.hash!==hash)window.history.pushState(orderId&&saved===liveReplay&&run===demoRun?{orderId}:null,'',hash);
    setPage(next);
    showPanel(null);
    if(next==='gudang'&&warehouse)onView({mode:'overview'});
  }

  function navigateHome(){
    navigate('ringkasan');
  }
  function results(){
    navigate('ringkasan');
    window.history.replaceState({...window.history.state,detail:true},'',location.hash);
  }
  function switchMode(next:boolean) {
    setGuide(false);setAuto(false);
    if (next!==engineering) {
      playback.seek(0);setEngineering(next);setPickerId('picker-1');
      setView({mode:'overview'});
      setRackId((next?liveReplay??publicReplay:publicReplay)?.summary.initial_stock[0]?.location_id??'M-07-13');
    }
    navigate(next?'ringkasan':'gudang',demoRun,false,next&&!!liveReplay);
  }
  function locate(id:string,t=playback.time){
    setGuide(false);navigate('gudang');playback.seek(t);onPicker(id);
  }
  function goStudio(kind:'shift'|'wave',duration=false){
    if(!apiEnabled)return;
    requestId.current++;setSwitching(false);setLoadError('');
    if(!engineering)setLiveReplay(null);
    const hash='#simulasi/'+kind+(duration?'/durasi':'');
    if(location.hash!==hash)window.history.pushState(null,'',hash);
    setPage('simulasi');setEngineering(true);
    showPanel(kind==='shift'?'shift':'lab');
    document.querySelector('main.workspace')?.scrollTo(0,0);
  }
  function openStudio(id?:Study|'catalog'|'durasi') {
    if(!apiEnabled)return;
    if(id)setPreset({id});
    goStudio('shift',id==='durasi');
  }
  function openSingle(){
    goStudio('wave');
  }
  function applyRun(run:ReplayBundle){
    setEngineering(true);chooseOrder('');setView({mode:'overview'});
    setLock(undefined);setHighlight(undefined);setGuide(false);setAuto(false);setLiveReplay(run);playback.seek(0);setPickerId('picker-1');
    setRackId(waveTargets(run)[0]?.id??'M-07-13');
  }
  function replayRun(run:ReplayBundle,order?:string){
    requestId.current++;setSwitching(false);setLoadError('');applyRun(run);
    navigate('gudang','baseline',false,true,run);
    if(order)followOrder(order);
  }
  function followOrder(order:string){
    window.history.replaceState({orderId:order},'',window.location.hash);
    chooseOrder(order);setGuide(true);setAuto(true);setView({mode:'follow'});
  }
  async function selectDemo(run:DemoRun,where?:Page,queue=false,tour=false,
                            {restoring=false,order,chapter}:{restoring?:boolean;order?:string;chapter?:Chapter}={}) {
    const request=++requestId.current;
    setSwitching(true);
    try {
      const replay=!restoring&&run===demoRun&&publicReplay?publicReplay:await demo.replay(run);
      if(requestId.current!==request)return;
      setPublicReplay(replay);setLoadError('');setDemoRun(run);setPickerId('picker-1');
      if(restoring||engineering&&liveReplay)setEngineering(false);
      setView({mode:'overview'});setRackId(waveTargets(replay)[0]?.id??'M-07-13');
      playback.seek(0);setLock(undefined);setHighlight(undefined);setGuide(tour);setAuto(tour);chooseOrder('');
      if(run==='wave-lengkap'||run==='pesanan-lengkap')chooseOrder('89518');
      if(where)navigate(where,run,queue,false);
      else if(!restoring&&warehouse&&window.location.hash!==demoPath(run))
        window.history.pushState(null,'',demoPath(run));
      if((tour||chapter)&&order)followOrder(order);
      else if(order)chooseOrder(order);
      if(tour){setAuto(true);setEngineering(false);setView({mode:'follow'});if(!chapter)playback.start()}
      if(chapter&&replay.summary.report?.flow){
        const t=chapterTime(replay.summary.report.flow,chapter,order);
        window.history.replaceState({...window.history.state,chapter},'',window.location.hash);
        playback.seek(t);
        if(chapter==='storage'){setAuto(false);setView({mode:'overview'});setGuide(false)}
      }else if(queue){
        const first=timeline(replay).waits[0];
        if(first){setPickerId(first.picker);setView({mode:'follow'});playback.seek(first.start)}
      }else if(!tour&&run!=='baseline'&&((restoring&&readPage()==='gudang')||where==='gudang')){
        playback.start();
      }
    } catch {if(requestId.current===request)setLoadError('Skenario gagal dimuat. Pilih lagi untuk mencoba kembali.')}
    finally {if(requestId.current===request)setSwitching(false)}
  }
  function startTour(chapter?:Chapter) {
    if(!bundle)return;
    const order=flow?.orders.find(o=>o.id===orderId)??flow?.orders[0];
    const canFollow=chapter!=='storage'&&!!flow&&!!order;
    const t=chapter&&flow?chapterTime(flow,chapter,order?.id):0;
    setLock(undefined);setHighlight(undefined);setAuto(canFollow);setGuide(canFollow);
    setView({mode:canFollow?'follow':'overview'});
    navigate('gudang');
    if(canFollow)followOrder(order.id);
    window.history.replaceState({...window.history.state,chapter},'',location.hash);
    if(chapter)playback.seek(t);
    else playback.start();
  }
  function openChapter(chapter:Chapter){
    void selectDemo('order','gudang',false,true,{chapter});
  }
  const missingRun=loadError&&apiEnabled&&engineeringRoute(location.hash);
  if(missingRun&&!missingRun.studio)return <main className="loading">
    <p role="alert">{loadError}</p>
    <button className="primary-action" onClick={()=>{location.hash='eksperimen/'+missingRun.kind+'/riwayat'}}>Kembali ke riwayat</button>
    <button className="secondary-action" onClick={()=>{location.hash='galeri'}} lang="en">{pages.galeri.label}</button>
  </main>;
  if (!bundle || !state || (switching&&page==='eksperimen'&&topic==='pesanan')) return <div className="loading" role="status">
    {loadError || 'Memuat gudang…'}
    {loadError && <button className="primary-action" onClick={() => window.location.reload()}>Muat ulang</button>}
  </div>;

  const { summary } = bundle;
  const { kpis } = summary;
  const title = summary.report ? 'Shift · '+summary.wave_number : 'Wave '+summary.wave_number;
  const picker = state.pickers.find(item => item.id === following) ?? state.pickers[0];
  const lastPick = picker?.movement?.payload.phase === 'to_pick'
    ? pickerStops.find(event=>event.sim_time_s>=playback.time)
    : pickerStops.filter(event => event.sim_time_s <= playback.time).at(-1) ?? pickerStops[0];
  const tracking = !lock&&auto&&journey?.active&&!journey.now ? journey.active.location : lastPick?.event_type === 'PICK_STARTED' ? lastPick.payload.location_id : targets[0]?.id;
  const selected = view.mode === 'follow' ? tracking ?? rackId : rackId;
  const selectedNode = bundle.layout.locations.find(node => node.id === selected) ?? slots.get(selected)!;
  const focus = view.mode === 'follow' || view.mode === 'rack';
  const selection = {bundle, state, onView, onSelect, onPicker, engineering};
  const close = () => {
    const ref=apiEnabled?engineeringRoute(location.hash):undefined;
    if(studio)navigate('eksperimen');
    else if(ref?.studio)showPanel(ref.kind==='shift'?'shift':'lab');
    else showPanel(null);
  };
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
    setLock(undefined);setHighlight(peak);chooseOrder(order);navigate('gudang');setGuide(true);setAuto(true);setView({mode:'follow'});
    playback.seek((peak.start+peak.end)/2);
  }

  function toggleTool(id:'network'|'labels'|'wave'|'shift'|'metrics') {
    if(id==='network'){
      const toggle=layer!=='network'; onView({mode:'top'});setLayer(toggle?'network':'route');return;
    }
    if(id==='labels'){setLabels(!labels);return}
    if (id === 'shift') return openStudio();
    if(id==='wave'&&engineering)return openSingle();
    const next=id;
    showPanel(panel === next ? null : next);
  }

  const analysisSummary=panel==='assistant'?<Context {...{page,bundle,data,topic,study,locate}} time={playback.time} compare={()=>{changeTopic('picking');setStudy('route');navigate('eksperimen')}}/>:undefined;
  const assistant=()=>{playback.seek(playback.time);showPanel(panel==='assistant'?null:'assistant')};
  const context=[pages[page].label, page==='data'?'Katalog · '+data?.catalog.waves+' wave':page==='eksperimen'?'Kasus '+(topic==='picking'?study:topic):'',title,strategyNames[summary.scenario.strategy],
    kpis.delivered_units+'/'+kpis.ordered_units+' unit',format.format(kpis.makespan_s)+' dtk'].filter(Boolean).join(' · ');
  const scene=(preview:boolean)=><Suspense fallback={<div className="scene-loading">Memuat gudang…</div>}>
    <WarehouseScene eco={eco} {...selection} onSelect={preview?focusRack:onSelect}
      onZone={preview?startTour:undefined} orderId={orderId}
      stationFocus={preview?undefined:target?.station} parked={!preview&&target?.parked} time={playback.time} view={preview?previewView:view} selected={selectedNode}
      pickerId={following} expanded={expanded} layer={preview?'route':layer} labels={labels&&!preview} guided={!preview&&!!journey&&auto} preview={preview}/>
  </Suspense>;
  function archived(ids?:string[]){
    setLastStudy(undefined);
    if(!liveReplay||(ids&&!ids.includes(liveReplay.summary.run_id)))return;
    const ref=apiEnabled?engineeringRoute(location.hash):undefined;
    if(ref&&!ref.studio)window.history.replaceState(null,'','#'+page);
    setLiveReplay(null);
    if(!engineering)return;
    playback.seek(0);setGuide(false);setAuto(false);setLock(undefined);setHighlight(undefined);
    setView({mode:'overview'});setPickerId('picker-1');chooseOrder('');setLayer('route');
    setRackId(publicReplay?waveTargets(publicReplay)[0]?.id??'M-07-13':'M-07-13');
  }
  function focusRack(id:string){
    setGuide(false);setAuto(false);setHighlight(undefined);navigate('gudang');onSelect(id);
  }
  return <HistoryProvider onArchive={archived}><OrderContext.Provider value={{
    run:summary.run_id, live:engineering&&!!liveReplay, focusRack, openStudy,
    previous:lastStudy?.selected===window.history.state?.trialId?lastStudy:undefined,
    remember:result=>{
      // Keep results in memory. Browser history only needs navigation references.
      setLastStudy(result);
      const {run_id,order}=result.study.diagnosis;
      window.history.replaceState({trialId:result.selected,orderId:order.order_id},'',
        studyPath('pesanan',engineering?run_id:undefined));
    }
  }}><main className={`workspace page-${page} ${warehouse?'warehouse':'analytics'} ${focus?'focused':''} ${expanded?'expanded':''} ${studio?'studio':''}`}>
    {!expanded&&<Navigation page={currentPage} home={navigateHome} api={apiEnabled} engineering={engineering} menu={modeMenu} open={setModeMenu}
      changeMode={switchMode} navigate={next=>{
        if(next==='simulasi'&&apiEnabled){openStudio();return}
        navigate(next);
      }} settings={()=>showPanel(panel==='settings'?null:'settings')}
      info={warehouse&&!journey?()=>{if(mobilePanel)close();else setMobilePanel(true)}:undefined}/>}
    {loadError&&<div className="app-error" role="alert">{loadError}</div>}
    {warehouse?<><h1 className="sr-only" lang="en">{pages.gudang.label}</h1>
      <div className="viewport" data-testid="warehouse-viewport">{scene(false)}</div></>:
      <div className="page-scroll" key={page+String(studio)}>
        <Suspense fallback={<div className="scene-loading">Memuat halaman…</div>}>
          <WorkspacePages {...{page,topic,changeTopic,study,setStudy,bundle,state,data,engineering,studio,locate,navigate,assistant,close}}
            tour={startTour} zone={openChapter} singleStudio={panel==='lab'} inspect={inspectConstraint} currentOrder={orderId} replay={replayRun}
            mapLayer={value=>{navigate('gudang');setAuto(false);setGuide(false);setLayer(value);setView({mode:'top'})}}
            available={apiEnabled} live={!!liveReplay&&engineering} demo={demoRun} error={dataError}
            time={playback.time} model={scene(true)} camera={previewView.mode} changePreview={mode=>setPreviewView({mode})} seek={playback.seek} rack={focusRack}
            sample={key=>selectDemo(key,'ringkasan')} select={selectDemo} single={openSingle} start={openStudio}
            forecast={()=>showPanel('forecast')}/>
        </Suspense>
      </div>}
    {!expanded && <>
      {warehouse&&<>
      {!panel&&engineering&&liveReplay&&<button className="glass run-link" onClick={()=>goStudio(summary.report?'shift':'wave')}>
        <strong>Run tersimpan</strong> · {summary.run_id.slice(0,8)} · Kembali ke eksperimen
      </button>}
      {!panel&&(!engineering||flow||['heat','traffic','queue'].includes(layer))&&(['heat','traffic','queue'].includes(layer)?<button className="glass tour-launch" onClick={()=>setLayer('route')}>
        {layer==='heat'?'Unit per rak':layer==='traffic'?'Kunjungan lorong':Object.entries(summary.report?.resources??{}).some(([key,v])=>summary.report?.corridors[key]&&v.wait_s>0)?'Antrean lorong':'Lorong tanpa antrean'} · Tutup peta ×</button>:<button className={'glass tour-launch'+(journey?' compact-tour':'')} aria-expanded={journey&&!playback.ended?mobilePanel:undefined} onClick={()=>{
        if(journey){if(playback.ended)results();else setMobilePanel(!mobilePanel);return}
        if(flow){chooseOrder('');onView({mode:'follow'});setAuto(true);setGuide(true);playback.seek(0)}
        else void selectDemo('order','gudang',false,true);
      }}><PackageSearch size={17}/>{journey?playback.ended?'Lihat hasil simulasi':<><span>#{journey.order.id} · {journey.status}</span><b>{mobilePanel?'Ringkas':'Detail'}</b></>:flow?'Lacak pesanan':'Demo terpandu'}</button>)}
      <SceneTools selection={{...selection,onView:changeCamera}} {...{view,layer,labels,auto,lock,journey}} available={apiEnabled}
        agv={'waves' in summary.scenario&&summary.scenario.transfer_mode==='agv'} action={toggleTool}
        onLayer={next=>showPanel(next==='route'?null:next==='stock'?'stock':'events')}
        pin={value=>{showPanel(null);setLock(value);setAuto(true);setView({mode:'follow'})}}/></>}
      {!warehouse&&panel&&!studio&&<button aria-label="Kembali ke halaman" className="scrim" onClick={close}/>}
      <aside hidden={!warehouse&&!panel} className={`sidebar ${mobilePanel?'mobile-open':''}`}>
        {warehouse&&!panel&&journey&&flow&&<Journey scenario={'waves' in summary.scenario?summary.scenario:undefined} flow={flow} j={journey} time={playback.time} auto={auto}
          key={summary.run_id} lock={lock} ended={playback.ended} results={results}
          choose={id=>{setLock(undefined);setHighlight(undefined);chooseOrder(id);setAuto(true);setView({mode:'follow'});setMobilePanel(false)}}
          seek={(t,stage)=>{setLock(undefined);setHighlight(stage);setMobilePanel(false);setAuto(true);setView({mode:'follow'});playback.seek(t)}}
          close={()=>{setGuide(false);onView({mode:'overview'})}}
          />}
        {warehouse&&!panel&&!journey&&<Summary analyze={assistant} {...selection} onView={changeCamera} view={view} selected={selected} pickerId={pickerId} targets={targets}
          overview={()=>navigate('ringkasan')} switchDemo={engineering?undefined:()=>selectDemo(summary.report?'baseline':'shift')}
          finished={playback.ended}/>}
        {panel === 'wave' && <Drawer title="Wave Scenario" onClose={close}>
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
        {panel === 'stock' && <Drawer title="Inventory by Location" onClose={close}>
          <p>{title} · {timestamp(playback.time)}</p>
          {state.remainingStock.map(item => <button className="row" key={[item.location_id,item.reference,item.size].join('/')} onClick={() => onSelect(item.location_id)}>
            <span>{item.location_id}<small>{item.reference} · ukuran {item.size}</small></span><b>{item.quantity} unit</b>
          </button>)}
        </Drawer>}
        {panel === 'events' && <Drawer title="Event Log" onClose={close}>
          <p>{moments.length} event · {strategyNames[summary.scenario.strategy]}</p>
          {moments.length>300 && <p>Aktivitas di sekitar posisi waktu yang dipilih.</p>}
          {moments.slice(Math.max(0,cursor-150),Math.max(300,cursor+150)).map((m,i)=>{
            let label,detail;
            if('scan'in m){
              label='Pindai barcode';detail='#'+m.scan.order+' · '+m.scan.location+' · '+m.scan.trip;
            }else if('stage'in m){
              const s=m.stage;
              label=stageLabels[s.stage]+(m.done?' selesai':'');
              detail=s.actor+' · '+(s.order?'#'+s.order:s.trip)+' · '+s.units+' unit';
            }else{
              const e=m.event,p=e.payload;
              label=eventLabels[e.event_type];
              detail=pickerName(e.entity_id)+('location_id'in p?' · '+p.location_id:'')+
                ('resource'in p?' · '+(p.resource||p.wave_number):'')+('quantity'in p&&p.quantity?' · '+p.quantity+' unit':'');
            }
            return <button className="row event" key={i} aria-current={Math.abs(m.time-playback.time)<1e-5} onClick={()=>visit(m,true)}>
              <span>{label}<small>{detail}</small></span><b>{format.format(m.time)} s</b>
            </button>
          })}
        </Drawer>}
        {panel === 'metrics' && <Drawer title="Simulation Results" onClose={close}>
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
        {panel === 'settings' && <Drawer title="Settings" onClose={close}>
          <label className="row" lang="en">GPU Power Saving<input type="checkbox" checked={eco} onChange={e=>setEco(e.target.checked)}/></label>
          <p>Mode hemat menurunkan resolusi tampilan 3D dan bayangan. Waktu simulasi dan perhitungan tetap sama.</p>
          <label className="row" lang="en">Location Labels<input type="checkbox" checked={labels} onChange={() => setLabels(!labels)} /></label>
          <button className="row" onClick={() => {navigate('gudang');onView({mode:'orbit'})}} lang="en">Orbit Camera</button>
          <button className="row" onClick={() => { playback.seek(0); playback.setSpeed(1); navigate('gudang'); onView({mode:'top'}); }} lang="en">Reset View</button>
          {apiEnabled&&engineering&&<section className="history-settings">
            <h3>Riwayat simulasi</h3>
            <p>Kelola seluruh simulasi satu wave dan shift di Engineering. Demo bawaan tetap tersedia.</p>
            <HistoryButton action="archive_all"/>
            <HistoryButton action="empty_trash"/>
          </section>}
          <button className="row" onClick={() => showPanel('about')} lang="en">About Skenaloka</button>
        </Drawer>}
        {panel === 'about' && <Drawer title="Skenaloka" onClose={close}>
          <p>Warehouse Digital Twin · Pratinjau 2.1 · {title}</p>
          <p>Denah menggunakan koordinat penyimpanan A–R. Karton pada rak aktif mengikuti saldo simulasi. Stok besar dikelompokkan. Rak lain dan area bongkar muat bersifat ilustratif.
            Baseline memakai empat lokasi Blok M. Mode shift memakai lokasi dari wave terpilih.</p>
          <p>Data order picking v1 · Rodrigo Furlan de Assis · <a href="https://doi.org/10.17632/pf2w725pw3.1" target="_blank" rel="noreferrer">Mendeley Data</a>
            {' · '}<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Koordinat diputar dan disesuaikan untuk visualisasi.</p>
          <p>Tekstur beton · <a href="https://polyhaven.com/a/hangar_concrete_floor" target="_blank" rel="noreferrer">Dimitrios Savva, Poly Haven</a> · CC0</p>
        </Drawer>}
        {panel==='forecast'&&<Drawer title="Daily Forecast Readiness" onClose={close}>
          <p>Prediksi harian memerlukan kalender operasional yang terverifikasi. {data&&<>Data contoh memiliki {data.catalog.calendar.observed} hari dengan catatan dan {data.catalog.calendar.missing} hari yang belum terkonfirmasi.</>}</p>
          {apiEnabled&&<button className="primary-action" onClick={()=>{openSingle();setForecastTab(true)}}>Evaluasi model di Engineering</button>}
        </Drawer>}
        {panel==='assistant'&&!engineering&&<Drawer title="Simulation Analysis" analysis="Rekaman demo" onClose={close}>
          {analysisSummary}
          {data&&['suggestion','deficit','recovery'].includes(demoRun)&&<Investigation data={data} open={id=>void selectDemo(id,'gudang',false,true)}/>}
          {data&&['shortfall','replenish','redistribute'].includes(demoRun)&&<SupplyStudy data={data} open={id=>void selectDemo(id,'gudang',false,true)}/>}
          {data&&['manual','automated'].includes(demoRun)&&<SensitivityPanel result={data.sensitivity}/>}
          {apiEnabled&&<button className="primary-action" onClick={()=>{setLiveReplay(null);setEngineering(true);showPanel('assistant')}}>Analisis di Engineering</button>}
        </Drawer>}
        {engineering&&<div hidden={panel!=='shift'} className="lab">
          <Drawer title="Shift Simulation" onClose={close}>
            <ShiftLab preset={preset} wide={studio} onReplay={run=>replayRun(run)}/>
          </Drawer>
        </div>}
        {engineering&&<div hidden={panel!=='lab'&&panel!=='assistant'} className="lab">
          <Drawer title={panel==='assistant'?'Simulation Analysis':'Engineering'} onClose={close}
            analysis={panel==='assistant'?(liveReplay?'Simulasi pribadi · '+summary.run_id.slice(0,8):'Rekaman demo'):undefined}>
            {liveReplay&&panel!=='assistant'&&<p className="run-state">Simulasi pribadi · {liveReplay.summary.run_id.slice(0,8)}</p>}
            <SimulationPanel summary={analysisSummary} openTool={tool=>{
              if(tool==='shift') openStudio();
              else { openSingle(); setForecastTab(tool==='forecast'); }
            }}
              activeTab={panel==='assistant'?'assistant':panel==='lab'?forecastTab?'forecast':'run':undefined}
              context={context} sampleShift={!liveReplay&&summary.report&&'waves' in summary.scenario?summary.scenario:undefined} shiftId={liveReplay?.summary.report?liveReplay.summary.run_id:undefined}
              onReplay={replayRun}/>
          </Drawer>
        </div>}
      </aside>
      {warehouse&&!mobilePanel&&!journey && <section className="glass mobile-status">
        <div>
          <strong>{view.mode==='follow'&&picker?.phase==='waiting'?pickerName(picker.id)+' · Antre':focus ? selected : title}</strong>
          <p>{playback.ended ? state.deliveredUnits + ' unit diserahkan' : state.pickedUnits + ' / ' + kpis.ordered_units + ' unit diambil'}</p>
          {summary.report?.picking_proof&&<p className="phone-estimate">{playback.ended?
            'Selisih '+format.format(summary.report.picking_proof.absolute_error_s)+' dtk':
            'Estimasi '+timestamp(Math.round(summary.report.picking_proof.estimated_s))}</p>}
          <progress value={state.pickedUnits} max={kpis.ordered_units} aria-label="Unit diambil" />
        </div>
        {!focus&&!engineering&&<button className="phone-demo" aria-label={summary.report?'Muat wave 33871':'Muat demo 3 wave'}
          onClick={()=>selectDemo(summary.report?'baseline':'shift')}>{summary.report?'33871':'3 wave'}</button>}
        <button className="primary-action" onClick={() => changeCamera({mode: focus ? 'top' : 'follow'})}>
          {focus ? 'Denah gudang' : 'Fokus ke picker'}
        </button>
      </section>}
    </>}
    {warehouse&&<div className="replay-layout">
      {!expanded&&focus&&!journey&&<UnitChart targets={targets} selected={selected} onSelect={onSelect} />}
      {!switching&&<Playback moments={moments} visit={visit} bundle={bundle} playback={playback} expanded={expanded}
        onExpand={() => { setExpanded(!expanded); setPanel(null); setMobilePanel(false); }} />}
    </div>}
  </main></OrderContext.Provider></HistoryProvider>;
}
