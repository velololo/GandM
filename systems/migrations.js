import { retailState } from './retail.js';
import { defaultPlan } from './shop.js';
import { serviceStats } from './economy.js';
import { emptyFactory } from './factory.js';
import { factoryUpgrades, materials } from '../data/factory.js';
import { calendar } from './calendar.js';
import { retailStats, directions } from './economy.js';
import { catalogue } from '../data/suppliers.js';
import { start, time } from '../data/balance.js';
import { emptyRanch } from './ranch.js';
import { buildings, feeds, species, ranchUpgrades } from '../data/ranch.js';
import { upgrades } from '../data/upgrades.js';
import { trees } from '../data/trees.js';
import { initialQuote, registerGoods } from './market.js';
import { management } from './management.js';
import { fixtures, bulkTools } from '../data/equipment.js';
import { check, nextID, positive } from './utils.js';
import { fixture, point, entrance, queueCells } from './shop.js';
import { used } from './storage.js';
import { makeStain } from './cleaning.js';

// A version 2 shelf occupies exactly one cell. The compact 3 × 8 rack
// uses that same footprint and has interaction points on all four sides.
function convertRack(s,old) {
  const f=fixture(s,'shelf',old.cell);
  f.id=old.id;
  const lines=s.customers.flatMap(c=>c.basket).filter(l=>l.shelf===old.id);
  // Unstocked sections accept the next compatible product directly.
  f.sections[0].product=old.product;
  for(const l of old.lots) {
    check(positive(l.quantity) && l.product===old.product && Number.isSafeInteger(l.cost) && l.cost>=0);
    const reserved=lines.filter(line=>line.lot===l.id);
    check(reserved.length===l.reserved,'Нарушена связь корзины с полкой');
    let left=l.quantity, cost=l.cost;
    for(const part of f.sections) {
      const n=Math.min(left,part.capacity-used(part.lots));
      if(!n) continue;
      const id=left===l.quantity?l.id:nextID(s);
      const share=Math.floor(cost*n/left);
      const claims=reserved.splice(0,n);
      part.product=l.product;
      part.lots.push({...l,id,quantity:n,cost:share,age:s.day-l.day,reserved:claims.length});
      for(const line of claims) {
        delete line.shelf;
        Object.assign(line,{section:part.id,lot:id});
      }
      cost-=share;
      left-=n;
    }
    check(!left && !cost && !reserved.length,'Переполнение старой полки');
  }
  return f;
}

export function migrateV2(s) {
  s.columns=start.columns;
  for(const lot of [...s.store,...s.bag]) lot.age=s.day-lot.day;
  s.fixtures=s.shelves.map(p=>convertRack(s,p));
  delete s.shelves;
  for(const [id,f] of Object.entries(fixtures)) {
    s.gear[id]??=0;
    s.market.supplies[id]??={price:f.cost,history:[f.cost],trend:0};
  }
  s.cart={revision:0,items:{}};
  s.dirt=s.dirt.map(d=>makeStain(s,d.type,...point(s,d.cell),d.left/5));
  const places=queueCells(s);
  let index=0;
  for(const c of s.customers) {
    const waiting=c.stage==='queue';
    c.cell=waiting?places[Math.min(index++,places.length-1)]:entrance(s);
    c.ticket=waiting?nextID(s):0;
    c.target=null;
    c.request=null;
    c.cursor=c.basket.length?c.wants.length:0;
    c.tracked=false;
    for(const line of c.basket) line.unit=nextID(s);
  }
  for(const c of s.customers) if(c.stage==='walk') c.ticket=nextID(s);
  for(const e of [...s.history,s.stats]) {
    e.visitors=e.served+e.lost+(e===s.stats?s.customers.length:0);
    e.missed={};
    // Previous counters were requests, not units. Preserve them independently.
    e.legacyDemand=e.demand;
    e.demand={};
  }
  s.version=3;
  return s;
}
// No market update or RNG draws during migration. Existing quotes, reservations
// and per-unit identifiers stay attached to the original purchase.
export function migrateV3(s) {
  s.orchard=[];
  for(const [id,spec] of Object.entries(upgrades)) if(spec.investment==='orchard') s.levels[id]=0;
  for(const t of Object.values(trees)) s.market.supplies[t.stock]=initialQuote(t.cost);
  for(const e of [...s.history,s.stats]) {
    e.orchardInvestments=0;
    e.fruitRevenue=0;
  }
  s.version=4;
  return s;
}
// The new fixture needs a count and a quotation, without a new day or RNG draw.
export function migrateV4(s) {
  s.gear.large_bin??=0;
  s.market.supplies.large_bin??=initialQuote(fixtures.large_bin.cost);
  s.version=5;
  return s;
}

export function migrateV5(s) {
  s.ranch=emptyRanch();
  for(const id of Object.keys(ranchUpgrades)) s.levels[id]=0;
  for(const [id,item] of Object.entries({...feeds,...species})) s.market.supplies[id]=initialQuote(item.cost);
  for(const entry of [...s.history,s.stats]) Object.assign(entry,{ranchInvestments:0,resale:0,consumedFeed:0});
  s.version=6;
  return s;
}

