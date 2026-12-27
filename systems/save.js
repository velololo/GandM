import { validRule } from './autopilot.js';
import { areas, routeProducts } from './management.js';
import { resources, groups, validTarget } from './restock.js';
import { unlocked } from './farming.js';
import { limits, zoneSizes } from '../data/scale.js';
import { zoneCount } from './zones.js';
import { bedCount } from './progression.js';
import { factoryUpgrades, machines, factoryLand, pigGrowth, machineLevel, lineCount } from '../data/factory.js';
import { eligible, machine, outputAge } from './factory.js';
import { daysLeft, distribute } from './processing.js';
import { missing, reviewLegacy } from './contracts.js';
import { species, buildings, recipes, husbandry, ranchUpgrades } from '../data/ranch.js';
import { houseById, places, vacancies, readyCount } from './ranch.js';
import { start, hall, profiles, wholesale, market, time, visitors } from '../data/balance.js';
import { equipment, fixtures } from '../data/equipment.js';
import { upgrades } from '../data/upgrades.js';
import { crops } from '../data/crops.js';
import { siteCount, siteLimit, cycleDays } from './orchard.js';
import { trees } from '../data/trees.js';
import { products, quoted } from '../data/products.js';
import { catalogue } from '../data/suppliers.js';
import { defaults, VERSION } from './engine.js';
import { validLayout, serviceCell, threshold, reachable, fits } from './shop.js';
import { used, objects, capacity, storeKeys } from './storage.js';
import { ledger } from './economy.js';
import { total } from './customers.js';
import { changeGiven } from './checkout.js';
import { stains, pattern } from './cleaning.js';
import { positive } from './utils.js';

import { intervals, orders } from './retail.js';
import { laneCapacity, duration } from './terminals.js';
import { validPlan } from './shop.js';
import { migrateV15, migrateV14, migrateV13, migrateV12, migrateV11, migrateV2, migrateV3, migrateV4, migrateV5, migrateV6, migrateV7, migrateV8, migrateV9, migrateV10 } from './migrations.js';
import { reasons } from './demand.js';
import { offers } from './suppliers.js';

