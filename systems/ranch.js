import { buildings, species, husbandry, recipes } from '../data/ranch.js';
import { products } from '../data/products.js';
import { check, nextID, sum } from './utils.js';
import { giveSupply, useSupply, supplyCount, put } from './inventory.js';
import { writeOff } from './economy.js';
import { free } from './storage.js';

export const emptyRanch=()=>({plots:Array(husbandry.plots).fill(null),animals:[],manure:0,batches:[]});
export const residents=(s,house)=>s.ranch.animals.filter(a=>species[a.type].requires===house);
export function places(s,house) {
  const b=buildings[house];
  return s.ranch.plots.includes(house)?b.capacity+(s.levels[house+'Plus']?b.extra:0):0;
}
export function vacancies(s,house) {
  const pending=sum(s.orders,o=>species[o.item]?.requires===house?o.quantity:0);
  return places(s,house)-residents(s,house).length-pending;
}
export function build(s,{house,plot}) {
  const plots=s.ranch.plots;
  check(Object.hasOwn(buildings,house) && s.levels[house] && Number.isInteger(plot) && plots[plot]===null);
  const old=plots.indexOf(house);
  if(old>=0) plots[old]=null;
  plots[plot]=house;
}
export function admit(s,type,price) {
  const house=species[type].requires, occupants=residents(s,house);
  let slot=0;
  while(occupants.some(a=>a.slot===slot)) slot++;
  check(slot<places(s,house),'Нет свободных мест');
  s.ranch.animals.push({id:nextID(s),type,slot,price,name:'',food:0,cost:0,water:0,
    dirt:[0,0,0],litter:[0,0,0],manure:0,mood:100,expenses:0,lots:[],steps:0});
}
export const readyCount=a=>sum(a.lots,l=>l.quantity);
export const resale=a=>Math.floor(a.price*husbandry.resale);
export const hygiene=a=>Math.max(0,100-Math.round(10*sum([...a.dirt,...a.litter],n=>n)/3)-5*a.manure);
export const fed=a=>a.food===species[a.type].ration;
export const watered=a=>a.water===species[a.type].water;
export const needsCare=a=>!fed(a)||!watered(a)||hygiene(a)<100;
export function careWarning(s) {
  const n=s.ranch.animals.filter(needsCare).length;
  const milk=s.ranch.animals.some(a=>a.type!=='hen' && readyCount(a));
  const eggs=s.ranch.animals.some(a=>a.type==='hen' && readyCount(a)>=husbandry.nest);
  return [n?'Нуждаются в уходе: '+n+'. Проверьте корм, воду и чистоту.':'',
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
    if(quantity) a.lots.push({day:tomorrow,quantity,cost:a.cost});
    else writeOff(s,a.cost);
    const manure=fed(a)?t.manure:0;
    a.food=a.water=a.cost=0;
    a.manure=Math.min(husbandry.dirtLimit,a.manure+manure);
    for(const key of ['dirt','litter']) a[key]=a[key].map(n=>Math.min(husbandry.dirtLimit,n+t.dirt));
  }
}
function collectLots(s,a) {
  const n=readyCount(a),product=species[a.type].product;
  check(n && free(s,'bag')>=n,'Освободите рюкзак. Нужно мест: '+n);
  for(const l of a.lots) put(s,'bag',product,l.day,l.quantity,l.cost);
  a.lots=[];
  a.steps=0;
  return '+'+n+' · '+products[product].name;
}
export function care(s,{id,tool,name,confirm,segment}) {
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
      writeOff(s,a.cost+sum(a.lots,l=>l.cost),readyCount(a));
      s.ranch.animals.splice(s.ranch.animals.indexOf(a),1);
      return 'Продано · +'+amount+' ₽';
    }
    case 'ration':
      check(!fed(a),'Кормушка полна');
      check(supplyCount(s,t.feed)>=t.ration-a.food,'Недостаточно корма. Закупки → Расходники → Корма');
      while(!fed(a)) {
        a.cost+=useSupply(s,t.feed);
        a.food++;
      }
      break;
    case 'drink':
      check(!watered(a),'Поилка полна');
      a.water=t.water;
      break;
    case 'sweep':
    case 'rake': {
      const surface=tool==='sweep'?a.dirt:a.litter;
      if(segment===undefined) surface.fill(0);
      else {
        check(Number.isInteger(segment) && segment>=0 && segment<surface.length);
        surface[segment]=0;
      }
      break;
    }
    case 'fork':
      check(a.manure,'Здесь чисто');
      s.ranch.manure+=a.manure;
      a.manure=0;
      break;
    case 'gather':
      check(a.type==='hen' && a.lots.length,'Гнездо пусто');
      return collectLots(s,a);
    case 'milk':
      check(a.type!=='hen' && a.lots.length,'Молока пока нет');
      // Keep the entire batch in the stall until the last successful stroke.
      if(a.steps+1===husbandry.milkSteps) return collectLots(s,a);
      a.steps++;
      break;
    default: check(false);
  }
}
export function processBatch(s,{slot,recipe='compost'}) {
  check(Number.isInteger(slot) && slot>=0 && slot<places(s,'composter'));
  const batches=s.ranch.batches;
  const batch=batches.find(b=>b.slot===slot);
  if(batch) {
    const spec=recipes[batch.recipe];
    check(batch.day+spec.days<=s.day,'Партия ещё не готова');
    giveSupply(s,spec.output,spec.quantity,0);
    batches.splice(batches.indexOf(batch),1);
    return 'Готово · компост +'+spec.quantity;
  }
  check(Object.hasOwn(recipes,recipe));
  const spec=recipes[recipe];
  check(s.ranch[spec.input]>=spec.amount,'Нужно навоза: '+spec.amount);
  s.ranch[spec.input]-=spec.amount;
  batches.push({slot,day:s.day,recipe});
}
