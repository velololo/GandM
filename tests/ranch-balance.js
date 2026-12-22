// Fixed development capital. Real quotes, orders, stock, customer decisions,
// checkout, ageing and stalls. Cash is reconciled after every simulated day.
import assert from 'node:assert/strict';
import { visitors } from '../data/balance.js';
import { species } from '../data/ranch.js';
import { createGame } from '../systems/engine.js';
import { nextDay, open, tick } from '../systems/time.js';
import { queueHead } from '../systems/customers.js';
import { scan, change, due, pay } from '../systems/checkout.js';
import { free } from '../systems/storage.js';
import { place, fits } from '../systems/shop.js';
import { stock, supplyCount } from '../systems/inventory.js';
import { order } from '../systems/suppliers.js';
import { upgrade } from '../systems/progression.js';
import { expandHouse, care, build, readyCount, processBatch } from '../systems/ranch.js';
import { scrub, stains } from '../systems/cleaning.js';
import { cashFlow, profit } from '../systems/economy.js';
import { sum } from '../systems/utils.js';
import { validate } from '../systems/save.js';

const days=42,capital=20000;
function shelves(s) {
  for(const from of ['store','bag']) {
    for(const {product} of [...s[from]]) {
      if(!s[from].some(l=>l.product===product)) continue;
      const parts=s.fixtures.filter(f=>f.cell!==null).flatMap(f=>f.sections.filter(p=>fits(f,p,product)&&free(s,p.id)));
      const part=parts.find(p=>p.product===product)??parts.find(p=>!p.product);
      if(part) stock(s,{from,to:part.id,product,quantity:'all'});
    }
  }
  for(const {product} of [...s.bag]) if(free(s,'store') && s.bag.some(l=>l.product===product))
    stock(s,{from:'bag',to:'store',product,quantity:'all'});
}
function trade(s) {
  open(s);
  while(s.phase==='open'||s.customers.length) {
    tick(s);
    const c=queueHead(s);
    if(!c) continue;
    const id=c.id;
    for(const {unit} of [...c.basket]) scan(s,{id,unit});
    if(c.method==='cash') {
      let left=due(c);
      for(const note of visitors.denominations) while(left>=note) {
        change(s,{id,note});
        left-=note;
      }
    }
    pay(s,{id});
    shelves(s);
  }
  for(const d of [...s.dirt]) {
    const tool=stains[d.type].tool;
    if(tool==='hand') scrub(s,{tool,id:d.id});
    else scrub(s,{tool,points:Array.from({length:6},(_,i)=>[d.x+(i%2?1:-1),d.y])});
  }
}
function simulate(seed,hen,cow,goat,skip) {
  const s=createGame(seed);
  while(s.day<(cow?7:4)) nextDay(s);
  s.cash=capital;
  s.turnover=cow?1800:500;
  const start=s.history.length;
  upgrade(s,{id:'ranch'});
  for(const [plot,house] of (cow?['coop','composter','barn']:['coop','composter']).entries()) {
    upgrade(s,{id:house});
    build(s,{house,plot});
  }
  if(hen>4) expandHouse(s,{id:s.ranch.buildings.find(b=>b.type==='coop').id});
  if(cow+goat>2) expandHouse(s,{id:s.ranch.buildings.find(b=>b.type==='barn').id});
  for(const [item,quantity] of Object.entries({hen,cow,goat,cooler:cow?1:0}))
    if(quantity) order(s,{item,quantity});
  let output=0;
  for(let d=0;d<days;d++) {
    if(d===1 && cow) place(s,{id:s.fixtures.at(-1).id,cell:2});
    for(const [id,q] of Object.entries(s.market.goods)) s.prices[id]=q.price;
    shelves(s);
    for(const a of s.ranch.animals) {
      const id=a.id;
      if(readyCount(a) && free(s,'bag')>=readyCount(a)) {
        output+=readyCount(a);
        for(let i=0;i<(a.type==='hen'?1:3);i++) care(s,{id,tool:a.type==='hen'?'gather':'milk'});
      }
      for(const tool of ['clean','ration']) care(s,{id,tool});
      if(!skip || d%3) care(s,{id,tool:'drink'});
    }
    for(const batch of [...s.ranch.batches]) if(batch.day+2<=s.day) processBatch(s,{slot:batch.slot});
    for(let slot=0;slot<3 && s.ranch.manure>=3;slot++)
      if(!s.ranch.batches.some(b=>b.slot===slot)) processBatch(s,{slot});
    shelves(s);
    if(d>=2) trade(s);
    if(d<days-1) for(const [item,quantity] of Object.entries({grain:hen,hay:cow*species.cow.ration+goat}))
      if(quantity) order(s,{item,quantity});
    nextDay(s);
    validate(s);
    assert.equal(s.cash-capital,sum(s.history.slice(start),cashFlow)/100);
  }
  // Storage expires on the last morning, in the newly opened ledger.
  const entries=[...s.history.slice(start),s.stats];
  assert.equal(sum(entries,e=>e.consumedFeed),sum(entries,e=>e.purchases));
  const pendingCost=sum([...s.store,...s.bag,...s.fixtures.flatMap(f=>f.sections).flatMap(p=>p.lots),
    ...s.ranch.animals.flatMap(a=>a.lots)],l=>l.cost);
  assert.equal(sum(entries,e=>e.cogs+e.waste)+pendingCost,sum(entries,e=>e.purchases));
  return {capital:sum(entries,e=>e.investments)/100,feed:sum(entries,e=>e.consumedFeed)/100,output,
    sold:sum(entries,e=>sum(Object.values(e.sold),n=>n)),discarded:sum(entries,e=>e.discarded),
    sales:sum(entries,e=>e.revenue)/100,profit:sum(entries,profit)/100,cash:s.cash-capital,
    compost:supplyCount(s,'fertilizer')-3};
}
for(const plan of [[2,0,0,false],[4,1,1,false],[4,1,1,true],[8,2,2,false]]) {
  const runs=Array.from({length:5},(_,i)=>simulate(i+1,...plan));
  console.log(plan,Object.fromEntries(Object.keys(runs[0]).map(k=>[k,Math.round(sum(runs,r=>r[k])/runs.length)])));
}
