import { catalogue } from '../data/suppliers.js';
import { crops } from '../data/crops.js';
import { start } from '../data/balance.js';
import { sum, check, positive, log } from './utils.js';
import { condition, install } from './progression.js';
import { spend } from './economy.js';
import { giveSupply } from './inventory.js';
import { unlocked } from './farming.js';

export const pending = (s,id) => sum(s.orders, o=>o.item===id ? o.quantity : 0);
export function orderLimit(s, id) {
  const spec = catalogue[id];
  if (spec.category === 'seed' && !unlocked(s,crops[id])) return 0;
  if (condition(s,spec)) return 0;
  return spec.max ? spec.max - s.gear[id] - pending(s,id) : 99;
}
export function order(s,{item,quantity}) {
  check(Object.hasOwn(catalogue,item) && positive(quantity) && quantity <= orderLimit(s,item),'Заказ недоступен');
  const unit = s.market.supplies[item].price;
  spend(s, unit*quantity, !!catalogue[item].max);
  const existing = s.orders.find(o=>o.item === item);
  if (existing) existing.quantity += quantity;
  else s.orders.push({item,quantity,unit,day:s.day+1});
  return 'Заказ принят · доставка завтра';
}
export function deliver(s) {
  for (const {item,quantity,unit} of s.orders) {
    if (catalogue[item].max) install(s,item,quantity);
    else giveSupply(s,item,quantity,unit);
    log(s, `Доставка · ${catalogue[item].name} × ${quantity}`);
  }
  s.orders = [];
}
export function needsAid(s) {
  const prices = Object.values(crops).filter(c=>unlocked(s,c)).map(c=>s.market.supplies[c.id].price);
  return s.cash < Math.min(...prices) && ![...s.supplies, ...s.orders].some(b=>crops[b.item]) &&
    s.aidDay !== s.day;
}
export function aid(s) {
  check(needsAid(s),'Помощь пока не нужна');
  giveSupply(s,'radish',start.rescueSeeds,0);
  s.aidDay = s.day;
  return 'Получены бесплатные семена редиса';
}
