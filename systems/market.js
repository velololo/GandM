import { packagePrice } from '../data/factory.js';
import { market } from '../data/balance.js';
import { catalogue } from '../data/suppliers.js';
import { products, quoted } from '../data/products.js';
import { clamp, pick, rand, log } from './utils.js';

export const initialQuote=price=>({price,history:[price],trend:0});
// Unlock goods in the middle of a day without rerolling other quotations.
export function registerGoods(s) {
  for(const p of Object.values(products)) if(quoted(s,p) && !s.market.goods[p.id]) {
    const price=p.base?packagePrice(s.market.goods[p.base].price,p.units):p.price;
    s.market.goods[p.id]={...initialQuote(price),demand:p.demand};
    s.prices[p.id]=p.base?Math.min(market.priceLimit,packagePrice(s.prices[p.base],p.units)):price;
  }
}
export function updateMarket(s, first = false) {
  const special = !first && rand(s) < market.eventChance ? pick(s,market.events) : null;
  const target = special?.demand ? pick(s,Object.keys(products).filter(id=>!products[id].base && !products[id].technical && quoted(s,products[id]))) : null;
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
    if(!quoted(s,p)) continue;
    if(p.base || p.id==='wheat') {
      const price=p.base?packagePrice(goods[p.base].price,p.units):1;
      const history=[...(old?.goods[p.id]?.history??[]),price].slice(-market.history);
      goods[p.id]={price,history,trend:0,demand:p.base?goods[p.base].demand:p.demand*(target===p.id?special.demand:1)};
      s.prices[p.id]??=Math.min(market.priceLimit,price);
      continue;
    }
    const affected = p.id === target;
    goods[p.id] = {...quote(p.price, old?.goods[p.id], affected ? special.price : 1),
      demand:p.demand * (affected ? special.demand : 1)};
    s.prices[p.id] ??= goods[p.id].price;
  }
  for (const [id,p] of Object.entries(catalogue)) {
    if(p.fixed || (p.requires && !s.levels[p.requires]) || (['wheat','sunflower'].includes(id) && !s.levels[id]) || (id==='bottle' && !s.levels.oilPress && !s.levels.ciderWorks) || (id==='tin' && !s.levels.butcher)) {
      supplies[id]=initialQuote(p.cost);
      supplies[id].history=[...(old?.supplies[id]?.history??[]),p.cost].slice(-market.history);
      continue;
    }
    const factor = special?.supplies ?? (p.category === 'seed' ? special?.seeds : 1) ?? 1;
    supplies[id] = quote(p.cost, old?.supplies[id], factor);
  }
  s.market = {label, goods, supplies};
}
