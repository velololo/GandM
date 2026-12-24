import { fixtures } from '../data/equipment.js';
import { retail } from '../data/balance.js';
import { rebuildIssue } from './shop.js';
import { inventories, free, used, oldest } from './storage.js';
import { check } from './utils.js';

export function removalPlan(s,id) {
  const issue=rebuildIssue(s);
  check(!issue,issue);
  check(id!=='register','Кассу нельзя убрать');
  const f=s.fixtures.find(item=>item.id===id);
  check(f && f.cell!==null,'Оборудование не установлено');
  const lots=f.sections.flatMap(p=>p.lots);
  check(lots.every(l=>!l.reserved),'Есть резерв покупателя');
  return {f,lots,count:used(lots),space:Object.fromEntries(inventories.map(k=>[k,free(s,k)]))};
}

export function dismantle(s,{id,to}) {
  const {f,lots,count,space}=removalPlan(s,id);
  if(count) {
    check(inventories.includes(to),'Выберите склад или рюкзак');
    check(space[to]>=count,`Недостаточно места. Нужно ${count}, свободно ${space[to]}`);
    // Transfer whole batches with their original IDs. No split, rounding or new age.
    s[to].push(...lots);
    s[to].sort(oldest);
  }
  for(const p of f.sections) {
    p.lots=[];
    p.product=null;delete p.promo;
  }
  f.cell=null;
  s.robot=null;
  return count?'Оборудование убрано · перенесено '+count+' мест':'Оборудование убрано';
}

export function disposalPlan(s,ids,mode) {
  check(!rebuildIssue(s),rebuildIssue(s));
  check(['sell','discard'].includes(mode) && ids.length && new Set(ids).size===ids.length);
  let refund=0,count=0;
  const items=ids.map(id=>{
    const f=s.fixtures.find(x=>x.id===id);
    check(f,'Оборудование не найдено');
    if(f.cell!==null) count+=removalPlan(s,id).count;
    if(mode==='sell') refund+=Math.floor((f.paid??fixtures[f.type].cost)*retail.refund);
    return f;
  });
  return {items,count,refund};
}
export function dispose(s,{ids,mode,to,confirm}) {
  check(confirm===true,'Подтвердите удаление оборудования');
  const {items,count,refund}=disposalPlan(s,ids,mode);
  if(count) check(inventories.includes(to) && free(s,to)>=count,'Недостаточно места для всех товаров');
  for(const f of items) {
    if(f.cell!==null) dismantle(s,{id:f.id,to});
    for(const p of f.sections) {
      delete s.retail.plans[p.id];
      if(s.retail.last===p.id) s.retail.last=0;
    }
    s.gear[f.type]--;
  }
  s.fixtures=s.fixtures.filter(f=>!items.includes(f));
  s.cash+=refund;
  s.stats.resale+=100*refund;
  s.stats.fixtureResale+=100*refund;
  return mode==='sell'?'Оборудование продано · +'+refund+' ₽':'Оборудование утилизировано';
}