export const SAVE_KEY = 'raptor.gandm.save';
const migrations = {
  15: migrateV15,
  14: migrateV14,
  13: migrateV13,
  12: migrateV12,
  11: migrateV11,
  10: migrateV10,
  9: migrateV9,
  8: migrateV8,
  7: migrateV7,
  6: migrateV6,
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
const slowestAge=Math.min(equipment.coldRoom.preservation,...Object.values(fixtures).map(f=>f.preservation));
const validCost = n => nat(n) && n<=1e13;
const bounded = (n,min,max) => Number.isFinite(n) && n>=min && n<=max;
function checkLedger(stat, day) {
  for(const k of ['surplus','complaints']) if(k in stat) verify(nat(stat[k]));
  verify(stat.day===day && stat.orchardInvestments+stat.ranchInvestments+stat.factoryInvestments<=stat.investments);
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
  verify(list(s.calendar,28) && s.calendar.length>0);
  let end=0;
  for(const e of s.calendar) {
    verify(positive(e.day) && e.day>end && positive(e.days) && e.day+e.days<=29 &&
      typeof e.name==='string' && typeof e.note==='string' && typeof e.id==='string' &&
      bounded(e.flow,1,4) && bounded(e.volume,1,3) && list(e.profiles,12) &&
      e.profiles.every(k=>known(profiles,k)) && map(e.categories) &&
      Object.values(e.categories).every(n=>bounded(n,.1,10)));
    end=e.day+e.days-1;
  }
  verify(s.version===VERSION && map(s.cart.items) && nat(s.cart.revision) &&
    Object.entries(s.cart.items).every(([key,n])=>known(offers,key) && positive(n) && n<=(offers[key].max??limits.order)));
  const options = s.settings;
  verify([0.85,1,1.15,1.3].includes(options.scale) && time.speeds.includes(options.speed) &&
    bounded(options.volume,0,1) && bool(options.animations) && ['light','dark'].includes(options.theme) &&
    ['farm','plain','dusk','custom'].includes(options.background));
  verify(nat(s.rng) && s.rng<2**32 && nat(s.sequence) && positive(s.day) && nat(s.aidDay) &&
    (s.prestige===undefined || nat(s.prestige)) && validCost(s.cash) && validCost(s.turnover) && bounded(s.rating,1,5) && bool(s.paused) &&
    ['prep','open','closing'].includes(s.phase) && nat(s.elapsed) && time.lengths.includes(s.shiftSeconds) && s.elapsed<=s.shiftSeconds && bounded(s.nextArrival,1,1e6));
  verify(list(s.news,30) && bool(s.unread) && s.news.every(n=>positive(n.day) && typeof n.text==='string'));
  verify(list(s.history) && s.history.length===s.day-start.day);
  s.history.forEach((entry,i)=>checkLedger(entry,i+start.day));
  checkLedger(s.stats,s.day);
  for (const [registry,levels] of [[upgrades,s.levels],[equipment,s.gear]]) {
    for (const [id,item] of Object.entries(registry)) verify(nat(levels[id]) && levels[id]<=item.max);
  }
  const m=s.management;
  verify(map(m) && bool(m.showAssignments) && map(m.routes));
  for(const [values,allowed,valid] of [[m.targets,resources,validTarget],[m.disabled,resources,bool],[m.paused,groups,bool]])
    verify(map(values) && Object.entries(values).every(([k,v])=>allowed.includes(k) && valid(v)));
  const keys=storeKeys(s);
  for(const area of areas) {
    const r=m.routes[area];
    verify(map(r) && keys.includes(r.to) && (r.fallback==='' || keys.includes(r.fallback)) && map(r.goods));
    const goods=new Set(routeProducts(area).map(p=>p.id));
    verify(Object.entries(r.goods).every(([k,v])=>goods.has(k) && keys.includes(v)));
  }
  checkOrchard(s);
  verify(siteLimit(s)<=limits.orchard);
  verify(typeof s.market.label==='string');
  verify(map(s.market.goods) && Object.keys(s.market.goods).every(id=>known(products,id)));
  for (const id of Object.keys(products)) {
    if(!quoted(s,products[id])) {
      verify(!known(s.market.goods,id) && !known(s.prices,id));
      continue;
    }
    checkQuote(s.market.goods[id]);
    if(id==='wheat') verify(s.prices[id]===1 && s.market.goods[id].price===1);
    verify(positive(s.prices[id]) && s.prices[id]<=market.priceLimit && bounded(s.market.goods[id].demand,0.01,100));
  }
  for (const id of Object.keys(catalogue)) checkQuote(s.market.supplies[id]);
  verify(list(s.beds,limits.garden) && s.beds.length===bedCount(s));
  for (const b of s.beds) {
    verify(bool(b.tilled) && bool(b.fed) && nat(b.growth) && nat(b.water) && nat(b.cycles) && validCost(b.cost));
    if ('assigned' in b) verify(known(crops,b.assigned) && unlocked(s,crops[b.assigned]));
    if (b.crop===null) verify(!(b.growth || b.water || b.fed || b.cost || b.cycles));
    else verify(b.tilled && known(crops,b.crop) && b.growth<=crops[b.crop].days &&
      b.water<=crops[b.crop].water && b.cycles<=crops[b.crop].repeat);
  }
  verify(list(s.supplies) && list(s.orders));
  const pending = {...s.gear};
  const ordered=new Set();
  for (const [batches,order] of [[s.supplies,false],[s.orders,true]]) {
    for (const b of batches) {
      verify(known(catalogue,b.item) && positive(b.quantity) && validCost(b.unit));
      if(b.cost!==undefined) verify(!order && catalogue[b.item].category==='fodder' && b.unit===0 && validCost(b.cost));
      if(species[b.item]) verify(order && places(s,species[b.item].requires));
      if(catalogue[b.item].category==='sapling') verify(s.levels[catalogue[b.item].requires]);
      if(order) {
        verify(!ordered.has(b.item) && b.quantity<=limits.order);
        ordered.add(b.item);
      }
      if (order) verify(b.day===s.day+1 && b.unit===s.market.supplies[b.item].price);
      if (known(equipment,b.item)) verify(order && (pending[b.item]+=b.quantity)<=equipment[b.item].max);
    }
  }
  for(const [id,item] of Object.entries(equipment)) {
    if(item.previous && pending[id]) verify(s.gear[item.previous]);
    if(item.path && pending[id] && item.requires) verify(s.levels[item.requires]);
  }
  verify(Object.keys(fixtures).reduce((n,k)=>n+pending[k],0)<=limits.fixtures);
  const ids = new Set(), lots = new Map();
  function unique(id) {
    verify(positive(id) && id<=s.sequence && !ids.has(id));
    ids.add(id);
  }
  verify(s.columns===start.columns+s.levels.widen && s.rows*s.columns<=hall.maxArea &&
    s.rows===start.rows+s.levels.room*upgrades.room.amount && !('register' in s) &&
    list(s.fixtures) && validLayout(s));
  for (const id of Object.keys(fixtures)) {
    verify(s.fixtures.filter(f=>f.type===id).length===s.gear[id]);
  }
  checkRanch(s,unique);
  function inventory(key,items,part,limit=capacity(s,key)) {
    verify(list(items) && used(items)<=limit);
    for (const l of items) {
      unique(l.id);
      verify(known(s.market.goods,l.product) && positive(l.quantity) && nat(l.reserved) && l.reserved<=l.quantity &&
        positive(l.day) && l.day<=s.day && bounded(l.age,(s.day-l.day)*slowestAge,s.day-l.day) &&
        l.age<products[l.product].life && nat(l.age*4) && validCost(l.cost));
      checkPack(l.product,l);
      if(part) verify(part.product===l.product);
      lots.set(l.id,{key,product:l.product,reserved:l.reserved});
    }
  }
  checkFactory(s,unique);
  checkContracts(s,unique,inventory);
  inventory('bag',s.bag);
  inventory('store',s.store);
  inventory('cold',s.cold);
  verify(map(s.zones));
  for(const [area,z] of Object.entries(s.zones)) {
    verify(Object.hasOwn(zoneSizes,area) && map(z) && map(z.views) && nat(z.page) && z.page<zoneCount(s,area));
    for(const [key,v] of Object.entries(z.views)) {
      verify(String(+key)===key && nat(+key) && +key<zoneCount(s,area) && map(v) &&
        (v.name===undefined || typeof v.name==='string' && v.name.length<=32) &&
        (v.camera===undefined || map(v.camera) && bounded(v.camera.zoom,1,2.6) &&
          bounded(v.camera.x,0,1e7) && bounded(v.camera.y,0,1e7)));
    }
  }
  const sectionIDs=new Set();
  for(const f of s.fixtures) {
    unique(f.id);
    verify(f.paid===undefined || validCost(f.paid));
    verify(known(fixtures,f.type) && (f.cell===null || nat(f.cell)));
    const spec=fixtures[f.type];
    verify(list(f.sections) && f.sections.length===spec.sections.length);
    f.sections.forEach((p,i)=>{
      unique(p.id);
      if(f.cell!==null) sectionIDs.add(p.id);
      else verify(!p.lots.length);
      verify(p.capacity===spec.sections[i].capacity && (p.product===null ||
        (known(s.market.goods,p.product) && fits(f,p,p.product))));
      if(p.promo!==undefined) {
        const a=p.promo;
        verify(p.lots.length && a.product===p.product && nat(a.percent) && bounded(a.percent,5,60) &&
          bool(a.shift) && nat(a.until) && bounded(a.until,s.day,s.day+27) &&
          (!a.shift || a.until===s.day && s.phase!=='closing'));
      }
      inventory(p.id,p.lots,p);
    });
  }
  checkRetail(s,unique);
  const floor=reachable(s);
  verify(s.robot===null || (s.gear.robot && floor.has(s.robot)));
  verify(list(s.dirt,visitors.dirtLimit));
  for (const d of s.dirt) {
    unique(d.id);
    verify(bounded(d.x,0,s.columns) && bounded(d.y,0,s.rows) && d.x<s.columns && d.y<s.rows &&
      known(stains,d.type) &&
      list(d.parts) && d.parts.length===pattern(d.type).length && d.parts.every(n=>bounded(n,0,1)));
  }
  verify(list(s.customers) && (s.phase!=='prep' || !s.customers.length));
  for (const c of s.customers) {
    unique(c.id);
    verify(c.profile===undefined || known(profiles,c.profile));
    const paying=['walk','queue'].includes(c.stage);
    verify(['entry','search','walk','queue','exit'].includes(c.stage) && positive(c.budget) &&
      positive(c.capacity) && c.capacity<=visitors.capacity[1]+visitors.maxExtra &&
      nat(c.left) && (c.left>0 || c.stage==='exit') && positive(c.patience) &&
      c.left<=c.patience && nat(c.browse) && bounded(c.sensitivity,0,5) && bounded(c.satisfaction,-5,1) &&
      list(c.wants) && c.wants.every(id=>known(s.market.goods,id)) && ['cash','card'].includes(c.method));
    verify(nat(c.cell) && (floor.has(c.cell) ||
      (c.stage!=='search' && c.cell===threshold(s) ||
       (paying || c.stage==='exit') && c.cell===serviceCell(s))));
    if(c.waited!==undefined) verify(nat(c.waited) && c.waited<=c.patience-c.left);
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
      if(line.regular!==undefined) verify(positive(line.regular) && bounded(line.regular,line.price,market.priceLimit));
      verify(!s.fixtures.some(f=>f.cell===null && f.sections.some(p=>p.id===line.section)));
      const match=lots.get(line.lot);
      verify(match && match.key===line.section && sectionIDs.has(line.section) && match.product===line.product &&
        positive(line.price) && line.price<=market.priceLimit && --match.reserved>=0);
    }
    if(s.gear.autoTill && paying && c.method==='cash' && c.scanned===c.basket.length)
      verify(total(c)+changeGiven(c)===c.tender);
    verify(total(c)<=c.budget && (c.method==='card' || !paying ? !c.tender : c.tender>=total(c)));
  }
  for (const item of lots.values()) verify(item.reserved===0);
}
export function decode(text) {
  let s = JSON.parse(text);
  if (!positive(s?.version) || s.version>VERSION) throw new Error('Версия сохранения не поддерживается');
  const legacy=s.version<8;
  while (s.version<VERSION) s=migrations[s.version](s);
  validate(s);
  if(legacy) reviewLegacy(s);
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
  verify(list(plots) && plots.length===husbandry.plots+s.levels.ranchLand*ranchUpgrades.ranchLand.amount && nat(manure));
  verify(list(s.ranch.buildings));
  for(const b of s.ranch.buildings) {
    unique(b.id);
    verify(known(buildings,b.type) && bool(b.feedEnabled) && nat(b.level) && b.level<(buildings[b.type].sizes?.length??1));
  }
  for(const type of Object.keys(buildings))
    verify(s.ranch.buildings.filter(b=>b.type===type).length===s.levels[type]);
  const installed=plots.filter(h=>h!==null);
  verify(new Set(installed).size===installed.length && installed.every(h=>houseById(s,h)));
  verify(list(animals,places(s,'coop')+places(s,'barn')+places(s,'pigsty')) && list(batches,places(s,'composter')));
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
    verify(houseById(s,a.house)?.type===t.requires);
    slot(a.house,a.slot);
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
    if(a.type==='pig') verify(nat(a.growth) && a.growth<=pigGrowth.days*100 &&
      nat(a.weight) && a.weight>=pigGrowth.initial && a.weight<=pigGrowth.referenceWeight && !a.lots.length);
    if(hen) verify(readyCount(a)<=husbandry.nest);
  }
  for(const h of ['coop','barn','pigsty']) verify(vacancies(s,h)>=0);
  for(const b of batches) {
    unique(b.id);
    verify(houseById(s,b.house)?.type==='composter');
    slot(b.house,b.slot);
    verify(b.recipe==='compost' && positive(b.day) && b.day<=s.day);
  }
}

