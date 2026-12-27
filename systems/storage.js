import { backpacks } from '../data/scale.js';
export const inventories=['bag','store','cold'];
export const storeNames={bag:'Рюкзак',store:'Склад',cold:'Холод'};
export const storeKeys=s=>inventories.filter(k=>k!=='cold'||s.gear.coldRoom);
import { start } from '../data/balance.js';
import { equipment, fixtures } from '../data/equipment.js';
import { products, units, volume } from '../data/products.js';

import { check, sum, log } from './utils.js';
import { writeOff } from './economy.js';
import { owner, section } from './shop.js';

export function capacity(s,key) {
  if(key==='bag') return backpacks[s.levels.bag];
  if(key==='store') return start.store+s.gear.rack*equipment.rack.capacity+s.gear.pallet*equipment.pallet.capacity;
  if(key==='cold') return s.gear.coldRoom*equipment.coldRoom.capacity;
  return section(s,key).capacity;
}
export const location=(s,key)=>inventories.includes(key)?s[key]:section(s,key).lots;
export const objects=lots=>sum(lots,l=>l.quantity);
export const used=lots=>sum(lots,l=>l.quantity*volume(l.product));
export const contents=lots=>sum(lots,l=>l.quantity*units(l.product));
export const available=lot=>lot.quantity-lot.reserved;
export const free=(s,key)=>capacity(s,key)-used(location(s,key));
export const roomFor=(s,key,product)=>Math.floor(free(s,key)/volume(product));
export const rate=(s,key)=>key==='cold'?equipment.coldRoom.preservation:typeof key==='number'?fixtures[owner(s,key)?.type].preservation:1;
export const freshness=l=>products[l.product].life-l.age;
export const remaining=(s,key,l)=>Math.ceil(freshness(l)/rate(s,key));
export const oldest=(a,b)=>a.day-b.day || b.age-a.age || a.id-b.id;

export function expireLots(s,lots,key) {
  let total=0;
  for(const lot of [...lots]) {
    lot.age+=rate(s,key);
    if(remaining(s,key,lot)>0) continue;
    check(!lot.reserved);
    writeOff(s,lot.cost,contents([lot]));
    total+=contents([lot]);
    lots.splice(lots.indexOf(lot),1);
  }
  return total;
}
export function expire(s) {
  let total=0;
  for(const key of inventories) total+=expireLots(s,s[key],key);
  for(const f of s.fixtures) {
    if(f.cell===null) continue;
    for(const part of f.sections) {
      total+=expireLots(s,part.lots,part.id);
      if(!part.lots.length) part.product=null;
    }
  }
  if(total) log(s,`Истёк срок хранения. Списано ${total} шт.`);
}
