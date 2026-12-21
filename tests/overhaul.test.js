import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, Game } from '../systems/engine.js';
import { decode, SaveManager } from '../systems/save.js';
import { fixture, sections, section, footprint, canPlace, blocked, neighbors, entrance, access } from '../systems/shop.js';
import { available, used, remaining } from '../systems/storage.js';
import { arrive, queue, queueHead, total } from '../systems/customers.js';
import { cartTotal } from '../systems/suppliers.js';
import { forecast, acceptance, traffic } from '../systems/demand.js';
import { put, supplyCount } from '../systems/inventory.js';
import { scrub, makeStain, cleanliness } from '../systems/cleaning.js';
import { sum } from '../systems/utils.js';
import { gross, cashFlow } from '../systems/economy.js';
import { changeGiven, due } from '../systems/checkout.js';

const legacy=()=>JSON.parse(readFileSync(new URL('./fixtures/v2-queue.json',import.meta.url)));
const reload=s=>decode(JSON.stringify(s));
const cost=lots=>sum(lots,l=>l.cost);
const stock=s=>sections(s).flatMap(p=>p.lots);
function install(s,type,cell) {
  const f=fixture(s,type,cell);
  s.gear[type]++;
  s.fixtures.push(f);
  return f;
}
test('real schema 2 migration retains farm, accounting, capacity, batches and two active tickets',()=>{
  const old=legacy(),s=reload(old);
  assert.equal(s.version,7);
  assert.deepEqual(reload(s),s);
  for(const key of ['day','cash','prices','rating','orders','beds','supplies','settings','turnover','rng'])
    assert.deepEqual(s[key],old[key]);
  for(const [id,n] of Object.entries(old.levels)) assert.equal(s.levels[id],n);
  for(const key of ['bag','store']) assert.deepEqual(s[key].map(({age,...l})=>l),old[key]);
  for(const [i,e] of [...old.history,old.stats].entries()) {
    const current=[...s.history,s.stats][i];
    for(const k of Object.keys(e)) assert.deepEqual(current[k==='demand'?'legacyDemand':k],e[k]);
  }
  assert.deepEqual(s.fixtures.map(f=>f.cell),[6,null]);
  assert.equal(sum(s.fixtures[0].sections,p=>p.capacity),24);
  for(const batch of old.shelves[0].lots) {
    const parts=stock(s).filter(l=>l.day===batch.day);
    assert.equal(used(parts),batch.quantity);
    assert.equal(cost(parts),batch.cost);
    assert.equal(sum(parts,l=>l.reserved),batch.reserved);
    assert.ok(parts.every(l=>l.age===s.day-batch.day));
  }
  assert.deepEqual(queue(s).map(c=>c.id),old.customers.map(c=>c.id));
  assert.equal(new Set(queue(s).map(c=>c.cell)).size,2);
  assert.equal(changeGiven(queueHead(s)),1);
  assert.equal(due(queueHead(s)),6);
  assert.equal(queueHead(s).scanned,2);
  for(const c of s.customers) for(const l of c.basket)
    assert.ok(section(s,l.section).lots.some(b=>b.id===l.lot && b.reserved));
  const g=new Game(s),id=queueHead(s).id;
  g.dispatch('change',{id,note:5});
  g.dispatch('pay',{id});
  assert.equal(g.state.cash,old.cash+24);
  assert.throws(()=>g.dispatch('pay',{id}));
  g.tick();
  const next=queueHead(g.state),line=next.basket[1];
  g.dispatch('scan',{id:next.id,unit:line.unit});
  g.state=reload(g.state);
  assert.throws(()=>g.dispatch('scan',{id:next.id,unit:line.unit}));
  g.dispatch('scan',{id:next.id,unit:next.basket[0].unit});
  g.dispatch('pay',{id:next.id});
  assert.equal(used(stock(g.state)),20);
  assert.equal(cost(stock(s)),cost(stock(g.state))+g.state.stats.cogs);
});
test('partial receipt, migration and damaged reference leave original storage untouched',()=>{
  const old=legacy();
  old.customers[0].change=[];
  old.customers[0].scanned=1;
  let raw=JSON.stringify(old);
  const save=new SaveManager({getItem:()=>raw,setItem:(_,text)=>raw=text});
  const s=save.load();
  assert.equal(queueHead(s).scanned,1);
  assert.equal(JSON.parse(raw).version,2);
  save.save(s);
  assert.equal(JSON.parse(raw).version,7);
  old.customers[1].basket[0].lot=999;
  raw=JSON.stringify(old);
  assert.throws(()=>save.load());
  assert.equal(raw,JSON.stringify(old));
  for(const breakSave of [s=>s.stats.legacyDemand.fake=10,s=>stock(s)[0].age=-1,
    s=>queueHead(s).basket[0].section=sections(s)[1].id,s=>sections(s)[0].capacity=9]) {
    const damaged=structuredClone(s);
    breakSave(damaged);
    assert.throws(()=>reload(damaged));
  }
});
test('three independent shelves, oldest-first quick fill, shared price and exact cost',()=>{
  const g=new Game(createGame(5));
  put(g.state,'bag','radish',1,5,151);
  g.dispatch('nextDay');
  put(g.state,'bag','radish',2,9,355);
  put(g.state,'store','carrot',2,7,160);
  const [a,b,c]=sections(g.state).map(p=>p.id);
  const move=(from,to,product,quantity='all')=>g.dispatch('stock',{from,to,product,quantity});
  move('bag',a,'radish');
  assert.deepEqual(section(g.state,a).lots.map(l=>[l.quantity,l.day]),[[5,1],[3,2]]);
  move('store',b,'carrot',4);
  assert.throws(()=>move(b,a,'carrot'));
  move(a,c,'radish',6);
  move(c,'bag','radish',2);
  g.dispatch('setPrice',{product:'radish',price:17});
  assert.deepEqual(sections(g.state).map(p=>g.state.prices[p.product]),[17,g.state.prices.carrot,17]);
  const all=[...stock(g.state),...g.state.bag,...g.state.store];
  assert.equal(cost(all),666);
  assert.equal(used(all),21);
  reload(g.state);
});
test('effective age survives splitting, repeated moves and refrigeration without rejuvenation',()=>{
  const s=createGame(15),g=new Game(s);
  const display=install(s,'cooler',2).sections[0].id;
  const cold=install(s,'fridge',11).sections[0].id;
  assert.throws(()=>put(s,display,'radish',1,1,1));
  put(s,'bag','lettuce',1,6,123);
  const transfer=(from,to,quantity=2)=>g.dispatch('stock',{from,to,product:'lettuce',quantity});
  g.dispatch('nextDay');
  transfer('bag',display);
  transfer('bag',cold);
  g.dispatch('nextDay');
  assert.equal(g.state.bag[0].age,2);
  assert.equal(section(g.state,display).lots[0].age,1.5);
  assert.equal(section(g.state,cold).lots[0].age,1.25);
  for(let i=0;i<8;i++) {transfer(cold,'store',1);transfer('store',cold,1);}
  transfer(display,'bag',1);
  transfer(cold,'bag',1);
  assert.equal(g.state.bag.length,3);
  g.state=reload(g.state);
  g.dispatch('nextDay');
  assert.equal(g.state.stats.discarded,2);
  const kept=section(g.state,cold).lots[0];
  assert.equal(remaining(g.state,cold,kept),6);
  let loss=g.state.stats.waste;
  for(let i=0;i<6;i++) {
    g.dispatch('nextDay');
    loss+=g.state.stats.waste;
    reload(g.state);
  }
  assert.equal(loss,123);
  assert.equal(used(stock(g.state))+used(g.state.bag),0);
  assert.throws(()=>transfer(cold,'bag',1));
});
test('rotated counter occupies two squares, wall and access checks include front of refrigerator',()=>{
  const s=createGame(20);
  const f=install(s,'counter',null),id=f.id;
  for(const cell of [4,5,16,17,18,19]) assert.equal(canPlace(s,{id,cell}),false);
  assert.equal(canPlace(s,{id,cell:2,turn:90}),true);
  Object.assign(f,{cell:2,turn:90});
  assert.deepEqual(footprint(s,f),[2,7]);
  const fridge=install(s,'fridge',null);
  for(const cell of [1,15]) assert.equal(canPlace(s,{id:fridge.id,cell}),false);
  assert.equal(canPlace(s,{id:fridge.id,cell:3}),true);
  assert.equal(canPlace(s,{id:fridge.id,cell:3,turn:90}),false);
  reload(s);
});
test('a shopper walks from the threshold to equipment, register and door without crossing walls',()=>{
  const s=createGame(21),g=new Game(s);
  const f=install(s,'counter',2), p=f.sections[2];
  put(s,p.id,'carrot',1,8,900);
  s.prices.carrot=1;
  s.phase='closing';
  arrive(s);
  const c=s.customers[0];
  c.wants=['carrot'];
  const door=entrance(s)+s.columns;
  assert.equal(c.cell,door);
  let chosen=false, paid=false,exit=false;
  for(let t=0;t<45 && g.state.customers.length;t++) {
    const prev=g.state.customers[0].cell;
    g.tick();
    const buyer=g.state.customers[0];
    if(!buyer) break;
    assert.ok(!blocked(g.state).has(buyer.cell));
    assert.ok(prev===buyer.cell || neighbors(g.state,prev).includes(buyer.cell) ||
      (prev===door || buyer.cell===door) && Math.abs(prev-buyer.cell)===s.columns);
    if(!chosen && buyer.basket.length) {
      assert.ok(access(s,f,p).includes(buyer.cell));
      chosen=true;
    }
    if(queueHead(g.state)) {
      assert.ok(neighbors(s,s.register).includes(buyer.cell));
      for(const {unit} of buyer.basket) g.dispatch('scan',{unit,id:c.id});
      g.dispatch('pay',{id:c.id});
      paid=true;
    }
    if(buyer.stage==='exit' && buyer.cell===door) exit=true;
    g.state=reload(g.state);
  }
  assert.ok(chosen && paid && exit);
  assert.equal(g.state.customers.length,0);
  assert.ok(g.state.dirt.length);
});
test('distance-based cleaning is independent of pointer event density and stationary contact',()=>{
  const a=createGame(),s=structuredClone(a);
  for(const state of [a,s]) for(const x of [1.4,2.1]) state.dirt.push(makeStain(state,'dust',x,2.7));
  const apply=(s,points,tool='broom')=>scrub(s,{tool,points});
  apply(a,[[1.4,2.7],[1.4,2.7]]);
  apply(a,[[1,2.7],[3,2.7]],'mop');
  assert.deepEqual(a,s);
  apply(a,[[0,2.55],[3,2.55]]);
  apply(s,Array.from({length:61},(_,i)=>[i/20,2.55]));
  for(let i=0;i<2;i++) a.dirt[i].parts.forEach((v,j)=>assert.ok(Math.abs(s.dirt[i].parts[j]-v)<1e-10));
  assert.ok(cleanliness(a)>83 && cleanliness(a)<100);
  apply(a,[[0,2.8],[3,2.8],[0,2.67]]);
  assert.equal(cleanliness(a),100);
});
test('one customer can miss multiple units, with separate price, budget, stock and wait outcomes',()=>{
  for(const reason of ['missing','short','budget','price','wait']) {
    const s=createGame(22), g=new Game(s);
    s.phase='closing';
    const p=sections(s)[0];
    if(reason!=='missing') put(s,p.id,'radish',1,reason==='short'?1:5,444);
    arrive(s);
    const c=s.customers[0];
    Object.assign(c,{wants:['radish'],capacity:4,cursor:1,stage:'search',cell:entrance(s),
      request:{product:'radish',remaining:3,original:3,substitute:false},budget:reason==='budget'?1:300});
    s.stats.demand.radish=3;
    s.prices.radish=reason==='price'?99:5;
    for(let i=0;i<140;i++) g.tick();
    const counts=s.stats.missed.radish;
    assert.equal(counts[reason],reason==='short'?2:3);
    assert.equal(sum(Object.values(counts),x=>x),3);
    assert.equal(s.stats.lost,1);
    assert.equal(sum(stock(s),available),used(stock(s)));
    reload(s);
  }
});
test('requests beyond shelf selection, substitution and forecast use actual price and budget',()=>{
  const s=createGame(6);
  put(s,sections(s)[0].id,'radish',1,8,105);
  s.phase='closing';
  for(let i=0;i<30;i++) arrive(s);
  const wants=s.customers.flatMap(c=>c.wants);
  assert.ok(wants.includes('lettuce') && wants.includes('carrot'));
  assert.ok(!wants.includes('berry'));
  const trafficBefore=traffic(s);
  put(s,sections(s)[1].id,'lettuce',1,8,201);
  assert.ok(traffic(s)>trafficBefore);
  assert.ok(forecast(s,'radish',10)>forecast(s,'radish',14));
  assert.ok(forecast(s,'radish',14)>forecast(s,'radish',19));
  assert.equal(acceptance(s,'radish',17,1,16),0);
  assert.ok(acceptance(s,'radish',17,.8,100)>acceptance(s,'radish',17,1.5,100));
  s.customers.forEach(c=>c.wants=['radish']);
  s.prices.radish=80;
  s.prices.lettuce=4;
  const g=new Game(s);
  for(let i=0;i<22;i++) g.tick();
  assert.ok(s.stats.missed.radish.price);
  assert.ok(s.customers.some(c=>c.basket.some(l=>l.product==='lettuce')));
});
test('cash drawer returns any chosen denomination before payment',()=>{
  const g=new Game(reload(legacy())),id=queueHead(g.state).id;
  g.dispatch('change',{id,note:10});
  g.dispatch('change',{id,remove:0});
  assert.equal(changeGiven(queueHead(g.state)),10);
  g.dispatch('change',{id,note:-1});
  assert.equal(changeGiven(queueHead(g.state)),0);
  const expected=total(queueHead(g.state));
  assert.equal(expected,24);
});
test('mixed cart persists, charges once at the confirmed price and delivers only next morning',()=>{
  const g=new Game(createGame(8));
  for(const [key,quantity] of [['radish',3],['fertilizer',2],['up-bag',1],['bin',2]])
    g.dispatch('editCart',{key,quantity});
  g.state=reload(g.state);
  const s=g.state, params={revision:s.cart.revision,day:s.day,total:cartTotal(s)};
  assert.equal(params.total,3*12+2*18+320+290);
  assert.throws(()=>g.dispatch('purchaseCart',{...params,day:0}));
  g.dispatch('purchaseCart',params);
  assert.equal(g.state.levels.bag,1);
  assert.equal(g.state.gear.bin,0);
  assert.equal(g.state.orders.length,3);
  assert.equal(g.state.cash,s.cash-params.total);
  assert.equal(g.state.stats.investments,61000);
  assert.equal(g.state.stats.purchases,7200);
  assert.equal(gross(g.state.stats),0);
  assert.equal(cashFlow(g.state.stats),-params.total*100);
  g.state=reload(g.state);
  assert.throws(()=>g.dispatch('purchaseCart',params));
  g.dispatch('nextDay');
  assert.equal(g.state.gear.bin,2);
  assert.equal(supplyCount(g.state,'radish'),11);
  assert.equal(g.state.orders.length,0);
  assert.equal(g.state.cash,s.cash-params.total);
  reload(g.state);
});
test('cart edits, insufficient cash and an upgrade blocked during shift roll back everything',()=>{
  const g=new Game(createGame(4));
  for(let i=0;i<3;i++) g.dispatch('nextDay');
  const args=()=>({revision:g.state.cart.revision,total:cartTotal(g.state),day:g.state.day});
  g.dispatch('editCart',{key:'radish',quantity:1});
  const old=args();
  g.dispatch('editCart',{key:'up-room',quantity:1});
  assert.throws(()=>g.dispatch('purchaseCart',old));
  assert.throws(()=>g.dispatch('purchaseCart',args()));
  g.state.cash=5000;
  g.dispatch('open');
  const before=structuredClone(g.state);
  assert.throws(()=>g.dispatch('purchaseCart',args()));
  assert.deepEqual(g.state,before);
});
test('split a legacy lot with claims spanning two levels, then release all ten units on timeout',()=>{
  const old=legacy();
  old.phase='closing';
  old.shelves[0].lots[0].reserved=10;
  for(const buyer of old.customers) {
    buyer.capacity=5;
    buyer.basket=Array.from({length:5},()=>({...buyer.basket[0]}));
    buyer.change=[];
    if(buyer.method==='cash') buyer.tender=100;
  }
  old.customers[1].stage='walk';
  const g=new Game(reload(old));
  assert.deepEqual(stock(g.state).map(l=>l.reserved),[8,2,0,0]);
  assert.equal(new Set(g.state.customers[1].basket.map(l=>l.section)).size,2);
  assert.equal(queueHead(g.state).scanned,2);
  for(let i=0;i<130;i++) g.tick();
  assert.equal(g.state.customers.length,0);
  assert.equal(sum(stock(g.state),available),24);
  assert.equal(g.state.stats.missed.radish.wait,10);
  assert.equal(g.state.cash,old.cash);
  reload(g.state);
});
