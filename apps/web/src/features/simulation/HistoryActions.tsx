import {createContext, useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import {Archive, CheckCircle2, Trash2, X} from 'lucide-react';
import {api, type HistoryAction, type HistorySelection} from '../../services/api/client';
import '../../styles/history.css';

type HistoryContextValue = {
  review:(action:HistoryAction)=>void;
  revision:number;
  archiveRevision:number;
  archived:(ids:string[])=>void;
};

const HistoryContext = createContext<HistoryContextValue | null>(null);
export function useHistoryActions(){
  const context=useContext(HistoryContext);
  if(!context)throw new Error('History controls require a provider');
  return context;
}

const titles:Record<HistoryAction,string>={
  archive_all:'Hapus semua riwayat',
  empty_trash:'Kosongkan Sampah'
};

export function HistoryButton({action,disabled=false}:{action:HistoryAction;disabled?:boolean}){
  const {review}=useHistoryActions();
  const Icon=action==='archive_all'?Archive:Trash2;
  return <button type="button" disabled={disabled} className="history-open" aria-haspopup="dialog" onClick={()=>review(action)}>
    <Icon size={16}/>{titles[action]}
  </button>;
}

function ReviewHistory({action,close,complete}:{
  action:HistoryAction;close:()=>void;complete:(selection:HistorySelection)=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [selection,setSelection]=useState<HistorySelection>();
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [attempt,retry]=useState(0);
  const purge=action==='empty_trash';
  const count=selection?selection.runs+selection.shifts:0;

  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  useEffect(()=>{
    let live=true;
    setLoading(true);setError('');setSelection(undefined);
    api.previewHistory(action).then(result=>{if(live)setSelection(result)})
      .catch(reason=>{if(live)setError(reason.message)})
      .finally(()=>{if(live)setLoading(false)});
    return ()=>{live=false};
  },[action,attempt]);

  async function confirm(){
    if(!selection||!count||busy)return;
    setBusy(true);
    try{complete(await api.changeHistory(action,selection.revision))}
    catch(reason){
      setError(reason instanceof Error?reason.message:'Gagal memperbarui riwayat.');
      setSelection(undefined);setBusy(false);
    }
  }

  return <dialog ref={dialog} className="history-dialog" aria-labelledby="history-title" aria-describedby="history-description"
    onKeyDown={event=>{if(event.key==='Escape')event.stopPropagation()}}
    onCancel={event=>{event.preventDefault();if(!busy)close()}}>
    <header><span>ENGINEERING · SIMULASI KUSTOM</span>
      <button disabled={busy} aria-label="Tutup konfirmasi" onClick={close}><X size={18}/></button>
    </header>
    <h2 id="history-title">{titles[action]}</h2>
    <p id="history-description">{purge?'Semua simulasi di Sampah akan dihapus permanen dari aplikasi. Riwayat aktif tetap tersimpan.':
      'Semua simulasi aktif akan dipindahkan ke Sampah. Anda bisa memulihkannya sebelum Sampah dikosongkan.'}</p>
    {loading&&<p role="status">Menghitung simulasi…</p>}
    {error&&<p role="alert">{error}</p>}
    {selection&&<>
      <dl>
        <div><dt>Satu wave</dt><dd>{selection.runs}</dd></div>
        <div><dt>Shift</dt><dd>{selection.shifts}</dd></div>
        <div><dt>Total</dt><dd>{count}</dd></div>
      </dl>
      {count>0?<p>Semua halaman ikut diproses, termasuk hasil di luar pencarian.{selection.favorites>0&&<> Termasuk {selection.favorites} favorit.</>}</p>:
        <p role="status">{purge?'Sampah sudah kosong.':'Tidak ada riwayat aktif.'}</p>}
      {purge&&count>0&&<p className="irreversible">Simulasi yang dihapus permanen tidak bisa dipulihkan melalui aplikasi.</p>}
    </>}
    <p className="history-safe">Demo bawaan dan dataset tetap tersedia.</p>
    <footer>
      <button disabled={busy} onClick={close}>{loading||count||error?'Batal':'Tutup'}</button>
      {error&&<button className="approve" onClick={()=>retry(n=>n+1)}>Periksa ulang</button>}
      {count>0&&<button disabled={busy} className={purge?'approve permanent':'approve'} onClick={()=>void confirm()}>
        {busy?'Memproses…':purge?'Hapus permanen ('+count+')':'Pindahkan ke Sampah ('+count+')'}
      </button>}
    </footer>
  </dialog>;
}

export function HistoryProvider({children,onArchive}:{children:ReactNode;onArchive:(ids?:string[])=>void}){
  const [action,review]=useState<HistoryAction>();
  const [revision,refresh]=useState(0);
  const [archiveRevision,archived]=useState(0);
  const [message,notify]=useState('');
  useEffect(()=>{
    if(!message)return;
    const timer=setTimeout(()=>notify(''),5000);
    return ()=>clearTimeout(timer);
  },[message]);
  function complete(result:HistorySelection){
    const count=result.runs+result.shifts;
    if(action==='archive_all'){archived(n=>n+1);onArchive()}
    notify(count+' simulasi '+(action==='archive_all'?'dipindahkan ke Sampah.':'dihapus permanen.'));
    refresh(n=>n+1);review(undefined);
  }
  return <HistoryContext.Provider value={{review,revision,archiveRevision,archived:onArchive}}>
    {children}
    {action&&<ReviewHistory action={action} close={()=>review(undefined)} complete={complete}/>}
    {message&&<div role="status" className="history-success"><CheckCircle2 size={18}/>{message}</div>}
  </HistoryContext.Provider>;
}
