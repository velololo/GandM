import { preserves, foodGoods, formats, packSizes, packagePrice } from './factory.js';
import { crops } from './crops.js';
import { trees } from './trees.js';

// Every entry is a saleable product. Neither storage nor trade needs to know
// how to plant, grow or otherwise produce it.
const categories={sunflower:'technical',sugarBeet:'root',wheat:'cereal',radish:'root',carrot:'root',potato:'root',lettuce:'greens',berry:'berry',tomato:'fruit',pumpkin:'fruit'};
function product({id,name,life,price,demand,unlock},category,extra={}) {
  return [id,{id,name,icon:id,category,life,price,demand,unlock,...extra}];
}
export const products=Object.fromEntries([
  ...[
    [{id:'eggs',name:'Куриные яйца',life:5,price:16,demand:.95,unlock:'coop'},'egg'],
    [{id:'cowMilk',name:'Коровье молоко',life:2,price:21,demand:.9,unlock:'barn'},'dairy'],
    [{id:'goatMilk',name:'Козье молоко',life:3,price:27,demand:.72,unlock:'barn'},'dairy'],
  ].map(([p,category])=>product(p,category,{source:'ranch',quoteOnUnlock:true})),
  ...[
    [{id:'sugar',name:'Сахар',life:60,price:24,demand:.95,unlock:'sugarPlant'},'sugar'],
    ...preserves.map(([id,name,ingredient,price])=>[{id,name,ingredient,price,life:32,demand:.82,unlock:'cannery'},'preserve']),
    [{id:'flour',name:'Мука',life:15,price:14,demand:.8,unlock:'mill'},'flour'],
    [{id:'pork',name:'Свинина',life:3,price:58,demand:1,unlock:'butcher'},'meat'],
    [{id:'fat',name:'Сало',life:5,price:32,demand:.7,unlock:'butcher'},'meat'],
    [{id:'offal',name:'Субпродукты',life:2,price:29,demand:.58,unlock:'butcher'},'meat'],
  ].map(([p,category])=>product(p,category,{ingredient:p.ingredient,source:'factory',quoteOnUnlock:true})),
  ...foodGoods.map(([id,name,category,price,life,demand,unlock,prerequisites])=>product({id,name,price,life,demand,unlock},category,{source:'factory',quoteOnUnlock:true,prerequisites})),
  ...Object.values(crops).map(c=>product(c,categories[c.id]??'fruit',{icon:c.stages.at(-1),source:'garden',technical:c.id==='sunflower',quoteOnUnlock:['wheat','sugarBeet','sunflower'].includes(c.id)})),
  ...Object.values(trees).map(t=>product(t,t.bush?'berry':'fruit',{name:t.fruit,unlock:t.requires,source:'orchard',quoteOnUnlock:true})),
]);
export const packId=(base,n)=>base+'-pack-'+n;
export const packVolumes={5:2,6:2,10:4,20:7,30:10};
export const volume=id=>packVolumes[units(id)]??units(id);
export const units=id=>products[id]?.units??1;
export const baseId=id=>products[id]?.base??id;
export const plant=p=>!p.base && ['garden','orchard'].includes(p.source) && ['root','greens','fruit','berry'].includes(p.category);
for(const p of Object.values(products)) {
  const format=formats[p.category];
  if(!format) continue;
  for(const n of packSizes[format]??packSizes.default) {
    const id=packId(p.id,n);
    products[id]={...p,id,base:p.id,units:n,format,name:p.name+' × '+n,icon:id,
      price:packagePrice(p.price,n),quoteOnUnlock:true};
  }
}
export const productAvailable=(s,p)=>(!p.base || s.levels.packer>0) && (!p.unlock || s.levels[p.unlock]>0) &&
  (!p.prerequisites || p.prerequisites.every(id=>s.levels[id]>0)) &&
  (!p.ingredient || s.levels.sugarBeet>0 && s.levels.sugarPlant>0 && productAvailable(s,products[p.ingredient])) &&
  (p.category!=='sugar' || s.levels.sugarBeet>0);
export const quoted=(s,p)=>!p.quoteOnUnlock || productAvailable(s,p);
export const formatsFor=id=>packSizes[formats[products[id].category]]??packSizes.default;
