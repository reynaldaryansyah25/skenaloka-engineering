import { adjacent, type Moment } from '../engine/playback/chronology';
import { useEffect, useState, type CSSProperties } from 'react';
import { Maximize, Minimize, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { ReplayBundle } from '../types/replay';

export const timestamp = (seconds: number) => {
  const clock = [Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)];
  if (seconds>=3600) clock.unshift(Math.floor(seconds/3600));
  return clock.map(value=>String(value).padStart(2,'0')).join(':');
};

export function usePlayback(duration: number,enabled=true) {
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  // Browser range controls round decimal values (e.g. 737.4000000000001 to 737.4).
  const time = Math.abs(duration-elapsed)<1e-7 ? duration : Math.min(elapsed,duration);
  const ended = time >= duration;

  useEffect(() => {
    if(!enabled){setPlaying(false);return}
    if (!playing || ended) return;
    let last = performance.now();
    let frame: number;
    // Resume at the previous replay position when returning from another tab.
    const resume=()=>{last=performance.now()};
    document.addEventListener('visibilitychange',resume);
    function tick(now: number) {
      const delta = Math.max(0, now - last) * speed / 1000;
      last = now;
      if(!document.hidden)setElapsed(value => Math.min(duration, value + delta));
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',resume)};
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

interface Props {
  playback: ReturnType<typeof usePlayback>;
  bundle: ReplayBundle;
  moments:Moment[];
  visit:(m:Moment)=>void;
  expanded: boolean;
  onExpand: () => void;
}

export function Playback({ playback, bundle, moments, visit, expanded, onExpand }: Props) {
  const { time, speed, setSpeed, seek, toggle, playing, ended } = playback;
  const duration = bundle.summary.kpis.makespan_s;

  function step(direction: number) {
    const target=adjacent(moments,time,direction);
    if(target)visit(target);
    else seek(direction>0?duration:0);
  }

  return <>
    <div className="dock" data-run={bundle.summary.run_id}>
      <div className="glass transport">
        <button aria-label="Event sebelumnya" title="Event sebelumnya" onClick={() => step(-1)}><SkipBack /></button>
        <button className="play" aria-label={playing ? 'Jeda replay' : 'Putar replay'} onClick={toggle}>
          {playing ? <Pause fill="currentColor" /> : ended ? <RotateCcw /> : <Play fill="currentColor" />}
        </button>
        <button aria-label="Event berikutnya" title="Event berikutnya" onClick={() => step(1)}><SkipForward /></button>
        <button title="Kembali ke awal" aria-label="Kembali ke awal" className="clock" onClick={() => seek(0)}>{timestamp(time)}</button>
        <input type="range" min={0} max={duration} step="any" aria-label="Posisi waktu replay" aria-valuetext={timestamp(time)+' dari '+timestamp(duration)} value={time}
          style={{ '--progress': `${duration ? time / duration * 100 : 0}%` } as CSSProperties}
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
