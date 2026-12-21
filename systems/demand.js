import { visitors as cfg, orchard } from '../data/balance.js';
import { available } from './storage.js';
import { clamp } from './utils.js';

export const offerings=s=>s.fixtures.filter(f=>f.cell!==null).flatMap(f=>f.sections).filter(p=>p.lots.some(available));
export const assortment=s=>[...new Set(offerings(s).map(p=>p.product))];
export function traffic(s) {
  const diversity=Math.max(0,assortment(s).length-1);
  const fruitTraffic=Math.min(orchard.maxTrafficBonus,s.orchard.filter(p=>p.tree).length*orchard.trafficPerTree);
  return clamp(1+fruitTraffic+s.levels.room*cfg.expansion+s.levels.beds*cfg.extraBeds+
    diversity*cfg.variety+(s.rating-4)*cfg.popularity,.75,cfg.maxTraffic);
}
export function budgets(s) {
  return cfg.budget.map(n=>Math.round(n*(1+cfg.budgetGrowth*(traffic(s)-1))));
}
export function acceptance(s,id,price,sensitivity,budget) {
  if(budget<price) return 0;
  return clamp(cfg.baseChance+(1-price/s.market.goods[id].price)*cfg.priceImpact*sensitivity+
    (s.rating-4)*cfg.ratingBonus,0,1);
}
// First unit for a customer who wants this item, before other purchases.
export function forecast(s,id,price) {
  const [lo,hi]=budgets(s);
  const affordable=clamp((hi-Math.max(lo,price)+1)/(hi-lo+1),0,1);
  const [a,b]=cfg.sensitivity;
  let chance=0;
  for(let i=0;i<32;i++) chance+=acceptance(s,id,price,a+(i+.5)*(b-a)/32,hi);
  return chance/32*affordable;
}
export const reasons={price:'Высокая цена',missing:'Нет товара',short:'Мало товара',budget:'Не хватило денег',wait:'Долгое ожидание'};
export function missed(s,id,reason,n) {
  const entry=s.stats.missed[id]??={};
  entry[reason]=(entry[reason]??0)+n;
}
