import { start, market, time, visitors } from '../data/balance.js';
import { equipment } from '../data/equipment.js';
import { upgrades } from '../data/upgrades.js';
import { crops } from '../data/crops.js';
import { products } from '../data/products.js';
import { catalogue } from '../data/suppliers.js';
import { defaults, VERSION } from './engine.js';
import { validLayout, entrance } from './shop.js';
import { used, expires, capacity } from './storage.js';
import { ledger } from './economy.js';
import { total } from './customers.js';
import { changeGiven } from './checkout.js';
import { stains } from './cleaning.js';
import { positive } from './utils.js';

export const SAVE_KEY = 'raptor.gandm.save';
const migrations = {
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
const validCost = n => nat(n) && n<=1e13;
const bounded = (n,min,max) => Number.isFinite(n) && n>=min && n<=max;
function checkLedger(stat, day) {
  verify(stat.day===day);
  for (const key of Object.keys(ledger(day))) {
    if (['sold','demand'].includes(key)) {
      verify(map(stat[key]) && Object.entries(stat[key]).every(([k,n])=>known(products,k) && nat(n)));
    } else verify(validCost(key==='changeError' ? Math.abs(stat[key]) : stat[key]));
  }
}
function checkQuote(q) {
  verify(positive(q.price) && bounded(q.trend,-1,1) && list(q.history,market.history) &&
    q.history.every(positive) && q.history.at(-1)===q.price);
}
function validate(s) {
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
  verify(typeof s.market.label==='string');
  verify(map(s.market.goods) && Object.keys(s.market.goods).every(id=>known(products,id)));
  for (const id of Object.keys(products)) {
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
    list(s.shelves) && s.shelves.length===s.gear.shelf && s.shelves.length>0 && validLayout(s));
  function inventory(key,items,fixture) {
    verify(list(items) && used(items)<=capacity(s,key));
    for (const l of items) {
      unique(l.id);
      verify(known(products,l.product) && positive(l.quantity) && nat(l.reserved) && l.reserved<=l.quantity &&
        positive(l.day) && l.day<=s.day && expires(l)>s.day && validCost(l.cost));
      if (fixture) verify(fixture.cell!==null && fixture.product===l.product);
      lots.set(l.id,{key,product:l.product,reserved:l.reserved});
    }
  }
  inventory('bag',s.bag);
  inventory('store',s.store);
  for (const p of s.shelves) {
    unique(p.id);
    verify(p.product===null || known(products,p.product));
    inventory(p.id,p.lots,p);
  }
  const occupied = new Set([s.register,entrance(s),...s.shelves.map(p=>p.cell)]);
  verify(list(s.dirt,visitors.dirtLimit));
  for (const d of s.dirt) {
    verify(nat(d.cell) && d.cell<s.rows*start.columns && !occupied.has(d.cell) &&
      known(stains,d.type) && positive(d.left) && d.left<=visitors.scrubSteps);
    occupied.add(d.cell);
  }
  verify(list(s.customers) && (s.phase!=='prep' || !s.customers.length));
  for (const c of s.customers) {
    unique(c.id);
    verify(['entry','search','walk','queue'].includes(c.stage) && positive(c.budget) &&
      positive(c.capacity) && c.capacity<=visitors.capacity[1] && positive(c.left) && positive(c.patience) &&
      c.left<=c.patience && nat(c.browse) && bounded(c.sensitivity,0,5) && bounded(c.satisfaction,-5,1) &&
      list(c.wants) && c.wants.every(id=>known(products,id)) && ['cash','card'].includes(c.method));
    verify(list(c.basket,c.capacity) && (c.basket.length>0)===['walk','queue'].includes(c.stage) &&
      nat(c.scanned) && c.scanned<=c.basket.length && nat(c.tender) && list(c.change) &&
      c.change.every(n=>visitors.denominations.includes(n)) && changeGiven(c)<=c.tender);
    for (const line of c.basket) {
      const match = lots.get(line.lot);
      verify(match && match.key===line.shelf && positive(line.shelf) && match.product===line.product &&
        positive(line.price) && line.price<=market.priceLimit && --match.reserved>=0);
    }
    verify(total(c)<=c.budget && (c.method==='card' ? !c.tender : c.tender>=total(c)));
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
