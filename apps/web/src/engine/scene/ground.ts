import {CanvasTexture,SRGBColorSpace} from 'three';
import {building} from './building';

type Context=CanvasRenderingContext2D;
type Footprint=[number,number,number,number];

// Generate markings once in site coordinates. No scene capture or per-frame
// reflection pass. One texel is roughly 7.5 cm in the exterior model.
function ground(w:number,d:number,resolution:number){
  const canvas=document.createElement('canvas');
  canvas.width=resolution;
  canvas.height=Math.round(resolution*d/w);
  const ctx=canvas.getContext('2d')!;
  ctx.translate(canvas.width/2,canvas.height/2);
  ctx.scale(canvas.width/w,canvas.height/d);
  return ctx;
}
function finish(ctx:Context){
  const texture=new CanvasTexture(ctx.canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

// Reuse a small feathered mask for contact shadows rather than blurring
// the whole floor for each pallet when the inspection camera changes bays.
function paintContacts(ctx:Context,footprints:Footprint[],spread:number,opacity:number){
  const stamp=document.createElement('canvas');
  stamp.width=stamp.height=128;
  const shadow=stamp.getContext('2d')!;
  shadow.shadowBlur=14;
  shadow.shadowColor='#0c1525';
  shadow.fillStyle='#0c1525';
  shadow.fillRect(24,24,80,80);
  ctx.save();
  for(const [x,z,w,d] of footprints){
    ctx.globalAlpha=opacity*.53;
    ctx.drawImage(stamp,x-w*.7-spread,z-d*.7-spread,w*1.4+spread*2,d*1.4+spread*2);
    ctx.globalAlpha=opacity;
    ctx.drawImage(stamp,x-w*.79-.08,z-d*.79-.08,w*1.58+.16,d*1.58+.16);
  }
  ctx.restore();
}

function glow(ctx:Context,x:number,z:number,w:number,d:number,color:string){
  ctx.save();
  ctx.translate(x,z);
  ctx.scale(w,d);
  const light=ctx.createRadialGradient(0,0,.04,0,0,1);
  light.addColorStop(0,color);
  light.addColorStop(1,'#e9f8ff00');
  ctx.fillStyle=light;
  ctx.fillRect(-1,-1,2,2);
  ctx.restore();
}
function crossing(ctx:Context,x:number,z:number,turn=false){
  ctx.save();
  ctx.translate(x,z);
  if(turn)ctx.rotate(Math.PI/2);
  ctx.fillStyle='#dde8ffbc';
  for(let n=0;n<10;n++)ctx.fillRect(-1.6,n*.7-3.5,3.2,.34);
  ctx.restore();
}
function arrow(ctx:Context,x:number,z:number,angle:number){
  ctx.save();
  ctx.translate(x,z);ctx.rotate(angle);
  ctx.fillStyle='#c5d5e3be';
  ctx.fill(new Path2D('M-1.3 -.13H.44V-.56L1.48 0 .44 .56V.13H-1.3Z'));
  ctx.restore();
}

export function yardMap(eco=false){
  const ctx=ground(154,99,eco?1024:2048);
  ctx.fillStyle='#17213080';ctx.fillRect(-77,-49.5,154,99);
  ctx.fillStyle='#45526790';ctx.fillRect(-68,-32,130,70);
  ctx.fillStyle='#8c9bb0';ctx.fillRect(-67,-29,128,59);
  ctx.fillStyle='#59697c';ctx.fillRect(-66.6,-28.8,127.4,58.5);
  // Road shoulders, lane separators, designated pedestrian crossings.
  ctx.lineWidth=.14;ctx.strokeStyle='#becbe38c';
  ctx.beginPath();ctx.roundRect(-76,-48.5,152,97,6);ctx.stroke();
  ctx.beginPath();ctx.roundRect(-67.7,-32,129.9,70,3);ctx.stroke();
  ctx.strokeStyle='#d3e1f7b5';ctx.setLineDash([2.2,2.1]);
  ctx.beginPath();ctx.roundRect(-72,-40,141,82,5);ctx.stroke();
  ctx.setLineDash([]);
  for(let n=0;n<27;n++){
    const x=-21.39+2.5*n;
    ctx.fillStyle='#d5e1edcc';
    ctx.fillRect(x,30.55,.105,5.77);
    ctx.fillRect(x-.25,36.31,.6,.11);
    ctx.fillStyle='#b1bed5';
    ctx.fillRect(x+.68,31.01,1.23,.2);
  }
  for(const x of [-58,54]){
    crossing(ctx,x,34.6);
    crossing(ctx,x,42);
    for(const dx of [-2,2]){
      ctx.fillStyle='#f6be4770';
      ctx.fillRect(x+dx,30.8,.12,14.8);
    }
  }
  for(const x of [-42,-35,-28]){
    ctx.fillStyle='#2f3e52';ctx.fillRect(x-2.63,27.65,5.26,11);
    ctx.fillStyle='#ffd678d4';
    for(const s of [-1,1])ctx.fillRect(x+s*2.12,28,.14,10.73);
    ctx.fillRect(x-2.63,38.59,5.26,.14);
    ctx.save();ctx.translate(x,37.2);ctx.rotate(-Math.PI*.5);
    ctx.fillStyle='#dce2edc4';ctx.font='bold 1px Arial';ctx.fillText('0'+(1+(x+42)/7),0,.31);ctx.restore();
  }
  crossing(ctx,-23.99,33.42);
  for(const x of [-45,-24,0,24,47]){
    arrow(ctx,x,45.5,0);arrow(ctx,x,-43,Math.PI);
  }
  for(const z of [-24,0,21]){
    arrow(ctx,-74,z,Math.PI/2);arrow(ctx,72,z,-Math.PI/2);
  }
  paintContacts(ctx,building.shade,.55,.65);
  for(const x of [-49,-16,8,32,53])glow(ctx,x,40,5.1,4.8,'#c9ebff45');
  for(const x of [-42,-35]){
    for(const s of [-1,1]) glow(ctx,x+s*1.14,39.7,.86,2.28,'#cdeaff4a');
  }
  for(let x=-19.75;x<50;x+=5)glow(ctx,x,29.4,2.41,2.55,'#a1caff70');
  return finish(ctx);
}

export function floorShading(hidden:(x:number,z:number)=>boolean,eco=false){
  const ctx=ground(101,55,eco?1024:2048);
  ctx.lineWidth=.04;ctx.strokeStyle='#39435a35';
  for(let x=-54;x<54;x+=6)for(let z=-30;z<30;z+=6)ctx.strokeRect(x,z,6,6);
  ctx.save();ctx.transform(1,0,-.52,1,0,0);
  for(let x=-72;x<72;x+=19)for(let z=-32;z<32;z+=15){
    ctx.fillStyle='#fff6e442';
    for(let i=0;i<5;i++)ctx.fillRect(x+1.34*i,z,1.08,7.9);
  }
  ctx.restore();
  // Safety hatching along the packing line, leaving the transfer lane open.
  ctx.save();
  ctx.fillStyle='#ffd253cf';
  for(const x of [-43.4,-25]){
    ctx.save();ctx.translate(x,19.5);ctx.transform(1,.6,0,1,0,0);
    for(let j=-5;j<5;j++)ctx.fillRect(-.23,j*.48,.46,.21);
    ctx.restore();
  }
  ctx.restore();
  ctx.fillStyle='#f4faff99';ctx.font='bold .88px Arial';
  ctx.fillText('02',-38.2,25.33);
  ctx.fillText('01',-45.22,25.33);
  ctx.fillText('03',-31.2,25.33);
  paintContacts(ctx,building.shadows.filter(([x,z])=>!hidden(x,z)),.48,.59);
  for(let x=-47;x<51;x+=8)for(const s of [-1,1])glow(ctx,x,26.5*s,4.1,2.7,'#afeaff55');
  for(const x of [-42,-39,-36,-33,-30,-27])glow(ctx,x,20.41,1.95,1.3,'#d6f7ff52');
  return finish(ctx);
}
