import { species, buildings, recipes, husbandry, ranchUpgrades } from '../data/ranch.js';
import { places, vacancies, readyCount } from './ranch.js';
import { start, market, time, visitors } from '../data/balance.js';
import { equipment, fixtures } from '../data/equipment.js';
import { upgrades } from '../data/upgrades.js';
import { crops } from '../data/crops.js';
import { siteCount, siteLimit, cycleDays } from './orchard.js';
import { trees } from '../data/trees.js';
import { products, quoted } from '../data/products.js';
import { catalogue } from '../data/suppliers.js';
import { defaults, VERSION } from './engine.js';
import { validLayout, entrance, reachable, fits, width } from './shop.js';
import { used, capacity } from './storage.js';
import { ledger } from './economy.js';
import { total } from './customers.js';
import { changeGiven } from './checkout.js';
import { stains, pattern } from './cleaning.js';
import { positive } from './utils.js';

import { migrateV2, migrateV3, migrateV4, migrateV5 } from './migrations.js';
import { reasons } from './demand.js';
import { offers } from './suppliers.js';

export const SAVE_KEY = 'raptor.gandm.save';
const migrations = {
  5: migrateV5,
  4: migrateV4,
  3: migrateV3,
  2: migrateV2,
  1: old => ({...old, version:2, settings:{...defaults,...old.settings},
    aidDay:old.aidDay ?? 0, news:old.news ?? [], unread:old.unread ?? false}),
};
function verify(value) {
  if (!value) throw new Error('В сохранении обнаружены некорректные данные');
}
const nat = n => Number.isSafeInteger(n) && n>=0;
const bool = n => typeof n==='boolean';
const list = (v, max=1e6) => Array.isArray(v) && v.length<=max;
const map = v => v && typeof v==='object' && !Array.isArray(v);
const known = (obj,key) => typeof key==='string' && Object.hasOwn(obj,key);
const slowestAge=Math.min(...Object.values(fixtures).map(f=>f.preservation));
const validCost = n => nat(n) && n<=1e13;
const bounded = (n,min,max) => Number.isFinite(n) && n>=min && n<=max;
function checkLedger(stat, day) {
  verify(stat.day===day && stat.orchardInvestments+stat.ranchInvestments<=stat.investments);
  if('legacyDemand' in stat) verify(map(stat.legacyDemand) &&
    Object.entries(stat.legacyDemand).every(([k,n])=>known(products,k) && nat(n)));
  for (const key of Object.keys(ledger(day))) {
    if (key==='missed') {
      verify(map(stat.missed) && Object.entries(stat.missed).every(([id,loss])=>known(products,id) &&
        map(loss) && Object.entries(loss).every(([reason,n])=>known(reasons,reason) && nat(n))));
    } else if (['sold','demand'].includes(key)) {
      verify(map(stat[key]) && Object.entries(stat[key]).every(([k,n])=>known(products,k) && nat(n)));
    } else verify(validCost(key==='changeError' ? Math.abs(stat[key]) : stat[key]));
  }
}
function checkQuote(q) {
  verify(positive(q.price) && bounded(q.trend,-1,1) && list(q.history,market.history) &&
    q.history.every(positive) && q.history.at(-1)===q.price);
}
function checkOrchard(s) {
  verify(list(s.orchard,siteLimit(s)) && s.orchard.length===siteCount(s));
  for(const [id,spec] of Object.entries(upgrades)) {
    if(spec.investment==='orchard' && s.levels[id] && spec.requires) verify(s.levels[spec.requires]);
  }
  for(const p of s.orchard) {
    verify(bool(p.tilled) && bool(p.fed) && validCost(p.cost) && nat(p.age) && p.age<s.day &&
      nat(p.cycles) && nat(p.progress) && nat(p.water) && nat(p.ripeDays));
    if(p.tree===null) {
      verify(!(p.fed || p.cost || p.age || p.cycles || p.progress || p.water || p.ripeDays));
      continue;
    }
    verify(p.tilled && known(trees,p.tree));
    const t=trees[p.tree],days=cycleDays(p);
    const previous=p.cycles?t.days+(p.cycles-1)*t.repeat:0;
    verify(s.levels[t.requires] && p.age>=previous+p.progress+p.ripeDays &&
      p.progress<=days && p.water<=t.water && p.ripeDays<t.hang &&
      (p.progress===days?!p.water:!p.ripeDays) && (p.fed || !p.cost));
  }
}
export function validate(s) {
  verify(s.version===VERSION && map(s.cart.items) && nat(s.cart.revision) &&
    Object.entries(s.cart.items).every(([key,n])=>known(offers,key) && positive(n) && n<=(offers[key].max??99)));
  const options = s.settings;
  verify([0.85,1,1.15,1.3].includes(options.scale) && time.speeds.includes(options.speed) &&
    bounded(options.volume,0,1) && bool(options.animations) && ['light','dark'].includes(options.theme) &&
    ['farm','plain','dusk','custom'].includes(options.background));
  verify(nat(s.rng) && s.rng<2**32 && nat(s.sequence) && positive(s.day) && nat(s.aidDay) &&
    validCost(s.cash) && validCost(s.turnover) && bounded(s.rating,1,5) && bool(s.paused) &&
    ['prep','open','closing'].includes(s.phase) && nat(s.elapsed) && s.elapsed<=time.shiftSeconds && positive(s.nextArrival));
  verify(list(s.news,30) && bool(s.unread) && s.news.every(n=>positive(n.day) && typeof n.text==='string'));
  verify(list(s.history) && s.history.length===s.day-start.day);
  s.history.forEach((entry,i)=>checkLedger(entry,i+start.day));
  checkLedger(s.stats,s.day);
  for (const [registry,levels] of [[upgrades,s.levels],[equipment,s.gear]]) {
    for (const [id,item] of Object.entries(registry)) verify(nat(levels[id]) && levels[id]<=item.max);
  }
  checkOrchard(s);
  verify(typeof s.market.label==='string');
  verify(map(s.market.goods) && Object.keys(s.market.goods).every(id=>known(products,id)));
  for (const id of Object.keys(products)) {
    if(!quoted(s,products[id])) {
      verify(!known(s.market.goods,id) && !known(s.prices,id));
      continue;
    }
    checkQuote(s.market.goods[id]);
    verify(positive(s.prices[id]) && s.prices[id]<=market.priceLimit && bounded(s.market.goods[id].demand,0.01,100));
  }
  for (const id of Object.keys(catalogue)) checkQuote(s.market.supplies[id]);
  verify(list(s.beds) && s.beds.length===start.beds+s.levels.beds*upgrades.beds.amount);
  for (const b of s.beds) {
    verify(bool(b.tilled) && bool(b.fed) && nat(b.growth) && nat(b.water) && nat(b.cycles) && validCost(b.cost));
    if (b.crop===null) verify(!(b.growth || b.water || b.fed || b.cost || b.cycles));
    else verify(b.tilled && known(crops,b.crop) && b.growth<=crops[b.crop].days &&
      b.water<=crops[b.crop].water && b.cycles<=crops[b.crop].repeat);
  }
  verify(list(s.supplies) && list(s.orders));
  const pending = {...s.gear};
  for (const [batches,order] of [[s.supplies,false],[s.orders,true]]) {
    for (const b of batches) {
      verify(known(catalogue,b.item) && positive(b.quantity) && validCost(b.unit));
      if(species[b.item]) verify(order && s.ranch.plots.includes(species[b.item].requires));
      if(catalogue[b.item].category==='sapling') verify(s.levels[catalogue[b.item].requires]);
      if (order) verify(b.day===s.day+1 && b.unit===s.market.supplies[b.item].price);
      if (known(equipment,b.item)) verify(order && (pending[b.item]+=b.quantity)<=equipment[b.item].max);
    }
  }
  const ids = new Set(), lots = new Map();
  function unique(id) {
    verify(positive(id) && id<=s.sequence && !ids.has(id));
    ids.add(id);
  }
  verify(s.rows===start.rows+s.levels.room*upgrades.room.amount && nat(s.register) &&
    list(s.fixtures) && s.gear.shelf>0 && validLayout(s));
  for (const id of Object.keys(fixtures)) {
    verify(s.fixtures.filter(f=>f.type===id).length===s.gear[id]);
  }
  checkRanch(s,unique);
  function inventory(key,items,part) {
    verify(list(items) && used(items)<=capacity(s,key));
    for (const l of items) {
      unique(l.id);
      verify(known(s.market.goods,l.product) && positive(l.quantity) && nat(l.reserved) && l.reserved<=l.quantity &&
        positive(l.day) && l.day<=s.day && bounded(l.age,(s.day-l.day)*slowestAge,s.day-l.day) &&
        l.age<products[l.product].life && nat(l.age*4) && validCost(l.cost));
      if(part) verify(part.product===l.product);
      lots.set(l.id,{key,product:l.product,reserved:l.reserved});
    }
  }
  inventory('bag',s.bag);
  inventory('store',s.store);
  const sectionIDs=new Set();
  for(const f of s.fixtures) {
    unique(f.id);
    verify(known(fixtures,f.type) && (f.cell===null || nat(f.cell)));
    const spec=fixtures[f.type];
    verify(list(f.sections) && f.sections.length===spec.sections.length);
    f.sections.forEach((p,i)=>{
      unique(p.id);
      if(f.cell!==null) sectionIDs.add(p.id);
      else verify(!p.lots.length);
      verify(p.capacity===spec.sections[i].capacity && (p.product===null ||
        (known(s.market.goods,p.product) && fits(f,p,p.product))));
      inventory(p.id,p.lots,p);
    });
  }
  const floor=reachable(s);
  verify(list(s.dirt,visitors.dirtLimit));
  for (const d of s.dirt) {
    unique(d.id);
    verify(bounded(d.x,0,width) && bounded(d.y,0,s.rows) && d.x<width && d.y<s.rows &&
      known(stains,d.type) &&
      list(d.parts) && d.parts.length===pattern(d.type).length && d.parts.every(n=>bounded(n,0,1)));
  }
  verify(list(s.customers) && (s.phase!=='prep' || !s.customers.length));
  for (const c of s.customers) {
    unique(c.id);
    const paying=['walk','queue'].includes(c.stage);
    verify(['entry','search','walk','queue','exit'].includes(c.stage) && positive(c.budget) &&
      positive(c.capacity) && c.capacity<=visitors.capacity[1]+visitors.maxExtra &&
      nat(c.left) && (c.left>0 || c.stage==='exit') && positive(c.patience) &&
      c.left<=c.patience && nat(c.browse) && bounded(c.sensitivity,0,5) && bounded(c.satisfaction,-5,1) &&
      list(c.wants) && c.wants.every(id=>known(s.market.goods,id)) && ['cash','card'].includes(c.method));
    verify(nat(c.cell) && (floor.has(c.cell) ||
      (['entry','exit'].includes(c.stage) && c.cell===entrance(s)+width)));
    if(paying) unique(c.ticket);
    else verify(c.ticket===0);
    verify((paying || !c.scanned) && nat(c.cursor) && c.cursor<=c.wants.length && bool(c.tracked) &&
      (c.target===null || sectionIDs.has(c.target)));
    if(c.request!==null) {
      const r=c.request;
      verify(c.stage==='search' && known(s.market.goods,r.product) && positive(r.original) &&
        positive(r.remaining) && r.remaining<=r.original && r.remaining+c.basket.length<=c.capacity && bool(r.substitute));
    }
    verify(list(c.basket,c.capacity) && (!paying || c.basket.length>0) &&
      (!['exit','entry'].includes(c.stage) || !c.basket.length) &&
      nat(c.scanned) && c.scanned<=c.basket.length && nat(c.tender) && list(c.change) &&
      c.change.every(n=>visitors.denominations.includes(n)) && changeGiven(c)<=c.tender &&
      (!c.change.length || (c.scanned===c.basket.length && c.method==='cash')));
    for (const line of c.basket) {
      unique(line.unit);
      verify(!s.fixtures.some(f=>f.cell===null && f.sections.some(p=>p.id===line.section)));
      const match=lots.get(line.lot);
      verify(match && match.key===line.section && sectionIDs.has(line.section) && match.product===line.product &&
        positive(line.price) && line.price<=market.priceLimit && --match.reserved>=0);
    }
    verify(total(c)<=c.budget && (c.method==='card' || !paying ? !c.tender : c.tender>=total(c)));
  }
  for (const item of lots.values()) verify(item.reserved===0);
}
export function decode(text) {
  let s = JSON.parse(text);
  if (!positive(s?.version) || s.version>VERSION) throw new Error('Версия сохранения не поддерживается');
  while (s.version<VERSION) s=migrations[s.version](s);
  validate(s);
  return s;
}
export class SaveManager {
  constructor(storage) {
    this.storage = storage;
    this.last = null;
  }
  load() {
    this.last=this.storage.getItem(SAVE_KEY);
    return this.last===null ? null : decode(this.last);
  }
  save(s) {
    const json=JSON.stringify(s);
    if (json===this.last) return;
    if (this.storage.getItem(SAVE_KEY)!==this.last) throw new Error('Другая вкладка изменила игру. Скачайте копию и обновите страницу');
    this.storage.setItem(SAVE_KEY,json);
    this.last=json;
  }
}

