import {useState} from 'react';
import {Warehouse,Handshake,ScanBarcode,Package,Truck,Play} from 'lucide-react';
import type {Chapter} from '../engine/playback/chapters';

const zones=[
  {id:'storage',name:'Penyimpanan',icon:Warehouse,caption:'Lihat 18 blok rak dan lokasi penyimpanan.'},
  {id:'pick',name:'Picking',icon:ScanBarcode,caption:'Ikuti picker memindai barang di rak pertama.'},
  {id:'unload',name:'Serah terima',icon:Handshake,caption:'Ikuti perpindahan empat unit di staging CC-08.'},
  {id:'pack',name:'Pengemasan',icon:Package,caption:'Lihat empat unit dikemas setelah pemeriksaan.'},
  {id:'load',name:'Pengiriman',icon:Truck,caption:'Saksikan pemuatan pesanan di Dock 02.'},
] as const;

export function Zones({open}:{open:(key:Chapter)=>void}){
  const [index,select]=useState(0);
  const current=zones[index];
  return <>
    <div className="zone-stage">
      <img key={index} className="tour-frame" alt={current.caption} src={import.meta.env.BASE_URL+'tour/'+current.id+'.jpg'}/>
      <div>
        <small>Rekaman 3D · Pesanan #92053 · {index+1} / {zones.length}</small>
        <h2>{current.name}</h2>
        <button onClick={()=>open(current.id)}><Play fill="currentColor"/> Buka di gudang 3D</button>
      </div>
    </div>
    <div className="zone-chapters">
      {zones.map(({name,id,icon:Icon,caption},i)=>
        <button type="button" key={id} className="zone-card" data-active={index===i}
          onMouseEnter={()=>select(i)} onFocus={()=>select(i)} onClick={()=>open(id)} title={caption}>
          <img alt="" className="tour-frame" src={import.meta.env.BASE_URL+'tour/'+id+'.jpg'}/>
          <span className="zone-label"><Icon/><span>{name}<small>{caption}</small></span></span>
        </button>)}
    </div>
  </>
}
