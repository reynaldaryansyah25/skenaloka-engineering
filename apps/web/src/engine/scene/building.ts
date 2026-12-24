import { BoxGeometry, CanvasTexture, Float32BufferAttribute, SRGBColorSpace } from 'three';
import { floorX, floorZ, shelfBase, slots, type Point } from './facility';

export interface Part {
  center: Point;
  size: Point;
  color: string;
  tilt?: number;
  location?: string;
  overhead?: boolean;
}

const navy = '#175188';
const beam = '#ea792d';
const yellow = '#ffbd24';
const steel = '#798592';
const rubber = '#25313d';
const wall = '#d1d4d3';
const paper = ['#d7b38c', '#c9996b', '#e5c69d', '#c5a47e', '#d4b893', '#c6ac8d', '#e2e1df'];

function buildFacility() {
  const structure: Part[] = [];
  const cartons: Part[] = [];
  const shadows: [number, number, number, number][] = [];
  let seed = 33871;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, tilt = 0) {
    structure.push({ center: [x, y, z], size: [w, h, d], color, tilt });
  }
  function load(x: number, base: number, z: number, width: number, depth: number, height: number, location?: string) {
    const count = random() > 0.42 ? 2 : 1;
    const tiers = height > 0.9 ? 2 : 1;
    const color = paper[Math.floor(random() * paper.length)];
    for (let column = 0; column < count; column++) {
      const cz = z + (column - (count - 1) / 2) * depth / count;
      for (let row = 0; row < tiers; row++) {
        cartons.push({
          center: [x + (random() - 0.5) * 0.055, base + (row + 0.5) * height / tiers, cz],
          size: [width - 0.08 * random(), height / tiers - 0.012, depth / count - 0.025],
          color, location,
        });
      }
    }
  }
  function pallet(x: number, y: number, z: number, width: number, depth: number) {
    box(x, y + 0.08, z, width, 0.05, depth, '#bb8f5e');
    for (const offset of [-0.42, 0, 0.42]) {
      box(x, y + 0.03, z + offset * depth, width, 0.065, 0.12, '#966c47');
    }
  }
  function outline(x: number, z: number, w: number, d: number, color = yellow) {
    for (const sign of [-1, 1]) {
      box(x + sign * w / 2, 0.012, z, 0.08, 0.015, d, color);
      box(x, 0.012, z + sign * d / 2, w, 0.015, 0.08, color);
    }
  }

  // Each bank is inferred from its ground-level faces, split across the central corridor.
  const rows = new Map<string, number[]>();
  for (const slot of slots.values()) {
    const x = floorX(slot.y);
    const z = floorZ(slot.x);
    if (slot.level === 1) {
      const key = `${slot.y}:${slot.x < 403 ? 'left' : 'right'}`;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push(z);
    }

    if (slot.x === 403) continue;
    fillSlot(slot, x, z);
  }

  function fillSlot(slot: {level: number; id: string}, x: number, z: number) {
    const base = shelfBase[slot.level];
    const isUpper = slot.level > 2;
    const sections = isUpper ? 3 : 1;
    for (let section = 0; section < sections; section++) {
      const center = z + (isUpper ? section - 1 : 0) * 1.24;
      if (isUpper) pallet(x, base + 0.05, center, 1.53, 1.2);
      const height = (isUpper ? 1.34 : 1.09) * (0.48 + random() * 0.52);
      load(x, base + (isUpper ? 0.16 : 0.055), center, 1.47, 1.18, height, slot.id);
    }
  }

  for (const [key, positions] of rows) {
    const x = floorX(Number(key.split(':')[0]));
    const length = positions.length / 3 * 3.9;
    const z = (Math.min(...positions) + Math.max(...positions)) / 2;
    shadows.push([x, z, 1.94, length]);
    for (const base of shelfBase.slice(1)) {
      box(x, base, z, 1.61, 0.085, length, '#755c48');
      for (const side of [-1, 1]) box(x + 0.81 * side, base - 0.04, z, 0.07, 0.145, length, beam);
    }
    for (const side of [-1, 1]) {
      box(x + side * 0.98, 0.015, z, 0.055, 0.02, length + 0.44, yellow);
      for (let bay = 0; bay < positions.length / 3; bay++) {
        const center = z - length / 2 + bay * 3.9 + 1.02;
        for (const level of [1, 2, 3, 4]) {
          const height = shelfBase[level] - 0.04;
          box(x + side * 0.85, height, center, 0.012, 0.104, 0.37, '#f4f2df');
          box(x + side * 0.86, height, center - 0.05, 0.011, 0.062, 0.16, '#383832');
        }
      }
    }
    for (let bay = 0; bay <= positions.length / 3; bay++) {
      const end = z - length / 2 + bay * 3.9;
      for (const side of [-1, 1]) {
        box(x + side * 0.82, 2.94, end, 0.10, 5.88, 0.11, navy);
        box(x + side * 0.82, 0.14, end, 0.16, 0.28, 0.16, yellow);
      }
      for (let i = 0; i < 4; i++) {
        box(x, 0.82 + i * 1.36, end, 2.08, 0.055, 0.07, navy, i % 2 ? 0.66 : -0.66);
      }
      box(x, 5.79, end, 1.69, 0.075, 0.08, navy);
    }
    for (const sign of [-1, 1]) {
      const end = z + sign * (length / 2 + 0.22);
      box(x, 0.016, end, 1.94, 0.02, 0.08, yellow);
      for (const side of [-1, 1]) {
        box(x + side * 0.8, 0.44, end, 0.15, 0.88, 0.15, yellow);
        box(x + side * 0.8, 0.65, end, 0.155, 0.13, 0.155, rubber);
      }
    }
  }

  // Cutaway perimeter, clerestory glazing, doors and pedestrian markings.
  for (const side of [-1, 1]) {
    box(side * 50.5, 2.6, 0, 0.32, 5.2, 55, wall);
    const walls = side===1 ? [[-44,13],[9,83]] : [[0,101]];
    for(const [center,length] of walls){
      box(center, 2.6, side * 27.5, length, 5.2, 0.35, wall);
      box(center, 0.43, side * 27.25, length, 0.86, 0.22, '#8c939b');
    }
    if(side===1)box(-35,4.65,27.5,5,1.1,.35,wall);
    box(0, 5.25, side * 27.5, 101.5, 0.16, 0.56, '#eef1f6');
    box(side * 50.5, 5.25, 0, 0.56, 0.16, 55, '#eef1f6');
    shadows.push([0, side * 27.5, 101, 0.6], [side * 50.5, 0, 0.6, 55]);
    for (let i = -50; i <= 50; i += 5) {
      if(i===-35&&side===1)continue;
      box(i, 2.6, side * 27.22, 0.28, 5.3, 0.38, '#b1b7bc');
      if (i === 50 || (side > 0 && i < -15)) continue;
      box(i + 2.5, 3.75, side * 27.25, 3.95, 1.45, 0.12, steel);
      for (let pane = 0; pane < 5; pane++) {
        box(i + 1 + pane * 0.75, 3.75, side * 27.14, 0.7, 1.3, 0.075, '#e6f7ff');
      }
    }
    for (let i = -26; i <= 26; i += 4) {
      box(side * 50.25, 2.6, i, 0.4, 5.3, 0.24, '#a8b4bf');
    }
    box(0, 0.013, side * 25.12, 98, 0.018, 0.088, yellow);
    box(side * 49.1, 0.013, 0, 0.088, 0.018, 50.3, yellow);
  }

  for (const x of [-6, 48.6]) {
    for (let j = 0; j < 10; j++) box(x, 0.018, -0.75 + j * 0.5, 2.5, 0.02, 0.22, '#f6f4e6');
  }
  for (const x of [-42, -35, -28]) {
    if(x!==-35){
    box(x, 2.05, 27.2, 4.95, 4.1, 0.46, rubber);
    for (let i = 0; i < 12; i++) box(x, 0.16 + i * 0.32, 26.93, 4.46, 0.31, 0.16, '#aab3be');
    for (const offset of [-1.35, 0, 1.35]) box(x + offset, 2.4, 26.78, 1.04, 0.32, 0.15, '#304959');
    }else{
      box(x,3.86,27.2,4.9,.5,.5,rubber);
      box(x,.055,26.7,3.3,.1,2.6,'#556775');
    }
    for (const side of [-1, 1]) {
      box(x + side * 2.45, 0.61, 26.4, 0.25, 1.22, 0.25, yellow);
      box(x + side * 2.75, 0.012, 33, 0.12, 0.04, 11.5, yellow);
    }
    if(x!==-35)box(x, 2, 27.8, 4.8, 4, 0.42, rubber);
    if (x === -28) continue;
    shadows.push([x, 33, 3.1, 10.8]);
    if(x===-35){
      for(const s of [-1,1])box(x+s*1.49,1.88,31.99,.08,2.83,8,'#e3e8ef');
      box(x,3.28,31.99,3.05,.1,8,'#f0f0ed');
      box(x,1.89,35.9,2.96,2.8,.08,steel);
      box(x,.84,31.99,2.96,.09,8,'#adbbc5');
    }else box(x, 1.81, 31.99, 3.05, 2.8, 8, '#f0f0ed');
    box(x, 0.57, 33.1, 2.8, 0.56, 10.6, rubber);
    box(x, 1.42, 37.3, 2.85, 2.31, 2.36, '#f7f8f7');
    box(x, 2.33, 37, 2.9, 0.97, 1.62, '#e8ecee');
    box(x, 1.96, 38.48, 2.61, 0.89, 0.1, '#263947', 0);
    box(x, 2.54, 38.14, 2.69, 0.12, 0.69, '#263947');
    box(x, 0.86, 38.51, 1.73, 0.6, 0.1, rubber);
    for (const side of [-1, 1]) {
      box(x + side * 1.6, 1.85, 38, 0.29, 0.34, 0.19, rubber);
      box(x + side * 1.45, 1.95, 37.46, 0.06, 0.85, 1.34, '#314252');
      for (const z of [29, 30, 35, 37.5]) box(x + side * 1.45, 0.5, z, 0.39, 0.96, 0.87, rubber);
    }
  }

  // Illustrative staging props are independent of the replay inventory.
  for (const x of [-44, -34, -25, -15]) {
    for (const z of [7, 13, 19]) {
      if (z === 19 && x < -20) continue;
      outline(x, z, 6.9, 4.6);
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 2; j++) {
          if (random() < 0.19) continue;
          const px = x + (i - 1) * 1.94;
          const pz = z + (j - 0.5) * 1.96;
          shadows.push([px, pz, 1.8, 1.8]);
          pallet(px, 0, pz, 1.73, 1.76);
          for (const side of [-1, 1]) load(px + side * 0.42, 0.11, pz, 0.8, 1.68, 0.98 + random() * 0.7);
        }
      }
    }
  }
  for (const z of [7, 15, 21]) {
    box(-7.9, 0.91, z, 2.9, 0.13, 1.42, '#ddd7c9');
    box(-7.6, 1.23, z, 0.7, 0.55, 0.19, rubber);
    load(-8.8, 0.99, z, 0.8, 1, 0.58);
    for (const side of [-1, 1]) box(-7.9 + side, 0.46, z, 0.1, 0.93, 1.21, steel);
  }
  // Consolidation, inspection and packing line. Instanced hardware never owns stock.
  outline(-34,19.1,17.7,4.55);
  outline(-35,23.7,4.5,2.6);
  for(const x of [-27,-30,-33,-36,-39,-42]){
    box(x,.89,19.7,2.55,.12,1.28,'#c9dadc');
    box(x,.8,19.7,2.55,.09,1.28,navy);
    for(const s of [-1,1]){
      box(x+s*1.1,.42,19.7,.12,.84,1.15,steel);
      box(x+s*1.1,1.48,19.14,.07,1.12,.07,steel);
    }
    box(x,2.07,19.14,2.3,.11,.18,'#edf7fb');
    box(x-.77,1.28,19.4,.55,.4,.09,rubber);
    box(x-.77,1.28,19.455,.49,.34,.03,'#1e9faa');
    box(x-.77,1.08,19.4,.07,.25,.08,rubber);
    shadows.push([x,19.7,2.6,1.3]);
  }
  for(let n=0;n<6;n++){
    const x=-28.2+n*.48;
    for(const h of [.46,1.16,1.86]){
      box(x,h,17.42,.45,.44,.62,navy);
      box(x,h,17.76,.42,.39,.04,'#394954');
      box(x,h-.25,17.75,.46,.09,.09,beam);
    }
  }
  for(let n=0;n<13;n++) box(-35,.34,21.38+n*.4,1.32,.12,.34,'#647885');
  for(const s of [-1,1]) box(-35+s*.7,.37,23.8,.08,.17,5.4,beam);
  // Parked fork truck.
  shadows.push([-23, 19, 2.1, 3.3]);
  box(-23, 0.76, 19, 1.8, 1.1, 2.8, '#ffa306');
  box(-23, 1.39, 19, 1.3, 0.6, 0.76, rubber);
  box(-23, 2.58, 19, 1.9, 0.17, 2.2, yellow);
  for (const side of [-1, 1]) {
    for (const z of [18.1, 19.9]) {
      box(-23 + side * 0.83, 0.43, z, 0.4, 0.86, 0.89, rubber);
      box(-23 + side * 0.8, 1.8, z, 0.08, 1.63, 0.08, rubber);
    }
    box(-23 + side * 0.52, 1.6, 17.45, 0.18, 3.2, 0.2, rubber);
    box(-23 + side * 0.52, 0.12, 16.6, 0.18, 0.08, 1.88, steel);
  }
  // The upper reserve bridges are visible in orbit and when inspected.
  // Keep the ground route in the central corridor unobstructed in plan view.
  const startBeams = structure.length;
  const startBoxes = cartons.length;
  for (const slot of slots.values()) {
    if (slot.x !== 403) continue;
    const x = floorX(slot.y);
    const z = floorZ(slot.x);
    const base = shelfBase[slot.level];
    box(x, base, z, 1.61, 0.085, 3.81, '#755c48');
    for (const side of [-1, 1]) box(x + 0.81 * side, base - 0.04, z, 0.07, 0.145, 3.81, beam);
    fillSlot(slot, x, z);
  }
  for (const part of structure.slice(startBeams)) part.overhead = true;
  for (const part of cartons.slice(startBoxes)) part.overhead = true;
  return { structure, cartons, shadows };
}

