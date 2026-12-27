import { zoneSizes } from '../data/scale.js';
import { species } from '../data/ranch.js';
import { products, baseId, volume } from '../data/products.js';
import { check, sum } from './utils.js';
import { territory, zoneItems } from './zones.js';
import { ripe, harvestSize, farm } from './farming.js';
import { fruitReady, fruitCount, tend } from './orchard.js';
import { readyCount, collectLots, houseById, vacancies, places } from './ranch.js';
import { collectJob } from './factory.js';
import { daysLeft } from './processing.js';
import { supplyCount } from './inventory.js';
import { free, storeKeys } from './storage.js';

export const areas=Object.keys(zoneSizes);
export function management() {
  const routes=Object.fromEntries(areas.map(k=>[k,{to:'bag',fallback:'',goods:{}}]));
  return {targets:{},paused:{},disabled:{},routes,showAssignments:true};
}
export function routeProducts(area) {
  return Object.values(products).filter(p=>!p.base && (area==='factory' || p.source===area));
}
export function route(s,{area,item,to}) {
  check(areas.includes(area) && (storeKeys(s).includes(to) || to==='' && item!=='to'));
  const r=s.management.routes[area];
  if(item==='to'||item==='fallback') r[item]=to;
  else {
    check(routeProducts(area).some(p=>p.id===item));
    if(to) r.goods[item]=to;
    else delete r.goods[item];
  }
}
export function movePlot(s,{area,from,to}) {
  check(areas.includes(area));
  const plots=territory(s,area);
  check([from,to].every(i=>Number.isInteger(i) && i>=0 && i<plots.length) && from!==to);
  check(plots[from]!==null,'Выберите установленную постройку');
  [plots[from],plots[to]]=[plots[to],plots[from]];
}
export function storeBuilding(s,{area,index}) {
  check(area==='factory' || area==='ranch');
  const {plots,batches}=s[area];
  check(Number.isInteger(index) && plots[index]!=null,'Выберите постройку');
  const id=plots[index];
  check(!batches.some(b=>b.house===id),'Сначала завершите и заберите все партии');
  if(area==='ranch') {
    const {type}=houseById(s,id);
    check(!s.ranch.animals.some(a=>a.house===id),'Сначала освободите постройку от животных');
    if(type!=='composter') check(vacancies(s,type)>=places(s,id),'Места нужны для заказанных животных');
  }
  plots[index]=null;
  return 'Постройка убрана. Для установки нажмите на свободную площадку';
}
export function assignZone(s,{seed}) {
  s.beds.forEach((_,index)=>farm(s,{index,tool:'assign',seed}));
}
export function showAssignments(s,{visible}) {
  check(typeof visible==='boolean');
  s.management.showAssignments=visible;
}
const plots=(s,area,all=true)=>all?territory(s,area).map((_,i)=>i):zoneItems(s,area,(_,i)=>i);
export function cultivation(s,{area,all,tool}) {
  const garden=area==='garden',plant=tool==='seeds';
  check((garden || area==='orchard') && (garden && plant || tool==='feed'));
  const needs={},steps=[];
  let untilled=0,vacant=0;
  for(const index of plots(s,area,all)) {
    const b=territory(s,area)[index];
    const growing=garden?b.crop:b.tree;
    if(!growing) vacant++;
    if(plant) {
      if(growing || !b.assigned) continue;
      if(!b.tilled && !s.gear.cultivator) {untilled++;continue;}
    } else if(!growing || b.fed || (garden?ripe:fruitReady)(b)) continue;
    const item=plant?b.assigned:'fertilizer';
    const row=needs[item]??={stock:supplyCount(s,item),count:0};
    if(++row.count<=row.stock) steps.push(index);
  }
  return {needs,steps,untilled,vacant,total:sum(Object.values(needs),r=>r.count)};
}
export function cultivate(s,options) {
  const {area,tool}=options;
  check(s.gear[tool==='seeds'?'seeder':'spreader'],'Сначала купите инструмент');
  const plan=cultivation(s,options);
  for(const index of plan.steps) {
    if(tool==='seeds' && !s.beds[index].tilled) farm(s,{index,tool:'hoe'});
    (area==='garden'?farm:tend)(s,{index,tool,seed:s.beds[index]?.assigned});
  }
  return 'Обработано · '+plan.steps.length+' из '+plan.total+
    (plan.untilled?' · требуется мотыга ещё для '+plan.untilled:'');
}

