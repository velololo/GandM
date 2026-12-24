import { automation } from '../data/balance.js';
import { beginBatch, takeBatch } from './processing.js';
import { pigGrowth } from '../data/factory.js';
import { buildings, species, feeds, husbandry, ranchUpgrades, recipes } from '../data/ranch.js';
import { products } from '../data/products.js';
import { check, nextID, sum } from './utils.js';
import { giveSupply, useSupply, supplyCount, put } from './inventory.js';
import { spend, writeOff } from './economy.js';
import { free, inventories } from './storage.js';

export const emptyRanch=()=>({plots:Array(husbandry.plots).fill(null),buildings:[],animals:[],manure:0,batches:[]});
export const houseById=(s,id)=>s.ranch.buildings.find(b=>b.id===id);
export const installed=(s,type)=>s.ranch.buildings.filter(b=>b.type===type && s.ranch.plots.includes(b.id));
export const residents=(s,id)=>s.ranch.animals.filter(a=>a.house===id);
export function places(s,house) {
  if(typeof house==='string') return sum(installed(s,house),b=>places(s,b.id));
  const b=houseById(s,house);
  if(!b || !s.ranch.plots.includes(b.id)) return 0;
  const spec=buildings[b.type];
  return spec.sizes[b.level];
}
export function vacancies(s,type) {
  const pending=sum(s.orders,o=>species[o.item]?.requires===type?o.quantity:0);
  return places(s,type)-s.ranch.animals.filter(a=>species[a.type].requires===type).length-pending;
}
export function ranchUpgrade(s,id) {
  if(id==='ranchLand') s.ranch.plots.push(...Array(ranchUpgrades[id].amount).fill(null));
  if(Object.hasOwn(buildings,id)) s.ranch.buildings.push({id:nextID(s),type:id,level:0,feedEnabled:true});
}
export function expandHouse(s,{id}) {
  const b=houseById(s,id),spec=buildings[b?.type];
  check(spec?.prices?.[b.level],'Достигнут предел');
  spend(s,spec.prices[b.level],'ranch');
  b.level++;
}
export function build(s,{house,plot}) {
  const {plots,buildings:list}=s.ranch;
  const id=typeof house==='string'?(list.find(b=>b.type===house && !plots.includes(b.id))??list.find(b=>b.type===house))?.id:house;
  check(houseById(s,id) && Number.isInteger(plot) && plots[plot]===null);
  const old=plots.indexOf(id);
  if(old>=0) plots[old]=null;
  plots[plot]=id;
}
export function admit(s,type,price) {
  const room=installed(s,species[type].requires).find(b=>residents(s,b.id).length<places(s,b.id));
  check(room,'Нет свободных мест');
  const occupants=residents(s,room.id);
  let slot=0;
  while(occupants.some(a=>a.slot===slot)) slot++;
  const growth=type==='pig'?{growth:0,weight:pigGrowth.initial}:{};
  s.ranch.animals.push({...growth,id:nextID(s),type,house:room.id,slot,price,name:'',food:0,cost:0,water:0,
    dirt:[0,0,0],litter:[0,0,0],manure:0,mood:100,expenses:0,lots:[],steps:0});
}
export const readyCount=a=>sum(a.lots,l=>l.quantity);
export const mature=a=>a.type==='pig' && a.growth>=pigGrowth.days*100;
export const resale=a=>mature(a)?Math.round(pigGrowth.resale*a.weight/pigGrowth.referenceWeight):Math.floor(a.price*husbandry.resale);
export const hygiene=a=>Math.max(0,100-Math.round(10*sum([...a.dirt,...a.litter],n=>n)/3)-5*a.manure);
export const fed=a=>a.food===species[a.type].ration;
export const watered=a=>a.water===species[a.type].water;
export const needsCare=a=>!fed(a)||!watered(a)||hygiene(a)<100;
export function feedReport(s) {
  return Object.entries(feeds).map(([item,{name}])=>{
    const animals=s.ranch.animals.filter(a=>species[a.type].feed===item);
    const need=sum(animals,a=>species[a.type].ration-a.food);
    const stock=supplyCount(s,item);
    return {item,name,stock,need,daily:sum(animals,a=>species[a.type].ration),short:Math.max(0,need-stock)};
  });
}
export const manualCare=(s,a)=>(!fed(a) && !(s.gear.autoFeed && houseById(s,a.house).feedEnabled)) ||
  (!s.gear.autoDrink && !watered(a)) || (!s.gear.autoClean && hygiene(a)<100);
