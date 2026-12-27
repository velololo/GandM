import { projectV5 } from './fixtures/project.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trees } from '../data/trees.js';
import { orchard, market } from '../data/balance.js';
import { products } from '../data/products.js';
import { createGame, Game, VERSION } from '../systems/engine.js';
import { decode, validate } from '../systems/save.js';
import { queueHead, arrive, depart } from '../systems/customers.js';
import { cartTotal, quote } from '../systems/suppliers.js';
import { treeStage, fruitReady, siteLimit } from '../systems/orchard.js';
import { supplyCount, put } from '../systems/inventory.js';
import { upgrade, install } from '../systems/progression.js';
import { sections, place } from '../systems/shop.js';
import { used } from '../systems/storage.js';
import { acceptance } from '../systems/demand.js';

const reload=s=>decode(JSON.stringify(s));
const tend=(g,index,tool,extra={})=>g.dispatch('tend',{index,tool,...extra});
const day=g=>g.dispatch('nextDay');
const waterDay=(g,index=0)=>{tend(g,index,'water');day(g);};
function buy(g,items) {
  for(const [key,quantity] of Object.entries(items)) g.dispatch('editCart',{key,quantity});
  const s=g.state, purchase={revision:s.cart.revision,day:s.day,total:cartTotal(s)};
  g.state=reload(s);
  g.dispatch('purchaseCart',purchase);
  assert.throws(()=>g.dispatch('purchaseCart',purchase));
  assert.equal(g.state.cash,s.cash-purchase.total);
  return purchase.total;
}
function ready() {
  const g=new Game(createGame(497));
  while(g.state.day<15) day(g);
  Object.assign(g.state,{cash:120000,turnover:12000});
  buy(g,{'up-potato':1});
  buy(g,{'up-orchard':1});
  return g;
}
function plant(g,species='apple',n=1) {
  const t=trees[species];
  if(t.unlock) buy(g,{['up-'+t.requires]:1});
  buy(g,{[t.stock]:n});
  assert.equal(supplyCount(g.state,t.stock),0);
  assert.throws(()=>tend(g,0,'saplings',{species}));
  day(g);
  for(let i=0;i<n;i++) {
    tend(g,i,'dig');
    tend(g,i,'saplings',{species});
    assert.throws(()=>tend(g,i,'saplings',{species}));
  }
  assert.equal(supplyCount(g.state,t.stock),0);
}

test('schema 3 migrates without rerolling or changing the active receipt and last delivery',()=>{
  const old=JSON.parse(readFileSync(new URL('./fixtures/v3-queue.json',import.meta.url)));
  const s=reload(old);
  assert.equal(s.version,VERSION);
  assert.deepEqual(s.orchard,[]);
  assert.equal(s.levels.orchard,0);
  // Compare the entire original snapshot after projecting out the new fields.
  const projected=structuredClone(s);
  projectV5(projected,old);
  projected.version=3;
  delete projected.orchard;
  delete projected.gear.large_bin;
  delete projected.market.supplies.large_bin;
  for(const key in projected.levels) if(!Object.hasOwn(old.levels,key)) delete projected.levels[key];
  for(const t of Object.values(trees)) delete projected.market.supplies[t.stock];
  for(const entry of [projected.stats,...projected.history]) {
    assert.equal(entry.orchardInvestments+entry.fruitRevenue,0);
    delete entry.orchardInvestments;
    delete entry.fruitRevenue;
  }
  assert.deepEqual(projected,old);
  assert.deepEqual(reload(s),s);
  const c=queueHead(s), g=new Game(s);
  assert.equal(c.scanned,2);
  g.dispatch('change',{id:c.id,note:5});
  g.dispatch('pay',{id:c.id});
  assert.equal(g.state.cash,old.cash+24);
  g.tick();
  assert.equal(queueHead(reload(g.state)).id,old.customers[1].id);
});

