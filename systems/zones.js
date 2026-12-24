import { zoneSizes } from '../data/scale.js';
import { check } from './utils.js';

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
