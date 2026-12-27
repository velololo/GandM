import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game, createGame } from '../systems/engine.js';
import { projectV5 } from './fixtures/project.js';
import { decode, validate } from '../systems/save.js';
import { orderLimit, cartTotal } from '../systems/suppliers.js';
import { careWarning, places, readyCount, hygiene, resale } from '../systems/ranch.js';
import { supplyCount, put, giveSupply } from '../systems/inventory.js';
import { install } from '../systems/progression.js';
import { fits } from '../systems/shop.js';
import { harvestSize } from '../systems/farming.js';
import { fruitCount } from '../systems/orchard.js';
import { profit, cashFlow } from '../systems/economy.js';
import { arrive, queueHead } from '../systems/customers.js';
import { species } from '../data/ranch.js';

function setup() {
  const g=new Game(createGame(49));
  g.state.cash=50000;
  g.state.turnover=2000;
  while(g.state.day<7) g.dispatch('nextDay');
  g.dispatch('upgrade',{id:'ranch'});
  return g;
}
function build(g,house,plot) {
  g.dispatch('upgrade',{id:house});
  g.dispatch('build',{house,plot});
}
function cart(g,key,quantity) { g.dispatch('editCart',{key,quantity}); }
function payCart(g) {
  const s=g.state;
  g.dispatch('purchaseCart',{total:cartTotal(s),day:s.day,revision:s.cart.revision});
}
function reload(g) {
  const next=decode(JSON.stringify(g.state));
  assert.deepEqual(next,g.state);
  g.state=next;
}
function herd() {
  const g=setup();
  build(g,'coop',0);
  build(g,'barn',1);
  build(g,'composter',2);
  for(const [key,n] of Object.entries({hen:1,goat:1,cow:1,grain:15,hay:45})) cart(g,key,n);
  payCart(g);
  assert.equal(g.state.ranch.animals.length,0);
  reload(g);
  g.dispatch('nextDay');
  return g;
}
function care(g,tool,id,extra={}) {return g.dispatch('care',{id,tool,...extra});}
function tendAll(g) {
  for(const a of g.state.ranch.animals) {
    for(const tool of ['ration','drink','clean']) care(g,tool,a.id);
  }
  g.dispatch('nextDay');
}

test('5 → 6 keeps every original field and quote, ranch starts locked',()=>{
  const text=readFileSync(new URL('./fixtures/v5-hall.json',import.meta.url),'utf8');
  const s=decode(text);
  assert.equal(s.version,15);
  assert.equal(s.levels.ranch,0);
  assert.deepEqual(s.ranch.animals,[]);
  assert.equal(s.market.goods.eggs,undefined);
  assert.equal(s.market.supplies.hay.price,14);
  projectV5(s,JSON.parse(text));
  assert.deepEqual(s,JSON.parse(text));
});

test('development gates, shared paid and cart reservations, placement and expansion',()=>{
  const g=new Game(createGame(23));
  assert.throws(()=>g.dispatch('upgrade',{id:'ranch'}));
  g.state.cash=10000;
  g.state.turnover=500;
  while(g.state.day<4) g.dispatch('nextDay');
  cart(g,'up-ranch',1);
  payCart(g);
  assert.throws(()=>g.dispatch('upgrade',{id:'barn'}));
  g.dispatch('upgrade',{id:'coop'});
  assert.throws(()=>cart(g,'hen',1));
  g.dispatch('build',{house:'coop',plot:0});
  assert.equal(orderLimit(g.state,'hen'),4);
  cart(g,'hen',4);
  payCart(g);
  assert.throws(()=>cart(g,'hen',1));
  g.dispatch('expandHouse',{id:g.state.ranch.plots[0]});
  assert.equal(orderLimit(g.state,'hen'),4);
  g.state.turnover=2000;
  while(g.state.day<7) g.dispatch('nextDay');
  build(g,'barn',1);
  cart(g,'cow',1);
  assert.throws(()=>cart(g,'goat',2));
  cart(g,'goat',1);
  payCart(g);
  assert.throws(()=>g.dispatch('order',{item:'goat',quantity:1}));
  g.dispatch('expandHouse',{id:g.state.ranch.plots[1]});
  assert.equal(places(g.state,'barn'),4);
  cart(g,'goat',2);
  payCart(g);
  g.dispatch('build',{house:'barn',plot:3});
  reload(g);
  g.dispatch('nextDay');
  assert.equal(new Set(g.state.ranch.animals.map(a=>a.id)).size,8);
  assert.equal(orderLimit(g.state,'cow'),0);
  reload(g);
});