test('land requirements, instant capacity, individual places, mixed orders, investment recorded once',()=>{
  const g=new Game(createGame(22));
  assert.throws(()=>g.dispatch('upgrade',{id:'orchard'}));
  day(g);day(g);
  assert.throws(()=>g.dispatch('upgrade',{id:'orchard'}));
  g.state.turnover=orchard.land.turnover;
  g.state.cash+=350;
  const quotes=structuredClone(g.state.market.goods);
  buy(g,{'up-potato':1});
  buy(g,{'up-orchard':1});
  assert.equal(g.state.orchard.length,4);
  for(const key of Object.keys(quotes)) assert.deepEqual(g.state.market.goods[key],quotes[key]);
  assert.equal(quote(g.state,'sapling-pear').limit,0);
  assert.ok(quote(g.state,'sapling-apple').limit>1000);
  const amount=buy(g,{'sapling-apple':1,radish:1,'up-orchardSlot':2});
  assert.equal(g.state.stats.purchases,g.state.market.supplies.radish.price*100);
  assert.equal(g.state.stats.orchardInvestments,(orchard.land.cost+amount)*100-g.state.stats.purchases);
  assert.equal(g.state.orchard.length,siteLimit(g.state));
  assert.throws(()=>g.dispatch('upgrade',{id:'orchardSlot'}));
  day(g);
  assert.equal(supplyCount(g.state,'sapling-apple'),1);
  assert.equal(g.state.stats.orchardInvestments,0);
  day(g);
  g.state.cash=50000;
  buy(g,{'up-orchardLand':1});
  assert.equal(g.state.orchard.length,8);
  assert.equal(quote(g.state,'up-orchardSlot').limit,3);
  assert.deepEqual(reload(g.state),g.state);
});

for(const t of Object.values(trees)) test(t.id+': save each stage, dry night, compost, first and repeated harvest',()=>{
  const g=ready();
  plant(g,t.id);
  const p=()=>g.state.orchard[0];
  const before=supplyCount(g.state,'fertilizer');
  tend(g,0,'feed');
  assert.equal(supplyCount(g.state,'fertilizer'),before-1);
  assert.throws(()=>tend(g,0,'feed'));
  day(g);
  assert.equal(p().age,1);
  assert.equal(p().progress,0);
  const seen=new Set();
  for(let i=0;i<t.days;i++) {
    assert.equal(fruitReady(p()),false);
    seen.add(treeStage(p()));
    tend(g,0,'water');
    g.state=reload(g.state);
    assert.equal(p().water,1);
    day(g);
  }
  seen.add(treeStage(reload(g.state).orchard[0]));
  assert.deepEqual([...seen],t.days===4?['young','adult','bloom','forming','ripe']:['young','growing','adult','bloom','forming','ripe']);
  tend(g,0,'basket');
  assert.equal(p().tree,t.id);
  assert.equal(p().fed,false);
  assert.equal(g.state.bag[0].quantity,Math.round(t.yieldCount*(1+t.bonus)));
  assert.equal(g.state.bag[0].cost,market.fertilizer*100);
  assert.equal(treeStage(p()),'bloom');
  day(g);
  assert.equal(p().progress,0);
  for(let i=0;i<t.repeat;i++) {
    assert.equal(treeStage(p()),i?'forming':'bloom');
    waterDay(g);
  }
  assert.ok(fruitReady(p()));
  tend(g,0,'basket');
  assert.equal(p().cycles,2);
  assert.equal(g.state.bag.at(-1).quantity,t.yieldCount);
  assert.equal(g.state.bag.at(-1).cost,0);
  assert.equal(g.state.stats.orchardInvestments,0);
  assert.equal(reload(g.state).orchard[0].tree,t.id);
});

