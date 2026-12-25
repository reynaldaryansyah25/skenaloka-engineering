import {BufferGeometry,CanvasTexture,Float32BufferAttribute,SRGBColorSpace} from 'three';
import type {Panel} from './site';
import {faceSide,floorX,floorZ,shelfBase,slots,type Point} from './facility';

type Painter=CanvasRenderingContext2D;
function fill(ctx:Painter,color:string|CanvasGradient,x=0,y=0,w=256,h=128){
  ctx.fillStyle=color;
  ctx.fillRect(x,y,w,h);
}
function gradient(ctx:Painter,...colors:string[]){
  const g=ctx.createLinearGradient(0,0,0,128);
  colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
  return g;
}
function logo(ctx:Painter,x:number,y:number,unit:number){
  ctx.save();ctx.translate(x,y);ctx.scale(unit/40,unit/40);
  ctx.fillStyle='#71f6ff';
  ctx.fill(new Path2D('M20 1 36 10 29 14 20 9 9 15 28 25 20 30 2 20 2 11ZM20 39 4 30 11 26 20 31 31 25 12 15 20 10 38 20 38 29Z'));
  ctx.restore();
}

function paintTile(ctx:Painter,key:string){
  const silver=gradient(ctx,'#9facbe','#f4f8ff','#cedbef');
  const blue=gradient(ctx,'#1a72e3','#0c3887');
  if(key==='windows'||key==='windscreen'){
    fill(ctx,gradient(ctx,'#0c1b36','#234977','#628dbc','#193c6c','#101f3a'));
    ctx.save();
    ctx.transform(1,0,-.19,1,0,0);
    for(const x of [27,38,59,134,213])fill(ctx,'#bcdcff29',x,0,x===38?20:5,128);
    ctx.restore();
    if(key==='windows'){
      for(let i=0;i<=256;i+=32){
        fill(ctx,'#102545',i,0,2.4,128);
        fill(ctx,'#ff9c38',i,0,1.2,128);
      }
      fill(ctx,'#1d2c46',0,34,256,4);
    }
  }else if(key==='roof'){
    fill(ctx,silver);
    for(let x=0;x<256;x+=8){
      fill(ctx,'#acbbce55',x,0,1,128);
      fill(ctx,'#ffffffba',x+1,0,1,128);
    }
    for(let y=0;y<=128;y+=8)fill(ctx,'#7c879a14',0,y,256,.55);
    for(const side of [0,252])fill(ctx,'#62738e66',side,0,4,128);
  }else if(key==='fan'){
    fill(ctx,'#aebdcb');
    ctx.save();ctx.translate(128,64);ctx.scale(2,1);
    ctx.fillStyle='#445467';ctx.beginPath();ctx.arc(0,0,60,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#99a9ba';ctx.lineWidth=2;
    for(let r=10;r<62;r+=5){
      ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();
      ctx.fillStyle='#79889a';ctx.fillRect(0,0,57,2);ctx.rotate(Math.PI/5);
    }
    ctx.restore();
  }else if(key==='shutter'){
    fill(ctx,gradient(ctx,'#3e526f','#9cafc9','#d0dcec','#96a9c4'));
    for(let i=0;i<128;i+=9){
      fill(ctx,'#5a7298',0,i,256,1.1);
      fill(ctx,'#ffffff55',0,i+1,256,1);
    }
    for(const x of [23,99,175])fill(ctx,'#1c314d',x,56,56,13);
    fill(ctx,'#162b49',0,119,256,9);
  }else if(key==='name'||key==='logo'){
    fill(ctx,blue);
    if(key==='name'){
      ctx.save();ctx.scale(.75,2);logo(ctx,8,4,55);ctx.restore();
      ctx.fillStyle='white';ctx.font='900 58px Arial';ctx.textBaseline='middle';
      ctx.fillText('SKENALOKA',52,67,198);
    }else{ctx.save();ctx.scale(2,1);logo(ctx,10,10,108);ctx.restore()}
  }else if(key.startsWith('location/')){
    fill(ctx,'#263149');
    fill(ctx,'#fffef4',4,7,248,114);
    fill(ctx,'#1255af',4,7,16,114);
    ctx.fillStyle='#162534';ctx.font='bold 74px Arial';
    ctx.fillText(key.slice(9),28,87,151);
    for(let x=186;x<239;x+=4)fill(ctx,'#162534',x,24,x%3?1:3,79);
  }else if(key==='post'){
    fill(ctx,gradient(ctx,'#12559a','#2480cc','#165497'));
    for(let i=0;i<12;i++)for(const x of [50,160]){
      fill(ctx,'#75bbe1',x,4+i*10,47,4.2);
      fill(ctx,'#093265',x,3.4+i*10,47,4);
    }
    fill(ctx,'#649ac5',0,0,18,128);
  }else if(key==='screen'){
    fill(ctx,'#101d36');
    fill(ctx,'#2b4771',0,0,256,22);
    ctx.fillStyle='#d8fffd';ctx.font='bold 12px Arial';ctx.fillText('SKENALOKA     /     WMS',9,16);
    for(let i=0;i<4;i++){
      fill(ctx,'#7596b6',10,32+i*23,69,5);
      fill(ctx,'#17396a',10,39+i*23,129,7);
      fill(ctx,i===1?'#ffb939':'#59ddd6',10,39+i*23,100-i*14,7);
    }
    fill(ctx,'#94c5e0',159,30,84,88);
    for(let i=0;i<12;i++)fill(ctx,'#132844',166+6*i,51,i%3?2:4,49);
  }else {
    const dock=key.startsWith('dock'),single=key.length===1;
    fill(ctx,dock?'#142a4b':blue);
    fill(ctx,dock?'#ffbb34':'#58e7ff',0,116,256,12);
    ctx.textAlign='center';ctx.fillStyle='#fff';ctx.textBaseline='middle';
    ctx.font='bold '+(single?103:74)+'px Arial';
    ctx.fillText(dock?'DOCK  0'+(Number(key.slice(4))+1):key,128,62,221);
  }
}

// One atlas, one mesh for all rigid signage and cladding. A gutter keeps
// neighboring tiles from bleeding through at oblique camera angles.
export function inspectionPanels(y:number,upper:boolean){
  const x=floorX(y), side=faceSide(y);
  const face=side>0?'right':'left';
  const panels:Panel[]=[];
  const row:number[]=[];
  for(const s of slots.values()){
    if(s.y!==y||s.x===403||(s.x<403)!==upper)continue;
    if(s.level===1)row.push(floorZ(s.x));
    panels.push({at:[x+side*.861,shelfBase[s.level]-.04,floorZ(s.x)],
      width:.49,height:.163,tile:'location/'+s.id,face});
  }
  if(row.length){
    const start=(Math.min(...row)+Math.max(...row)-row.length*1.3)/2;
    for(let i=0;i<=row.length/3;i++)panels.push({at:[x+side*.895,2.99,start+3.9*i],
      width:.127,height:5.41,tile:'post',face});
  }
  return panels;
}

export function panelMap(panels:Panel[],compact=false){
  const keys=[...new Set(panels.map(p=>p.tile))];
  const cols=6,stride=compact?144:272,height=compact?68:144;
  const canvas=document.createElement('canvas');
  canvas.width=stride*cols;canvas.height=height*Math.max(1,Math.ceil(keys.length/cols));
  const ctx=canvas.getContext('2d')!;
  keys.forEach((tile,i)=>{
    const x=(i%cols)*stride,y=Math.floor(i/cols)*height;
    ctx.save();ctx.translate(x,y);ctx.scale(stride/256,height/128);
    ctx.beginPath();ctx.rect(0,0,256,128);ctx.clip();paintTile(ctx,tile);ctx.restore();
  });
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;texture.anisotropy=4;
  const geometry=new BufferGeometry();
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  const basis:Record<Panel['face'],Point>={front:[1,0,0],back:[-1,0,0],right:[0,0,-1],left:[0,0,1],up:[1,0,0]};
  for(const {at,width:w,height:h,face,tile} of panels){
    const [dx,,dz]=basis[face];
    const n=positions.length/3;
    const t=keys.indexOf(tile);
    for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
      const x=(u-.5)*w,y=(v-.5)*h;
      positions.push(at[0]+dx*x,at[1]+(face==='up'?0:y),at[2]+dz*x-(face==='up'?y:0));
      uv.push(((t%cols)*stride+5+u*(stride-10))/canvas.width,
        1-(Math.floor(t/cols)*height+5+(1-v)*(height-10))/canvas.height);
    }
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  return {geometry,texture};
}
