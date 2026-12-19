import { start, market } from '../data/balance.js';
import { products } from '../data/products.js';
import { check, nextID, positive } from './utils.js';

export const shelf = (s, cell = null) => ({id:nextID(s), cell, product:null, lots:[]});
export const entrance = s => (s.rows - 1) * start.columns + Math.floor(start.columns / 2);
export function neighbors(s, cell) {
  const w = start.columns;
  return [cell-1, cell+1, cell-w, cell+w].filter(p =>
    p >= 0 && p < s.rows * w && (Math.abs(cell-p) === w || Math.floor(p/w) === Math.floor(cell/w)));
}
// Every floor cell must be reachable and each fixture needs a free adjacent cell.
export function validLayout(s, cells = [s.register, ...s.shelves.map(p=>p.cell)]) {
  const fixtures = cells.filter(p => p !== null);
  const all = s.rows * start.columns;
  const blocked = new Set(fixtures);
  if (blocked.size !== fixtures.length || blocked.has(entrance(s)) ||
    fixtures.some(p => !Number.isInteger(p) || p < 0 || p >= all)) return false;
  const seen = new Set([entrance(s)]);
  for (const p of seen) {
    for (const n of neighbors(s,p)) if (!blocked.has(n)) seen.add(n);
  }
  return seen.size + fixtures.length === all &&
    fixtures.every(p => neighbors(s,p).some(n => seen.has(n)));
}
export function place(s, {id, cell}) {
  check(s.phase !== 'open' && !s.customers.length, 'Дождитесь закрытия магазина');
  check(id === 'register' || s.shelves.some(p=>p.id === id));
  check(Number.isInteger(cell) && !s.dirt.some(d=>d.cell===cell),'Сначала уберите грязь');
  const layout = [id === 'register' ? cell : s.register, ...s.shelves.map(p=>p.id === id ? cell : p.cell)];
  check(validLayout(s,layout), 'Оставьте свободными вход и проходы к полкам и кассе');
  if (id === 'register') s.register = cell;
  else s.shelves.find(p=>p.id === id).cell = cell;
}
export function assign(s, {id, product}) {
  const p = s.shelves.find(p=>p.id === id);
  check(p && !p.lots.length && (product === null || Object.hasOwn(products,product)), 'Сначала освободите полку');
  p.product = product;
}
export function setPrice(s, {product, price}) {
  check(Object.hasOwn(products,product) && positive(price) && price <= market.priceLimit, `Цена от 1 до ${market.priceLimit} ₽`);
  s.prices[product] = price;
}
