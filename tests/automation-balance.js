// Matched farms, real deliveries and checkouts. Setup capital is separate
// from the operating window. No inputs or sales are injected into that window.
import assert from 'node:assert/strict';
import { visitors, toolPaths } from '../data/balance.js';
import { createGame } from '../systems/engine.js';
import { nextDay, open, tick } from '../systems/time.js';
import { build, expandHouse, care, readyCount, feedReport } from '../systems/ranch.js';
import { upgrade } from '../systems/progression.js';
import { order } from '../systems/suppliers.js';
import { place, fits, sections } from '../systems/shop.js';
import { stock } from '../systems/inventory.js';
import { free, roomFor } from '../systems/storage.js';
import { sources, contract } from '../systems/contracts.js';
import { queueHead } from '../systems/customers.js';
import { scan, change, due, pay } from '../systems/checkout.js';
import { scrub, stains } from '../systems/cleaning.js';
import { cashFlow, profit } from '../systems/economy.js';
import { sum } from '../systems/utils.js';
import { validate } from '../systems/save.js';

const days=28;
function display(s) {
  for(const from of ['store','bag']) for(const product of new Set(s[from].map(l=>l.product))) {
    for(const f of s.fixtures) for(const p of f.sections) {
      if(!s[from].some(l=>l.product===product)) break;
      if(f.cell!==null && fits(f,p,product) && (!p.product || p.product===product) && roomFor(s,p.id,product))
        stock(s,{from,to:p.id,product,quantity:'all'});
    }
    if(from==='bag' && free(s,'store') && s.bag.some(l=>l.product===product))
      stock(s,{from,to:'store',product,quantity:'all'});
  }
}
function sell(s) {
  for(const o of [...s.contracts]) {
    if(o.status!=='offer' || !s.contracts.includes(o) ||
      !o.lines.every(l=>sum(sources(s,l),x=>x.quantity)>=l.quantity)) continue;
    for(const action of ['accept','prepare','ship']) contract(s,{id:o.id,action,confirm:true,includeDisplays:true});
  }
  display(s);
  open(s);
  while(s.phase==='open' || s.customers.length) {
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
  }
  for(const d of [...s.dirt]) {
    const tool=stains[d.type].tool;
    scrub(s,{tool,id:d.id,points:Array.from({length:6},(_,i)=>[d.x+(i%2?1:-1),d.y])});
  }
}
function simulate(seed,automated,hen,cow) {
  const s=createGame(seed);
  while(s.day<16) nextDay(s);
  s.cash=200000;
  s.turnover=40000;
  for(const id of ['ranch','room','room','widen','widen','beds','beds','beds','bag','bag','bag','bag'])
    upgrade(s,{id});
  for(const [plot,type] of ['coop','coop','barn','barn'].entries()) {
    upgrade(s,{id:type});
    const id=s.ranch.buildings.at(-1).id;
    build(s,{house:id,plot});
    for(let i=0;i<3;i++) expandHouse(s,{id});
  }
  order(s,{item:'bulkCooler',quantity:2});
  order(s,{item:'bulkRack',quantity:1});
  order(s,{item:'rack',quantity:4});
  let equipment=0;
  for(let i=0;i<2;i++) {
    if(i===1) for(const [item,quantity] of Object.entries({hen,cow,grain:hen,hay:cow*2})) order(s,{item,quantity});
    const before=s.cash;
    if(automated) for(const path of ['clean','drink','ration','shop']) order(s,{item:toolPaths[path][i],quantity:1});
    equipment+=before-s.cash;
    nextDay(s);
  }
  for(const [i,f] of s.fixtures.slice(1).entries()) place(s,{id:f.id,cell:[0,2,3][i]});
  const first=s.history.length,cash=s.cash;
  let actions=0,collection=0,output=0;
  for(let d=0;d<days;d++) {
    for(const [id,q] of Object.entries(s.market.goods)) s.prices[id]=q.price;
    for(const a of s.ranch.animals) {
      if(readyCount(a)>free(s,'bag')) display(s);
      if(readyCount(a) && readyCount(a)<=free(s,'bag')) {
        output+=readyCount(a);
        for(let i=0;i<(a.type==='hen'?1:3);i++) {
          care(s,{id:a.id,tool:a.type==='hen'?'gather':'milk'});
          collection++;
        }
      }
      if(!automated) for(const tool of ['clean','ration','drink']) {
        care(s,{id:a.id,tool});
        actions++;
      }
    }
    sell(s);
    if(d<days-1) for(const {item,daily} of feedReport(s)) if(daily) order(s,{item,quantity:daily});
    nextDay(s);
    validate(s);
    assert.ok(s.ranch.animals.every(a=>a.mood===100));
  }
  const ledgers=[...s.history.slice(first),s.stats];
  assert.equal(sum(ledgers,cashFlow)/100,s.cash-cash);
  const feed=sum(ledgers,l=>l.consumedFeed);
  const remaining=[...s.bag,...s.store,...sections(s).flatMap(p=>p.lots),...s.ranch.animals.flatMap(a=>a.lots)];
  assert.equal(sum(ledgers,l=>l.cogs+l.waste)+sum(remaining,l=>l.cost),feed);
  return {equipment,actions,collection,output,feed:feed/100,retail:sum(ledgers,l=>l.revenue-l.wholesale)/100,
    wholesale:sum(ledgers,l=>l.wholesale)/100,orders:sum(ledgers,l=>l.shipped),operating:sum(ledgers,profit)/100};
}
for(const [hen,cow] of [[12,10],[32,16]]) {
  const rows=[];
  for(const automated of [false,true]) {
    const trials=[31,117,395].map(seed=>simulate(seed,automated,hen,cow));
    rows.push(Object.fromEntries(Object.keys(trials[0]).map(k=>[k,Math.round(sum(trials,t=>t[k])/trials.length)])));
  }
  assert.equal(rows[1].actions,0);
  assert.equal(rows[0].actions,days*3*(hen+cow));
  assert.equal(rows[0].output,rows[1].output);
  console.log({hen,cow,days});
  console.table(rows);
}
