import { readyCount, care } from './ranch.js';
import { zoneSizes } from '../data/scale.js';
import { check } from './utils.js';
import { ripe, harvestSize, farm } from './farming.js';
import { fruitReady, fruitCount, tend } from './orchard.js';
import { free, inventories } from './storage.js';

export const territory=(s,id)=>({garden:s.beds,orchard:s.orchard,factory:s.factory.plots,ranch:s.ranch.plots})[id];
export const zoneCount=(s,id)=>Math.ceil(territory(s,id).length/zoneSizes[id]);
export const zonePage=(s,id)=>s.zones[id]?.page??0;
export const zoneName=(s,id,page)=>s.zones[id]?.views[page]?.name||'Участок '+(page+1);
export function zoneItems(s,id,render,page=zonePage(s,id)) {
  const size=zoneSizes[id],start=page*size;
  return territory(s,id).slice(start,start+size).map((item,i)=>render(item,start+i));
}
export function selectZone(s,{area,page,name}) {
  check(Object.hasOwn(zoneSizes,area) && Number.isInteger(page) && page>=0 && page<zoneCount(s,area));
  const z=s.zones[area]??={page:0,views:{}};
  z.page=page;
  if(name!==undefined) {
    check(typeof name==='string' && name.length<=32);
    (z.views[page]??={}).name=name.trim();
  }
}
export function harvestZone(s,{area,to}) {
  const garden=area==='garden';
  check((garden || area==='orchard') && inventories.includes(to));
  let count=0,left=0;
  zoneItems(s,area,(item,index)=>{
    if(!(garden?ripe:fruitReady)(item)) return;
    const n=(garden?harvestSize:fruitCount)(item);
    if(free(s,to)<n) {left++;return;}
    (garden?farm:tend)(s,{index,tool:'basket',to});
    count+=n;
  });
  check(count,left?'Не хватает места для сбора':'Пока ничего не созрело');
  return 'Собрано · '+count+(left?' · не поместилось растений · '+left:'');
}

// A group squeeze advances the same hand milking action once per stall.
// A full destination leaves untouched animals and partial milkings in place.
export function zoneAnimals(s,tool) {
  const houses=new Set(zoneItems(s,'ranch',id=>id));
  return s.ranch.animals.filter(a=>houses.has(a.house) && readyCount(a) &&
    (tool==='gather'?a.type==='hen':a.type!=='hen'));
}
export function collectAnimals(s,{tool,to}) {
  check(['milk','gather'].includes(tool) && inventories.includes(to));
  let room=free(s,to),moved=0,stalls=0,skipped=0;
  for(const a of zoneAnimals(s,tool)) {
    const n=readyCount(a);
    if(n>room) {skipped++;continue;}
    room-=n;
    care(s,{id:a.id,tool,to});
    if(!readyCount(a)) moved+=n;
    stalls++;
  }
  check(stalls,skipped?'Нет места для сбора':'Нет готовой продукции');
  return (moved?'Собрано · '+moved:'Ручное доение · животных '+stalls)+
    (skipped?' · нет места для продукции из '+skipped+' стойл':'');
}
