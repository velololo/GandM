import { limits } from '../data/scale.js';
import { fixtures } from '../data/equipment.js';
import { machines } from '../data/factory.js';
import { species, buildings } from '../data/ranch.js';
import { admit, vacancies, places } from './ranch.js';
import { upgrades } from '../data/upgrades.js';
import { upgrade, priceOf, condition, install, hallUpgrade, upgradeLimit } from './progression.js';
import { catalogue } from '../data/suppliers.js';
import { crops } from '../data/crops.js';
import { start } from '../data/balance.js';
import { sum, check, positive, log } from './utils.js';
import { spend } from './economy.js';
import { giveSupply } from './inventory.js';
import { unlocked } from './farming.js';

export const pending = (s,id) => sum(s.orders, o=>o.item===id ? o.quantity : 0);
export function orderLimit(s, id) {
  const spec = catalogue[id];
  if (spec.category === 'seed' && !unlocked(s,crops[id])) return 0;
  if (condition(s,spec)) return 0;
  if(species[id]) return vacancies(s,spec.requires);
  if(fixtures[id]) return limits.fixtures-s.fixtures.length-sum(s.orders,o=>fixtures[o.item]?o.quantity:0);
  return spec.max ? spec.max - s.gear[id] - pending(s,id) : limits.order-pending(s,id);
}
export function order(s,{item,quantity}) {
  check(Object.hasOwn(catalogue,item) && positive(quantity) && quantity <= orderLimit(s,item),'Заказ недоступен');
  const unit = s.market.supplies[item].price;
  spend(s, unit*quantity, catalogue[item].investment || !!catalogue[item].max);
  const existing = s.orders.find(o=>o.item === item);
  if (existing) existing.quantity += quantity;
  else s.orders.push({item,quantity,unit,day:s.day+1});
  return 'Заказ принят · доставка завтра';
}
export function deliver(s) {
  for (const {item,quantity,unit} of s.orders) {
    if(species[item]) {
      for(let i=0;i<quantity;i++) admit(s,item,unit);
    } else if (catalogue[item].max) install(s,item,quantity,unit);
    else giveSupply(s,item,quantity,unit);
    log(s, `Доставка · ${catalogue[item].name} × ${quantity}`);
  }
  s.orders = [];
}
export function needsAid(s) {
  const prices = Object.values(crops).filter(c=>unlocked(s,c)).map(c=>s.market.supplies[c.id].price);
  return s.cash < Math.min(...prices) && ![...s.supplies, ...s.orders].some(b=>crops[b.item]) &&
    s.aidDay !== s.day;
}
export function aid(s) {
  check(needsAid(s),'Помощь пока не нужна');
  giveSupply(s,'radish',start.rescueSeeds,0);
  s.aidDay = s.day;
  return 'Получены бесплатные семена редиса';
}
// Prefix upgrades because a seed and its unlock can have the same ID.
export const upgradesForSale=Object.fromEntries(Object.entries(upgrades).map(([id,spec])=>
  ['up-'+id,{...spec,id,category:spec.category??(crops[id]?'unlock':'farm')}]));