function checkPack(id,l) {
  const spec=products[id],p=l.pack;
  if(!spec.base) return verify(p===undefined);
  verify(l.quantity===1 && p.base===spec.base && p.units===spec.units && p.format===spec.format &&
    validCost(p.content) && validCost(p.material) && p.operation===recipes.pack.expense*100 &&
    l.cost===p.content+p.material+p.operation);
}
function checkFactory(s,unique) {
  const f=s.factory;
  verify(f.mode===undefined || ['auto','button'].includes(f.mode));
  if(f.excluded!==undefined) {
    verify(map(f.excluded));
    for(const [id,value] of Object.entries(f.excluded)) verify(known(recipes,id) && !['meat','compost'].includes(id) && value===true);
  }
  if(f.reserves!==undefined) {
    verify(map(f.reserves));
    for(const [item,q] of Object.entries(f.reserves)) verify(known(products,item) && positive(q) && q<=999999);
  }
  verify(bounded(f.camera.zoom,1,2.6) && bounded(f.camera.x,0,1e7) && bounded(f.camera.y,0,1e7));
  verify(list(f.plots) && f.plots.length===factoryLand.plots+factoryLand.extra*s.levels.factoryLand &&
    list(f.machines,limits.machines) && list(f.batches));
  for(const [id,spec] of Object.entries(factoryUpgrades))
    if(s.levels[id] && spec.requires) verify(s.levels[spec.requires]);
  for(const m of f.machines) {
    unique(m.id);
    verify(known(machines,m.type) && nat(m.level) && !!machineLevel(m));
    if(m.rules!==undefined) {
      verify(map(m.rules));
      for(const [key,r] of Object.entries(m.rules)) verify(String(Number(key))===key && validRule(s,m,Number(key),r));
    }
  }
  for(const id of Object.keys(machines)) verify(f.machines.filter(m=>m.type===id).length===s.levels[id]);
  const ids=f.plots.filter(id=>id!==null);
  verify(new Set(ids).size===ids.length && ids.every(id=>machine(s,id)));
  const slots=new Set();
  for(const b of f.batches) {
    unique(b.id);
    verify(b.autoTo===undefined || b.autoTo==="store" || (b.autoTo==="cold" && s.gear.coldRoom));
    const m=machine(s,b.house),key=b.house+':'+b.slot;
    const r=recipes[b.recipe], aging=b.agingStart!==undefined;
    const origin=aging?machine(s,b.origin):null;
    verify(m && ids.includes(b.house) && known(recipes,b.recipe) &&
      (aging?r.aging && m.type==='cheeseRoom' && origin?.type===r.machine && positive(b.agingStart) && b.agingStart>b.day && b.agingStart<=s.day:
        r.machine===m.type && b.origin===undefined) &&
      positive(b.day) && b.day<=s.day && nat(b.slot) && b.slot<lineCount(m) && !slots.has(key) &&
      validCost(b.cost) && validCost(b.expense) && b.cost>=b.expense && list(b.outputs) && b.outputs.length);
    slots.add(key);
    const spec=recipes[b.recipe];
    const format=b.recipe==='pack'?b.outputs[0].item:undefined;
    verify(list(b.inputs) && b.inputs.every(l=>known(s.market.goods,l.product) &&
      eligible(spec,l.product,format) && positive(l.quantity) && validCost(l.cost)));
    const inputCost=b.inputs.reduce((n,l)=>n+l.cost,0);
    const inputCount=objects(b.inputs);
    let factor=1;
    if(b.recipe==='meat') {
      unique(b.animal);
      verify(inputCount===0 && validCost(b.basis) && b.basis+b.expense===b.cost);
      verify(b.animal<b.id && bounded(b.factor,.1,1.1));
      factor=b.factor;
    }

    if(b.recipe==='mix') {
      factor=b.outputs[0].quantity;
      verify(positive(factor) && factor<=machineLevel(m).load && inputCount===factor*spec.inputs.plants);
    } else if(!['meat','pack'].includes(b.recipe)) {
      factor=inputCount/Object.values(spec.inputs).reduce((n,q)=>n+q,0);
      verify(positive(factor) && factor<=machineLevel(origin??m).load);
      for(const [item,q] of Object.entries(spec.inputs)) verify(objects(b.inputs.filter(l=>l.product===item))===q*factor);
    }
    const supplies=Object.entries(spec.materials??{});
    verify(list(b.materials??[]) && (b.materials?.length??0)===supplies.length);
    let materialsCost=0;
    for(const [i,[item,n]] of supplies.entries()) {
      const row=b.materials[i];
      verify(row.item===item && row.quantity===n*factor && validCost(row.cost));
      materialsCost+=row.cost;
    }
    if(!['meat','pack'].includes(b.recipe)) verify(inputCost+materialsCost+b.expense===b.cost);
    verify(b.expense===spec.expense*100*(b.recipe==='meat'?1:factor));
    if(b.recipe==='pack') {
      const l=b.outputs[0];
      verify(b.outputs.length===1 && known(s.market.goods,l.item) && products[l.item].base &&
        l.cost===b.cost && positive(l.day) && l.day<=b.day && nat(l.age*4) &&
        bounded(l.age,(b.day-l.day)*slowestAge,b.day-l.day) && outputAge(s,b,l)<products[l.item].life);
      checkPack(l.item,l);
      verify(l.pack.units===inputCount && l.pack.content===inputCost);
    } else {
      const expected=distribute(spec,b.cost,factor).filter(l=>daysLeft(s,b) ||
        !products[l.item] || outputAge(s,b,l)<products[l.item].life);
      verify(b.outputs.length===expected.length && expected.every((l,i)=>{
        const o=b.outputs[i];
        return o.item===l.item && o.cost===l.cost && o.quantity===l.quantity &&
          o.pack===undefined && o.day===undefined && o.age===undefined;
      }));
    }
  }
}

