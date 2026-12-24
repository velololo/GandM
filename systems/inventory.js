import { inventories } from './storage.js';
import { check, nextID, positive, sum } from './utils.js';
import { location, roomFor, available, oldest } from './storage.js';

import { owner, section, fits, defaultPlan } from './shop.js';
import { products } from '../data/products.js';

export const supplyCount = (s, item) => sum(s.supplies, b => b.item === item ? b.quantity : 0);
export function giveSupply(s, item, quantity, unit) {
  const last = s.supplies.at(-1);
  if (last && last.cost===undefined && last.item === item && last.unit === unit) last.quantity += quantity;
  else s.supplies.push({item, quantity, unit});
}
// A manufactured supply carries its exact remaining cost in kopecks, including
// the division remainder. Purchased batches retain the original unit quote.
export function makeSupply(s,item,quantity,cost) {
  s.supplies.push({item,quantity,cost,unit:0});
}
export function supplyCost(batch) {
  return batch.cost===undefined?batch.unit*100:Math.floor(batch.cost/batch.quantity);
}
export function useSupply(s, item) {
  const batch = s.supplies.find(b => b.item === item);
  check(batch, 'Запас закончился. Закажите ещё в закупках');
  const cost=supplyCost(batch);
  if(batch.cost!==undefined) batch.cost-=cost;
  if (--batch.quantity === 0) s.supplies.splice(s.supplies.indexOf(batch),1);
  return cost;
}
export function put(s, key, product, day, quantity, cost, age=s.day-day, pack=null, id=null) {
  check(Object.hasOwn(s.market.goods,product),'Товар ещё не открыт');
  check(Number.isFinite(age) && age>=0 && age<products[product].life,'Истёк срок годности');
  const lots = location(s,key);
  check(positive(quantity) && roomFor(s,key,product) >= quantity, 'Не хватает места. Освободите хранилище');
  if (typeof key === 'number') {
    const shelf=section(s,key);
    check(fits(owner(s,key),shelf,product),'Этот товар не подходит для секции');
    check(owner(s,key).cell !== null, 'Сначала разместите оборудование');
    check(!lots.length || shelf.product === product, 'В этой секции другой товар');
    if(shelf.product!==product) delete shelf.promo;
    shelf.product = product;
    s.retail.plans[key]??={...defaultPlan(product),auto:!!s.gear.autoStock};
  }
  check(!!products[product].base===!!pack && (!pack || quantity===1));
  const batch = !pack && lots.find(b => b.product === product && b.day === day && b.age === age);
  if (batch) {
    batch.quantity += quantity;
    batch.cost += cost;
  } else {
    lots.push({...(pack?{pack}:{}),id:id??nextID(s), product, day, age, quantity, cost, reserved:0});
    lots.sort(oldest);
  }
}
function clearSection(p) { p.product=null;delete p.promo; }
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
  put(s,to,lot.product,lot.day,quantity,cost,lot.age,lot.pack,lot.pack?lot.id:null);
  remove(lots, lot, quantity, cost);
  if (!lots.length && typeof from==='number') clearSection(section(s,from));
}
export function settleUnit(s, line, sold) {
  const lots = location(s,line.section);
  const lot = lots.find(l => l.id === line.lot);
  check(lot && lot.product === line.product && lot.reserved > 0, 'Ошибка резерва');
  lot.reserved--;
  if (!sold) return 0;
  const cost = Math.floor(lot.cost / lot.quantity);
  remove(lots, lot, 1, cost);
  if (!lots.length) clearSection(section(s,line.section));
  return cost;
}
// The unit move above is the only splitting primitive. Never merge unequal ages.
export function stock(s,{from,to,product,quantity}) {
  const lots=location(s,from).filter(l=>l.product===product && available(l)).sort(oldest);
  const max=Math.min(roomFor(s,to,product),sum(lots,available));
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

// Only shipments can draw directly from displays. Customer reservations stay put.
export function withdraw(s,{from,id,quantity},shipment=false) {
  check((inventories.includes(from) || (shipment && typeof from==='number')) && positive(quantity));
  const lots=location(s,from),lot=lots.find(l=>l.id===id);
  check(lot && available(lot)>=quantity && lot.age<products[lot.product].life,'Проверьте количество и срок хранения');
  const cost=Math.floor(lot.cost*quantity/lot.quantity);
  const piece={...lot,quantity,cost,reserved:0};
  if(quantity!==lot.quantity) piece.id=nextID(s);
  remove(lots,lot,quantity,cost);
  if(!lots.length && typeof from==='number') clearSection(section(s,from));
  return piece;
}

// A group move is a sequence of ordinary lot splits. Whole packs never split.
export function transferStock(s,{from,to,product}) {
  check(inventories.includes(from) && inventories.includes(to) && from!==to);
  let count=0;
  for(const l of [...s[from]]) {
    if(product && l.product!==product) continue;
    const n=Math.min(available(l),roomFor(s,to,l.product));
    if(!n) continue;
    move(s,{from,to,id:l.id,quantity:n});
    count+=n*(products[l.product].units??1);
  }
  check(count,'Нет доступного товара или свободного места');
  return 'Перенесено · '+count+' шт.';
}
