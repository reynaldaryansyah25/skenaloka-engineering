import { useEffect, useMemo, useState } from 'react';
import { api } from '../services/api/client';
import {timestamp} from './Playback';
import { Box, Crosshair, Columns3, Layers3, MapPin, Package, Scan, Search, ShoppingCart, UserRound, X } from 'lucide-react';
import type { ReplayState } from '../engine/playback/replay';
import { facility, pickerName, slots, zones, type View } from '../engine/scene/facility';
import type { ReplayBundle } from '../types/replay';

export const format = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

export function waveTargets(bundle: ReplayBundle) {
  const targets = new Map<string, number>();
  for (const event of bundle.events) {
    if (event.event_type !== 'PICK_COMPLETED') continue;
    const { location_id, quantity } = event.payload;
    targets.set(location_id, (targets.get(location_id) ?? 0) + quantity);
  }
  return [...targets].map(([id, quantity]) => ({id, quantity}));
}

type Targets = ReturnType<typeof waveTargets>;

interface Selection {
  engineering: boolean;
  bundle: ReplayBundle;
  state: ReplayState;
  onView: (view: View) => void;
  onSelect: (id: string) => void;
  onPicker: (id: string) => void;
}

function useInventory(enabled:boolean, term:string) {
  const [items,setItems]=useState<Awaited<ReturnType<typeof api.inventory>>>([]);
  useEffect(()=>{
    setItems([]);
    if (!enabled || term.length<2) return;
    let active=true;
    const timer=setTimeout(()=>void api.inventory(term).then(rows=>{if (active) setItems(rows);}).catch(()=>{}),220);
    return ()=>{active=false;clearTimeout(timer);};
  },[enabled,term]);
  return items;
}

export function Finder({ bundle, state, onView, onSelect, onPicker, engineering }: Selection) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const text = query.toLowerCase().trim();
  const inventory = useInventory(engineering && open,text);
  const pickerIds=state.pickers.map(p=>p.id).join(',');
  const results = useMemo(() => {
    if (!open) return [];
    const choices = [
      { name: 'Wave ' + bundle.summary.wave_number, extra: 'Top View', action: () => onView({mode:'top'}) },
      ...bundle.summary.initial_stock.map(item => ({
        name: item.location_id, extra: item.reference + ' · size ' + item.size, action: () => onSelect(item.location_id),
      })),
      ...pickerIds.split(',').map(id => ({
        name: pickerName(id), extra: id, action: () => onPicker(id),
      })),
      ...zones.map(area => ({name: area.title, extra: 'Zone', action: () => onView({mode:'area', area})})),
    ];
    const hits = choices.filter(choice => (choice.name + ' ' + choice.extra).toLowerCase().includes(text));
    if (text) {
      for (const slot of slots.values()) {
        if (hits.length >= 16) break;
        if (!slot.id.toLowerCase().includes(text) || hits.some(hit => hit.name === slot.id)) continue;
        hits.push({name: slot.id, extra: 'Level ' + slot.level, action: () => onSelect(slot.id)});
      }
    }
    for (const row of inventory) {
      if (!hits.some(hit=>hit.name===row.location)) hits.push({name:row.location,
        extra:row.reference+' · Source stock',action:()=>onSelect(row.location)});
    }
    return hits;
  }, [bundle, text, open, pickerIds, onPicker, onSelect, onView,inventory]);

  function choose(index: number) {
    if (!results[index]) return;
    results[index].action();
    setOpen(false);
    setQuery('');
    setHighlight(0);
  }

  return <div className={`finder glass ${open ? 'open' : ''}`}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <Search />
    <input autoFocus aria-label="Search rack, SKU or picker" placeholder="Search rack, SKU or picker" value={query}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
      onChange={event => { setOpen(true); setQuery(event.target.value); setHighlight(0); }}
      onKeyDown={event => {
        if (event.key === 'Escape') { setOpen(false); event.currentTarget.blur(); }
        if (event.key === 'Enter' && open) {event.preventDefault();choose(highlight);}
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const next = Math.max(0, Math.min(results.length - 1, highlight + (event.key === 'ArrowDown' ? 1 : -1)));
          setHighlight(next);
          event.currentTarget.parentElement?.querySelectorAll('.menu button')[next]?.scrollIntoView({block:'nearest'});
        }
      }} />
    {open && <div className="glass menu">
      {results.length ? results.map((item, index) =>
        <button key={item.name+item.extra} className={index === highlight ? 'current' : ''} onClick={() => choose(index)}>
          {item.name}<small>{item.extra}</small>
        </button>) : <p>No matching locations or tasks.</p>}
    </div>}
  </div>;
}

