import { start } from '../data/balance.js';
import { equipment } from '../data/equipment.js';
import { products } from '../data/products.js';
import { upgrades } from '../data/upgrades.js';
import { check, sum, log } from './utils.js';
import { writeOff } from './economy.js';

export function capacity(s, key) {
  if (key === 'bag') return start.bag + s.levels.bag * upgrades.bag.amount;
  if (key === 'store') return start.store + s.gear.rack * equipment.rack.capacity;
  return equipment.shelf.capacity;
}
export function location(s, key) {
  if (key === 'bag' || key === 'store') return s[key];
  const shelf = s.shelves.find(p => p.id === key);
  check(shelf, 'Полка не найдена');
  return shelf.lots;
}
export const used = lots => sum(lots, l => l.quantity);
export const available = lot => lot.quantity - lot.reserved;
export const free = (s, key) => capacity(s,key) - used(location(s,key));
export const expires = lot => lot.day + products[lot.product].life;
export function expire(s) {
  let total = 0;
  for (const lots of [s.bag, s.store, ...s.shelves.map(p => p.lots)]) {
    for (const lot of [...lots]) {
      if (expires(lot) > s.day) continue;
      check(!lot.reserved);
      writeOff(s, lot.cost, lot.quantity);
      total += lot.quantity;
      lots.splice(lots.indexOf(lot),1);
    }
  }
  if (total) log(s, `Истёк срок хранения. Списано ${total} шт.`);
}
