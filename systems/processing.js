import { recipes } from '../data/factory.js';
import { check, nextID, sum } from './utils.js';

export const readyDay=batch=>batch.agingStart!==undefined
  ?batch.agingStart+recipes[batch.recipe].days-1:batch.day+recipes[batch.recipe].days;
export const waitingForAging=(s,b)=>recipes[b.recipe].aging && b.agingStart===undefined && s.day>b.day;
export const daysLeft=(s,batch)=>recipes[batch.recipe].aging && batch.agingStart===undefined
  ?Math.max(1,readyDay(batch)-s.day):Math.max(0,readyDay(batch)-s.day);

// One clock and one unique slot per machine, including composters.
export function beginBatch(s,list,house,slot,recipe,details={}) {
  check(!list.some(b=>b.house===house && b.slot===slot),'Место занято');
  const batch={id:nextID(s),day:s.day,house,slot,recipe,...details};
  list.push(batch);
  return batch;
}
export function takeBatch(s,list,id) {
  const i=list.findIndex(b=>b.id===id);
  check(i>=0 && !daysLeft(s,list[i]),'Нет готовой партии');
  return list.splice(i,1)[0];
}
// Allocate the remainder to the last output. The sum is exact in kopecks.
export function distribute(recipe,cost,factor=1) {
  const entries=Object.entries({...recipe.outputs,...recipe.byproducts});
  let weight=sum(Object.values(recipe.weights),x=>x);
  return entries.map(([item,n])=>{
    const share=Math.floor(cost*recipe.weights[item]/weight);
    weight-=recipe.weights[item];
    cost-=share;
    return {item,quantity:Math.max(1,Math.round(n*factor)),cost:share};
  });
}
