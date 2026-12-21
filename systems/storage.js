import { start } from '../data/balance.js';
import { equipment, fixtures } from '../data/equipment.js';
import { products, units } from '../data/products.js';
import { upgrades } from '../data/upgrades.js';
import { check, sum, log } from './utils.js';
import { writeOff } from './economy.js';
import { owner, sections, section } from './shop.js';

export function capacity(s,key) {
  if(key==='bag') return start.bag+s.levels.bag*upgrades.bag.amount;
  if(key==='store') return start.store+s.gear.rack*equipment.rack.capacity;
  return section(s,key).capacity;
}
export const location=(s,key)=>key==='bag'||key==='store'?s[key]:section(s,key).lots;
export const objects=lots=>sum(lots,l=>l.quantity);
export const used=lots=>sum(lots,l=>l.quantity*units(l.product));
export const available=lot=>lot.quantity-lot.reserved;
export const free=(s,key)=>capacity(s,key)-used(location(s,key));
export const roomFor=(s,key,product)=>Math.floor(free(s,key)/units(product));
export const rate=(s,key)=>fixtures[owner(s,key)?.type]?.preservation??1;
export const remaining=(s,key,l)=>Math.ceil((products[l.product].life-l.age)/rate(s,key));
export const oldest=(a,b)=>a.day-b.day || b.age-a.age || a.id-b.id;

export function expireLots(s,lots,key) {
  let total=0;
  for(const lot of [...lots]) {
    lot.age+=rate(s,key);
    if(remaining(s,key,lot)>0) continue;
    check(!lot.reserved);
    writeOff(s,lot.cost,used([lot]));
    total+=used([lot]);
    lots.splice(lots.indexOf(lot),1);
  }
  return total;
}
export function expire(s) {
  let total=0;
  for(const key of ['bag','store',...sections(s).map(p=>p.id)]) {
    const lots=location(s,key);
    total+=expireLots(s,lots,key);
    if(typeof key==='number' && !lots.length) section(s,key).product=null;
  }
  if(total) log(s,`Истёк срок хранения. Списано ${total} шт.`);
}
