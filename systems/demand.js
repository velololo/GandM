import { baseId, units } from '../data/products.js';
import { visitors as cfg, orchard, profiles, profileMix } from '../data/balance.js';
import { available } from './storage.js';
import { clamp } from './utils.js';

export const offerings=s=>s.fixtures.filter(f=>f.cell!==null).flatMap(f=>f.sections).filter(p=>p.lots.some(available));
export const assortment=s=>[...new Set(offerings(s).map(p=>baseId(p.product)))];
export function traffic(s) {
  const diversity=Math.max(0,assortment(s).length-1);
  const fruitTraffic=Math.min(orchard.maxTrafficBonus,s.orchard.filter(p=>p.tree).length*orchard.trafficPerTree);
  return clamp(1+fruitTraffic+(s.levels.room+s.levels.widen)*cfg.expansion+s.levels.beds*cfg.extraBeds+
    diversity*cfg.variety+(s.rating-4)*cfg.popularity,.75,cfg.maxTraffic);
}
export function budgets(s) {
  return cfg.budget.map(n=>Math.round(n*(1+cfg.budgetGrowth*(traffic(s)-1))));
}
export function acceptance(s,id,price,sensitivity,budget) {
  if(budget<price || (units(id)>1 && price>=s.prices[baseId(id)]*units(id))) return 0;
  const reference=units(id)>1?Math.min(s.market.goods[id].price,s.prices[baseId(id)]*units(id)*.9):s.market.goods[id].price;
  return clamp(cfg.baseChance+(1-price/reference)*cfg.priceImpact*sensitivity+
    (s.rating-4)*cfg.ratingBonus,0,1);
}
// First unit for a customer who wants this item, before other purchases.
export function forecast(s,id,price) {
  const [a,b]=cfg.sensitivity;
  const mix=s.levels.packer?profileMix:['regular'];
  const range=budgets(s);
  let chance=0;
  for(const key of mix) {
    const profile=profiles[key];
    const [lo,hi]=range.map(n=>Math.round(n*profile.budget));
    const affordable=clamp((hi-Math.max(lo,price)+1)/(hi-lo+1),0,1);
    const max=Math.min(cfg.capacity[1]+cfg.maxExtra,Math.ceil(s.market.goods[id].demand*cfg.units))*profile.units;
    const wantsPack=units(id)>1?profile.preference*Math.max(0,1-(units(id)-1)/max):1;
    for(let i=0;i<32;i++) chance+=affordable*wantsPack*
      acceptance(s,id,price,(a+(i+.5)*(b-a)/32)*profile.sensitivity,hi);
  }
  return chance/(32*mix.length);
}
export const reasons={price:'Высокая цена',missing:'Нет товара',short:'Мало товара',budget:'Не хватило денег',wait:'Долгое ожидание'};
export function missed(s,id,reason,n) {
  n*=units(id);
  id=baseId(id);
  const entry=s.stats.missed[id]??={};
  entry[reason]=(entry[reason]??0)+n;
}
