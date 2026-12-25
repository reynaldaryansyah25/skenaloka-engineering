import preview from './picking-preview.jpg';
import {demoPath,studyPath} from '../../app/routes';

import type {DemoRun} from '../../services/demo/client';
import type {Insights} from './metrics';

const f=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1}).format;
export function Gallery({data,open}:{data:Insights;open:(id:DemoRun,queue:boolean,tour:boolean)=>void}){
  const {manual,incident,automated,reference,suggestion}=data.gallery;
  const cases:([DemoRun,string,string,'tour'|'map'|'queue']|['durasi'|'pesanan',string,string,'study'])[]=[
    ['order','Bagaimana pesanan #92053 sampai ke truk?','Telusuri empat unit dari tiga rak sampai truk di Dock 02.','tour'],
    ['pesanan','Mengapa pesanan #89518 tertahan?','Pisahkan barang di luar shift dari kekurangan stok, lalu bandingkan solusi.','study'],
    ['durasi','Berapa lama picking 24 unit?','Bandingkan estimasi awal dan waktu kembali ke staging pada wave 42857.','study'],
    ['shift','Seberapa cepat rute 2-opt?','Uji rute 2-opt untuk 72 unit dan bandingkan dengan urutan sumber.','map'],
    ['recovery','Bisakah rak lain menutup kekurangan?','Temukan 11 unit tambahan di rak lain dengan SKU dan ukuran yang sama.','tour'],
    ['balanced','Apakah beban picker sudah merata?','Periksa pembagian troli antarpicker pada tiga wave.','map'],
    ['consolidation','Bagaimana dua wave digabungkan?','Ikuti 17 unit pesanan #123931 dari dua wave hingga pengemasan.','tour'],
    ['shift','Di mana picker mengantre paling lama?','Buka antrean picker terlama dan periksa penggunaan lorong di Overview.','queue'],
    ['incident','Apa dampak meja packing berhenti?','Meja berhenti selama 180 detik. Periksa apakah gangguan memperlambat pengiriman terakhir.','tour'],
    ['suggestion','Berapa unit bisa dikirim setelah stok dipulihkan?','Ikuti perjalanan barang lalu buka Overview untuk memeriksa hasil pengiriman.','tour'],
    ['replenish','Apakah #92489 perlu tambahan stok?','Ikuti pengiriman setelah pencarian di rak lain dan pengisian stok sebelum shift.','tour'],
    ['automated','Apakah transfer AGV lebih cepat?','Bandingkan transfer manual 24 detik dengan AGV 14 detik antara dua staging.','tour'],
  ];
  const source=data.trials.find(t=>t.key==='source')!,opt=data.trials.find(t=>t.key==='shift')!;
  const results:Partial<Record<DemoRun,string>>={
    shift:f(source.duration_s)+' → '+f(opt.duration_s)+' dtk · urutan sumber → 2-opt',
    automated:f(manual.duration_s)+' → '+f(automated.duration_s)+' dtk · manual → AGV',
    incident:f(manual.system_wait_s!)+' → '+f(incident.system_wait_s!)+' dtk · total antre',
    replenish:data.supply.map(row=>row.order.delivered).join(' → ')+' dari 84 unit',
    balanced:f(opt.duration_s)+' → '+f(data.trials.find(t=>t.key==='balanced')!.duration_s)+' dtk · pembagian merata',
    recovery:reference.delivered+' → '+suggestion.delivered+' unit diserahkan', suggestion:reference.shipped+' → '+suggestion.shipped+' unit dikirim',
    order:'3 rak · 4 unit · 1 karton', consolidation:'2 wave · 17 unit · 1 pesanan',
  };
  return <section className="showcase" id="gallery">
    <p>Pilih satu dari {cases.length} studi kasus. Waktu, kapasitas, dan gangguan merupakan asumsi simulasi.</p>
    <div className="show-grid">{cases.map(([id,title,note,mode],i)=>mode==='study'?
      <a key={title} href={studyPath(id)} className="case-link">
        <small>Eksperimen terpandu</small>
        <strong>{title}</strong><p>{note}</p>
        <span className="delta">{id==='durasi'?'1 picker · 1 wave':'132 unit · 12 skenario'}</span>
      </a>:
      <a key={title} href={demoPath(id,mode==='queue')} className="case-link" onClick={event=>{
        if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
        event.preventDefault();open(id,mode==='queue',mode==='tour');
      }}>
        {i===0&&<img src={preview} width={656} height={420} alt="" />}
        <small>{i===0?'Mulai di sini':mode==='tour'?'Perjalanan pesanan':mode==='queue'?'Antrean':'Strategi picking'}</small>
        <strong>{title}</strong><p>{note}</p>
        <span className="delta">{mode==='queue'?f(opt.system_wait_s??opt.wait_s)+' dtk · akumulasi antrean':results[id]}</span>
      </a>)}</div>
  </section>
}
