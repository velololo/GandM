import { rebuildIssue } from './shop.js';
import { free, used, oldest } from './storage.js';
import { check } from './utils.js';

export function removalPlan(s,id) {
  const issue=rebuildIssue(s);
  check(!issue,issue);
  check(id!=='register','Кассу нельзя убрать');
  const f=s.fixtures.find(item=>item.id===id);
  check(f && f.cell!==null,'Оборудование не установлено');
  const lots=f.sections.flatMap(p=>p.lots);
  check(lots.every(l=>!l.reserved),'Есть резерв покупателя');
  return {f,lots,count:used(lots),space:{store:free(s,'store'),bag:free(s,'bag')}};
}

export function dismantle(s,{id,to}) {
  const {f,lots,count,space}=removalPlan(s,id);
  if(count) {
    check(to==='store'||to==='bag','Выберите склад или рюкзак');
    check(space[to]>=count,`Недостаточно места. Нужно ${count}, свободно ${space[to]}`);
    // Transfer whole batches with their original IDs. No split, rounding or new age.
    s[to].push(...lots);
    s[to].sort(oldest);
  }
  for(const p of f.sections) {
    p.lots=[];
    p.product=null;
  }
  f.cell=null;
  s.robot=null;
  return count?'Оборудование убрано · перенесено '+count+' шт.':'Оборудование убрано';
}