test('overfull bag is atomic, fruit falls only at the deadline, adult removal needs consent',()=>{
  const g=ready();
  plant(g);
  tend(g,0,'feed');
  for(let i=0;i<trees.apple.days;i++) waterDay(g);
  put(g.state,'bag','potato',g.state.day,35,700);
  const initial=structuredClone(g.state);
  assert.throws(()=>tend(g,0,'basket'),/рюкзак/);
  assert.deepEqual(g.state,initial);
  for(let i=1;i<trees.apple.hang;i++) {day(g);assert.ok(fruitReady(reload(g.state).orchard[0]));}
  day(g);
  assert.equal(g.state.stats.discarded,12);
  assert.equal(g.state.stats.waste,market.fertilizer*100);
  assert.equal(treeStage(g.state.orchard[0]),'bloom');
  assert.throws(()=>tend(g,0,'uproot'));
  tend(g,0,'uproot',{confirm:true});
  assert.equal(treeStage(reload(g.state).orchard[0]),'empty');
  assert.equal(used(g.state.bag),35);
});

test('shared upgraded watering can, cooling, shelf compatibility, reservations, rejection and payment',()=>{
  const g=ready();
  plant(g,'apple',4);
  install(g.state,'sprinkler',1);
  for(let i=0;i<trees.apple.days;i++) waterDay(g);
  assert.deepEqual(g.state.orchard.map(fruitReady),[true,true,true,false]);
  tend(g,0,'basket');
  const bag=g.state.bag[0];
  assert.equal(bag.product,'apple');
  install(g.state,'fridge',1);
  place(g.state,{id:g.state.fixtures.at(-1).id,cell:0});
  const [rack,veg,,cold]=sections(g.state).map(p=>p.id);
  for(const to of ['store',cold,rack]) g.dispatch('move',{from:'bag',id:bag.id,to,quantity:2});
  put(g.state,veg,'carrot',g.state.day,2,50);
  assert.deepEqual(sections(g.state).slice(0,2).map(p=>p.product),['apple','carrot']);
  g.dispatch('setPrice',{product:'apple',price:1});
  assert.ok(acceptance(g.state,'apple',1,1,100)>acceptance(g.state,'apple',90,1,100));
  g.state.phase='closing';
  for(const attempt of [0,1]) {
    arrive(g.state);
    const c=g.state.customers.at(-1);
    Object.assign(c,{wants:['apple'],capacity:1,method:'card'});
    for(let i=0;i<60&&!queueHead(g.state);i++) g.tick();
    const buyer=queueHead(g.state);
    assert.equal(buyer.basket[0].product,'apple');
    assert.equal(sections(g.state)[0].lots[0].reserved,1);
    if(!attempt) {
      depart(g.state,buyer,false);
      assert.equal(sections(g.state)[0].lots[0].reserved,0);
    } else {
      const id=buyer.id;
      g.dispatch('scan',{id,unit:buyer.basket[0].unit});
      g.state=reload(g.state);
      g.dispatch('pay',{id});
      assert.throws(()=>g.dispatch('pay',{id}));
      assert.equal(g.state.stats.fruitRevenue,100);
      assert.equal(g.state.stats.sold.apple,1);
    }
  }
  for(let i=0;i<30&&g.state.customers.length;i++) g.tick();
  for(let i=0;i<products.apple.life;i++) day(g);
  assert.equal(g.state.store.length+g.state.bag.length,0);
  assert.equal(sections(g.state)[3].lots[0].age,products.apple.life*.25);
  assert.equal(sections(g.state)[0].lots.length,0);
  assert.deepEqual(reload(g.state),g.state);
});

test('locked species cannot be ordered or requested, invalid tree states are rejected',()=>{
  const g=ready();
  assert.throws(()=>g.dispatch('order',{item:'sapling-peach',quantity:1}));
  for(let i=0;i<300;i++) {
    arrive(g.state);
    const c=g.state.customers.pop();
    assert.ok(c.wants.every(id=>!trees[id] || id==='apple'));
  }
  plant(g);
  for(const breakState of [s=>s.orchard.pop(),s=>s.orchard[0].tree='pear',s=>s.orchard[0].progress=99,
    s=>s.orchard[0].cycles=10,s=>s.orchard[0].water=2,s=>s.orchard[0].ripeDays=1,s=>s.levels.orchard=0]) {
    const bad=structuredClone(g.state);
    breakState(bad);
    assert.throws(()=>validate(bad));
  }
});
