import { check, nextID, positive, sum } from './utils.js';
import { location, free, available } from './storage.js';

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
export function put(s, key, product, day, quantity, cost) {
  const lots = location(s,key);
  check(positive(quantity) && free(s,key) >= quantity, 'Не хватает места. Освободите хранилище');
  if (typeof key === 'number') {
    const shelf = s.shelves.find(p => p.id === key);
    check(shelf.cell !== null, 'Сначала установите полку');
    check(!shelf.product || shelf.product === product, 'На полке назначен другой товар');
    shelf.product = product;
  }
  const batch = lots.find(b => b.product === product && b.day === day);
  if (batch) {
    batch.quantity += quantity;
    batch.cost += cost;
  } else {
    lots.push({id:nextID(s), product, day, quantity, cost, reserved:0});
    lots.sort((a,b) => a.day - b.day);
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
  put(s, to, lot.product, lot.day, quantity, cost);
  remove(lots, lot, quantity, cost);
}
export function settleUnit(s, line, sold) {
  const lots = location(s,line.shelf);
  const lot = lots.find(l => l.id === line.lot);
  check(lot && lot.product === line.product && lot.reserved > 0, 'Ошибка резерва');
  lot.reserved--;
  if (!sold) return 0;
  const cost = Math.floor(lot.cost / lot.quantity);
  remove(lots, lot, 1, cost);
  return cost;
}