export const offers={...catalogue,...upgradesForSale};
export function quote(s,key,n=1) {
  check(Object.hasOwn(offers,key));
  const spec=offers[key], instant=!!upgradesForSale[key],id=instant?spec.id:key;
  // The earlier direction in this cart changes the area priced for the next.
  if(hallUpgrade(id)) {
    const other=id==='room'?'widen':'room';
    const keys=Object.keys(s.cart.items);
    const nOther=s.cart.items['up-'+other]||0;
    if(nOther && (!keys.includes(key)||keys.indexOf('up-'+other)<keys.indexOf(key))) {
      const dim=other==='room'?'rows':'columns';
      s={...s,[dim]:s[dim]+nOther,levels:{...s.levels,[other]:s.levels[other]+nOther}};
    }
  }
  // Earlier rows determine price. All other rows reserve shared capacity.
  let reserved=0;
  if(spec.group) {
    const field=spec.group==='garden'?'amount':'capacity';
    let earlier=true;
    const levels={...s.levels};
    for(const [k,q] of Object.entries(s.cart.items)) {
      if(k===key) {earlier=false;continue;}
      if(offers[k].group!==spec.group) continue;
      if(earlier) levels[offers[k].id]+=q;
      else reserved+=q*offers[k][field];
    }
    s={...s,levels};
  }
  const count=species[id]?s.ranch.animals.filter(a=>a.type===id).length:instant?s.levels[id]:spec.max?s.gear[id]:sum(s.supplies,b=>b.item===id?b.quantity:0);
  // Cows and goats compete for the same stalls. Exclude the current row.
  const held=species[id]?sum(Object.entries(s.cart.items),([k,q])=>
    k!==id && species[k]?.requires===spec.requires?q:0):0;
  const plotsHeld=buildings[id]?sum(Object.entries(s.cart.items),([k,q])=>k!==key && buildings[offers[k]?.id]?q:0):0;
  const machinesHeld=machines[id]?sum(Object.entries(s.cart.items),([k,q])=>k!==key && machines[offers[k]?.id]?q:0):0;
  const furniture=fixtures[id]?sum(Object.entries(s.cart.items),([k,q])=>k!==key && fixtures[k]?q:0):0;
  const limit=instant?Math.max(0,upgradeLimit(s,id,reserved)-plotsHeld-machinesHeld):Math.max(0,orderLimit(s,id)-held-furniture);
  const cropLock=spec.category==='seed' && !unlocked(s,crops[id]) && upgrades[id];
  const reason=(cropLock && (condition(s,cropLock)||'Откройте культуру «'+cropLock.name+'»')) || condition(s,spec)||(hallUpgrade(id) && (s.phase==='open'||s.customers.length)?'После закрытия':
    buildings[id] && !limit?'Расширьте территорию фермы':
    species[id] && !places(s,spec.requires)?'Поставьте постройку на участке':
    species[id] && !limit?'Нет мест с учётом заказов':
    id==='orchardSlot' && !limit && count<spec.max?'Расширьте сад':
    !limit?(spec.category==='seed'?'Откройте культуру':'Достигнут предел'):'');
  let cost=0;
  if(instant) {
    for(let i=0;i<Math.min(n,spec.max);i++) cost+=priceOf({...s,levels:{...s.levels,[id]:count+i}},id);
  } else cost=s.market.supplies[id].price*n;
  return {id,spec,count,reason,limit,cost,instant};
}
export function purchased(s,key) {
  const {id,spec,count}=quote(s,key);
  if(upgradesForSale[key]) return count>=spec.max || (hallUpgrade(id) && !upgradeLimit(s,id));
  return spec.max===1 && count+pending(s,id)>=1;
}
export function cartTotal(s) {
  return sum(Object.entries(s.cart.items),([key,n])=>quote(s,key,n).cost);
}
export function editCart(s,{key,quantity}) {
  const {limit,reason}=quote(s,key);
  const decreasing=quantity<(s.cart.items[key]||0);
  check(quantity===0 || (positive(quantity) && (decreasing || (!reason && quantity<=limit))),
    reason||'Достигнут предел заказа');
  if(quantity) s.cart.items[key]=quantity;
  else delete s.cart.items[key];
  s.cart.revision++;
}
export function purchaseCart(s,{revision,day,total}) {
  const rows=Object.entries(s.cart.items);
  check(revision===s.cart.revision && rows.length && day===s.day && cartTotal(s)===total,'Корзина изменилась');
  check(s.cash>=total,'Недостаточно денег');
  for(const [key,quantity] of rows) {
    const {id,reason,limit,instant}=quote(s,key,quantity);
    check(!reason && quantity<=limit,reason||'Проверьте количество');
    if(instant) for(let i=0;i<quantity;i++) upgrade(s,{id});
    else order(s,{item:key,quantity});
    // A paid reservation is now in orders, no longer in the cart.
    delete s.cart.items[key];
  }
  s.cart={items:{},revision:revision+1};
  return 'Покупка оплачена · '+total+' ₽';
}

export function affordable(s,key) {
  const {limit,reason,instant}=quote(s,key);
  if(reason) return 0;
  const budget=s.cash-sum(Object.entries(s.cart.items),([k,n])=>k===key?0:quote(s,k,n).cost);
  if(!instant) return Math.max(0,Math.min(limit,Math.floor(budget/s.market.supplies[key].price)));
  // Price can change with each unit and affect later rows in this cart.
  let lo=0,hi=limit;
  while(lo<hi) {
    const n=Math.ceil((lo+hi)/2);
    const cart={...s.cart,items:{...s.cart.items,[key]:n}};
    if(cartTotal({...s,cart})<=s.cash) lo=n;
    else hi=n-1;
  }
  return lo;
}
