import {describe,expect,it} from 'vitest';
import {building} from '../../src/engine/scene/building';
import {slots,floorX,floorZ,shelfBase} from '../../src/engine/scene/facility';
import {inspectionPanels} from '../../src/engine/scene/surface';
import {buildSite} from '../../src/engine/scene/site';
import {loadPosition,stagingPosition} from '../../src/engine/scene/dispatchState';

describe('warehouse surfaces and geometry',()=>{
  it('uses every inspectable aisle slot exactly once on its own beam',()=>{
    const rows=new Set([...slots.values()].map(s=>s.y));
    const ids=new Set<string>();
    for(const y of rows)for(const upper of [true,false]){
      const panels=inspectionPanels(y,upper);
      for(const tile of panels){
        if(!tile.tile.startsWith('location/'))continue;
        const id=tile.tile.slice(9);
        const s=slots.get(id)!;
        expect(ids.has(id)).toBe(false);
        ids.add(id);
        expect(s.x<403).toBe(upper);
        expect(Math.abs(tile.at[0]-floorX(s.y))).toBeCloseTo(.861);
        expect(tile.at[1]).toBeCloseTo(shelfBase[s.level]-.04);
        expect(tile.at[2]).toBeCloseTo(floorZ(s.x));
      }
    }
    expect(ids).toEqual(new Set([...slots.values()].filter(s=>s.x!==403).map(s=>s.id)));
  });
  it('keeps scenery separate from inventory and loads one atlas of panels',()=>{
    const site=buildSite();
    expect([...site.solids,...site.rounds].every(part=>!part.location)).toBe(true);
    expect(site.panes.filter(p=>p.tile.startsWith('dock')&&p.face==='front').map(p=>p.tile))
      .toEqual(['dock0','dock1','dock2']);
    expect(building.structure.length+building.cartons.length+building.rounds.length).toBeLessThan(35000);
    expect(new Set([...building.panes,...building.rackSigns].map(p=>p.tile)).size).toBeLessThanOrEqual(42);
    expect([...building.structure,...building.cartons,...building.rounds].every(p=>
      p.size.every(n=>n>0&&Number.isFinite(n))&&p.center.every(Number.isFinite))).toBe(true);
  });
  it('lays each roller horizontally and keeps the two conveyors perpendicular',()=>{
    const rollers=building.rounds.filter(p=>p.size[0]===.142);
    expect(rollers.some(p=>p.pitch)).toBe(true);
    expect(rollers.some(p=>p.tilt)).toBe(true);
    for(const r of rollers)expect((r.pitch??0)+(r.tilt??0)).toBeCloseTo(Math.PI/2);
  });
  it('keeps the parcel on the belt through packing, loading and reverse seeks',()=>{
    for(const desk of [-33,-36,-39,-42]){
      expect(stagingPosition(desk,0,0)).toEqual([desk-.26,1.214,19.75]);
      expect(stagingPosition(desk,1,0)).toEqual(loadPosition(0,0));
      for(const turn of [.26,.45,.72]){
        const a=stagingPosition(desk,turn-.000001,0),b=stagingPosition(desk,turn,0);
        a.forEach((position,i)=>expect(position).toBeCloseTo(b[i],3));
      }
    }
    const route=Array.from({length:101},(_,n)=>loadPosition(n/100,0));
    expect(route.every((p,i)=>!i||(p[1]>=route[i-1][1]&&p[2]>route[i-1][2]))).toBe(true);
    expect(loadPosition(0,0)).toEqual(route[0]);
    expect(loadPosition(1,0)[1]).toBeCloseTo(1.12);
    expect(new Set(Array.from({length:9},(_,n)=>loadPosition(1,n).join(','))).size).toBe(9);
  });
});