test('FIFO, neglect, no duplicate feed on reload, no shop contamination, recovery',()=>{
  const g=herd(), [hen,,cow]=g.state.ranch.animals;
  const price=g.state.supplies.find(x=>x.item==='hay').unit;
  care(g,'ration',cow.id);
  assert.throws(()=>care(g,'ration',cow.id));
  reload(g);
  assert.equal(supplyCount(g.state,'hay'),43);
  assert.ok(careWarning(g.state));
  g.dispatch('nextDay');
  assert.equal(g.state.history.at(-1).waste,200*price);
  assert.equal(g.state.history.at(-1).consumedFeed,200*price);
  assert.equal(readyCount(g.state.ranch.animals[2]),0);
  for(let i=0;i<6;i++) g.dispatch('nextDay');
  assert.equal(hygiene(g.state.ranch.animals[0]),0);
  assert.equal(g.state.ranch.animals[0].manure,0);
  care(g,'ration',hen.id);
  care(g,'drink',hen.id);
  g.dispatch('nextDay');
  assert.equal(readyCount(g.state.ranch.animals[0]),0);
  assert.deepEqual(g.state.dirt,[]);
  tendAll(g);
  assert.deepEqual(g.state.ranch.animals.map(readyCount),[2,3,5]);
  assert.equal(g.state.ranch.animals[2].lots[0].cost,200*price);
  assert.equal(g.state.stats.purchases,0);
  reload(g);
});

test('finite nests preserve ages, overflow and expiry write off actual costs',()=>{
  const g=herd(),id=g.state.ranch.animals[0].id;
  tendAll(g);
  tendAll(g);
  tendAll(g);
  const a=g.state.ranch.animals[0];
  assert.equal(readyCount(a),4);
  assert.ok(g.state.history.at(-1).waste>=a.lots[0].cost);
  reload(g);
  care(g,'gather',id);
  assert.deepEqual(g.state.bag.map(l=>l.age),[2,1]);
  assert.throws(()=>care(g,'gather',id));
  for(let i=0;i<4;i++) g.dispatch('nextDay');
  assert.equal(g.state.bag.length,0);
  tendAll(g);
  for(let i=0;i<5;i++) g.dispatch('nextDay');
  assert.equal(readyCount(g.state.ranch.animals[0]),0);
  reload(g);
});

test('partial milking survives full bag, reload and retry, expires on next day',()=>{
  const g=herd();
  tendAll(g);
  const [hen,goat,cow]=g.state.ranch.animals;
  put(g.state,'bag','radish',g.state.day,36,1100);
  assert.throws(()=>care(g,'gather',hen.id));
  care(g,'milk',cow.id);
  reload(g);
  care(g,'milk',cow.id);
  assert.throws(()=>care(g,'milk',cow.id));
  assert.equal(g.state.ranch.animals[2].steps,2);
  g.dispatch('move',{from:'bag',to:'store',id:g.state.bag[0].id,quantity:5});
  reload(g);
  care(g,'milk',cow.id);
  assert.throws(()=>care(g,'milk',cow.id));
  assert.equal(g.state.bag.at(-1).quantity,5);
  assert.equal(g.state.bag.at(-1).cost,cow.lots[0].cost);
  care(g,'milk',goat.id);
  g.dispatch('nextDay');
  assert.equal(g.state.history.at(-1).waste,goat.lots[0].cost);
  assert.throws(()=>care(g,'milk',goat.id));
  reload(g);
});

test('confirmed buyback separates capital, lost feed, resale and turnover',()=>{
  const g=herd(),a=g.state.ranch.animals[1];
  const before=g.state.cash;
  assert.equal(g.state.history.at(-1).investments,g.state.history.at(-1).ranchInvestments);
  care(g,'name',a.id,{name:'Заря'});
  reload(g);
  assert.equal(g.state.ranch.animals[1].name,'Заря');
  care(g,'ration',a.id);
  const cost=g.state.ranch.animals[1].cost;
  assert.throws(()=>care(g,'sell',a.id));
  care(g,'sell',a.id,{confirm:true});
  assert.throws(()=>care(g,'sell',a.id,{confirm:true}));
  assert.ok(resale(a)<a.price);
  assert.equal(g.state.cash,before+resale(a));
  assert.equal(g.state.turnover,2000);
  assert.equal(cashFlow(g.state.stats),resale(a)*100);
  assert.equal(profit(g.state.stats),resale(a)*100-cost);
  assert.equal(orderLimit(g.state,'cow'),1);
  reload(g);
});

