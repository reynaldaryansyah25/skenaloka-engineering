import type {Stock} from '../../types/replay';
import type {Part} from './building';
import {faceSide, floorX, floorZ, shelfBase, slots} from './facility';

// One visible case per unit at typical pilot quantities. Larger lots use
// labelled inventory totals and bounded groups, never an invented balance.
export function shelfCases(rows:Stock[],initial:Stock[]){
  const totals=(items:Stock[])=>{
    const result=new Map<string,number>();
    for(const r of items)result.set(r.location_id,(result.get(r.location_id)??0)+r.quantity);
    return result;
  };
  const capacity=totals(initial);
  const parts:Part[]=[];
  for(const [id,amount] of totals(rows)){
    const slot=slots.get(id);
    if(!slot||!amount)continue;
    const high=slot.level>2, columns=high?9:3, perLayer=columns*3;
    const group=Math.max(1,Math.ceil((capacity.get(id)??amount)/(perLayer*4)));
    const count=Math.ceil(amount/group);
    for(let i=0;i<count;i++){
      const layer=Math.floor(i/perLayer),row=Math.floor(i/columns)%3;
      const units=Math.min(group,amount-group*i);
      parts.push({location:id,overhead:slot.x===403,
        center:[floorX(slot.y)+(row-1)*.48*faceSide(slot.y),
          shelfBase[slot.level]+(high?.17:.06)+layer*.25+.119,
          floorZ(slot.x)+(i%columns-(columns-1)/2)*.39],
        size:[.45,.235,.365],color:units<group?'#dda56d':i%3?'#d9ad79':'#c9955c'});
    }
  }
  return parts;
}
