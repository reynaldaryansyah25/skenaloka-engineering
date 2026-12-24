import {ArrowUpRight} from 'lucide-react';
import type {DemoRun} from '../../services/demo/client';
import type {Insights} from './metrics';

const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format;
export function Gallery({data,open}:{data:Insights;open:(id:DemoRun,queue:boolean,tour:boolean)=>void}){
  const {manual,incident,automated,reference,suggestion}=data.gallery;
  const cases:[DemoRun,string,string,'tour'|'map'|'queue'][]=[
    ['order','Ikuti pesanan','Telusuri empat unit dari tiga rak sampai truk di Dock 02.','tour'],
    ['shift','Optimasi rute','Uji rute 2-opt untuk 72 unit dan bandingkan dengan urutan sumber.','map'],
    ['recovery','Pemulihan stok','Temukan 11 unit tambahan di rak lain dengan SKU dan ukuran yang sama.','tour'],
    ['balanced','Kerja tim','Periksa pembagian troli antarpicker pada tiga wave.','map'],
    ['consolidation','Konsolidasi lintas wave','Ikuti 17 unit pesanan #123931 dari dua wave hingga pengemasan.','tour'],
    ['shift','Kemacetan lorong','Buka antrean picker terlama dan periksa penggunaan lorong di Ringkasan.','queue'],
    ['incident','Gangguan packing','Meja berhenti selama 180 detik. Total antrean naik dari '+f(manual.system_wait_s!)+' ke '+f(incident.system_wait_s!)+' detik.','tour'],
    ['suggestion','Rekomendasi asisten','Uji lokal tersimpan · '+suggestion.variant+'. Unit terkirim naik dari '+reference.shipped+' menjadi '+suggestion.shipped+'.','tour'],
    ['automated','Transfer AGV','Dua staging. Durasi manual '+f(manual.duration_s)+' detik, AGV '+f(automated.duration_s)+' detik.','tour'],
  ];
  return <section className="sheet showcase" id="gallery">
    <div className="card-heading"><h2>Galeri demo 3D</h2><small>Replay simulasi · 9 studi kasus</small></div>
    <p>Pilih kasus untuk membuka gudang. Gunakan Ringkasan untuk menilai hasilnya. Durasi transfer, kapasitas dan gangguan adalah asumsi eksperimen.</p>
    <div className="show-grid">{cases.map(([id,title,note,mode],i)=>
      <button key={title} onClick={()=>open(id,mode==='queue',mode==='tour')}>
        <span>0{i+1} <ArrowUpRight size={17}/></span><strong>{title}</strong><p>{note}</p>
      </button>)}</div>
  </section>
}
