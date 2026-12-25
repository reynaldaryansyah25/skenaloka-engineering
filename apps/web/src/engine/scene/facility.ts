import type { LayoutNode } from '../../types/replay';
import storage from './storage.json';

// Storage_Location.csv v1 (10.17632/pf2w725pw3.1, CC BY 4.0).
// The viewport rotates the plan so the central corridor runs left to right.
// Display units are independent of the engine's travel distances.
export const floorX = (y: number) => (y - 720) * 0.064;
export const floorZ = (x: number) => (x - 385) * 0.078;
export type Point = [number, number, number];
export const point = (node: Pick<LayoutNode, 'x' | 'y'>, height = 0): Point =>
  [floorX(node.y), height, floorZ(node.x)];

export const slots = new Map(storage.map(slot => [slot.id, slot]));
export const shelfBase = [0, 0.17, 1.42, 2.67, 4.23];
export const facility = {
  blocks: new Set(storage.map(slot => slot.id.split('-')[0])).size,
  levels: new Set(storage.map(slot => slot.level)).size,
  locations: storage.length,
  // Each pair of back-to-back shelf faces shares a row. Include both outer aisles.
  aisles: new Set(storage.filter(slot => slot.level === 1).map(slot => slot.y)).size / 2 + 1,
};

export const zones = [
  { title: 'Blok A–G', x: -30, z: -12, height: 5.8 },
  { title: 'Blok H–R · Kiri', x: 17, z: -12, height: 5.8 },
  { title: 'Blok H–Q · Kanan', x: 36, z: 16, height: 5.8 },
  { title: 'Penerimaan', x: -41, z: 7, height: 1.3 },
  { title: 'Pengiriman', x: -36, z: 24, height: 1.3 },
];

export type CameraMode = 'overview' | 'top' | 'orbit' | 'follow' | 'rack' | 'area';
export type Layer = 'network' | 'route' | 'stock' | 'activity' | 'heat' | 'traffic' | 'queue';
export interface View {
  mode: CameraMode;
  area?: typeof zones[number];
}

const routeColors=['#30eaff','#ffad41','#b991ff','#51e7a2','#ff7398'];
export function routeColor(id:string){
  const index=Number(id.match(/(\d+)$/)?.[1]??1);
  return routeColors[Math.max(0,index-1)%routeColors.length];
}

export function pickerName(id: string) {
  return id.replace(/^picker-(\d+)(?::(\d+))?$/, (_, n: string, index: string) => 'Picker ' + (index||n).padStart(2, '0'));
}

// Face direction of each double-sided row, including irregular spacing at the dock.
const faces = Array.from(new Set(storage.filter(slot => slot.level === 1).map(slot => slot.y)))
  .sort((a, b) => a - b);
export const faceSide = (y: number) => faces.indexOf(y) % 2 === 0 ? -1 : 1;

// In the two inspection views, temporarily cut away the bank between the lens
// and the subject. All other views keep the full footprint.
export function cutaway(view: View, selected: LayoutNode, picker?: LayoutNode) {
  if (view.mode === 'rack' || (view.mode === 'follow' && picker && picker.x !== 403 && Math.abs(picker.y-selected.y)<65)) {
    const direction = faceSide(selected.y);
    const index = faces.indexOf(selected.y) + direction;
    const adjacent = faces[index];
    if (adjacent !== undefined && Math.abs(adjacent - selected.y) < 90) {
      const back = faces[index + direction] ?? adjacent;
      return { x: floorX((adjacent + back) / 2), upper: selected.x <= 403 };
    }
  }
  return null;
}

export function slotSize(level: number): Point {
  return level > 2 ? [1.65, 1.52, 3.87] : [1.65, 1.22, 1.23];
}
