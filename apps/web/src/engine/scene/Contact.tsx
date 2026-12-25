import {BufferGeometry,Float32BufferAttribute} from 'three';
import {memo} from 'react';

// One feathered footprint per moving object. Dynamic actors are intentionally
// excluded from the large static directional shadow map.
function footprint(){
  const pos:number[]=[],rgba:number[]=[],index:number[]=[];
  const rings=[[0,.67],[.24,.53],[.49,.28],[.76,.083],[1,0]];
  const count=18;
  rings.forEach(([r,alpha],j)=>{
    for(let i=0;i<count;i++){
      const angle=i*Math.PI*2/count;
      pos.push(r*Math.cos(angle),0,-r*Math.sin(angle));
      rgba.push(.009,.016,.036,alpha);
      if(j){
        const a=(j-1)*count+i,b=(j-1)*count+(i+1)%count;
        index.push(a,a+count,b+count,a,b+count,b);
      }
    }
  });
  const geometry=new BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position',new Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new Float32BufferAttribute(rgba,4));
  return geometry;
}
const shadow=footprint();

export const Contact=memo(function Contact({x=0,z=0,width=.58,length=.56,y=.042}:{
  x?:number;z?:number;width?:number;length?:number;y?:number;
}){
  return <mesh geometry={shadow} position={[x,y,z]} scale={[width,1,length]} renderOrder={1}>
    <meshBasicMaterial vertexColors transparent depthWrite={false}/>
  </mesh>;
});
