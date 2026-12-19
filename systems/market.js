import { market } from '../data/balance.js';
import { catalogue } from '../data/suppliers.js';
import { products } from '../data/products.js';
import { clamp, pick, rand, log } from './utils.js';

export function updateMarket(s, first = false) {
  const special = !first && rand(s) < market.eventChance ? pick(s,market.events) : null;
  const target = special?.demand ? pick(s,Object.keys(products)) : null;
  const label = special ? special.label + (target ? ' · ' + products[target].name : '') : '';
  if (label) log(s,label);
  const old = s.market;
  const quote = (base, before, factor) => {
    const noise = amplitude => first ? 0 : (2*rand(s)-1)*amplitude;
    const trend = (before?.trend || 0) * market.momentum + noise(market.trend);
    const price = Math.max(1, Math.round(base * clamp((1 + trend + noise(market.noise)) * factor, ...market.bounds)));
    const history = [...(before?.history ?? []), price].slice(-market.history);
    return {price, trend, history};
  };
  const goods = {}, supplies = {};
  for (const p of Object.values(products)) {
    const affected = p.id === target;
    goods[p.id] = {...quote(p.price, old?.goods[p.id], affected ? special.price : 1),
      demand:p.demand * (affected ? special.demand : 1)};
    s.prices[p.id] ??= goods[p.id].price;
  }
  for (const [id,p] of Object.entries(catalogue)) {
    const factor = special?.supplies ?? (p.category === 'seed' ? special?.seeds : 1) ?? 1;
    supplies[id] = quote(p.cost, old?.supplies[id], factor);
  }
  s.market = {label, goods, supplies};
}