export function UnitChart({ targets, selected, onSelect }: { targets: Targets; selected: string; onSelect: (id: string) => void }) {
  const peak = Math.max(...targets.map(t => t.quantity), 1);
  return <section className="glass unit-chart">
    <h3>Unit per lokasi</h3>
    <div>{targets.map(({ id, quantity }) =>
      <button key={id} aria-label={id} title={id + ' · ' + quantity + ' unit'} aria-pressed={id === selected}
        onClick={() => onSelect(id)}>
        <i style={{height: 68 * quantity / peak + '%'}} />{quantity}
      </button>)}</div>
  </section>;
}

interface Panels extends Selection {
  analyze:()=>void;
  selected: string;
  view: View;
  pickerId: string;
  targets: Targets;
  finished: boolean;
  switchDemo?:()=>void;
  overview:()=>void;
}

export function Summary({ bundle, state, selected, view, pickerId, targets, onPicker, onView, finished, engineering, switchDemo, overview, analyze }: Panels) {
  const { wave_number, kpis } = bundle.summary;
  const shift = bundle.summary.report;
  const title = shift ? 'Shift · '+wave_number : 'Wave '+wave_number;
  const active = state.pickers.filter(p => p.phase !== 'done' && p.phase !== 'break').length;
  const load = state.pickers.find(item=>item.id===pickerId)?.cartUnits ?? 0;
  const tracked=state.pickers.find(item=>item.id===pickerId);
  const wait=useMemo(()=>view.mode==='follow'&&tracked?.phase==='waiting'
    ?bundle.events.find(e=>e.event_type==='WAIT_ENDED'&&e.entity_id===pickerId&&e.sim_time_s>(tracked.since??0)):undefined,
    [view.mode,tracked?.phase,tracked?.since,bundle,pickerId]);
  const current = state.remainingStock.find(item => item.location_id === selected);
  const initial = bundle.summary.initial_stock.find(item => item.location_id === selected);
  const contents = state.remainingStock.filter(item => item.location_id === selected);
  const focus = view.mode === 'rack' || view.mode === 'follow';
  const inventory=useInventory(engineering && focus && !contents.length,selected);
  const items = focus ? [
    { icon: Package, name: 'Target', value: kpis.ordered_units + ' unit' },
    { icon: UserRound, name: 'Picker aktif', value: active },
    { icon: MapPin, name: 'Lokasi', value: targets.length },
    { icon: ShoppingCart, name: 'Di troli', value: load + ' unit' },
  ] : [
    { icon: Layers3, name: 'Blok rak', value: facility.blocks },
    { icon: Box, name: 'Level', value: facility.levels },
    { icon: Scan, name: 'Lokasi', value: format.format(facility.locations) },
    { icon: Columns3, name: 'Lorong', value: facility.aisles },
  ];
  const progress = <div className="progress">
    {shift?.picking_proof&&<p className="ml-timing">Estimasi hingga staging · {timestamp(Math.round(shift.picking_proof.estimated_s))}
      {finished&&<><br/>Selesai {timestamp(Math.round(kpis.makespan_s))} · selisih {format.format(shift.picking_proof.absolute_error_s)} dtk</>}</p>}
    <div>Progres picking <b>{state.pickedUnits} / {kpis.ordered_units}</b></div>
    <progress max={kpis.ordered_units} value={state.pickedUnits} aria-label="Progres picking" />
    {shift && <p className="shift-live">{state.deliveredUnits} diserahkan · {state.pickers.filter(p=>p.phase==='waiting').length} mengantre
      {shift.provisioned.length > 0 && ' · Stok asumsi'}</p>}
    {finished && <div className="done"><span>{kpis.backlog_units ? kpis.backlog_units+' unit backlog' : 'Picker tiba di staging'}</span>
      <span data-testid="replay-delivered">{state.deliveredUnits}/{kpis.ordered_units} unit diserahkan</span>
    </div>}
  </div>;
  const selectPicker = state.pickers.length > 1 && <label className="picker-choice">Ikuti
    <select value={pickerId} onChange={event => onPicker(event.target.value)}>
      {state.pickers.map(picker => <option key={picker.id} value={picker.id}>{pickerName(picker.id)}{shift ? ' · '+({
        staging:'Staging',moving:'Berjalan',returning:'Kembali',picking:'Picking',done:'Siaga',
        waiting:'Antre',unloading:'Bongkar',break:'Istirahat',lift:'Angkat',
      })[picker.phase] : ''}</option>)}
    </select>
  </label>;
  return <>
    <section className="glass summary">
      <h2 lang="en">{focus ? (shift ? 'Shift Overview' : 'Wave Overview') : 'Warehouse Overview'}</h2>
      {focus && <p>{title} · {wait?pickerName(pickerId):'Blok '+selected.split('-')[0]}</p>}
      <div className="stats">{items.map(({icon: Icon, name, value}) =>
        <div key={name}><Icon /><div>{name}<strong>{value}</strong></div></div>)}</div>
      {focus && <>{progress}{selectPicker}</>}
    </section>
    {wait?.event_type==='WAIT_ENDED'?
      <section className="glass summary inspector queue-detail">
        <h2>Menunggu akses</h2>
        <strong>{wait.payload.resource}</strong><p>{pickerName(pickerId)} · Wave {wait.payload.wave_number}</p>
        <dl><div><dt>Mulai antre</dt><dd>{format.format(tracked?.since??0)} dtk</dd></div>
          <div><dt>Durasi antrean</dt><dd>{format.format(wait.payload.duration_s)} dtk</dd></div></dl>
        <button className="secondary-action" onClick={overview} lang="en">Back to Overview</button>
      </section>:focus ?
      <section className="glass summary inspector">
        <h2>Inspeksi rak</h2>
        <strong>{selected}</strong>
        {contents.length>1 ? <dl>{contents.map(item=><div key={item.reference+':'+item.size}><dt>{item.reference} · {item.size}</dt><dd>{item.quantity} unit</dd></div>)}</dl> : current && initial ? <>
          <p>{current.reference} · ukuran {current.size}</p>
          <dl><div><dt>Diambil</dt><dd>{initial.quantity - current.quantity} unit</dd></div>
            <div><dt>Stok tersisa</dt><dd>{current.quantity} unit</dd></div></dl>
        </> : <p>Level {slots.get(selected)?.level} · Stok di luar skenario ini.</p>}
        {inventory.length>0 && !contents.length && <details className="shift-lab"><summary>Stok sumber · Random Storage</summary>
          {inventory.filter(row=>row.location===selected).map(row=><div className="row" key={row.reference+':'+row.size}>
            <span>{row.reference} · {row.size}<small>Kelas {row.abc}</small></span><b>{row.quantity} unit</b></div>)}</details>}
        <button className="primary-action" onClick={() => onView({ mode: view.mode === 'rack' ? 'follow' : 'rack' })}>
          <Crosshair />{view.mode === 'rack' ? 'Fokus ke picker' : 'Fokus ke rak'}
        </button>
      </section> :
      <section className="glass summary wave">
        <div className="wave-heading"><small>SIMULASI PICKING</small><button onClick={overview} lang="en">Overview</button></div>
        <h2>{title}</h2>
        <p>{shift ? bundle.summary.scenario.picker_count+' picker · '+kpis.ordered_units+' unit' : 'Blok M · Level 1 · '+kpis.ordered_units+' unit'}</p>
        <dl>
          <div><dt><UserRound />Picker aktif</dt><dd>{active}</dd></div>
          <div><dt><MapPin />Lokasi picking</dt><dd>{targets.length}</dd></div>
        </dl>
        {progress}{selectPicker}
        {shift&&<button className="text-btn" onClick={analyze}>Analisis shift</button>}
        <button className="primary-action" onClick={() => onView({ mode: 'follow' })}><Crosshair />Fokus ke picker</button>
        {switchDemo&&<button className="secondary-action quick-demo" onClick={switchDemo}><Layers3/>{shift?'Wave 33871':'Demo 3 wave'}</button>}
      </section>}
  </>;
}

export function Drawer({ title, onClose, children, analysis }: {
  title:string; onClose:()=>void; children:React.ReactNode; analysis?:string
}) {
  return <section className={'glass drawer'+(analysis?' analysis-drawer':'')}>
    <div className="drawer-title" lang="en">
      {analysis ? <div><h2>{title}</h2><small lang="id">{analysis}</small></div> : <h2>{title}</h2>}
      <button aria-label="Close panel" onClick={onClose}><X /></button>
    </div>
    {children}
  </section>;
}
