import {FieldCheck} from './FieldCheck';
import {Planning,RiskPanel} from './Planning';
import {Review,PlanStrip} from './Review';
import { useEffect, useState } from 'react';
import {SensitivityPanel} from '../insights/SensitivityPanel';
import { Policies } from './Policies';
import {useHistoryActions} from './HistoryActions';
import { Library, WaveInspector } from './Library';
import { api } from '../../services/api/client';
import { strategyNames, type ReplayBundle } from '../../types/replay';
import type { Catalog, Recommendation, ShiftInput, Trial } from '../../types/shift';
import { ComparisonBars, type Study } from '../insights/Experiments';
import { format } from '../../app/Workspace';

const defaults: ShiftInput = {
  waves: ['33871', '33168', '33169'], picker_count: 3, cart_capacity_units: 24, strategy: 'source_order',
  walking_speed_source_units_per_s: 10, pick_time_s_per_unit: 2, stock_policy: 'strict', dispatch: 'batch',
  release_interval_s: 0, shift_duration_s: 28800, aisle_capacity: 1, staging_capacity: 1,
  lift_count: 1, lift_time_s: 15, unload_s: 8, break_after_s: 0, break_stagger_s: 0, break_duration_s: 900,
  active_wave_limit:0,second_staging:false,adaptive_staging:false,stagger_s:0,packing_stop_s:200,packing_resume_after_s:0,transfer_mode:'manual',agv_s:14,
  outbound_enabled:false,transfer_s:24,sort_s_per_unit:2,qc_s_per_unit:1.5,pack_s:18,packers:1,stage_s:10,load_s:12,
  closed: [], outbound: [], priority: [], slotting: false, pilot: [],
};
function stockTest(all:Catalog):ShiftInput {
  return {...defaults,waves:all.items.map(w=>w.number),picker_count:10,release_interval_s:300,
    break_after_s:14400,stock_policy:'backlog',aisle_capacity:2};
}
const statusNames = {ready:'Stok cukup', scenario:'Stok kurang', blocked:'Tertahan'};
const advanced = [
  ['walking_speed_source_units_per_s','Kecepatan · unit/s',0.1,1000], ['pick_time_s_per_unit','Picking · s/unit',0.1,120],
  ['aisle_capacity','Kapasitas lorong',1,24], ['staging_capacity','Kapasitas staging',1,24],
  ['unload_s','Bongkar · s',0,600], ['lift_count','Jumlah alat angkat',0,12], ['lift_time_s','Waktu angkat · s',1,600],
  ['break_after_s','Istirahat setelah · s',0,86400], ['break_duration_s','Lama istirahat · s',1,7200],
  ['break_stagger_s','Jeda istirahat antar-picker · s',0,7200],
] as const;

const pickingExample:ShiftInput={...defaults,waves:['42857'],picker_count:1,stock_policy:'provision'};

