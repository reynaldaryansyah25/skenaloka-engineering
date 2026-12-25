import { BoxGeometry, CanvasTexture, Float32BufferAttribute, SRGBColorSpace } from 'three';
import { buildSite, type Panel } from './site';
import { floorX, floorZ, shelfBase, slots, type Point } from './facility';

export interface Part {
  center: Point;
  size: Point;
  color: string;
  tilt?: number;
  pitch?:number;
  location?: string;
  overhead?: boolean;
}

const navy = '#1462b8';
const beam = '#ff821d';
const yellow = '#ffbd24';
const steel = '#798592';
const rubber = '#25313d';
const wall = '#cbd6e4';
const paper = ['#d7b38c', '#c9996b', '#e5c69d', '#c5a47e', '#d4b893', '#c6ac8d', '#e2e1df'];

function buildFacility() {
  const {solids,rounds,panes,shade}=buildSite();
  const structure: Part[] = [];
  const rackSigns:Panel[]=[];
  const blocks=new Map<string,string>();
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
      blocks.set(key,slot.id.split('-')[0]);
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
    for(const s of [-1,1])box(x+s*.82,5.84,z,.12,.16,length+.1,navy);
    for (const base of shelfBase.slice(1)) {
      box(x, base, z, 1.61, 0.085, length, '#755c48');
      for (const side of [-1, 1]) box(x + 0.81 * side, base - 0.04, z, 0.09, 0.173, length, beam);
    }
    for (const side of [-1, 1]) {
      box(x + side * 0.98, 0.015, z, 0.055, 0.02, length + 0.44, yellow);
    }
    for (let bay = 0; bay <= positions.length / 3; bay++) {
      const end = z - length / 2 + bay * 3.9;
      for (const side of [-1, 1]) {
        box(x + side * 0.82, 2.94, end, 0.143, 5.88, 0.13, navy);
        box(x + side * 0.82, 0.14, end, 0.16, 0.28, 0.16, yellow);
      }
      for (let i = 0; i < 4; i++) {
        box(x, 0.82 + i * 1.36, end, 2.08, 0.084, 0.085, navy, i % 2 ? 0.66 : -0.66);
      }
      box(x, 5.79, end, 1.69, 0.115, 0.11, navy);
    }
    for (const sign of [-1, 1]) {
      const end = z + sign * (length / 2 + 0.22);
      if(sign===(z<0?1:-1)){
        // Ground faces carry the real block identifier. Keep the aisle open.
        box(x,5.24,end,1.58,1.03,.085,navy);
        rackSigns.push({at:[x,5.24,end+sign*.055],width:1.53,height:1,face:sign>0?'front':'back',tile:blocks.get(key)!});
      }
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
      for(let i=0;i<10;i++){
        const z=26.59+.163*i;
        rounds.push({center:[x,.376+.046*i,z],size:[.152,1.32,.152],color:steel,tilt:Math.PI/2});
        for(const s of [-1,1])box(x+s*.71,.376+.046*i,z,.08,.15,.167,beam);
      }
      box(x,.103,26.96,3.32,.17,2.38,'#586a82');
      for(let n=0;n<12;n++)box(x,.193,25.94+n*.18,3.31,.011,.028,steel);
      for(const s of [-1,1]){
        box(x+s*1.59,.2,26.95,.096,.02,2.34,yellow);
        box(x+s*2.06,2.12,26.7,.33,.83,.22,rubber);
        for(let j=0;j<3;j++)rounds.push({center:[x+s*2.06,2.35-j*.23,26.567],size:[.135,.15,.135],color:j===2?'#41dcac':'#635c61'});
      }
    }
    for (const side of [-1, 1]) {
      const px=x+side*2.45;
      rounds.push({center:[px,.61,26.4],size:[.25,1.22,.25],color:yellow},
        {center:[px,.91,26.4],size:[.26,.16,.26],color:rubber},
        {center:[px,1.15,26.4],size:[.26,.08,.26],color:rubber});
      box(px,.044,26.4,.39,.075,.39,steel);
    }
    if(x!==-35)box(x, 2, 27.8, 4.8, 4, 0.42, rubber);
  }

  // Service yard and lighting housings are part of the static instance batch.
  for (const side of [-1,1]) {
    for (let x=-48;x<50;x+=8) {
      box(x,4.72,side*27.18,3.8,.29,.49,rubber);
      box(x,4.62,side*26.91,3.52,.10,.06,'#b6f5ff');
      box(x,4.55,side*27.01,3.5,.04,.31,'#e0ffff');
    }
    for(let z=-24;z<=24;z+=6){
      box(50.2*side,4.68,z,.35,.32,3.9,navy);
      box(50*side,4.64,z,.08,.17,3.5,'#dbfaff');
    }
  }
  for (const bay of [-42,-35,-28]) {
    for(const side of [-1,1]){
      box(bay+side*2.44,2,27.04,.16,4,.27,rubber);
      for(let y=.26;y<1.9;y+=.52)box(bay+side*2.44,y,26.89,.17,.28,.04,yellow);
      box(bay+side*2.78,-.018,34,.081,.009,12,'#c9ced2');
    }
    box(bay,3.96,26.95,4.95,.15,.31,navy);
    box(bay,3.87,26.82,3.35,.06,.14,'#c5f8ff');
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
    panes.push({at:[x-.77,1.28,19.456],width:.49,height:.34,tile:'screen',face:'front'});
    // Scale, keyboard, printer, workstation header and supply tote.
    const keyboardZ=x<=-33?19.62:19.88;
    box(x-.75,.972,keyboardZ,.61,.047,.22,rubber);
    for(let r=0;r<4;r++)box(x-.75,1,keyboardZ-.08+r*.047,.55,.007,.022,steel);
    box(x,.969,19.76,.97,.036,.71,'#56637a');
    box(x+.96,1.12,19.51,.39,.33,.43,'#38506a');
    box(x+.96,1.28,19.51,.34,.04,.39,'#a6b9d0');
    box(x+.96,1.17,19.75,.2,.04,.12,'#f2f8ff');
    box(x+.75,.26,19.7,.51,.43,1,navy);
    box(x+.75,.47,19.7,.54,.055,1.08,'#367ace');
    const label=x===-27?'SORTIR':x===-30?'QC':'KEMAS '+(1+(-x-33)/3);
    box(x,1.849,19.14,1.06,.31,.07,navy);
    panes.push({at:[x,1.849,19.183],width:1.05,height:.301,tile:label,face:'front'});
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
  for(let n=0;n<31;n++)rounds.push({center:[-35,.342,21.81+n*.155],size:[.142,1.31,.142],color:steel,tilt:Math.PI/2});
  for(const s of [-1,1]){
    box(-35+s*.7,.365,24.65,.08,.17,3.76,beam);
    for(const z of [22.12,23.93,26.28])box(-35+s*.66,.158,z,.1,.316,.13,steel);
  }
  // A gravity chute connects each desk edge to the takeaway belt.
  // It lets the packer start a new order while the previous carton is in transit.
  for(const x of [-33,-36,-39,-42]){
    for(let i=0;i<10;i++)rounds.push({center:[x-.89,.903-.0574*i,20.37+.14*i],
      size:[.135,.84,.135],color:steel,tilt:Math.PI/2});
    for(const s of [-1,1])structure.push({center:[x-.89+.45*s,.654,21.03],
      size:[.07,.13,1.53],color:beam,pitch:Math.atan2(.574,1.4)});
    shadows.push([x-.89,21,.9,1.47]);
  }
  // Workbench discharge rollers connect to the central takeaway conveyor.
  for(const [a,b] of [[-43,-35.8],[-34.2,-32.8]]){
    for(let x=a;x<b;x+=.155)rounds.push({center:[x,.342,22.21],size:[.142,1.02,.142],color:steel,pitch:Math.PI/2});
    for(const s of [-1,1])box((a+b)/2,.351,22.21+s*.55,b-a,.14,.08,beam);
    const cap=a< -40?a-.07:b+.01;
    box(cap,.351,22.21,.1,.17,1.18,navy);
    for(let x=a+.1;x<b;x+=1.32)box(x,.16,22.21,.1,.32,.91,steel);
  }
  shadows.push([-35,24.13,1.43,4.84],[-37.85,22.21,10.34,1.16]);
  // Parked fork truck.
  shadows.push([-23, 19, 2.1, 3.3]);
  box(-23, 0.76, 19, 1.8, 1.1, 2.8, '#ffa306');
  box(-23, 1.39, 19, 1.3, 0.6, 0.76, rubber);
  box(-23, 2.58, 19, 1.9, 0.17, 2.2, yellow);
  for (const side of [-1, 1]) {
    for (const z of [18.1, 19.9]) {
      rounds.push({center:[-23+side*.83,.43,z],size:[.86,.4,.86],color:rubber,tilt:Math.PI/2},
        {center:[-23+side*1.03,.43,z],size:[.44,.06,.44],color:steel,tilt:Math.PI/2});
      box(-23 + side * 0.8, 1.8, z, 0.08, 1.63, 0.08, rubber);
    }
    box(-23 + side * 0.52, 1.6, 17.45, 0.18, 3.2, 0.2, rubber);
    box(-23 + side * 0.52, 0.12, 16.6, 0.18, 0.08, 1.88, steel);
  }
  for(const z of [7.2,12.1]){
    for(const s of [-1,1]){
      box(-20+s*1.27,.013,z,.1,.018,5.1,'#f0ede0');
      for(const dz of [-2.25,2.25]){
        const x=-20+s*1.42;
        rounds.push({center:[x,.4,z+dz],size:[.125,.8,.125],color:yellow});
        box(x,.077,z+dz,.22,.14,.22,navy);
      }
      box(-20+s*1.42,.75,z,.084,.078,4.6,yellow);
      box(-20+s*1.42,.37,z,.084,.078,4.6,yellow);
    }
  }
  structure.push(...solids);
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
  return { structure, cartons, shadows, rounds, panes, rackSigns, shade };
}

