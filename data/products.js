import { crops } from './crops.js';
import { trees } from './trees.js';

// Every entry is a saleable product. Neither storage nor trade needs to know
// how to plant, grow or otherwise produce it.
const categories={radish:'root',carrot:'root',potato:'root',lettuce:'greens',berry:'berry',tomato:'fruit',pumpkin:'fruit'};
function product({id,name,life,price,demand,unlock},category,extra={}) {
  return [id,{id,name,icon:id,category,life,price,demand,unlock,...extra}];
}
export const products=Object.fromEntries([
  ...[
    [{id:'eggs',name:'Куриные яйца',life:5,price:16,demand:.95,unlock:'coop'},'egg'],
    [{id:'cowMilk',name:'Коровье молоко',life:2,price:21,demand:.9,unlock:'barn'},'dairy'],
    [{id:'goatMilk',name:'Козье молоко',life:3,price:27,demand:.72,unlock:'barn'},'dairy'],
  ].map(([p,category])=>product(p,category,{source:'ranch',quoteOnUnlock:true})),
  ...Object.values(crops).map(c=>product(c,categories[c.id]??'fruit',{icon:c.stages.at(-1)})),
  ...Object.values(trees).map(t=>product(t,'fruit',{name:t.fruit,unlock:t.requires,source:'orchard',quoteOnUnlock:true})),
]);
export const productAvailable=(s,p)=>!p.unlock || s.levels[p.unlock]>0;
export const quoted=(s,p)=>!p.quoteOnUnlock || productAvailable(s,p);
