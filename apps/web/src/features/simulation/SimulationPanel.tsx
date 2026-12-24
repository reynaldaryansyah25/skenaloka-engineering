import { ArrowRightLeft, Bot, FlaskConical, Play, RefreshCw, TrendingUp } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { ShiftInput } from '../../types/shift';
import { Library } from './Library';
import { api } from '../../services/api/client';
import { strategyNames, type AssistantAnswer, type Comparison, type EngineeringStatus, type Forecast, type ReplayBundle, type RunInput, type RunSummary } from '../../types/replay';

const defaults: RunInput = { strategy: 'source_order', picker_count: 1, cart_capacity_units: 24,
  walking_speed_source_units_per_s: 10, pick_time_s_per_unit: 2 };
const number = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export function ComparisonReadout({ result }: { result: Comparison }) {
  const signed = (value: number) => `${value > 0 ? '+' : ''}${number.format(value)}`;
  return <div className="comparison-readout">
    <span>Selisih alternatif terhadap baseline</span>
    <div><strong>{signed(result.makespan_delta_s)} s</strong><strong>{signed(result.distance_delta_source_units)} <small>unit jarak</small></strong></div>
    <p>{result.makespan_delta_s === 0 && result.distance_delta_source_units === 0 ? 'Waktu dan jarak kedua rute setara.' : 'Ukuran dihitung oleh engine Python.'}</p>
    {result.changed_parameters.length > 0 && <p className="changed-fields">Variabel yang berubah · {result.changed_parameters.map(field => ({
      strategy: 'strategi', picker_count: 'jumlah picker', cart_capacity_units: 'kapasitas troli',
      walking_speed_source_units_per_s: 'kecepatan berjalan', pick_time_s_per_unit: 'durasi picking',
    })[field] ?? field).join(', ')}</p>}
  </div>;
}

