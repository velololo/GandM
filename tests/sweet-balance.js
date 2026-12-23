// Paired shifts start with identical prices, RNG, farm, stock and day.
// Only the saved calendar differs. Each tap consumes part of a game second.
import assert from 'node:assert/strict';
import { industrial } from './fixtures/industrial.js';
import { createGame } from '../systems/engine.js';
import { setShift, nextDay, open, tick, ticking } from '../systems/time.js';
import { upgrade, install } from '../systems/progression.js';
import { queueHead } from '../systems/customers.js';
import { change, scan, pay, changeGiven, due } from '../systems/checkout.js';
import { contents, roomFor } from '../systems/storage.js';
import { giveSupply, put, stock } from '../systems/inventory.js';
import { installMachine, collectLines, planLines, startLines } from '../systems/factory.js';
import { sections, place } from '../systems/shop.js';
import { visitors } from '../data/balance.js';
import { products, packId } from '../data/products.js';
import { decode, validate } from '../systems/save.js';
import { sum } from '../systems/utils.js';
import { promote, advertise } from '../systems/promotions.js';

function setup(stage) {
  const s=stage===2?industrial().s:createGame(601);
  if(stage<2) while(s.day<(stage?12:3)) nextDay(s);
  if(stage===1) {
    Object.assign(s,{cash:40000,turnover:9500});
    for(const id of ['beds','beds','widen','room','orchard','factory','packer','potato','tomato']) upgrade(s,{id});
    installMachine(s,{id:s.factory.machines[0].id,plot:0});
    install(s,'bulkRack',3);
    install(s,'rack',1);
    for(const [i,f] of s.fixtures.slice(1).entries()) place(s,{id:f.id,cell:[0,3,11][i]});
    install(s,'till',1);
  }
  if(stage===2) {
    for(const id of ['potato','tomato','berry','sugarBeet','factoryLand','sugarPlant','cannery']) upgrade(s,{id});
    for(const [i,m] of s.factory.machines.slice(-2).entries()) installMachine(s,{id:m.id,plot:30+i});
    for(const id of ['till','autoTill']) install(s,id,1);
  }
  const ids=['carrot','radish','lettuce','apple','potato','tomato','flour','eggs','berry','sugar','appleJam'];
  const slots=sections(s);
  // A known ageing cohort makes tomorrow's spoilage directly measurable.
  for(const [i,p] of slots.entries()) {
    const id=i>=63?'cowMilk':ids[i%[3,6,11][stage]];
    const q=p.capacity,age=i%4?0:Math.min(s.day,products[id].life)-1;
    put(s,p.id,id,s.day-age,q,200*q);
  }
  if(stage) {
    const m=s.factory.machines.find(m=>m.type==='packer');
    for(const [i,id] of ids.slice(0,stage===1?2:11).entries()) {
      const format=packId(id,id==='eggs'?10:5),n=stage===1?3:12;
      const p=slots[i+3];
      // Reserve separate bays for packaged goods.
      stock(s,{from:p.id,to:'store',product:p.product,quantity:'all'});
      put(s,'store',id,s.day,n*products[format].units,n*1200);
      giveSupply(s,products[format].format,n,6);
      const options={house:m.id,recipe:'pack',format,quantity:n,from:'store'};
      const plan=planLines(s,options);
      assert.equal(plan.jobs.length,n);
      startLines(s,{options,confirm:true,expected:JSON.stringify(plan)});
      collectLines(s,{house:m.id,to:'store'});
      stock(s,{from:'store',to:p.id,product:format,quantity:Math.min(n,roomFor(s,p.id,format))});
    }
  }
  for(const [id,q] of Object.entries(s.market.goods)) s.prices[id]=q.price;
  validate(s);
  return s;
}
const count=s=>contents(sections(s).flatMap(p=>p.lots));
function simulate(initial,seed,mode) {
  const s=structuredClone(initial);
  s.rng=seed;
  if(mode.startsWith('fair')) s.calendar=[{...s.calendar.find(e=>e.id==='fair'),day:s.day}];
  if(mode==='campaign') {
    advertise(s);
    for(const f of s.fixtures.slice(0,3)) {
      const p=f.sections[0];
      promote(s,{id:p.id,product:p.product,percent:20,all:true});
    }
  }
  if(mode==='expensive') for(const id of Object.keys(s.prices)) {
    if(id!=='wheat') s.prices[id]=Math.min(9999,Math.round(s.prices[id]*1.4));
  }
  if(initial.ranch.animals.length && mode!=='fair180') setShift(s,{seconds:420});
  open(s);
  let seconds=0,scans=0,peak=0;
  while(ticking(s)) {
    tick(s);
    assert.ok(++seconds<1000);
    peak=Math.max(peak,s.customers.length);
    assert.ok(peak<=visitors.concurrent);
    for(let i=0;i<(mode==='slow'?1:3);i++) {
      const c=queueHead(s);
      if(!c) break;
      const {id}=c;
      if(c.scanned<c.basket.length) {
        scan(s,{id,index:c.scanned});
        scans++;
      } else if(c.method==='cash' && changeGiven(c)<due(c))
        change(s,{id,note:visitors.denominations.find(n=>n<=due(c)-changeGiven(c))});
      else pay(s,{id});
    }
  }
  const e=s.stats,sold=sum(Object.values(e.sold),n=>n);
  assert.equal(e.visitors,e.served+e.lost);
  assert.equal(count(initial),sold+count(s));
  const missed=sum(Object.values(e.missed),by=>sum(Object.values(by),n=>n));
  assert.equal(sold+missed,sum(Object.values(e.demand),n=>n));
  validate(s);
  nextDay(s);
  return {visitors:e.visitors,paid:e.served,left:e.lost,blocked:e.turnedAway,peak,scans,sold,
    basket:sold/e.served,revenue:e.revenue/100,missed,waste:s.stats.discarded,seconds};
}
for(const stage of [0,1,2]) {
  const s=setup(stage),results={};
  assert.deepEqual(decode(JSON.stringify(s)),s);
  console.log('stage',stage,'on display',count(s),'packed',s.stats.packed);
  for(const mode of ['ordinary','fair','campaign','slow','expensive',...(stage===2?['fair180']:[])]) {
    const means=results[mode]={};
    for(let seed=101;seed<=112;seed++) {
      const run=simulate(s,seed,mode);
      for(const [key,n] of Object.entries(run)) means[key]=(means[key]??0)+n/12;
    }
    console.log(mode,Object.entries(means).map(([k,n])=>k+'='+n.toFixed(1)).join(' '));
  }
  assert.ok(results.fair.visitors>results.ordinary.visitors);
  assert.ok(results.expensive.sold<results.ordinary.sold);
  if(stage===2) {
    assert.ok(results.ordinary.revenue>3000);
    assert.ok(results.fair.sold>results.fair180.sold);
    assert.ok(results.fair.sold>results.ordinary.sold);
    assert.ok(results.fair.revenue>results.ordinary.revenue);
    assert.ok(results.slow.sold<results.ordinary.sold);
  }
}