test('three bounded two-night batches, existing bed and tree fertilizer logic',()=>{
  const g=herd();
  g.dispatch('upgrade',{id:'potato'});
  g.dispatch('upgrade',{id:'orchard'});
  giveSupply(g.state,'sapling-apple',1,130);
  g.state.supplies=g.state.supplies.filter(b=>b.item!=='fertilizer');
  for(let i=0;i<4;i++) tendAll(g);
  assert.equal(g.state.ranch.manure,12);
  for(let slot=0;slot<3;slot++) g.dispatch('processBatch',{slot});
  assert.throws(()=>g.dispatch('processBatch',{slot:3}));
  assert.equal(g.state.ranch.manure,3);
  g.dispatch('nextDay');
  reload(g);
  assert.throws(()=>g.dispatch('processBatch',{slot:0}));
  g.dispatch('nextDay');
  for(let slot=0;slot<3;slot++) g.dispatch('processBatch',{slot});
  assert.equal(supplyCount(g.state,'fertilizer'),3);
  g.dispatch('processBatch',{slot:0});
  assert.equal(g.state.ranch.manure,0);
  assert.equal(supplyCount(g.state,'fertilizer'),3);
  for(const tool of ['hoe','seeds','feed']) g.dispatch('farm',{tool,index:0,seed:'carrot'});
  for(const tool of ['dig','saplings','feed']) g.dispatch('tend',{tool,index:0,species:'apple'});
  assert.equal(harvestSize(g.state.beds[0]),12);
  assert.equal(fruitCount(g.state.orchard[0]),12);
  assert.equal(g.state.beds[0].cost,2400);
  assert.equal(g.state.orchard[0].cost,0);
  for(const cmd of ['farm','tend']) assert.throws(()=>g.dispatch(cmd,{tool:'feed',index:0}));
  reload(g);
});

test('real animal batches, compatibility, cooling and receipts for all three products',()=>{
  const g=herd();
  tendAll(g);
  for(const a of g.state.ranch.animals)
    for(let i=0;i<(a.type==='hen'?1:3);i++) care(g,a.type==='hen'?'gather':'milk',a.id);
  const s=g.state;
  for(const type of ['counter','bin','large_bin','cooler','fridge']) install(s,type,1);
  for(const f of s.fixtures) for(const {product} of Object.values(species).filter(t=>t.product))
    assert.equal(fits(f,f.sections[0],product),['cooler','fridge'].includes(f.type)||(f.type==='shelf' && product==='eggs'));
  const fridge=s.fixtures.at(-1);
  g.dispatch('place',{id:fridge.id,cell:8});
  let index=0;
  for(const {product} of Object.values(species).filter(t=>t.product)) {
    const to=product==='eggs'?s.fixtures[0].sections[0].id:fridge.sections[index++].id;
    g.dispatch('stock',{from:'bag',to,quantity:2,product});
    const state=g.state;
    state.prices[product]=Math.floor(state.market.goods[product].price/2);
    state.phase='closing';
    arrive(state);
    Object.assign(state.customers.at(-1),{method:'card',wants:[product],capacity:1});
    for(let i=0;i<60&&!queueHead(state);i++) g.tick();
    const c=queueHead(state);
    assert.equal(c.basket[0].product,product);
    g.dispatch('scan',{id:c.id,unit:c.basket[0].unit});
    reload(g);
    g.dispatch('pay',{id:c.id});
    assert.equal(g.state.stats.sold[product],1);
    while(g.state.customers.length) g.tick();
  }
  assert.ok(g.state.stats.cogs>0);
  g.dispatch('nextDay');
  g.dispatch('nextDay');
  assert.ok(!g.state.bag.some(l=>l.product==='cowMilk'));
  assert.equal(g.state.fixtures.at(-1).sections[0].lots[0].age,.5);
  reload(g);
});

test('reject corrupt slots, orders, outputs and recipe timers',()=>{
  const g=herd();
  tendAll(g);
  for(const mutate of [
    r=>r.animals[2].slot=r.animals[1].slot,
    r=>r.animals[0].lots[0].quantity=90,
    r=>r.animals[0].id=r.animals[1].id,
    r=>r.plots[3]='coop',
    r=>r.batches.push({slot:2,recipe:'compost',day:100}),
    (r,s)=>s.orders.push({item:'goat',quantity:1,day:s.day+1,unit:s.market.supplies.goat.price})
  ]) {
    const s=structuredClone(g.state);
    mutate(s.ranch,s);
    assert.throws(()=>validate(s));
  }
});

test('unified cleaning is local, persistent and independent from store hygiene',()=>{
  const g=herd();
  tendAll(g);
  const a=g.state.ranch.animals[2];
  care(g,'clean',a.id);
  care(g,'clean',a.id);
  assert.equal(g.state.ranch.manure,a.manure);
  reload(g);
  const b=g.state.ranch.animals[2];
  assert.deepEqual(b.dirt,[0,0,0]);
  assert.deepEqual(b.litter,[0,0,0]);
  assert.ok(hygiene(b)>hygiene(a) && hygiene(b)===100);
  assert.deepEqual(g.state.dirt,[]);
});
