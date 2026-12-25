import type {DemoRun} from '../../services/demo/client';
import type {Insights} from './metrics';
const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format;
export type EvidenceRow={run_id:string;variant?:string;delivered:number;shipped?:number|null;duration_s:number;system_wait_s?:number;on_time:number|null};
export function EvidenceChart({rows,best,ordered}:{rows:EvidenceRow[];best:string;ordered:number}){
  return <div className="proof">{rows.map((r,i)=><div className={r.run_id===best?'chosen':''} key={r.run_id}>
    <b>{i===0?'Acuan':r.variant?.replace('AI · ','')} {r.run_id===best?' · Terpilih':''}</b>
    <div className="meter"><i style={{width:r.delivered/ordered*100+'%'}}/></div>
    <p>{r.delivered}/{ordered} diserahkan {r.shipped!=null&&<> · {r.shipped} unit dikirim · {r.on_time} pesanan tepat waktu</>}</p>
    <p>{f(r.duration_s)} dtk · antre {f(r.system_wait_s??0)} dtk</p>
  </div>)}</div>
}

type Props={data:Insights;open:(id:DemoRun)=>void};
export function Investigation({data,open}:Props){
  const {reference,suggestion}=data.gallery;
  const rows=data.investigation.map(c=>({...c.result,on_time:c.on_time}));
  const allocations=data.investigation.find(c=>c.result.run_id===suggestion.run_id)!.allocations;
  const ordered=reference.delivered+reference.backlog;
  return <div className="evidence">
    <small>INVESTIGASI TERSIMPAN · ATURAN LOKAL</small>
    <h3>Mengapa hanya {reference.delivered} dari {ordered} unit terpenuhi?</h3>
    <p>1. Cocokkan permintaan dengan stok rak asal. Terdapat selisih {reference.backlog} unit.</p>
    <p>2. Uji {rows.length-1} perubahan secara terpisah pada dua wave yang sama. Periksa kelengkapan pesanan sebelum menilai kecepatan.</p>
    <EvidenceChart rows={rows} ordered={ordered} best={suggestion.run_id}/>
    <p>3. {suggestion.variant?.replace('AI · ','')} meningkatkan pemenuhan dari {f(reference.delivered/ordered*100)}% ke {f(suggestion.delivered/ordered*100)}%. Unit terkirim berubah dari {reference.shipped} menjadi {suggestion.shipped}.</p>
    <details><summary>Lihat bukti alokasi SKU</summary>
      {allocations.map((a,i)=><p key={i}>{a.wave} · {a.reference} / US {a.size} × {a.units} · {a.original} → {a.location??'tertahan'}</p>)}
    </details>
    <p>Prioritas penilaian adalah pesanan tepat waktu, total pesanan dikirim, backlog, pemenuhan unit, lalu durasi. Biaya dan stok aktual perlu diperiksa di lapangan.</p>
    <div className="case-actions"><button onClick={()=>open('deficit')}>Buka acuan</button><button onClick={()=>open('suggestion')}>Buka rekomendasi</button></div>
  </div>
}

export function SupplyStudy({data,open}:Props){
  const [base,rescue,refill]=data.supply;
  return <div className="evidence supply">
    <small>REPLENISHMENT · EMPAT WAVE</small><h3>Pesanan #{base.order.id} · {base.order.required} unit</h3>
    <p>Wave 33871 menyumbang {base.order.waves['33871']} unit. Pengiriman memerlukan seluruh wave pesanan ini.</p>
    {data.supply.map(({order:o,key,added},i)=><button className="supply-choice" onClick={()=>open(key)} key={key}>
      <span>{['Rak asal','Cari rak alternatif','Tambah '+added+' unit sebelum shift'][i]}</span>
      <b>{o.delivered}/{o.required} unit</b><small>{o.shipped?'Dikirim':'Kurang '+(o.required-o.delivered)}</small></button>)}
    <p>Rak lain menyediakan {rescue.order.delivered-base.order.delivered} unit. Selisih {refill.added} unit berikutnya adalah tambahan stok simulasi sebelum shift. Waktu pemasokan, biaya, dan stok cadangan fisik belum dimodelkan.</p>
    {rescue.order.unfilled?.map((line,i)=><p key={i}>Kekurangan setelah pencarian · {line.wave} · {line.reference} / US {line.size} × {line.units}</p>)}
    <p>Angka di atas hanya untuk #{base.order.id}. KPI shift mencakup semua pesanan dalam empat wave.</p>
  </div>
}