export function ShiftLab({onReplay, preset, wide}: {
  onReplay: (bundle: ReplayBundle) => void;
  preset?:{id:Study|'catalog'|'durasi'}; wide?: boolean;
}) {
  const [config, setConfig] = useState(defaults);
  const [catalog, setCatalog] = useState<Catalog>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('ready');
  const [offset, setOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revision, revise] = useState(0);
  const [sweep,setSweep]=useState<import('../../types/shift').Sensitivity>();
  useEffect(()=>setSweep(undefined),[config]);
  const [recommendation, setRecommendation] = useState<Recommendation>();
  const {archiveRevision}=useHistoryActions();
  useEffect(()=>{setRecommendation(undefined)},[archiveRevision]);
  const [page, setPage] = useState<'plan'|'catalog'|'results'>(()=>location.hash.endsWith('/riwayat')?'results':'plan');

  useEffect(()=>{
    if (!preset) return;
    setError('');
    setRecommendation(undefined);
    setPage(preset.id==='catalog'?'catalog':'plan');
    if(preset.id==='catalog') return;
    if(preset.id==='durasi'){setConfig(pickingExample);return}
    if(preset.id!=='inventory') {
      setConfig({...defaults,strategy:preset.id==='route'?'source_order':'two_opt'});
      return;
    }
    let active=true;
    setBusy(true);
    api.ready().then(all=>{
      if(active) setConfig(stockTest(all));
    }).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setBusy(false)});
    return ()=>{active=false;setBusy(false)};
  },[preset]);
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api.catalog(query,status,offset).then(data => {if (!cancelled) setCatalog(data);})
        .catch(e => {if (!cancelled) setError(e.message);});
    },150);
    return () => {cancelled = true; clearTimeout(timer);};
  },[query,status,offset]);

  function change(update: Partial<ShiftInput>) {
    setConfig(current => ({...current, ...update}));
    setRecommendation(undefined);
    setError('');
  }
  function toggle(id: string) {
    const waves = config.waves.includes(id) ? config.waves.filter(w => w !== id) : [...config.waves, id];
    change({waves, priority: config.priority.filter(n => waves.includes(n))});
  }
  async function perform(action: () => Promise<void>) {
    setBusy(true); setError('');
    try {await action();}
    catch(e) {setError(e instanceof Error ? e.message : 'Simulasi tidak dapat dijalankan.');}
    finally {setBusy(false);}
  }
  async function show(replay: ReplayBundle) {
    if ('waves' in replay.summary.scenario && !recommendation) setConfig(replay.summary.scenario);
    onReplay(replay);
    revise(v=>v+1);
  }
  function trialRow(item: Trial) {
    return <button type="button" key={item.run_id} className="row trial" disabled={busy}
      aria-pressed={recommendation?.recommended_id === item.run_id}
      onClick={() => perform(async () => show(await api.openShift(item.run_id)))}>
      <span>{item.variant||strategyNames[item.strategy]} · {item.pickers} picker
        <small>{item.slotting ? 'Relokasi · ' : ''}{item.dispatch === 'balanced' ? 'Merata' : 'Per troli'} · {item.delivered} unit · {item.run_id.slice(0,6)}</small>
        {item.shipped!=null&&<small>{item.shipped_orders} pesanan · {item.shipped} unit dikirim</small>}
        <small>Antre {format.format(item.system_wait_s??item.wait_s)} s · Jarak {format.format(item.distance)}</small></span>
      <b>{format.format(item.duration_s)} s</b>
    </button>;
  }
  return <div className="shift-lab">
    <nav className="panel-tabs" lang="en" aria-label="Shift simulation">
      {([['catalog','Catalog'],['plan','Scenario'],['results','Results']] as const).map(([tab,label]) =>
        <button key={tab} aria-pressed={page===tab} className={page===tab ? 'active' : ''} onClick={() => setPage(tab)}>{label}</button>)}
    </nav>
    {busy && <p role="status">Memproses data dan rute…</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {page === 'catalog' && catalog && <>
      <h3>{format.format(catalog.audit.waves)} wave pesanan</h3>
      <p>{format.format(catalog.reachable)} lokasi terhubung · {format.format(catalog.audit.missing_rows)} baris picking tanpa lokasi valid.</p>
      <div className="chips">
        {(['ready','scenario','blocked'] as const).map(s => <button key={s} aria-pressed={s === status}
          onClick={() => {setStatus(s);setOffset(0);}}>{statusNames[s]} · {format.format(catalog.audit.statuses[s])}</button>)}
      </div>
      <div className="scenario-form"><input placeholder="Wave, #pesanan, blok, atau tanggal" aria-label="Cari wave" value={query}
        onChange={e=>{setQuery(e.target.value);setOffset(0);setStatus('all');}}/></div>
      {config.pilot.length > 0 && <p>Reset skenario untuk memilih wave katalog.</p>}
      {catalog.items.map(w => <button key={w.number} className="row" aria-pressed={config.waves.includes(w.number)}
        disabled={w.status==='blocked' || !!config.pilot.length || busy}
        onClick={() => toggle(w.number)}><span>{w.number} · {w.units} unit
          <small>{w.date} · {w.blocks.join(' ')}</small>
          <small>{w.status==='blocked' ? w.reasons.join(' · ') : w.shortage ? 'Kurang '+w.shortage+' unit' : 'Stok cukup jika dijalankan sendiri'}</small>
        </span><b>{w.status==='blocked' ? '—' : config.waves.includes(w.number) ? '✓' : '+'}</b>
      </button>)}
      <WaveInspector catalog={catalog}/>
      <div className="pager">
        <button aria-label="Halaman sebelumnya" disabled={!offset} onClick={()=>setOffset(offset-6)}>←</button>
        <span>{catalog.total ? offset+1 : 0}–{offset+catalog.items.length} dari {format.format(catalog.total)}</span>
        <button aria-label="Halaman berikutnya" disabled={offset+6>=catalog.total} onClick={()=>setOffset(offset+6)}>→</button>
      </div>
      <button className="primary-action" onClick={()=>setPage('plan')}>Atur {config.waves.length} wave</button>
    </>}
    {page === 'plan' && <form className="scenario-form" onSubmit={e=>{e.preventDefault();void perform(async()=>show(await api.shift(config)));}}>
      <fieldset disabled={busy} className="plan-layout">
        <div className="plan-inputs">
        <PlanStrip config={config}/>
        <h3 className="section-step">1 · Pilih data</h3>
        <div className="selection-heading"><b>{config.pilot.length ? 'Ekspor WMS' : 'Urutan rilis'} · {config.waves.length} wave</b>
          <button type="button" onClick={()=>change(defaults)}>Reset</button></div>
        <div className="chips">
          {config.waves.map(n => <button type="button" key={n} disabled={!!config.pilot.length} onClick={()=>toggle(n)}>{n}{config.pilot.length ? '' : ' ×'}</button>)}
          {!config.pilot.length && <button type="button" onClick={()=>setPage('catalog')}>+ Pilih wave</button>}
        </div>
        {!config.pilot.length && <div className="chips presets" aria-label="Contoh skenario">
          <button type="button" onClick={()=>change({waves:[],priority:[]})}>Kosongkan</button>
          <button type="button" onClick={()=>change(pickingExample)}>Durasi picking · 42857</button>
          <button type="button" onClick={()=>change({...defaults,waves:['33869','33870','33871','33872'],release_interval_s:30,outbound_enabled:true,strategy:'two_opt',stock_policy:'replenish',aisle_capacity:2})}>Pengisian stok · #92489</button>
          <button type="button" onClick={()=>change({...defaults,waves:['33171','33172'],outbound_enabled:true,picker_count:3,strategy:'two_opt',stock_policy:'alternate',cart_capacity_units:8,second_staging:true,packing_stop_s:400,packing_resume_after_s:180})}>Uji gangguan & dua staging</button>
          <button type="button" onClick={()=>change({...defaults,waves:['33171','33172'],outbound_enabled:true,picker_count:2,strategy:'two_opt',stock_policy:'alternate'})}>Pemulihan stok · 48 unit</button>
          <button type="button" onClick={()=>change({...defaults,waves:['33785'],outbound_enabled:true,picker_count:1})}>Pesanan #92053 · pengiriman</button>
          <button type="button" onClick={()=>perform(async()=>{
            const all=await api.ready();
            change(stockTest(all));
          })}>Uji stok bersama · 75 wave</button>
        </div>}
        <h3 className="section-step">2 · Atur skenario</h3>
        <p className="time-hint">Waktu dalam detik · Shift {Math.floor(config.shift_duration_s/3600)} jam {Math.floor(config.shift_duration_s%3600/60)} menit {config.shift_duration_s%60} detik</p>
        <div className="form-grid">
          {([['picker_count','Picker',1,24],['cart_capacity_units','Unit per troli',1,200],
            ['release_interval_s','Jeda rilis · s',0,3600],['shift_duration_s','Durasi shift · s',1,86400]] as const)
            .map(([key,label,min,max])=><label key={key}>{label}<input type="number" required min={min} max={max}
              value={config[key]} onChange={e=>change({[key]:Number(e.target.value)})}/></label>)}
        </div>
        <label>Strategi rute<select value={config.strategy} onChange={e=>change({strategy:e.target.value as ShiftInput['strategy']})}>
          {Object.entries(strategyNames).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
        <label>Stok awal<select value={config.stock_policy} onChange={e=>change({stock_policy:e.target.value as ShiftInput['stock_policy'],slotting:false})}>
          <option value="replenish">Rak alternatif + isi kekurangan</option>
          <option value="alternate">Cari rak alternatif · level 1–2</option><option value="strict">Tolak jika kurang</option><option value="backlog">Catat kekurangan sebagai backlog</option>
          <option value="provision">Tambahkan stok asumsi</option></select></label>
        {config.stock_policy==='replenish'&&<p>Tambahan stok simulasi sebelum shift hanya untuk sisa kekurangan SKU yang bisa diakses. Waktu dan biaya pengisian belum dihitung.</p>}
        {config.stock_policy==='alternate'&&<p>Reservasi SKU dan ukuran yang sama di rak terjangkau. Sisa kekurangan masuk backlog. Stok tidak ditambahkan.</p>}
        <label className="check"><input type="checkbox" checked={!!config.outbound_enabled} onChange={e=>change({outbound_enabled:e.target.checked,transfer_mode:'manual',packing_resume_after_s:0})}/>Lanjutkan ke pengiriman</label>
        {config.outbound_enabled&&<details><summary>Parameter outbound</summary>
          <p>Asumsi waktu per proses. Pengiriman hanya untuk pesanan lengkap. Untuk CSV pilot, satu wave dianggap satu lot.</p>
          <div className="form-grid">{([['transfer_s','Transfer · s',1,600],['sort_s_per_unit','Sortir · s/unit',.1,120],
          ['qc_s_per_unit','Pemeriksaan · s/unit',.1,120],['packers','Meja packing',1,4],['pack_s','Kemas · s',1,900],
          ['stage_s','Tunggu kirim · s',1,600],['load_s','Muat · s',1,600]] as const).map(([key,label,min,max])=>
            <label key={key}>{label}<input type="number" min={min} max={max} step={key==='packers'?1:'any'}
              value={config[key]??defaults[key]} required onChange={e=>change({[key]:Number(e.target.value)})}/></label>)}</div>
        </details>}
        <Policies config={config} change={change} compare={p=>void perform(async()=>{
          setRecommendation(await api.comparePolicy(p,config));setPage('results');revise(v=>v+1);
        })}/>
        <details><summary>Aturan operasional</summary>
          <div className="form-grid">{advanced.map(([key,label,min,max])=><label key={key}>{label}
            <input type="number" min={min} max={max} step={min===0.1 ? 'any' : 1} required value={config[key]}
              onChange={e=>change({[key]:Number(e.target.value)})}/></label>)}</div>
          <label>Penugasan<select value={config.dispatch} onChange={e=>change({dispatch:e.target.value as ShiftInput['dispatch']})}>
            <option value="batch">Isi troli berurutan</option><option value="balanced">Bagi unit merata</option></select></label>
          <label>Prioritas<select value={config.priority[0] ?? ''} onChange={e=>change({priority:e.target.value?[e.target.value]:[]})}>
            <option value="">Sesuai urutan</option>{config.waves.map(w=><option key={w}>{w}</option>)}</select></label>
          {(['closed','outbound'] as const).map(key=><label key={key}>{key==='closed' ? 'Lorong ditutup' : 'Satu arah dari tengah'}
            <select value={config[key][0] ?? ''} onChange={e=>change({[key]:e.target.value?[e.target.value]:[]})}>
              <option value="">Tidak ada</option>{catalog?.sections.map(s=><option key={s}>{s}</option>)}</select></label>)}
          <label className="check"><input type="checkbox" disabled={config.stock_policy==='alternate'||config.stock_policy==='replenish'} checked={config.slotting} onChange={e=>change({slotting:e.target.checked})}/>Relokasi isi rak per level</label>
          <p>Istirahat 0 berarti nonaktif. Setelah batas shift, simulasi berlanjut untuk mengukur lembur.</p>
        </details>
        <details><summary>Impor CSV pilot</summary>
          <p>Ekspor lokal dengan kolom wave,location,reference,size,quantity,on_hand. Hasil simulasi tersimpan di SQLite.</p>
          <a download href={import.meta.env.BASE_URL+'demo/pilot.csv'}>Unduh contoh CSV</a>
          <input type="file" accept=".csv" aria-label="CSV pilot" onChange={e=>{
            const file=e.target.files?.[0]; e.target.value='';
            if(file) void perform(async()=>{
              if(file.size>100000) throw Error('Batas ukuran CSV 100 KB.');
              const pilot=await api.validate(await file.text());
              change({...defaults,pilot,waves:[...new Set(pilot.map(x=>x.wave))]});
            });
          }}/>
        </details>
        <FieldCheck key={JSON.stringify(config)} config={config}/>
        <p>Rilis dan durasi memakai asumsi. Semua wave berbagi stok awal.</p>
        </div>
        <div className="plan-decision">
        <Review config={config} active={wide}/>
        <button className="primary-action" type="submit" disabled={!config.waves.length}>Jalankan shift</button>
        <button className="secondary-action" type="button" disabled={!config.waves.length} onClick={e=>{
          if (!e.currentTarget.form?.reportValidity()) return;
          void perform(async()=>{setRecommendation(await api.optimize(config));setPage('results');revise(v=>v+1);});
        }}>Bandingkan strategi</button>
        <RiskPanel key={'risk'+JSON.stringify(config)} config={config} apply={change}/>
        <Planning key={JSON.stringify(config)} config={config} apply={picker_count=>change({picker_count})}/>
        {config.outbound_enabled&&<button type="button" className="secondary-action" disabled={!config.waves.length} onClick={e=>{
          if(e.currentTarget.form?.reportValidity())void perform(async()=>setSweep(await api.sensitivity(config)));
        }}>Uji sensitivitas AGV</button>}
        </div>
        {sweep&&<SensitivityPanel result={sweep}/>}
      </fieldset>
    </form>}
    {page==='results' && <>
      {recommendation && <><div className="review"><h3>Rekomendasi simulasi</h3><p>{recommendation.explanation}</p></div>
        {wide&&<ComparisonBars trials={recommendation.trials} selected={recommendation.recommended_id}
          open={row=>{if(!busy)void perform(async()=>show(await api.openShift(row.run_id)))}}/>}
        {recommendation.trials.map(trialRow)}</>}
      <Library key={revision} kind="shifts" open={show} refresh={()=>setRecommendation(undefined)}
        duplicate={run=>{const s=run.summary.scenario;if('waves' in s){setConfig({...defaults,...s});setPage('plan');setRecommendation(undefined);}}}/>
    </>}
  </div>;
}