function checkContracts(s,unique,inventory) {
  verify(list(s.contracts));
  for(const o of s.contracts) {
    unique(o.id);
    verify(wholesale.clients.includes(o.client) && positive(o.day) && o.day<=s.day &&
      o.acceptBy===o.day+wholesale.acceptDays-1 && o.due===o.day+wholesale.leadDays &&
      list(o.lines,2) && o.lines.length && new Set(o.lines.map(l=>l.product)).size===o.lines.length &&
      list(o.lots) && (o.status==='active' && s.day<=o.due ||
        o.status==='offer' && !o.lots.length && s.day<=o.acceptBy ||
        o.status==='expired' && s.day>o.due ||
        o.status==='cancelled' && o.canCancel && o.lots.length ||
        o.status==='completed' && !o.lots.length));
    verify(o.canCancel===undefined || bool(o.canCancel));
    for(const l of o.lines) verify(known(s.market.goods,l.product) && positive(l.quantity) &&
      positive(l.minLife) && l.minLife<=products[l.product].life && positive(l.reference) &&
      positive(l.payment) && bounded(l.payment,Math.floor(l.reference*wholesale.minRate),
        Math.floor(l.reference*wholesale.maxRate)) && missing(o,l)>=0);
    verify(o.lots.every(l=>l.reserved===0 && o.lines.some(line=>line.product===l.product)));
    inventory('dispatch',o.lots,null,Number.MAX_SAFE_INTEGER);
  }
}