function checkRanch(s,unique) {
  const {plots,animals,manure,batches}=s.ranch;
  for(const [id,spec] of Object.entries(ranchUpgrades))
    if(s.levels[id] && spec.requires) verify(s.levels[spec.requires]);
  verify(list(plots) && plots.length===husbandry.plots && nat(manure));
  const installed=plots.filter(h=>h!==null);
  verify(new Set(installed).size===installed.length && installed.every(h=>known(buildings,h) && s.levels[h]));
  verify(list(animals,places(s,'coop')+places(s,'barn')) && list(batches,places(s,'composter')));
  const occupied=new Set();
  function slot(house,i) {
    const key=house+':'+i;
    verify(nat(i) && i<places(s,house) && !occupied.has(key));
    occupied.add(key);
  }
  for(const a of animals) {
    unique(a.id);
    verify(known(species,a.type) && typeof a.name==='string' && a.name.length<=24);
    const t=species[a.type],hen=a.type==='hen';
    slot(t.requires,a.slot);
    verify(positive(a.price) && a.price<=Math.ceil(t.cost*market.bounds[1]) &&
      nat(a.food) && a.food<=t.ration && nat(a.water) && a.water<=t.water &&
      validCost(a.cost) && (a.food || !a.cost) && validCost(a.expenses) && nat(a.mood) && a.mood<=100);
    for(const parts of [a.dirt,a.litter]) verify(list(parts) && parts.length===3);
    for(const n of [...a.dirt,...a.litter,a.manure]) verify(nat(n) && n<=husbandry.dirtLimit);
    verify(list(a.lots,hen?husbandry.nest:1) && nat(a.steps) && a.steps<husbandry.milkSteps &&
      (!a.steps || (!hen && a.lots.length)));
    let last=0;
    for(const l of a.lots) {
      verify(positive(l.day) && l.day>last && l.day<=s.day && (hen?s.day-l.day<products[t.product].life:l.day===s.day)
        && positive(l.quantity) && l.quantity<=t.yield && validCost(l.cost));
      last=l.day;
    }
    if(hen) verify(readyCount(a)<=husbandry.nest);
  }
  for(const h of ['coop','barn']) verify(vacancies(s,h)>=0);
  for(const b of batches) {
    slot('composter',b.slot);
    verify(known(recipes,b.recipe) && positive(b.day) && b.day<=s.day);
  }
}
