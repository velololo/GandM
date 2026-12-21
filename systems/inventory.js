import { check, nextID, positive, sum } from './utils.js';
import { location, free, available, oldest } from './storage.js';

import { owner, section, fits } from './shop.js';
import { products } from '../data/products.js';

export const supplyCount = (s, item) => sum(s.supplies, b => b.item === item ? b.quantity : 0);
export function giveSupply(s, item, quantity, unit) {
  const last = s.supplies.at(-1);
  if (last && last.item === item && last.unit === unit) last.quantity += quantity;
  else s.supplies.push({item, quantity, unit});
}
export function useSupply(s, item) {
  const batch = s.supplies.find(b => b.item === item);
  check(batch, 'Запас закончился. Закажите ещё в закупках');
  if (--batch.quantity === 0) s.supplies.splice(s.supplies.indexOf(batch),1);
  return batch.unit * 100;
}
export function put(s, key, product, day, quantity, cost, age=s.day-day) {
  check(Object.hasOwn(s.market.goods,product),'Товар ещё не открыт');
  check(Number.isFinite(age) && age>=0 && age<products[product].life,'Истёк срок годности');
  const lots = location(s,key);
  check(positive(quantity) && free(s,key) >= quantity, 'Не хватает места. Освободите хранилище');
  if (typeof key === 'number') {
    const shelf=section(s,key);
    check(fits(owner(s,key),shelf,product),'Этот товар не подходит для секции');
    check(owner(s,key).cell !== null, 'Сначала разместите оборудование');
    check(!lots.length || shelf.product === product, 'В этой секции другой товар');
    shelf.product = product;
  }
  const batch = lots.find(b => b.product === product && b.day === day && b.age === age);
  if (batch) {
    batch.quantity += quantity;
    batch.cost += cost;
  } else {
    lots.push({id:nextID(s), product, day, age, quantity, cost, reserved:0});
    lots.sort(oldest);
  }
}
function remove(lots, lot, quantity, cost) {
  lot.quantity -= quantity;
  lot.cost -= cost;
  if (!lot.quantity) lots.splice(lots.indexOf(lot),1);
}
export function move(s, {from, to, id, quantity}) {
  check(from !== to && positive(quantity), 'Укажите целое количество');
  const lots = location(s,from);
  const lot = lots.find(l => l.id === id);
  check(lot && available(lot) >= quantity, 'Не хватает свободных товаров');
  const cost = Math.floor(lot.cost * quantity / lot.quantity);
  put(s,to,lot.product,lot.day,quantity,cost,lot.age);
  remove(lots, lot, quantity, cost);
  if (!lots.length && typeof from==='number') section(s,from).product=null;
}
export function settleUnit(s, line, sold) {
  const lots = location(s,line.section);
  const lot = lots.find(l => l.id === line.lot);
  check(lot && lot.product === line.product && lot.reserved > 0, 'Ошибка резерва');
  lot.reserved--;
  if (!sold) return 0;
  const cost = Math.floor(lot.cost / lot.quantity);
  remove(lots, lot, 1, cost);
  if (!lots.length) section(s,line.section).product=null;
  return cost;
}
// The unit move above is the only splitting primitive. Never merge unequal ages.
export function stock(s,{from,to,product,quantity}) {
  const lots=location(s,from).filter(l=>l.product===product && available(l)).sort(oldest);
  const max=Math.min(free(s,to),sum(lots,available));
  let n=quantity==='all'?max:quantity;
  check(positive(n) && n<=max,'Проверьте остаток и свободные места');
  const count=n;
  for(const lot of lots) {
    const take=Math.min(n,available(lot));
    move(s,{from,to,id:lot.id,quantity:take});
    n-=take;
    if(!n) break;
  }
  return products[product].name+' · перенесено '+count+' шт.';
}
