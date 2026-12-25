import { format } from '../../app/Workspace';
import { pickerName, type Layer } from '../../engine/scene/facility';
import type { ShiftReport } from '../../types/shift';

export function ShiftMetrics({report, layer, setLayer, onPicker}: {
  report: ShiftReport; layer: Layer; setLayer: (layer: Layer)=>void; onPicker: (id: string)=>void
}) {
  const stock = report.provisioned.reduce((count,row)=>count+row.quantity,0);
  return <div className="shift-lab">
    <div className="chips">{([['heat','Picking'],['traffic','Lalu lintas'],['queue','Antrean']] as const).map(([key,label])=>
      <button key={key} aria-pressed={layer===key} onClick={()=>setLayer(layer===key?'route':key)}>{label}</button>)}</div>
    {layer!=='route' && <p className="legend">Rendah <i/> Tinggi</p>}
    {report.variant&&<h3>{report.variant}</h3>}
    <p>Akumulasi seluruh simulasi · {report.dataset}</p>
    {!!report.allocations?.length&&<details open><summary>Alokasi ulang & kekurangan</summary>
      {report.allocations.map((r,i)=><p key={i}>{r.wave} · {r.reference} / US {r.size} × {r.units}<br/>{r.original} → <b>{r.location??'Backlog'}</b> · {r.reason==='access'?'akses':r.reason==='replenishment'?'tambahan sebelum shift':'stok'}</p>)}
    </details>}
    {report.flow?.stages.some(s=>s.stage==='transfer')&&<div className="op-box">
      <h3>Pengiriman simulasi</h3>
      <p>{report.flow.orders.filter(o=>o.shipped).length}/{report.flow.orders.length} pesanan atau lot dikirim</p>
      <p>{report.flow.shipped} unit dikirim · {report.flow.waiting} unit menunggu kelengkapan</p>
      <p>Serah terima terakhir · {format.format(report.flow.pick_finish_s)} s</p>
      <p>Antrean outbound · {format.format(report.flow.stages.reduce((n,s)=>n+s.wait,0))} s</p>
    </div>}
    <dl>
      <div><dt>Antrean picker terbesar</dt><dd>{report.bottleneck ?? 'Tidak ada'}</dd></div>
      <div><dt>Waktu antre picker</dt><dd>{format.format(report.wait_s)} s</dd></div>
      <div><dt>Backlog akhir shift</dt><dd>{report.at_cutoff_backlog} unit</dd></div>
      <div><dt>Lembur</dt><dd>{format.format(report.overtime_s)} s</dd></div>
      <div><dt>Stok tambahan</dt><dd>{stock} unit</dd></div>
      <div><dt>Akses terhalang</dt><dd>{report.blocked_units} unit</dd></div>
    </dl>
    <details open><summary>Utilisasi pekerja</summary>
      {Object.entries(report.workers).map(([id,row])=><button key={id} className="row" onClick={()=>onPicker(id)}>
        <span>{pickerName(id)}<small>{row.home??'CC-08'} · mulai {row.available_s??0} s · {row.trips} trip · {row.units} unit · antre {format.format(row.wait_s)} s</small></span>
        <b>{format.format(row.utilization*100)}%</b></button>)}</details>
    <details><summary>Rilis dan serah terima</summary>{report.waves.map(w=><div key={w.number} className="row">
      <span>{w.number}<small>{(w.scheduled_s??w.release_s)<w.release_s?'Rencana '+w.scheduled_s+' s · ':''}Rilis {format.format(w.release_s)} s → {w.completed_s === null ? 'Tertunda' : format.format(w.completed_s)+' s'}</small></span>
      <b>{w.delivered}/{w.units}</b></div>)}</details>
    <details open={layer==='traffic'||layer==='queue'}><summary>Antrean dan lalu lintas</summary>
      {Object.entries(report.resources).sort((a,b)=>b[1].wait_s-a[1].wait_s).map(([key,row])=>
        <div key={key} className="row"><span>{key}<small>{row.visits} kunjungan</small></span><b>{format.format(row.wait_s)} s</b></div>)}</details>
    {Object.keys(report.swaps).length>0 && <details><summary>Relokasi isi rak</summary>
      {Object.entries(report.swaps).map(([a,b])=><p key={a}>{a} → {b}</p>)}</details>}
  </div>;
}
