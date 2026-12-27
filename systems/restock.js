import { catalogue } from '../data/suppliers.js';
import { species } from '../data/ranch.js';
import { limits } from '../data/scale.js';
import { check, positive, sum } from './utils.js';
import { pending, orderLimit, order } from './suppliers.js';
import { supplyCount } from './inventory.js';

// Only fungible supplies go into s.supplies. Upgrades are outside catalogue.
export const resources=Object.keys(catalogue).filter(k=>!catalogue[k].max && !Object.hasOwn(species,k));
export const groups=[...new Set(resources.map(k=>catalogue[k].category))];
export const validTarget=n=>Number.isSafeInteger(n) && n>=0 && n<=limits.order;
export function planStock(s,{item,target,category,enabled}) {
  const m=s.management;
  if(category!==undefined) {
    check(groups.includes(category) && typeof enabled==='boolean');
    m.paused[category]=!enabled;
    if(category==='seed' && m.paused.feed) {
      m.disabled.fertilizer=true;
      delete m.paused.feed;
    }
    return;
  }
  check(resources.includes(item));
  if(target!==undefined) {
    check(validTarget(target),'Цель от 0 до '+limits.order);
    m.targets[item]=target;
  }
  if(enabled!==undefined) {
    check(typeof enabled==='boolean');
    m.disabled[item]=!enabled;
    if(item==='fertilizer' && enabled) m.paused.feed=false;
  }
}
export function supplyPlan(s) {
  const m=s.management;
  // Keep old sapling targets readable, but never include them in a new order.
  return resources.filter(item=>catalogue[item].category!=='sapling').map(item=>{
    const spec=catalogue[item],target=m.targets[item]??0;
    const available=supplyCount(s,item),incoming=pending(s,item);
    const missing=Math.max(0,target-available-incoming);
    const enabled=!m.paused[spec.category] && !m.disabled[item] && !(item==='fertilizer' && m.paused.seed);
    const limit=orderLimit(s,item);
    return {item,spec,target,available,incoming,missing,limit,price:s.market.supplies[item].price,
      quantity:enabled?Math.min(limit,missing):0};
  });
}
// A second submission of a reduced order must not spend the remaining budget.
export function restockQuote(s,items) {
  return JSON.stringify(Object.keys(items).map(id=>[id,pending(s,id),s.market.supplies[id].price]));
}
export function payPlan(s,{items,total,day,expected}) {
  const rows=supplyPlan(s).filter(r=>Object.hasOwn(items,r.item));
  check(rows.length && rows.length===Object.keys(items).length && day===s.day && expected===restockQuote(s,items) &&
    rows.every(r=>positive(items[r.item]) && items[r.item]<=r.quantity) &&
    total===sum(rows,r=>items[r.item]*r.price),'План изменился. Сформируйте заказ заново');
  check(total<=s.cash,'Недостаточно денег');
  for(const {item} of rows) order(s,{item,quantity:items[item]});
  return 'Оплачено · '+total+' ₽ · доставка завтра';
}