// Retain every original animal, slot, active recipe and supplier reservation.
// Allocate IDs only after the last ID used by the old save.
export function migrateV6(s) {
  const r=s.ranch;
  r.buildings=[];
  for(const type of Object.keys(buildings)) {
    if(!s.levels[type]) continue;
    const plot=r.plots.indexOf(type);
    const id=nextID(s);
    r.buildings.push({id,type,level:0});
    if(plot>=0) r.plots[plot]=id;
    for(const a of r.animals) if(species[a.type].requires===type) a.house=id;
    if(type==='composter') for(const b of r.batches) Object.assign(b,{id:nextID(s),house:id});
  }
  s.levels.ranchLand=0;
  s.columns=start.columns;
  s.levels.widen=0;
  s.factory=emptyFactory();
  s.contracts=[];
  for(const key of ['wheat','pigsty',...Object.keys(factoryUpgrades)]) s.levels[key]=0;
  for(const id of ['bulkRack','bulkCooler']) s.gear[id]=0;
  for(const key of ['wheat','pig','pigFeed','bulkRack','bulkCooler',...Object.keys(materials)])
    s.market.supplies[key]=initialQuote(catalogue[key].cost);
  for(const e of [...s.history,s.stats]) Object.assign(e,directions());
  s.version=7;
  return s;
}

export function migrateV7(s) {
  s.robot=null;
  delete s.register;
  const cells=queueCells(s);
  s.customers.filter(c=>c.ticket).sort((a,b)=>a.ticket-b.ticket).forEach((c,i)=>{
    if(c.stage==='queue') c.cell=cells[Math.min(i,cells.length-1)];
  });
  for(const b of s.ranch.buildings) {
    b.feedEnabled=true;
    if(['coop','barn'].includes(b.type) && s.levels[b.type+'Plus']) b.level=1;
  }
  for(const id of ['coopPlus','barnPlus']) {
    delete s.levels[id];
    // Cart rows are unpaid. Extensions now require choosing a specific house.
    if(s.cart.items['up-'+id]) {
      delete s.cart.items['up-'+id];
      s.cart.revision++;
    }
  }
  for(const [id,item] of Object.entries(catalogue)) if(item.path && item.fixed) {
    s.gear[id]=0;
    s.market.supplies[id]=initialQuote(item.cost);
  }
  s.version=8;
  return s;
}

// No changes to paid area, warehouse capacity, the current market or batches.
export function migrateV8(s) {
  s.cold=[];
  s.zones={};
  for(const id of ['bedField','bedEstate','treeField','treeEstate']) s.levels[id]=0;
  for(const id of ['pallet','coldRoom']) {
    s.gear[id]=0;
    s.market.supplies[id]=initialQuote(catalogue[id].cost);
  }
  for(const m of s.factory.machines) m.level=0;
  s.version=9;
  return s;
}

export function migrateV9(s) {
  s.calendar=calendar();
  s.shiftSeconds=time.shiftSeconds;
  for(const id of ['sugarBeet','cannery','sugarPlant','tree-raspberry','tree-currant','tree-blueberry','tree-apricot'])
    s.levels[id]??=0;
  s.gear.autoTill=0;
  for(const [id,item] of Object.entries(catalogue)) s.market.supplies[id]??=initialQuote(item.cost);
  for(const e of [...s.history,s.stats]) Object.assign(e,retailStats());
  for(const f of s.fixtures) for(const p of f.sections) delete p.promo;
  registerGoods(s);
  s.version=10;
  return s;
}

export function migrateV10(s) {
  s.management=management();
  for(const [id,t] of Object.entries(bulkTools)) {
    s.gear[id]=0;
    s.market.supplies[id]=initialQuote(t.cost);
  }
  s.version=11;
  return s;
}

// Prices of individual legacy purchases were not recorded. Leave the old
// fixture records intact and use the catalogue fallback only at disposal.
export function migrateV11(s) {
  s.retail=retailState();
  s.terminals=[];
  for(const id of ['bulkStock','autoStock','kiosk','deepBin','industrialFridge','marketIsland','coldIsland']) {
    s.gear[id]=0;
    s.market.supplies[id]??=initialQuote(catalogue[id].cost);
  }
  for(const f of s.fixtures) for(const p of f.sections) {
    if(p.product) s.retail.plans[p.id]=defaultPlan(p.product);
  }
  for(const e of [...s.history,s.stats]) Object.assign(e,serviceStats());
  s.version=12;
  return s;
}

// Food Industry adds only registry entries; old batches, tills and stock remain intact.
export function migrateV12(s) {
  for(const id of ['sunflower','dairyWorks','cheeseRoom','oilPress','ciderWorks','pastaWorks','mealsWorks']) s.levels[id]??=0;
  for(const [id,item] of Object.entries(catalogue)) s.market.supplies[id]??=initialQuote(item.cost);
  registerGoods(s);
  s.version=13;
  return s;
}

// Add new sauce quotations without rerolling existing prices or changing stock.
export function migrateV13(s) {
  registerGoods(s);
  s.version=14;
  return s;
}

export function migrateV14(s) {
  s.levels.bakery??=0;
  s.version=15;
  return s;
}

export function migrateV15(s) {
  s.levels['tree-orange']??=0;
  s.market.supplies['sapling-orange']??=initialQuote(catalogue['sapling-orange'].cost);
  registerGoods(s);
  s.version=16;
  return s;
}