export const ranchTools={eggs:'eggCollector',cowMilk:'milker',goatMilk:'milker'};
function sources(s,{area,all,item,house,ids}) {
  const result=[];
  const one=(source,item,quantity)=>result.push({source,outputs:[{item,quantity}]});
  if(area==='garden'||area==='orchard') {
    const garden=area==='garden';
    for(const i of plots(s,area,all)) {
      const b=territory(s,area)[i];
      if(garden?ripe(b):fruitReady(b)) one(i,garden?b.crop:b.tree,garden?harvestSize(b):fruitCount(b));
    }
  } else if(area==='ranch') {
    for(const a of s.ranch.animals) {
      const product=species[a.type].product;
      if(product && readyCount(a) && (!item || item===product)) one(a,product,readyCount(a));
    }
  } else {
    const selected=ids && new Set(ids);
    for(const b of s.factory.batches) {
      if(daysLeft(s,b) || house && house!==b.house || selected && !selected.has(b.id)) continue;
      result.push({source:b.id,outputs:b.outputs,slot:b.slot});
    }
    if(ids) check(ids.length && ids.length===result.length,'Обновите список готовых партий');
    if(house) result.sort((a,b)=>a.slot-b.slot);
  }
  return result;
}

// Reserve all outputs of one source together. A skipped source consumes no room.
export function collection(s,options) {
  const {area,to}=options,keys=storeKeys(s);
  check(areas.includes(area) && (!to || keys.includes(to)));
  const routes=s.management.routes[area],goods={},steps=[];
  let room=Object.fromEntries(keys.map(k=>[k,free(s,k)]));
  const used=Object.fromEntries(keys.map(k=>[k,0]));
  const rows=sources(s,options);
  let blocked=0,locked=0;
  for(const {source,outputs} of rows) {
    const next={...room},dest={};
    const enabled=area==='factory' || (area==='ranch'?s.gear[ranchTools[outputs[0].item]]:s.gear.harvester);
    let fits=!!enabled;
    for(const {item,quantity} of outputs) {
      const row=goods[item]??={total:0,taken:0};
      row.total+=quantity;
      if(!products[item] || !fits) continue;
      const n=quantity*volume(item);
      const key=to || routes.goods[baseId(item)] || routes.to;
      const target=next[key]>=n?key:!to && routes.fallback;
      if(!target || next[target]<n) {fits=false;continue;}
      next[target]-=n;
      dest[item]=target;
    }
    if(!enabled) {locked++;continue;}
    if(!fits) {blocked++;continue;}
    for(const {item,quantity} of outputs) goods[item].taken+=quantity;
    for(const k of keys) used[k]+=room[k]-next[k];
    room=next;
    steps.push({source,dest});
  }
  const total=sum(Object.values(goods),r=>r.total),taken=sum(Object.values(goods),r=>r.taken);
  return {count:rows.length,steps,goods,total,taken,used,blocked,locked};
}
export function collectBulk(s,options) {
  const {area}=options;
  const plan=collection(s,options);
  check(plan.steps.length,plan.blocked?'Не хватает места для сбора':plan.locked?'Сначала купите инструмент':'Нет готовой продукции');
  for(const {source,dest} of plan.steps) {
    const to=Object.values(dest)[0];
    if(area==='factory') collectJob(s,{id:source,routes:dest});
    else if(area==='ranch') collectLots(s,source,to);
    else (area==='garden'?farm:tend)(s,{index:source,tool:'basket',to});
  }
  return 'Собрано · '+plan.taken+' · осталось '+(plan.total-plan.taken)+
    (plan.blocked?' · не хватает места':'')+(plan.locked?' · нужен инструмент':'');
}
