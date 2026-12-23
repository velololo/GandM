import { owner, section } from './shop.js';
import { check, positive } from './utils.js';
import { spend } from './economy.js';

export const salePrice=(price,percent)=>Math.max(1,Math.round(price*(100-percent)/100));
export function offer(s,p) {
  const promo=p.promo,regular=s.prices[p.product];
  const percent=promo?.product===p.product && s.day<=promo.until && !(promo.shift && s.phase==='closing')?promo.percent:0;
  const price=salePrice(regular,percent);
  return {regular,price,percent:price<regular?percent:0};
}
export function promote(s,{id,percent,days=0,all=false,product}) {
  const target=section(s,id),f=owner(s,id);
  check(f.cell!==null && target.product===product,'Товар изменился');
  check(percent===0 || Number.isInteger(percent) && percent>=5 && percent<=60);
  check(days===0 || positive(days) && days<=28);
  check(!percent || days || s.phase!=='closing','Смена уже завершена');
  const parts=all?f.sections:[target];
  for(const p of parts) {
    if(!percent) delete p.promo;
    else if(p.lots.length) p.promo={product:p.product,percent,shift:!days,until:s.day+Math.max(0,days-1)};
  }
}
export function expirePromos(s) {
  for(const f of s.fixtures) for(const p of f.sections)
    if(p.promo && (s.day>p.promo.until || p.promo.shift && s.phase==='closing' || p.promo.product!==p.product)) delete p.promo;
}
export const adCost=120;
export function advertise(s) {
  check(s.phase==='prep' && !s.stats.advertising,'Реклама доступна один раз перед открытием');
  spend(s,adCost);
  s.stats.advertising=adCost*100;
}