export const building = buildFacility();

export function boxGeometry(packaging: boolean) {
  const geometry = new BoxGeometry();
  const uv = geometry.attributes.uv;
  const colors: number[] = [];
  for (let i = 0; i < uv.count; i++) {
    const top = geometry.attributes.normal.getY(i) > 0;
    if (packaging) uv.setY(i, (uv.getY(i) + Number(top)) / 2);
    const shade = geometry.attributes.position.getY(i) > 0 ? 1 : 0.52;
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function cartonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#e5e1dd';
  ctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 512; i += 4) {
    ctx.fillStyle = 'rgba(120,90,55,' + (i % 7) * 0.012 + ')';
    ctx.fillRect(0, i, 256, 2);
  }
  ctx.fillStyle = '#c4b49b';
  ctx.fillRect(110, 0, 36, 307);
  ctx.fillStyle = '#716557';
  ctx.fillRect(127, 0, 2, 256);
  for (const y of [0, 256]) {
  ctx.strokeStyle = '#807565';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, y, 256, 256);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(150, y + 68, 89, 76);
    ctx.fillStyle = '#33383c';
    for (let i = 0; i < 20; i++) ctx.fillRect(164 + i * 3, y + 82, i % 3 ? 1 : 2.5, 23);
    ctx.fillRect(164, y + 110, 42, 4);
    ctx.fillRect(164, y + 120, 57, 3);
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('↑ ↑', 16, y + 214);
    ctx.fillStyle = '#6f6259';
    ctx.fillRect(18, y + 224, 31, 2);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function floorShading(hidden: (x: number, z: number) => boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(1024, 512);
  ctx.scale(16, 16);
  ctx.strokeStyle = '#26344540';
  ctx.lineWidth = 0.025;
  for (let x = -54; x <= 54; x += 6) {
    for (let z = -30; z <= 30; z += 6) ctx.strokeRect(x, z, 6, 6);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(-50.25, -27.15, 100.5, 54.3);
  ctx.clip();
  ctx.transform(1, 0, 0.62, 1, 0, 0);
  ctx.shadowBlur = 20;
  ctx.shadowColor = '#fff4da9e';
  ctx.fillStyle = '#fff3d849';
  for (let x = -68; x < 67; x += 21) {
    for (let z = -32; z < 32; z += 17) {
      for (let i = 0; i < 5; i++) ctx.fillRect(x + 1.34 * i, z, 1.08, 8.5);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#1116278c';
  ctx.shadowColor = '#192233e6';
  for (const [x, z, w, d] of building.shadows) {
    if (hidden(x, z)) continue;
    for (const blur of [24, 6]) {
      ctx.shadowBlur = blur;
      ctx.fillRect(x - w / 2, z - d / 2, w, d);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