export function SimulationPanel({ onReplay, activeTab, shiftId, context, sampleShift }: {
  shiftId?: string;
  context?:string;
  sampleShift?:ShiftInput;
  onReplay: (run: ReplayBundle) => void;
  activeTab?: 'run' | 'assistant' | 'forecast';
}) {
  const [tab, setTab] = useState<'run' | 'forecast' | 'assistant'>(activeTab ?? 'run');
  useEffect(() => { if (activeTab) setTab(activeTab); }, [activeTab]);
  const [status, setStatus] = useState<EngineeringStatus | null>(null);
  const [runs, setRuns] = useState<RunSummary[]>([]);
  const [config, setConfig] = useState(defaults);
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [baselineId, setBaselineId] = useState('');
  const [alternativeId, setAlternativeId] = useState('');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(()=>{
    if(tab!=='forecast'||forecast) return;
    let active=true;
    api.forecast().then(result=>{if(active)setForecast(result)}).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false;};
  },[tab,forecast]);
  useEffect(()=>{setAnswer(null);},[context,shiftId]);

  async function refresh() {
    const [service,recent]=await Promise.all([api.status(),api.runs()]);
    setStatus(service);
    setRuns(recent);
    setBaselineId(current => current || recent.at(-1)?.run_id || '');
    setAlternativeId(recent[0]?.run_id ?? '');
  }

  useEffect(() => {
    let active = true;
    Promise.all([api.status(), api.runs()]).then(([state, recent]) => {
      if (!active) return;
      setStatus(state); setRuns(recent);
      setBaselineId(recent.at(-1)?.run_id ?? ''); setAlternativeId(recent[0]?.run_id ?? '');
    }).catch(reason => { if (active) setError(reason.message); });
    return () => { active = false; };
  }, []);

  async function perform(action: () => Promise<void>) {
    setBusy(true); setError('');
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Operasi gagal.'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void perform(async () => { onReplay(await api.run(config)); await refresh(); });
  }

  const runLabel = (run: RunSummary) => `${strategyNames[run.scenario.strategy]} · ${run.scenario.picker_count} picker · ${run.run_id.slice(0, 6)}`;
  const selectedPair = baselineId && alternativeId && baselineId !== alternativeId;

  return <section className="panel engineering-panel">
    <div className="panel-title"><FlaskConical size={17} /><h2>Scenario Lab</h2><span className={status ? 'online' : 'offline'}>{status ? 'API terhubung' : 'API lokal'}</span></div>
    <div className="panel-tabs" aria-label="Panel engineering">
      <button className={tab === 'run' ? 'active' : ''} onClick={() => setTab('run')}>Skenario</button>
      <button className={tab === 'forecast' ? 'active' : ''} onClick={() => setTab('forecast')}>Forecast</button>
      <button className={tab === 'assistant' ? 'active' : ''} onClick={() => setTab('assistant')}>Asisten</button>
    </div>
    {error && <div className="notice" role="alert">{error}{!status && <button aria-label="Sambungkan ulang API" onClick={() => void perform(refresh)}><RefreshCw size={16} /></button>}</div>}
    {tab === 'run' && <>
      <form className="scenario-form" onSubmit={submit}>
        <label>Strategi rute<select value={config.strategy} onChange={event => setConfig({ ...config, strategy: event.target.value as RunInput['strategy'] })}>
          <option value="source_order">Urutan sumber</option><option value="farthest_first">Sapuan dari ujung</option></select></label>
        <div className="form-grid">
          <label>Jumlah picker<input type="number" min="1" max="5" required value={config.picker_count} onChange={event => setConfig({ ...config, picker_count: Number(event.target.value) })} /></label>
          <label>Kapasitas troli<input type="number" min="1" max="200" required value={config.cart_capacity_units} onChange={event => setConfig({ ...config, cart_capacity_units: Number(event.target.value) })} /></label>
          <label>Kecepatan · unit/s<input type="number" min="0.1" max="1000" step="0.1" required value={config.walking_speed_source_units_per_s} onChange={event => setConfig({ ...config, walking_speed_source_units_per_s: Number(event.target.value) })} /></label>
          <label>Picking · s/unit<input type="number" min="0.1" max="120" step="0.1" required value={config.pick_time_s_per_unit} onChange={event => setConfig({ ...config, pick_time_s_per_unit: Number(event.target.value) })} /></label>
        </div>
        <button className="primary-action" disabled={busy || !status}><Play size={16} />{busy ? 'Memproses' : 'Jalankan simulasi'}</button>
      </form>
      <Library kind="runs" key={runs[0]?.run_id} open={onReplay} refresh={()=>{setComparison(null);setBaselineId('');void perform(refresh);}}
        duplicate={run=>{const s=run.summary.scenario as RunInput;setConfig({strategy:s.strategy,picker_count:s.picker_count,
          cart_capacity_units:s.cart_capacity_units,walking_speed_source_units_per_s:Number(s.walking_speed_source_units_per_s),
          pick_time_s_per_unit:Number(s.pick_time_s_per_unit)});}}/>
      {runs.length > 0 && <div className="panel-body compact">
        {runs.length>1&&<h3>Bandingkan hasil</h3>}
        {runs.length > 1 && <>
          <div className="form-grid compare-form">
            <label>Baseline<select value={baselineId} onChange={event => setBaselineId(event.target.value)}>{runs.map(run => <option key={run.run_id} value={run.run_id}>{runLabel(run)}</option>)}</select></label>
            <label>Alternatif<select value={alternativeId} onChange={event => setAlternativeId(event.target.value)}>{runs.map(run => <option key={run.run_id} value={run.run_id}>{runLabel(run)}</option>)}</select></label>
          </div>
          <button className="secondary-action" disabled={!selectedPair || busy} onClick={() => void perform(async () => setComparison(await api.compare(baselineId, alternativeId)))}><ArrowRightLeft size={15} />Bandingkan run</button>
          {comparison && <ComparisonReadout result={comparison} />}
        </>}
      </div>}
    </>}
    {tab === 'forecast' && <div className="panel-body">
      <h3><TrendingUp size={16} /> Beban pesanan harian</h3>
      {!forecast && !error && <p>Menilai histori pesanan…</p>}
      {forecast && <>
        <p>{forecast.status === 'ready' ? 'Kalender operasional terverifikasi.' : forecast.status === 'calendar_unverified' ?
          'Kalender belum terverifikasi. Skor memakai backtest pada hari yang tercatat.' : 'Observasi belum cukup untuk evaluasi.'}</p>
        <p>{forecast.observed_days} hari tercatat · {forecast.missing_days} hari kosong · {forecast.test_days} hari uji</p>
        {forecast.blockers.map(reason=><p key={reason}>{reason}</p>)}
        {forecast.selected_model&&<div className="op-box">
          <strong>MAE terendah · {forecast.selected_model}</strong>
          <p>Uji berurutan {forecast.first_test_date} – {forecast.last_observation}. Galat absolut rata-rata {number.format(forecast.typical_error_units!)} unit pada data uji.</p>
          <p>Perkiraan mengukur unit pesanan. Kebutuhan tenaga kerja juga dipengaruhi rute dan jam kerja.</p>
        </div>}
        {forecast.scores.map(score => <div className="score-row" key={score.name}>
          <span>{score.name === 'ridge' ? 'Ridge' : score.name === 'lightgbm' ? 'LightGBM' : 'Rata-rata 7 observasi'}</span><strong>MAE {number.format(score.mae)}</strong>
          <span>WAPE {score.wape === null ? '—' : `${number.format(score.wape * 100)}%`}</span>
        </div>)}
        {forecast.next_date && <p>Perkiraan {forecast.next_date} · <strong>{forecast.predicted_units} unit</strong></p>}
      </>}
    </div>}
    {tab === 'assistant' && <div className="panel-body">
      <h3><Bot size={16} /> Asisten {status?.assistant_mode === 'llm' ? 'LLM' : 'lokal'}</h3>
      {context && <p>{context}</p>}
      <div className="assistant-actions">
        {sampleShift?<button disabled={!status||busy} onClick={()=>void perform(async()=>{
          const run=await api.shift(sampleShift);
          onReplay(run);
        })}>Jalankan shift demo di Engineering</button>:<button disabled={!status || busy} onClick={() => void perform(async () => setAnswer(await api.ask(shiftId ? {action:'inspect_shift',run_id:shiftId} : { action: 'inspect' })))}>Baca kondisi</button>}
        {shiftId&&<>
          <button disabled={busy} onClick={()=>void perform(async()=>setAnswer(await api.ask({action:'investigate_shift',run_id:shiftId})))}>Investigasi shift</button>
          <button disabled={busy} onClick={()=>void perform(async()=>setAnswer(await api.ask({action:'test_recommendation',run_id:shiftId})))}>Uji rekomendasi</button>
        </>}
        {shiftId && <button disabled={busy} onClick={()=>void perform(async()=>setAnswer(await api.ask({action:'optimize_shift',run_id:shiftId})))}>Optimalkan shift</button>}
        {!shiftId&&!sampleShift&&<button disabled={!status || busy} onClick={() => void perform(async () => { const result = await api.ask({ action: 'experiment', scenario: config }); setAnswer(result); await refresh(); })}>Jalankan skenario</button>}
        {!shiftId&&!sampleShift&&<button disabled={!selectedPair || busy} onClick={() => void perform(async () => setAnswer(await api.ask({ action: 'compare', baseline_id: baselineId, alternative_id: alternativeId })))}>Bandingkan pilihan</button>}
      </div>
      {shiftId&&<p>Investigasi membaca hasil tersimpan. Uji rekomendasi menjalankan dan menyimpan hingga tiga skenario dengan satu perubahan per uji. Hasil terbaik ditampilkan pertama.</p>}
      {status?.assistant_mode === 'llm' && <form className="assistant-form" onSubmit={event => { event.preventDefault(); void perform(async () => { setAnswer(await api.ask({ action: 'chat', prompt: [shiftId?'ID shift '+shiftId:'',context,prompt].filter(Boolean).join(' · ').slice(0,2000) })); await refresh(); }); }}>
        <label>Pertanyaan<textarea required maxLength={1700} value={prompt} onChange={event => setPrompt(event.target.value)} /></label>
        <button className="primary-action" disabled={busy}>Kirim ke model</button>
      </form>}
      {answer && <div className="assistant-answer"><p>{answer.answer}</p>
        {(answer.mode === 'llm' || answer.evidence.length>1) && answer.evidence.map((item, i) => <p className="changed-fields" key={i}>{item}</p>)}
        {answer.run_ids.map(id => <button key={id} onClick={() => void perform(async () => onReplay(await api.openShift(id).catch(()=>api.replay(id))))}>Buka run {id.slice(0, 8)}</button>)} 
      </div>}
    </div>}
  </section>;
}
