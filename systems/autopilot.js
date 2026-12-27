import { autoRefill } from './retail.js';
import { recipes, lineCount, machineLevel } from '../data/factory.js';
import { products, plant, productAvailable, volume } from '../data/products.js';
import { machine, planLines, startJob, collectJob } from './factory.js';
import { inventories, available, oldest, free } from './storage.js';
import { supplyCount } from './inventory.js';
import { daysLeft } from './processing.js';
import { check, sum, log } from './utils.js';

const amount=n=>Number.isSafeInteger(n) && n>=0 && n<=999999;
export function validRule(s,m,slot,r) {
  const spec=recipes[r?.recipe];
  return typeof r?.recipe==='string' && typeof r.item==='string' && amount(slot) && slot<lineCount(m) && spec?.machine===m.type && r.recipe!=='meat' &&
    typeof r.paused==='boolean' && amount(r.target) && amount(r.load) && r.load>0 && r.load<=machineLevel(m).load &&
    ['store','cold'].includes(r.to) && (r.to==='store'||!!s.gear.coldRoom) &&
    (r.recipe==='pack'?!!products[r.item]?.base && !!s.market.goods[r.item]:
      r.recipe==='mix'?!!products[r.item] && plant(products[r.item]):r.item==='') &&
    Object.keys(spec.outputs).every(k=>!products[k]||productAvailable(s,products[k]));
}
export function configureLine(s,{house,slot,rule,all=false}) {
  const m=machine(s,house);
  check(m && s.factory.plots.includes(house) && amount(slot) && slot<lineCount(m));
  check(rule===null || validRule(s,m,slot,rule),'Проверьте рецепт, загрузку и запас');
  m.rules??={};
  for(let i=0;i<lineCount(m);i++) if(all || i===slot) {
    if(rule===null) delete m.rules[i];
    else m.rules[i]={...rule};
  }
  return rule?'Настройки сохранены':'Ручное управление';
}
export function setReserve(s,{item,count}) {
  check(Object.hasOwn(products,item) && !products[item].base && amount(count));
  const map=s.factory.reserves??={};
  if(count) map[item]=count;
  else delete map[item];
  return 'Резерв сохранён';
}
export function outputOf(r) {
  return r.recipe==='pack'?r.item:Object.keys(recipes[r.recipe].outputs)[0];
}
function onHand(s,id) {
  const stock=products[id]?sum(inventories,k=>sum(s[k],l=>l.product===id?available(l):0)):supplyCount(s,id);
  return stock+sum(s.factory.batches,b=>sum(b.outputs,l=>l.item===id?l.quantity:0));
}
// Keep the newest lots in reserve. Existing contract reservations remain untouched.
function protectedStock(s) {
  const left={...s.factory.reserves};
  if(!Object.keys(left).length) return s;
  const copy={...s};
  for(const key of inventories) copy[key]=s[key].map(l=>({...l}));
  for(const l of inventories.flatMap(k=>copy[k]).sort(oldest).reverse()) {
    if(!left[l.product]) continue;
    const n=Math.min(available(l),left[l.product]);
    l.reserved+=n;
    left[l.product]-=n;
  }
  return copy;
}
export function forecastLine(s,m,slot,r) {
  if(r.paused) return {status:'Пауза'};
  if(!s.factory.plots.includes(m.id)) return {status:'Станок не установлен'};
  const busy=s.factory.batches.find(b=>b.house===m.id && b.slot===slot);
  if(busy) return {status:daysLeft(s,busy)?'В работе':busy.autoTo?'Ожидает выгрузки':'Заберите ручную партию'};
  const id=outputOf(r),spec=recipes[r.recipe];
  let load=r.load;
  if(r.target) {
    const need=r.target-onHand(s,id);
    if(need<=0) return {status:'Запас набран'};
    load=Math.min(load,Math.ceil(need/(spec.outputs[id]||1)));
  }
  const options={house:m.id,firstSlot:slot,quantity:1,recipe:r.recipe,load,maximize:true};
  if(r.recipe==='pack') options.format=r.item;
  if(r.recipe==='mix') options.selection={[r.item]:3*load};
  try {
    const plan=planLines(protectedStock(s),options);
    return {job:plan.jobs[0],status:plan.reason||'Готово к запуску · '+plan.expense+' ₽'};
  } catch(e) {return {status:e.message};}
}
export function factoryMode(s,{mode}) {
  check(['auto','button'].includes(mode));
  s.factory.mode=mode;
  return mode==='button'?'Утренний запуск отключён':'Утренний запуск включён';
}
export function runFactory(s) {
  let started=0,taken=0,blocked=0;
  function unload(b) {
    if(!b.autoTo || daysLeft(s,b)) return;
    const n=sum(b.outputs,l=>products[l.item]?l.quantity*volume(l.item):0);
    if(n>free(s,b.autoTo)) {blocked++;return;}
    collectJob(s,{id:b.id,to:b.autoTo});
    taken++;
  }
  for(const b of [...s.factory.batches]) unload(b);
  autoRefill(s,true);
  if(s.factory.mode!=='button') for(const house of s.factory.plots) {
    if(!house) continue;
    const m=machine(s,house);
    for(const [key,r] of Object.entries(m.rules??{})) {
      const {job}=forecastLine(s,m,Number(key),r);
      if(!job) continue;
      startJob(s,{...job,confirm:true});
      const b=s.factory.batches.at(-1);
      b.autoTo=r.to;
      started++;
      if(!daysLeft(s,b)) unload(b);
    }
  }
  const message='Цеха · собрано '+taken+' · запущено '+started+(blocked?' · нет места для партий: '+blocked:'');
  if(started||taken||blocked) log(s,message);
  return message;
}
