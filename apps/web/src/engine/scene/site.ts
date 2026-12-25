import type {Part} from './building';
import type {Point} from './facility';

export type Face='front'|'back'|'right'|'left'|'up';
export type Panel={at:Point; width:number; height:number; face:Face; tile:string};

// The campus surrounds the operational 101 × 55 cutaway. Only the three
// openings at x = -42, -35, -28 belong to the original loading apron.
export function buildSite(){
  const solids:Part[]=[], rounds:Part[]=[], panes:Panel[]=[];
  const shade:[number,number,number,number][]=[];
  const sides=[-1,1];
  const white='#f4f7ff', zinc='#bdcddd', ink='#172336', glass='#1c3861';
  const steel='#8da1b7', cobalt='#1154b6', orange='#ff830c', rubber='#161d29', amber='#ffc335';
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:string,tilt=0){
    solids.push({center:[x,y,z],size:[w,h,d],color,tilt});
  }
  function cylinder(x:number,y:number,z:number,dia:number,depth:number,color:string,horizontal=false){
    rounds.push({center:[x,y,z],size:[dia,depth,dia],color,tilt:horizontal?Math.PI/2:0});
  }
  function panel(x:number,y:number,z:number,width:number,height:number,tile:string,face:Face='front'){
    panes.push({at:[x,y,z],width,height,tile,face});
  }
  function tyre(x:number,y:number,z:number,r:number,s:number){
    cylinder(x,y,z,r*2,r*.65,rubber,true);
    cylinder(x+s*r*.32,y,z,r*1.24,r*.12,'#647583',true);
    cylinder(x+s*r*.39,y,z,r*.68,r*.08,'#c5d1da',true);
  }

  // Two envelope heights preserve the view of the aisles from the southeast.
  for(const s of sides){
    const w=s<0?15:8.3, x=s*(50.65+w/2), h=s<0?14.2:9.2;
    const outer=x+s*w/2;
    box(x,h*.5,0,w,h,55.2,white);
    box(x,h-.08,0,w+.44,.26,55.8,'#a9bed7');
    box(x,h+.1,0,w+.22,.18,55.55,white);
    panel(x,h+.202,0,w-.24,55,'roof','up');
    box(x,.55,0,w+.24,1.1,55.46,'#5e7291');
    for(const end of sides){
      box(x,h+.32,end*27.57,w+.18,.38,.17,zinc);
      box(x+end*(w/2-.05),h+.32,0,.16,.38,55.14,zinc);
      box(x+end*(w/2-.12),h/2,27.68,.24,h,.16,zinc);
    }
    // Clerestory and corner glazing.
    for(const y of s<0?[4.65,7.2]:[4.65]){
      box(x,y,27.69,w-.72,2.04,.24,orange);
      panel(x,y,27.82,w-.88,1.78,'windows');
      box(x,y-.99,27.9,w-.55,.1,.47,white);
      box(outer+s*.04,y,0,.28,2.05,54.72,orange);
      for(let i=0;i<4;i++)panel(outer+s*.19,y,-20.46+i*13.64,13.61,1.79,'windows',s>0?'right':'left');
    }
    for(let j=0;j<=11;j++)box(outer+s*.09,h/2,-27.4+j*4.99,.13,h,.1,zinc);
    // Raised roof plant, ducts and two rows of louvres.
    for(const z of [-21,-15,14,20]){
      const a=s<0?x-3.4:x;
      box(a,h+.26,z,4.24,.13,3.38,'#75869f');
      box(a,h+.81,z,3.98,1.01,3.14,'#d6dfe7');
      for(const i of sides){
        cylinder(a+i*.89,h+1.34,z,1.47,.12,'#8597ae');
        panel(a+i*.89,h+1.41,z,1.4,1.4,'fan','up');
      }
      for(let j=0;j<5;j++)box(a,h+.58+.13*j,z+1.58,3.52,.044,.04,'#65748a');
    }
    box(x+(s<0?-6:2.9),h+.47,0,.46,.55,42,zinc);
    for(const z of [-12,-9,-6,-3,0,3,6,9,12]){
      box(x+(s<0?-6:2.9),h+.48,z,.52,.6,.1,'#8a9bb2');
    }
    // Proud orange entry portal with steps and recessed glass.
    box(x,1.77,27.7,6.5,3.53,.48,ink);
    panel(x,1.68,27.96,5.86,2.91,'windows');
    for(const i of sides){
      box(x+i*3.35,1.68,28.43,.58,3.36,1.94,orange);
      box(x+i*2.94,1.42,28.21,.14,2.86,1.26,white);
      for(let k=0;k<3;k++)box(x+i*(.8+k*.73),1.57,28,.048,2.72,.08,zinc);
      cylinder(x+i*3.12,.57,30.12,.14,1.15,amber);
    }
    box(x,3.28,28.47,6.88,.58,2.01,orange);
    box(x,2.94,28.6,5.99,.12,1.58,white);
    for(let i=0;i<3;i++)box(x,.035+i*.088,29.53-i*.36,6.12,.11,1.19,zinc);
    shade.push([x,28.9,7,2.65],[x,0,w,55]);
    if(s<0){
      box(x,11.12,27.86,12.95,3.92,.56,cobalt);
      panel(x,11.12,28.16,12.89,3.87,'name');
      panel(x+2.23,h+.23,-2,6.8,7.16,'logo','up');
      box(x,13.2,28,13.24,.13,.78,white);
    }else{
      box(x,7.48,27.85,3.58,3.05,.42,cobalt);
      panel(x,7.48,28.09,3.52,3,'logo');
      panel(outer+.21,7.47,14,10.5,2.77,'name','right');
      // A painted diagonal band on the visible end of the cutaway.
      box(x+3.05,7.4,27.74,.67,3.7,.14,cobalt,.31);
      box(x+2.36,7.4,27.74,.27,3.7,.14,orange,.31);
    }
  }

  // Long frontage. Closed service shutters are exterior dressing, not
  // additional simulated docks, routes or capacity.
  for(let j=0;j<14;j++){
    const x=-19.75+5*j;
    box(x,2.64,27.72,4.96,5.16,.15,'#d7e1ef');
    box(x,4.69,27.82,5,.81,.14,glass);
    panel(x,4.7,27.9,4.98,.75,'windows');
    box(x,4.2,28.27,5,.18,1.32,white);
    box(x,4.1,28.91,5,.12,.1,orange);
    box(x,1.76,27.89,3.57,3.54,.31,'#344866');
    panel(x,1.85,28.065,3.14,3.02,'shutter');
    box(x,.23,28.09,3.86,.44,.64,ink);
    box(x+2.34,2.05,27.99,.16,4.12,.36,white);
    box(x-1.38,3.8,28.09,.73,.12,.14,'#ccfaff');
    for(const i of sides){
      box(x+i*1.75,1.75,28.1,.135,3.52,.26,cobalt);
      cylinder(x+i*1.97,.54,28.77,.16,1.12,amber);
      cylinder(x+i*1.97,.72,28.77,.174,.18,rubber);
      box(x+i*1.24,.01,29.44,.12,.035,2.28,'#c0ceda');
    }
    shade.push([x,28.28,4.4,.88]);
  }
  for(const [j,x] of [-42,-35,-28].entries()){
    box(x,4.45,27.95,5.35,.55,1.04,orange);
    box(x,4.8,27.92,5.87,.15,1.67,white);
    box(x,4.15,27.99,4.88,.09,1.04,white);
    for(const s of sides){
      box(x+s*2.38,2.08,27.95,.34,4.24,.55,orange);
      cylinder(x+s*2.43,.62,28.58,.19,1.23,amber);
      box(x+s*2.12,1.94,27.97,.25,3.87,.87,rubber);
      box(x+s*2.8,0,33.78,.11,.022,11.46,'#ffd066');
    }
    panel(x,4.46,28.49,2.15,.55,'dock'+j);
    panel(x,4.39,26.58,2.52,.72,'dock'+j,'back');
    if(x===-28){panel(x,2,28.03,4.19,3.75,'shutter');continue}
    // The middle trailer is open all the way to the simulated load position.
    if(x===-42)box(x,1.95,32.11,3,2.69,8.16,'#e6eef7');
    else {
      box(x,1.99,36.17,3,2.74,.08,'#9cabbc');
      box(x,.806,31.92,2.99,.16,8.55,'#cfd5de');
      for(const s of sides)box(x+s*1.495,2.02,31.96,.07,2.76,8.46,white);
      for(let i=0;i<7;i++){
        box(x,.894,29.36+i,2.92,.011,.031,steel);
        for(const s of sides)box(x+s*1.438,2.09,29.37+i,.064,2.34,.069,'#bac7d6');
      }
      for(const s of sides)box(x+s*1.41,1.18,32,.08,.092,8.22,steel);
      for(const z of [29.96,32.42,35.12])box(x,3.246,z,2.39,.082,.22,'#e7fdff');
    }
    box(x,3.38,32,3.13,.16,8.49,white);
    box(x,.57,33.05,2.86,.54,10.95,rubber);
    box(x,.898,28.14,1.48,.03,.66,steel);
    box(x,.36,27.88,3.26,.72,.66,rubber);
    for(const s of sides){
      for(let i=0;i<13;i++)box(x+s*1.544,2.04,28.32+i*.63,.04,2.55,.045,zinc);
      box(x+s*1.55,.92,32,.065,.16,8.19,cobalt);
      panel(x+s*1.57,2.1,32.28,3.92,1.17,'name',s>0?'right':'left');
      for(const z of [29.3,30.38,35.48,37.82])tyre(x+s*1.442,.44,z,.467,s);
      box(x+s*1.37,.66,32.87,.18,.4,3.62,zinc);
    }
    box(x,1.38,37.58,2.87,1.92,2.49,cobalt);
    box(x,2.35,37.29,2.87,.96,1.93,glass);
    box(x,2.89,37.18,2.92,.22,2.14,'#347fe1');
    box(x,3.11,36.8,2.79,.29,1.13,cobalt);
    box(x,2.19,38.58,2.82,1.08,.47,glass);
    panel(x,2.2,38.823,2.61,.92,'windscreen');
    box(x,2.79,38.57,2.94,.13,.74,cobalt);
    box(x,.62,38.78,2.89,.38,.33,ink);
    box(x,1.12,38.85,1.91,.87,.085,ink);
    for(let i=0;i<5;i++)box(x,.89+i*.13,38.9,1.8,.037,.058,steel);
    for(const s of sides){
      box(x+s*1.45,2.07,37.55,.05,.83,1.66,glass);
      box(x+s*1.45,1.54,37.55,.04,.16,2.4,white);
      box(x+s*1.56,2.15,38.55,.22,.44,.19,rubber);
      box(x+s*1.18,.91,38.89,.47,.23,.14,'#dfffff');
      box(x+s*1.32,1.13,38.89,.11,.16,.14,amber);
    }
    shade.push([x,33.58,3.35,11.22]);
  }
  // Raised medians and drivable apron. Markings are baked into one texture.
  for(const x of [-12,12,36]){
    box(x,.066,42,15.2,.18,1.75,'#7e8fa7');
    box(x,.168,42,14.78,.04,1.41,'#315853');
    for(let n=-6;n<=6;n+=3)box(x+n,.332,42,2.7,.32,.96,'#29534b');
    shade.push([x,42,15.4,2]);
  }
  for(const x of [-49,-16,8,32,53]){
    cylinder(x,2.2,41.22,.12,4.4,'#607183');
    box(x,4.37,40.8,.35,.14,1.15,zinc);
    box(x,4.28,40.63,.29,.08,.74,'#eefaff');
  }
  for(const x of [-16.2,4.6,9.8,37,42.2]){
    const body=x<0||x===37?'#dce6f1':'#748db2';
    box(x,.74,33.31,1.9,.83,4.47,body);
    box(x,1.32,33.03,1.84,.68,3,glass);
    box(x,1.72,32.88,1.81,.15,2.54,body);
    box(x,.41,35.58,1.91,.24,.1,ink);
    for(const s of sides){
      box(x+s*.66,.86,35.57,.46,.19,.11,white);
      for(const z of [31.94,34.67])tyre(x+.88*s,.31,z,.34,s);
    }
    shade.push([x,33.4,2.02,4.52]);
  }
  return {solids,rounds,panes,shade};
}
