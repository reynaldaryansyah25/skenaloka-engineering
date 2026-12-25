import {useEffect, useState} from 'react';
import {ArrowDownToLine, Copy, Pencil, RotateCcw, Star, Trash2} from 'lucide-react';
import {HistoryButton,useHistoryActions} from './HistoryActions';
import {api, type Entry} from '../../services/api/client';
import type {Catalog} from '../../types/shift';
import {strategyNames, type ReplayBundle} from '../../types/replay';

export function WaveInspector({catalog}:{catalog:Catalog}){
  const [id,select]=useState('');
  const [data,set]=useState<Awaited<ReturnType<typeof api.wave>>>();
  const [error,fail]=useState('');
  useEffect(()=>{
    let live=true;
    set(undefined);fail('');
    if(id) api.wave(id).then(x=>{if(live)set(x)}).catch(e=>{if(live)fail(e.message)});
    return ()=>{live=false};
  },[id]);
  return <details className="op-box"><summary>Pesanan & validasi lokasi</summary>
    <p>Permintaan historis · stok skenario Random Storage. Cari #92489 untuk melihat seluruh wave terkait.</p>
    <select aria-label="Periksa wave" value={id} onChange={e=>select(e.target.value)}>
      <option value="">Pilih wave di halaman ini</option>
      {catalog.items.map(w=><option value={w.number} key={w.number}>{w.number}</option>)}
    </select>
    {error&&<p role="alert">{error}</p>}
    {data?.orders.map(o=><p key={o.order_id}><strong>#{o.order_id}</strong> · {o.units}/{o.total} unit · {Object.keys(o.waves).join(', ')} {!o.verified&&'· Periksa data'}</p>)}
    <p>{catalog.audit.orders} pesanan · {catalog.audit.invalid_orders} mengandung baris tidak valid. Lokasi tanpa koordinat menahan wave.</p>
    <p>{Object.entries(catalog.audit.missing_locations).sort((a,b)=>b[1]-a[1]).map(([id,n])=>id+' ('+n+')').join(' · ')}</p>
  </details>
}

interface Props {kind:'runs'|'shifts'; open:(r:ReplayBundle)=>void; duplicate:(r:ReplayBundle)=>void; refresh:()=>void}
export function Library({kind,open,duplicate,refresh}:Props) {
  const {revision,archived}=useHistoryActions();
  const [rows,set]=useState<Entry[]>([]);
  const [total,setTotal]=useState<number>();
  const [more,next]=useState(false);
  const [trash,bin]=useState(false);
  const [checked,check]=useState<string[]>([]);
  const selected=rows.filter(row=>checked.includes(row.id));
  const [edit,setEdit]=useState<Entry>();
  const [error,fail]=useState('');
  const [offset,skip]=useState(0);
  const [q,search]=useState('');
  const [rev,revise]=useState(0);
  const [busy,wait]=useState(false);
  useEffect(()=>{skip(0);search('')},[revision]);
  useEffect(()=>{
    let live=true; check([]);setEdit(undefined);fail('');set([]);setTotal(undefined);
    const timer=setTimeout(()=>api.library(kind,trash,offset,q).then(data=>{
      if(!live)return;
      if(!data.items.length&&offset) skip(0);
      set(data.items);setTotal(data.total);next(data.more);
    }).catch(e=>{if(live)fail(e.message)}),120);
    return ()=>{live=false;clearTimeout(timer)};
  },[kind,trash,offset,q,rev,revision]);
  async function perform(task:()=>Promise<void>){
    wait(true);fail('');
    try{await task()}catch(e){fail((e as Error).message)}finally{wait(false)}
  }
  function update(ids:string[],fields:Partial<Pick<Entry,'label'|'notes'|'favorite'>>&{archived?:boolean}){
    void perform(async()=>{
      await api.edit(kind,ids,fields);
      if(fields.archived)archived(ids);
      revise(n=>n+1);refresh();
    });
  }
  function archive(ids:string[]){
    if(trash||window.confirm('Pindahkan '+ids.length+' eksperimen ke Sampah? Anda dapat memulihkannya.'))update(ids,{archived:!trash});
  }
  function load(row:Entry,action:(r:ReplayBundle)=>void){
    void perform(async()=>action(await (kind==='runs'?api.replay:api.openShift)(row.id)));
  }
  function download(bundle:ReplayBundle){
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(bundle)],{type:'application/json'}));
    a.download='skenaloka-'+bundle.summary.run_id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
  return <section className="op-box library">
    <div className="selection-heading"><h3>{kind==='shifts'?'Riwayat shift':'Riwayat run'}</h3>
      <button disabled={busy} onClick={()=>{bin(!trash);skip(0)}}>{trash?'Kembali ke riwayat':'Sampah'}</button></div>
    <details className="manage-history">
      <summary>Kelola riwayat</summary>
      <div className="history-bulk">
      <HistoryButton action={trash?'empty_trash':'archive_all'} disabled={busy}/>
      <small>Berlaku untuk semua simulasi satu wave dan shift.</small>
      </div>
    </details>
    <input placeholder="Cari nama, catatan atau ID" aria-label="Cari riwayat" maxLength={80} value={q} onChange={e=>{search(e.target.value);skip(0)}}/>
    {error&&<p role="alert">{error}</p>}
    {checked.length>0&&<button disabled={busy} className="secondary-action" onClick={()=>archive(checked)}>{trash?'Pulihkan':'Hapus'} pilihan ({checked.length})</button>}
    {selected.length===2&&!trash&&<div className="op-compare">
      <b>Bandingkan dua hasil</b>
      <p>Periksa kesamaan beban dan parameter sebelum membandingkan durasi.</p>
      {selected.map(row=>{
        const r=row.result;
        const [duration,distance,delivered,backlog]='kpis' in r
          ?[r.kpis.makespan_s,r.kpis.distance_source_units,r.kpis.delivered_units,r.kpis.backlog_units]
          :[r.duration_s,r.distance,r.delivered,r.backlog];
        return <p key={row.id}><b>{row.label||row.id.slice(0,6)}</b> · {duration.toFixed(1)} s · jarak {distance} · {delivered} unit · backlog {backlog}</p>
      })}
    </div>}
    {rows.map(row=>{
      const r=row.result;
      const desc='kpis' in r?[strategyNames[r.scenario.strategy],r.scenario.picker_count,r.kpis.makespan_s,r.kpis.delivered_units] as const:
        [r.variant||strategyNames[r.strategy],r.pickers,r.duration_s,r.delivered] as const;
      return <article key={row.id}>
        <input type="checkbox" aria-label={'Pilih '+row.id} checked={checked.includes(row.id)} onChange={e=>check(e.target.checked?[...checked,row.id]:checked.filter(x=>x!==row.id))}/>
        <button className="op-entry" disabled={busy||trash} onClick={()=>load(row,open)}>
          <b>{row.label||desc[0]} · {row.id.slice(0,6)}</b>
          <small>{desc[1]} picker · {desc[3]} unit · {desc[2].toFixed(1)} s</small>
          {'backlog' in r&&<small>Jarak {r.distance} · backlog {r.backlog}</small>}
          {row.notes&&<small>{row.notes}</small>}
        </button>
        <details className="row-actions">
          <summary aria-label={'Tindakan untuk '+(row.label||row.id.slice(0,6))}>Tindakan</summary>
          <div className="op-actions">
          {!trash&&<>
            <button title="Favorit" aria-pressed={row.favorite} onClick={()=>update([row.id],{favorite:!row.favorite})}><Star/>Favorit</button>
            <button title="Ubah nama" onClick={()=>setEdit(row)}><Pencil/>Ubah nama</button>
            <button title="Salin ke skenario" onClick={()=>load(row,duplicate)}><Copy/>Salin</button>
            <button title="Ekspor JSON" onClick={()=>load(row,download)}><ArrowDownToLine/>Ekspor</button>
          </>}
          <button title={trash?'Pulihkan':'Hapus eksperimen'} disabled={busy} onClick={()=>archive([row.id])}>{trash?<><RotateCcw/>Pulihkan</>:<><Trash2/>Hapus</>}</button>
          </div>
        </details>
        {edit?.id===row.id&&<form onSubmit={e=>{e.preventDefault();update([row.id],{label:edit.label,notes:edit.notes})}}>
          <input aria-label="Nama eksperimen" placeholder="Nama eksperimen" maxLength={80} value={edit.label} onChange={e=>setEdit({...edit,label:e.target.value})}/>
          <input aria-label="Catatan" placeholder="Catatan" maxLength={500} value={edit.notes} onChange={e=>setEdit({...edit,notes:e.target.value})}/>
          <button className="secondary-action">Simpan nama</button>
        </form>}
      </article>
    })}
    {!rows.length&&total!==undefined&&<p>{trash&&total===0?(kind==='runs'?'Satu wave · Sampah kosong.':'Shift · Sampah kosong.'):'Belum ada hasil yang cocok.'}</p>}
    {(more||offset>0)&&<div className="pager"><button disabled={!offset} onClick={()=>skip(offset-20)}>Sebelumnya</button>
      <button disabled={!more} onClick={()=>skip(offset+20)}>Berikutnya</button></div>}
  </section>
}
