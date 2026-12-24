import { useEffect, useState, type CSSProperties } from 'react';
import { Box, ChevronDown, Maximize, Minimize, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { ReplayBundle } from '../types/replay';
import type { Layer, View } from '../engine/scene/facility';

export const timestamp = (seconds: number) => {
  const clock = [Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)];
  if (seconds>=3600) clock.unshift(Math.floor(seconds/3600));
  return clock.map(value=>String(value).padStart(2,'0')).join(':');
};

export function usePlayback(duration: number,enabled=true) {
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const time = Math.min(elapsed, duration);
  const ended = time >= duration;

  useEffect(() => {
    if(!enabled){setPlaying(false);return}
    if (!playing || ended) return;
    let last = performance.now();
    let frame: number;
    function tick(now: number) {
      const delta = Math.max(0, now - last) * speed / 1000;
      last = now;
      setElapsed(value => Math.min(duration, value + delta));
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [enabled, playing, ended, duration, speed]);

  function seek(position: number) {
    setPlaying(false);
    setElapsed(position);
  }
  function toggle() {
    if (ended) setElapsed(0);
    setPlaying(ended || !playing);
  }
  return { start:()=>{ setElapsed(0);setSpeed(4);setPlaying(true); }, time, speed, setSpeed, seek, toggle, playing: playing && !ended, ended };
}

const layers = {route: 'Rute', stock: 'Stok', activity: 'Aktivitas'} as const;
const cameras = {overview:'Perspektif', top: 'Tampak atas', orbit: 'Orbit', follow: 'Ikuti picker', rack: 'Fokus rak', area: 'Area'};

interface Props {
  playback: ReturnType<typeof usePlayback>;
  bundle: ReplayBundle;
  view: View;
  layer: Layer;
  expanded: boolean;
  onView: (view: View) => void;
  onLayer: (layer: Layer) => void;
  onExpand: () => void;
}

export function Playback({ playback, bundle, view, layer, expanded, onView, onLayer, onExpand }: Props) {
  const { time, speed, setSpeed, seek, toggle, playing, ended } = playback;
  const duration = bundle.summary.kpis.makespan_s;
  const [showCamera, setShowCamera] = useState(false);

  function step(direction: number) {
    const times = bundle.events.map(event => event.sim_time_s);
    const target = direction > 0 ? times.find(t => t > time + 0.0001) : times.reverse().find(t => t < time - 0.0001);
    seek(target ?? (direction > 0 ? duration : 0));
  }

  return <>
    <div className="camera" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setShowCamera(false);
    }} onKeyDown={event => { if (event.key === 'Escape') setShowCamera(false); }}>
      {showCamera && <div className="glass menu">
        {(['overview','top','follow','rack','orbit'] as const).map(mode =>
          <button key={mode} aria-pressed={view.mode === mode} onClick={() => {
            setShowCamera(false);
            onView({ mode });
          }}>{cameras[mode]}</button>)}
      </div>}
      <button className="glass camera-toggle" aria-label="Pilih kamera" aria-expanded={showCamera}
        onClick={() => setShowCamera(!showCamera)}>
        <Box /><span>{view.area?.title ?? cameras[view.mode]}</span><ChevronDown size={16} />
      </button>
    </div>
    <div className="dock">
      <div className="glass layers" aria-label="Layer gudang">
        {(['route','stock','activity'] as const).map(value =>
          <button key={value} aria-pressed={layer === value} onClick={() => onLayer(value)}>{layers[value]}</button>)}
      </div>
      <div className="glass transport">
        <button aria-label="Event sebelumnya" title="Event sebelumnya" onClick={() => step(-1)}><SkipBack /></button>
        <button className="play" aria-label={playing ? 'Jeda replay' : 'Putar replay'} onClick={toggle}>
          {playing ? <Pause fill="currentColor" /> : ended ? <RotateCcw /> : <Play fill="currentColor" />}
        </button>
        <button aria-label="Event berikutnya" title="Event berikutnya" onClick={() => step(1)}><SkipForward /></button>
        <button title="Kembali ke awal" aria-label="Kembali ke awal" className="clock" onClick={() => seek(0)}>{timestamp(time)}</button>
        <input type="range" min={0} max={duration} step="any" aria-label="Posisi waktu replay" value={time}
          style={{ '--progress': `${time / duration * 100}%` } as CSSProperties}
          onChange={event => seek(Number(event.target.value))} />
        <span className="clock">{timestamp(duration)}</span>
        <select aria-label="Kecepatan replay" value={speed} onChange={event => setSpeed(Number(event.target.value))}>
          {[0.5, 1, 2, 4, 8, 30, 60, 120].map(value => <option key={value} value={value}>{value}×</option>)}
        </select>
        <button aria-label={expanded ? 'Kembalikan ukuran tampilan' : 'Perbesar tampilan'} onClick={onExpand}>
          {expanded ? <Minimize /> : <Maximize />}
        </button>
      </div>
    </div>
  </>;
}
