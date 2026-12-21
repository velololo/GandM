import assert from 'node:assert/strict';
import { visitors } from '../data/balance.js';
import { crops } from '../data/crops.js';
import { createGame } from '../systems/engine.js';
import { open, tick, nextDay } from '../systems/time.js';
import { upgrade, install } from '../systems/progression.js';
import { sections, place } from '../systems/shop.js';
import { put } from '../systems/inventory.js';
import { used } from '../systems/storage.js';
import { queueHead } from '../systems/customers.js';
import { scan, change, due, pay } from '../systems/checkout.js';
import { validate } from '../systems/save.js';
import { gross } from '../systems/economy.js';
import { sum } from '../systems/utils.js';

const stages=[
  {day:3, levels:[], goods:3, extra:[]},
  {day:8, levels:['beds','beds','room','potato','tomato'], goods:5, extra:[0,4]},
  {day:20, levels:['beds','beds','beds','beds','room','room','room','potato','tomato','berry','pumpkin'], goods:7, extra:[0,4,20,24]},
];
function setup(seed,{day,levels,goods,extra}) {
  const s=createGame(seed);
  // Controlled fixtures: pay for upgrades before the measured shift.
  s.cash=100000;
  s.turnover=day===3?0:day===8?2400:20000;
  while(s.day<day-1) nextDay(s);
  for(const id of levels) upgrade(s,{id});
  for(const cell of extra) {
    install(s,'shelf',1);
    place(s,{id:s.fixtures.at(-1).id,cell});
  }
  nextDay(s);
  for(const [i,p] of sections(s).entries()) {
    const crop=Object.values(crops)[i%goods];
    put(s,p.id,crop.id,s.day,p.capacity,Math.round(p.capacity*crop.seed*100/crop.yieldCount));
  }
  validate(s);
  return s;
}
const inventory=s=>sections(s).flatMap(p=>p.lots);
function simulate(initial,factor) {
  const s=structuredClone(initial);
  for(const [id,q] of Object.entries(s.market.goods)) s.prices[id]=Math.round(q.price*factor);
  open(s);
  for(let i=0;i<350 && (s.phase==='open'||s.customers.length);i++) {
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
  validate(s);
  const e=s.stats;
  assert.equal(e.visitors,e.served+e.lost);
  const sold=sum(Object.values(e.sold),n=>n);
  for(const [id,n] of Object.entries(e.demand)) {
    const refused=sum(Object.values(e.missed[id]??{}),units=>units);
    assert.equal(n,(e.sold[id]??0)+refused);
  }
  assert.equal(sold+used(inventory(s)),used(inventory(initial)));
  assert.equal(e.cogs+sum(inventory(s),l=>l.cost),sum(inventory(initial),l=>l.cost));
  assert.equal(e.revenue,(s.cash-initial.cash)*100);
  return {visitors:e.visitors, buyers:e.served, sold, revenue:e.revenue/100, gross:gross(e)/100,
    price:sum(Object.values(e.missed),row=>row.price||0)};
}
const runs=32;
const factors=[.8,1,1.3];
for(const stage of stages) {
  const results=factors.map(()=>({}));
  for(let seed=41;seed<41+runs;seed++) {
    const initial=setup(seed,stage);
    factors.forEach((f,i)=>{
      const sample=simulate(initial,f);
      for(const [k,v] of Object.entries(sample)) results[i][k]=(results[i][k]??0)+v/runs;
    });
  }
  assert.ok(results[0].sold>=results[1].sold && results[1].sold>results[2].sold);
  assert.ok(results[2].price>results[1].price);
  for(const [i,result] of results.entries()) console.log(stage.day,factors[i],
    ...Object.entries(result).map(([k,v])=>k+'='+v.toFixed(1)));
}