function checkRetail(s,unique) {
  const r=s.retail;
  verify(map(r) && (r.afterHarvest===undefined || bool(r.afterHarvest)) && map(r.plans) && map(r.minimum) && map(r.cursors) &&
    [r.enabled,r.afterClose,r.labels,r.bag].every(bool) && (!r.enabled || s.gear.autoStock) &&
    intervals.includes(r.interval) && orders.includes(r.order) && nat(r.countdown) &&
    r.countdown<=r.interval && nat(r.last));
  const parts=new Map(s.fixtures.flatMap(f=>f.sections.map(p=>[String(p.id),{p,f}])));
  for(const [id,a] of Object.entries(r.plans)) {
    const row=parts.get(id);
    verify(row && map(a) && validPlan(s,row.f,row.p,a));
  }
  for(const [id,n] of Object.entries(r.minimum)) verify(known(s.market.goods,id) && nat(n));
  const cursor=k=>/^[012]-/.test(k) && known(s.market.goods,k.slice(2));
  for(const [key,v] of Object.entries(r.cursors))
    verify(/^[012]$/.test(key)?typeof v==='string' && cursor(v):cursor(key) && positive(v));
  verify(list(s.terminals) && s.terminals.length===s.gear.kiosk && list(s.customers));
  const assigned=new Set();
  let served=0,revenue=0;
  for(const t of s.terminals) {
    unique(t.id);
    verify(validCost(t.paid) && bool(t.enabled) && nat(t.elapsed) && validCost(t.served) &&
      validCost(t.revenue) && list(t.line,laneCapacity) && (t.enabled || t.line.length<=Number(!!t.elapsed)));
    for(const id of t.line) {
      const c=s.customers.find(x=>x.id===id);
      verify(c && !assigned.has(id) && !c.scanned && ['queue','walk'].includes(c.stage));
      assigned.add(id);
    }
    const head=s.customers.find(c=>c.id===t.line[0]);
    if(t.elapsed) verify(head && head.stage==='queue' && head.cell===threshold(s) && t.elapsed<duration(head));
    served+=t.served;
    revenue+=t.revenue;
  }
  verify(served===s.stats.selfServed && revenue===s.stats.selfRevenue && served<=s.stats.served &&
    revenue<=s.stats.revenue && s.stats.fixtureResale<=s.stats.resale);
}
