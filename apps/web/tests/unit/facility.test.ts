import { describe, expect, it } from 'vitest';
import baseline from '../../public/demo/wave-33871/baseline.json';
import { building } from '../../src/engine/scene/building';
import { facility, slots } from '../../src/engine/scene/facility';

describe('denah dan replay gudang', () => {
  it('menyediakan geometri untuk setiap lokasi unik, termasuk rak di atas koridor', () => {
    expect(facility).toEqual({ blocks: 18, aisles: 17, levels: 4, locations: 2292 });
    const locations = new Set(building.cartons.map(part => part.location).filter(Boolean));
    expect(locations.size).toBe(facility.locations);
    expect(locations).toEqual(new Set(slots.keys()));
    const bridges = building.cartons.filter(part => part.overhead);
    expect(new Set(bridges.map(part => part.location)).size).toBe(36);
    expect(bridges.every(part => slots.get(part.location!)!.level > 2)).toBe(true);
  });

  it('mencocokkan posisi rak replay dengan katalog', () => {
    for (const { id, x, y, level } of baseline.layout.locations) {
      expect(slots.get(id)).toEqual({ id, x, y, level });
    }
  });
});