export const shortages=s=>feedReport(s).filter(r=>r.short).map(r=>
  r.name+' · нужно '+r.need+', есть '+r.stock+', не хватает '+r.short+'.').join(' ');
export function careWarning(s) {
  const n=s.ranch.animals.filter(a=>manualCare(s,a)).length;
  const milk=s.ranch.animals.some(a=>a.type!=='hen' && readyCount(a));
  const eggs=s.ranch.animals.some(a=>a.type==='hen' && readyCount(a)>=husbandry.nest);
  return [shortages(s),n?'Нуждаются в уходе: '+n+'. Проверьте корм, воду и чистоту.':'',
    milk?'Несобранное молоко пропадёт.':'',eggs?'В полных гнёздах нет места для новых яиц.':''].filter(Boolean).join(' ');
}

// Charge a ration exactly once. Its batch cost either follows the output or
// is written off on a failed cycle. Manure is a residual by-product.
export function finishRanchDay(s) {
  const tomorrow=s.day+1;
  for(const a of s.ranch.animals) {
    const t=species[a.type], hen=a.type==='hen';
    a.lots=a.lots.filter(l=>{
      if(hen && tomorrow-l.day<products[t.product].life) return true;
      writeOff(s,l.cost,l.quantity);
      return false;
    });
    a.steps=0;
    a.mood=Math.round(hygiene(a)*Math.min(a.food/t.ration,a.water/t.water));
    const yieldCount=Math.round(t.yield*a.mood/100);
    const quantity=hen?Math.min(yieldCount,husbandry.nest-readyCount(a)):yieldCount;
    a.expenses+=a.cost;
    s.stats.consumedFeed+=a.cost;
    if(a.type==='pig') {
      if(!mature(a)) {
        const gain=Math.min(a.mood,pigGrowth.days*100-a.growth);
        a.growth+=gain;
        const efficiency=pigGrowth.gainFloor+(1-pigGrowth.gainFloor)*a.mood/100;
        a.weight=Math.min(pigGrowth.referenceWeight,a.weight+Math.round(pigGrowth.gain*gain/100*efficiency));
      }
    } else if(quantity) a.lots.push({day:tomorrow,quantity,cost:a.cost});
    else writeOff(s,a.cost);
    const manure=fed(a)?t.manure:0;
    a.food=a.water=a.cost=0;
    a.manure=Math.min(husbandry.dirtLimit,a.manure+manure);
    for(const key of ['dirt','litter']) a[key]=a[key].map(n=>Math.min(husbandry.dirtLimit,n+t.dirt));
  }
}
export function collectLots(s,a,to='bag') {
  const n=readyCount(a),product=species[a.type].product;
  check(n && inventories.includes(to) && free(s,to)>=n,'Освободите место для сбора · нужно '+n);
  for(const l of a.lots) put(s,to,product,l.day,l.quantity,l.cost);
  a.lots=[];
  a.steps=0;
  return '+'+n+' · '+products[product].name;
}
function cleanStall(s,a) {
  s.ranch.manure+=a.manure;
  a.manure=0;
  a.dirt.fill(0);
  a.litter.fill(0);
}
function ration(s,a) {
  const t=species[a.type];
  if(fed(a) || supplyCount(s,t.feed)<t.ration-a.food) return false;
  while(!fed(a)) {
    a.cost+=useSupply(s,t.feed);
    a.food++;
  }
  return true;
}
const slotOrder=(a,b)=>a.house-b.house || a.slot-b.slot;
// Loading transfers cost from stock to the trough. Only finishRanchDay
// consumes that cost and creates output, even if care runs several times.
export function fillFeeders(s) {
  if(!s.gear.autoFeed) return;
  const enabled=new Set(s.ranch.buildings.filter(b=>b.feedEnabled).map(b=>b.id));
  const hungry=s.ranch.animals.filter(a=>enabled.has(a.house) && !fed(a));
  for(const a of hungry.sort(slotOrder)) ration(s,a);
}
export function automateRanch(s) {
  for(const a of s.ranch.animals) {
    if(s.gear.autoClean) cleanStall(s,a);
    if(s.gear.autoDrink) a.water=species[a.type].water;
  }
  fillFeeders(s);
}
export function toggleFeed(s,{house}) {
  const b=houseById(s,house);
  check(s.gear.autoFeed && b && b.type!=='composter');
  b.feedEnabled=!b.feedEnabled;
  if(b.feedEnabled) fillFeeders(s);
}
export function care(s,{id,tool,name,confirm,house,to}) {
  const a=s.ranch.animals.find(a=>a.id===id);
  check(a,'Животное не найдено');
  const t=species[a.type];
  switch(tool) {
    case 'name':
      check(typeof name==='string' && name.length<=24);
      a.name=name.trim();
      break;
    case 'sell': {
      check(confirm===true,'Подтвердите продажу');
      const amount=resale(a);
      s.cash+=amount;
      s.stats.resale+=100*amount;
      if(a.type==='pig') s.stats.pigCost+=a.price*100+a.expenses;
      writeOff(s,a.cost+sum(a.lots,l=>l.cost),readyCount(a));
      s.ranch.animals.splice(s.ranch.animals.indexOf(a),1);
      return 'Продано · +'+amount+' ₽';
    }
    case 'move': {
      check(house!==a.house && houseById(s,house)?.type===t.requires,'Выберите совместимую постройку');
      const taken=new Set(residents(s,house).map(r=>r.slot));
      check(taken.size<places(s,house),'Нет свободных мест');
      a.house=house;
      a.slot=0;
      while(taken.has(a.slot)) a.slot++;
      fillFeeders(s);
      break;
    }
    case 'ration': {
      const group=s.gear.dispenser?residents(s,a.house).sort(slotOrder):[a];
      check(group.some(x=>!fed(x)),'Кормушка полна');
      for(const x of group) ration(s,x);
      if(group.some(x=>!fed(x))) {
        const warning='Недостаточно корма. '+shortages(s);
        if(!s.gear.dispenser) check(false,warning);
        return warning;
      }
      break;
    }
    case 'drink':
      if(!s.gear.pipe) check(!watered(a),'Поилка полна');
      for(const x of s.gear.pipe?residents(s,a.house):[a]) x.water=species[x.type].water;
      break;
    case 'clean': {
      const block=i=>Math.floor(i/automation.cleanSpan);
      const group=s.gear.stableKit?residents(s,a.house).filter(x=>block(x.slot)===block(a.slot)):[a];
      for(const x of group) cleanStall(s,x);
      break;
    }
    case 'gather':
      check(a.type==='hen' && a.lots.length,'Гнездо пусто');
      return collectLots(s,a,to);
    case 'milk':
      check(a.type!=='hen' && a.lots.length,'Молока пока нет');
      // Keep the entire batch in the stall until the last successful stroke.
      if(a.steps+1===husbandry.milkSteps) return collectLots(s,a,to);
      a.steps++;
      break;
    default: check(false);
  }
}
export function processBatch(s,{slot,recipe='compost',house=installed(s,'composter')[0]?.id,mode}) {
  check(houseById(s,house)?.type==='composter' && places(s,house)>0);
  if(mode) {
    check(['load','collect'].includes(mode));
    let n=0;
    for(let i=0;i<places(s,house);i++) {
      const current=s.ranch.batches.find(b=>b.house===house && b.slot===i);
      if(mode==='load'?(!current && s.ranch.manure>=recipes.compost.inputs.manure):
        current && s.day>=current.day+recipes.compost.days) {
        processBatch(s,{house,slot:i});
        n++;
      }
    }
    check(n,mode==='load'?'Нет мест или навоза':'Нет готовых партий');
    return 'Партий · '+n;
  }
  check(Number.isInteger(slot) && slot>=0 && slot<places(s,house));
  const batches=s.ranch.batches;
  const batch=batches.find(b=>b.house===house && b.slot===slot);
  if(batch) {
    const spec=recipes[batch.recipe];
    takeBatch(s,batches,batch.id);
    giveSupply(s,'fertilizer',spec.outputs.fertilizer,0);
    return 'Готово · компост +'+spec.outputs.fertilizer;
  }
  check(recipe==='compost');
  const spec=recipes[recipe];
  check(s.ranch.manure>=spec.inputs.manure,'Нужно навоза: '+spec.inputs.manure);
  s.ranch.manure-=spec.inputs.manure;
  beginBatch(s,batches,house,slot,recipe);
}
