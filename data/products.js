import { crops } from './crops.js';
import { trees } from './trees.js';

// Every entry is a saleable product. Neither storage nor trade needs to know
// how to plant, grow or otherwise produce it.
const categories={radish:'root',carrot:'root',potato:'root',lettuce:'greens',berry:'berry',tomato:'fruit',pumpkin:'fruit'};
function product({id,name,life,price,demand,unlock},category,extra={}) {
  return [id,{id,name,icon:id,category,life,price,demand,unlock,...extra}];
}
export const products=Object.fromEntries([
  ...Object.values(crops).map(c=>product(c,categories[c.id]??'fruit',{icon:c.stages.at(-1)})),
  ...Object.values(trees).map(t=>product(t,'fruit',{name:t.fruit,unlock:t.requires,source:'orchard',quoteOnUnlock:true})),
]);
export const productAvailable=(s,p)=>!p.unlock || s.levels[p.unlock]>0;
export const quoted=(s,p)=>!p.quoteOnUnlock || productAvailable(s,p);
