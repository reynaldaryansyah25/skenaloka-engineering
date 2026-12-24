import { describe, expect, it } from 'vitest';
import baseline from '../../public/demo/wave-33871/baseline.json';
import alternative from '../../public/demo/wave-33871/alternative.json';
import { replayAt } from '../../src/engine/playback/replay';
import type { ReplayBundle } from '../../src/types/replay';

const replay = baseline as ReplayBundle;

describe('replay dari event Python', () => {
  it('mulai dari staging dan menginterpolasi perpindahan di koridor', () => {
    const start = replayAt(replay, 0);
    const midway = replayAt(replay, 24);
    expect(start.pickers[0].position).toMatchObject({ x: 403, y: 631 });
    expect(midway.pickers[0].position.x).toBeCloseTo(403);
    expect(midway.pickers[0].position.y).toBeCloseTo(871);
    expect(midway.pickedUnits).toBe(0);
  });

  it('menawarkan inspeksi stok awal, saldo setelah pick, dan akhir wave', () => {
    const picked = replayAt(replay, 70.1);
    expect(picked.remainingStock.find(level => level.location_id === 'M-07-13')?.quantity).toBe(11);
    expect(picked.pickedUnits).toBe(7);
    const done = replayAt(replay, replay.summary.kpis.makespan_s);
    expect(done.pickers[0]).toMatchObject({ phase: 'done', cartUnits: 0, position: { id: 'CC-08' } });
    expect(done.deliveredUnits).toBe(24);
    expect(done.remainingStock).toEqual(replay.summary.final_stock);
    expect(replayAt(replay, 0).remainingStock).toEqual(replay.summary.initial_stock);
  });

  it('memutar alternatif dengan urutan berbeda dan angka akhir yang setara', () => {
    const other = alternative as ReplayBundle;
    expect(other.events.find(event => event.event_type === 'PICK_COMPLETED')?.payload).toMatchObject({ location_id: 'M-06-11' });
    expect(other.summary.kpis.distance_source_units).toBe(replay.summary.kpis.distance_source_units);
    expect(replayAt(other, other.summary.kpis.makespan_s).deliveredUnits).toBe(24);
  });
});