export const building = buildFacility();

export function boxGeometry(packaging: boolean) {
  const geometry = new BoxGeometry();
  const uv = geometry.attributes.uv;
  const colors: number[] = [];
  for (let i = 0; i < uv.count; i++) {
    const top = geometry.attributes.normal.getY(i) > 0;
    if (packaging) uv.setY(i, (uv.getY(i) + Number(top)) / 2);
    const shade = geometry.attributes.position.getY(i) > 0 ? 1 : packaging ? .47 : .69;
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function cartonTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=256;
  canvas.height=512;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#f0e9df';ctx.fillRect(0,0,256,512);
  // Corrugation, folded kraft edges and a slightly glossy tape seam.
  for(let i=0;i<256;i+=3){
    ctx.fillStyle='rgba(116,78,44,'+(i%11)*.009+')';ctx.fillRect(i,0,1,512);
  }
  const tape=ctx.createLinearGradient(107,0,149,0);
  for(const [pos,color] of [[0,'#a08d6b'],[.07,'#d5c9b6'],[.45,'#fff7df'],[.84,'#ddd3bc'],[1,'#b3a078']] as const)
    tape.addColorStop(pos,color);
  ctx.fillStyle=tape;ctx.fillRect(107,0,42,308);ctx.fillRect(107,467,42,45);
  ctx.fillStyle='#796b55';ctx.fillRect(127,0,2,256);
  for(const y of [0,256]){
    ctx.strokeStyle='#81684d';ctx.lineWidth=4;ctx.strokeRect(0,y,256,256);
    ctx.strokeStyle='#fff3dc';ctx.lineWidth=1.5;ctx.strokeRect(4,y+4,248,248);
    const top=y===0;
    const left=top?24:146;
    ctx.fillStyle='#fdfdfb';ctx.fillRect(left, y+64,91,87);
    ctx.fillStyle='#302f31';ctx.font='bold 10px Arial';
    ctx.fillText('SKENALOKA',left+7,y+79);
    for(let i=0;i<26;i++)ctx.fillRect(left+7+i*3,y+87,(i*i)%5>2?2.6:1.2,29);
    for(const [i,l] of [57,70,39].entries())ctx.fillRect(left+7,y+123+i*8,l,3);
    ctx.font='bold 29px Arial';ctx.fillText('↑↑',18,y+209);
    ctx.fillStyle='#62584d';ctx.fillRect(17,y+216,33,2);
    ctx.strokeStyle='#62584d';ctx.strokeRect(12,y+174,44,52);
    for(let i=0;i<6;i++)ctx.fillRect(176,y+199+i*5,48-i%3*5,1.3);
  }
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;texture.anisotropy=4;
  return texture;
}
