import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, createGame, VERSION } from '../systems/engine.js';
import { decode, SaveManager } from '../systems/save.js';
import { emptyBed, ripe } from '../systems/farming.js';
import { put, giveSupply, supplyCount } from '../systems/inventory.js';
import { used, capacity, available } from '../systems/storage.js';
import { queueHead, total } from '../systems/customers.js';
import { due } from '../systems/checkout.js';
import { profit } from '../systems/economy.js';
import { fixture, sections, validLayout, entrance } from '../systems/shop.js';
import { cleanliness, makeStain, stains } from '../systems/cleaning.js';
import { start, market, time } from '../data/balance.js';
import { crops } from '../data/crops.js';
import { equipment } from '../data/equipment.js';
import { catalogue } from '../data/suppliers.js';

const fresh = (seed=42)=>new Game(createGame(seed));
const roundTrip = s=>decode(JSON.stringify(s));
function advance(g,n) { for(let i=0;i<n;i++) g.tick(); }
function plant(g, index, seed='radish', feed=false) {
  for (const tool of ['hoe','seeds','water',...(feed?['feed']:[])]) g.dispatch('farm',{index,tool,seed});
}
function serve(g,method='card') {
  const c=queueHead(g.state);
  c.method=method;
  c.tender=method==='cash'?total(c)+37:0;
  const id=c.id;
  for(let i=0;i<c.basket.length;i++) g.dispatch('scan',{id,index:i});
  return {id,amount:total(c),size:c.basket.length};
}
function ready(quantity=8) {
  const g=fresh();
  put(g.state,sections(g.state)[0].id,'radish',1,quantity,quantity*200);
  g.dispatch('open');
  for(let i=0;i<80 && !queueHead(g.state);i++) g.tick();
  assert.ok(queueHead(g.state));
  return g;
}

test('complete cycle, prices, deliveries, upgrade and end of day survive reload',()=>{
  let g=fresh();
  assert.equal(g.state.beds.length,6);
  plant(g,0);
  plant(g,1,'radish',true);
  g.dispatch('nextDay');
  for(const index of [0,1]) g.dispatch('farm',{index,tool:'basket'});
  const l=g.state.bag[0], shelf=sections(g.state)[0].id;
  assert.equal(l.quantity,15);
  assert.equal(l.cost,4200);
  g.dispatch('move',{from:'bag',to:'store',id:l.id,quantity:3});
  g.dispatch('move',{from:'bag',to:shelf,id:l.id,quantity:8});
  g.dispatch('move',{from:'bag',to:sections(g.state)[1].id,id:l.id,quantity:4});
  g.dispatch('setPrice',{product:'radish',price:10});
  g.dispatch('open');
  while(!queueHead(g.state) && g.state.phase==='open') g.tick();
  const {id,amount,size}=serve(g);
  assert.equal(amount,size*10);
  g=new Game(roundTrip(g.state));
  g.dispatch('pay',{id});
  assert.equal(g.state.cash,start.cash+amount);
  assert.equal(g.state.stats.cogs,280*size);
  g.dispatch('close');
  advance(g,150);
  assert.equal(g.state.customers.length,0);
  for (const d of g.state.dirt) {
    const points=[[d.x-1,d.y],[d.x+1,d.y],[d.x-1,d.y]];
    g.dispatch('scrub',{tool:stains[d.type].tool,id:d.id,points});
  }
  assert.equal(cleanliness(g.state),100);
  const old=supplyCount(g.state,'radish');
  g.dispatch('order',{item:'radish',quantity:5});
  const price=g.state.market.supplies.radish.price;
  g.dispatch('upgrade',{id:'bag'});
  assert.equal(g.state.cash,start.cash+amount-price*5-320);
  assert.equal(supplyCount(g.state,'radish'),old);
  assert.equal(capacity(g.state,'bag'),60);
  assert.equal(profit(g.state.stats),amount*100-280*size-32000);
  g.dispatch('nextDay');
  assert.equal(supplyCount(g.state,'radish'),old+5);
  assert.deepEqual(roundTrip(g.state),g.state);
});
test('all crops, missed watering, repeat harvest and one-time fertilizer',()=>{
  for (const c of Object.values(crops)) {
    const g=fresh();
    if (c.unlock) g.state.levels[c.unlock]=1;
    giveSupply(g.state,c.id,1,c.seed);
    plant(g,0,c.id,true);
    assert.throws(()=>g.dispatch('farm',{index:0,tool:'feed'}));
    for(let harvest=0;harvest<=c.repeat;harvest++) {
      if(harvest) g.dispatch('farm',{index:0,tool:'water'});
      g.dispatch('nextDay');
      if(c.days>1) {
        g.dispatch('nextDay');
        assert.equal(g.state.beds[0].growth,1);
      }
      for(let d=1;d<c.days;d++) {
        g.dispatch('farm',{index:0,tool:'water'});
        g.dispatch('nextDay');
      }
      assert.ok(ripe(g.state.beds[0]));
      g.dispatch('farm',{index:0,tool:'basket'});
      assert.equal(g.state.bag.at(-1).quantity,Math.round(c.yieldCount*(harvest?1:1+c.bonus)));
      assert.throws(()=>g.dispatch('farm',{index:0,tool:'basket'}));
    }
    assert.deepEqual(g.state.beds[0],emptyBed());
    roundTrip(g.state);
  }
});
test('full bag blocks harvest, all transfer failures preserve resources',()=>{
  const g=fresh();
  plant(g,0);
  g.dispatch('nextDay');
  put(g.state,'bag','lettuce',2,start.bag-1,982);
  put(g.state,'store','carrot',2,start.store,232);
  const before=structuredClone(g.state);
  assert.throws(()=>g.dispatch('farm',{index:0,tool:'basket'}),/рюкзак/);
  const lot=g.state.bag[0];
  const key=sections(g.state)[0].id;
  for(const [to,quantity] of [['store',1],[key,25],[key,36],[key,0],[key,-1],[key,0.5],['bag',3]]) {
    assert.throws(()=>g.dispatch('move',{from:'bag',to,id:lot.id,quantity}));
  }
  assert.deepEqual(g.state,before);
  g.dispatch('move',{from:'bag',to:key,id:lot.id,quantity:8});
  g.dispatch('farm',{index:0,tool:'basket'});
  assert.ok(!ripe(g.state.beds[0]));
  assert.throws(()=>g.dispatch('move',{from:'bag',to:key,id:g.state.bag.at(-1).id,quantity:1}));
});
test('lossless split/merge, harvest day and exact disposal from all three locations',()=>{
  const g=fresh();
  const key=sections(g.state)[0].id;
  put(g.state,'bag','radish',1,23,902);
  const id=g.state.bag[0].id;
  for(let i=0;i<10;i++)g.dispatch('move',{from:'bag',to:'store',quantity:1,id});
  g.dispatch('move',{from:'bag',to:key,quantity:6,id});
  assert.equal(g.state.store.length,1);
  g.dispatch('nextDay');
  put(g.state,'store','radish',2,1,1);
  for(let i=0;i<crops.radish.life-1;i++) g.dispatch('nextDay');
  assert.equal(used(g.state.store),1);
  assert.equal(g.state.stats.waste,902);
  assert.equal(g.state.stats.discarded,23);
  assert.equal(used(g.state.bag)+used(sections(g.state)[0].lots),0);
  roundTrip(g.state);
});
test('reserved stock cannot move, departure returns it even at closing',()=>{
  const g=ready();
  const p=sections(g.state)[0], l=p.lots[0];
  assert.ok(l.reserved>0);
  assert.throws(()=>g.dispatch('move',{from:p.id,to:'bag',id:l.id,quantity:available(l)+1}));
  g.dispatch('close');
  assert.throws(()=>g.dispatch('nextDay'));
  advance(g,150);
  assert.equal(g.state.customers.length,0);
  assert.equal(sections(g.state)[0].lots[0].reserved,0);
  assert.equal(sections(g.state)[0].lots[0].quantity,8);
  assert.equal(g.state.cash,start.cash);
  assert.equal(g.state.stats.lost,1);
});
test('scan, reload, stale payment and price changes cannot duplicate money or product',()=>{
  const g=ready();
  const first=queueHead(g.state);
  const id=first.id, amount=total(first);
  assert.throws(()=>g.dispatch('pay',{id}));
  g.dispatch('setPrice',{product:'radish',price:8000});
  assert.equal(total(queueHead(g.state)),amount);
  const sold=serve(g);
  assert.throws(()=>g.dispatch('scan',{id,index:0}));
  g.state=roundTrip(g.state);
  assert.equal(g.state.cash,start.cash);
  g.dispatch('pay',{id});
  assert.throws(()=>g.dispatch('pay',{id}));
  assert.equal(g.state.cash,start.cash+amount);
  assert.equal(used(sections(g.state)[0].lots),8-sold.size);
});
test('cash payment, change, error cost and satisfaction',()=>{
  const results=[];
  for(const notes of [[20,10,5,2],[50],[20,10]]) {
    const g=ready();
    const {id,amount}=serve(g,'cash');
    assert.equal(due(queueHead(g.state)),37);
    assert.throws(()=>g.dispatch('change',{id,note:500}));
    for(const note of notes)g.dispatch('change',{id,note});
    g.state=roundTrip(g.state);
    g.dispatch('pay',{id});
    const diff=37-notes.reduce((a,b)=>a+b);
    assert.equal(g.state.cash,start.cash+amount+diff);
    assert.equal(g.state.stats.changeError,diff*100);
    results.push(g.state.rating);
  }
  assert.ok(results[0]>results[1] && results[0]>results[2]);
});
test('simulation freezes on pause, ends automatically, no sales from storage',()=>{
  const g=fresh();
  put(g.state,'store','radish',1,20,1200);
  advance(g,300);
  assert.equal(g.state.elapsed,0);
  g.dispatch('open');
  advance(g,4);
  g.dispatch('pause');
  const paused=roundTrip(g.state);
  advance(g,120);
  assert.deepEqual(paused,g.state);
  g.dispatch('pause');
  advance(g,time.shiftSeconds+200);
  assert.equal(g.state.phase,'closing');
  assert.equal(g.state.elapsed,time.shiftSeconds);
  assert.ok(g.state.stats.lost>0);
  assert.equal(used(g.state.store),20);
  assert.equal(g.state.stats.served,0);
  assert.equal(g.state.day,1);
});
test('deterministic daily bounded market with all six events',()=>{
  let g=fresh();
  const events=new Set();
  for(let day=0;day<150;day++) {
    g.dispatch('nextDay');
    const quotes=structuredClone(g.state.market);
    g=new Game(roundTrip(g.state));
    assert.deepEqual(g.state.market,quotes);
    if(quotes.label) events.add(quotes.label.split(' · ')[0]);
    for (const [id,q] of Object.entries(quotes.supplies)) {
      const base=catalogue[id].cost;
      assert.ok(q.price>=Math.round(base*market.bounds[0]) && q.price<=Math.round(base*market.bounds[1]));
      assert.equal(q.history.length,Math.min(market.history,day+2));
    }
  }
  assert.equal(events.size,6);
});
test('equipment delivery, locked paths, duplicate cells, inaccessible register and entrance',()=>{
  const g=fresh();
  g.dispatch('order',{item:'shelf',quantity:1});
  assert.equal(g.state.fixtures.length,1);
  g.dispatch('nextDay');
  const id=g.state.fixtures[1].id;
  assert.equal(g.state.fixtures[1].cell,null);
  for(const cell of [g.state.register,6,entrance(g.state),-1,22])
    assert.throws(()=>g.dispatch('place',{id,cell}));
  g.dispatch('place',{id,cell:7});
  assert.ok(validLayout(g.state));
  for(const [register,...cells] of [[18,13,19,12,16],[0,1,5]]) {
    const s=createGame();
    s.register=register;
    s.fixtures=cells.map(i=>fixture(s,'bin',i));
    assert.equal(validLayout(s),false);
  }
  g.dispatch('open');
  assert.throws(()=>g.dispatch('place',{id,cell:2}));
  roundTrip(g.state);
});
test('rescue seeds available when broke, four distinct cleaning jobs',()=>{
  const g=fresh();
  g.state.cash=0;
  g.state.supplies=[];
  g.dispatch('aid');
  assert.equal(supplyCount(g.state,'radish'),start.rescueSeeds);
  assert.throws(()=>g.dispatch('aid'));
  for(const [type,stain] of Object.entries(stains)) {
    const d=makeStain(g.state,type,2.5,.5);
    g.state.dirt.push(d);
    const stroke={id:d.id,tool:stain.tool,points:[[2,.5],[2.5,.5]]};
    assert.throws(()=>g.dispatch('scrub',{cell:2,tool:'wrong'}));
    const before=cleanliness(g.state);
    g.dispatch('scrub',stroke);
    assert.ok(cleanliness(g.state)>before);
    if(stain.tool!=='hand') assert.ok(g.state.dirt.length);
    if(g.state.dirt.length) g.dispatch('scrub',{...stroke,points:[[2,.5],[3,.5],[2,.5]]});
    assert.equal(cleanliness(g.state),100);
  }
});
test('migration, invalid imports, conflicting tabs and damaged reserves',()=>{
  const original=ready().state;
  const legacy=JSON.parse(readFileSync(new URL('./fixtures/v2-queue.json',import.meta.url)));
  legacy.version=1;
  delete legacy.news;
  assert.equal(roundTrip(legacy).version,VERSION);
  for (const corrupt of [
    s=>s.version++,s=>s.cash=-1,s=>s.settings.scale=999,s=>s.beds[0].crop='unknown',
    s=>sections(s)[0].lots[0].reserved=0,s=>s.customers[0].basket[0].price=-5,
    s=>sections(s)[0].lots.push(sections(s)[0].lots[0]),s=>s.store.push({}),s=>s.prices.radish='abc',
  ]) {
    const bad=structuredClone(original);
    corrupt(bad);
    assert.throws(()=>roundTrip(bad));
  }
  let disk=null;
  const storage={getItem:()=>disk,setItem:(key,value)=>disk=value};
  const save=new SaveManager(storage), second=new SaveManager(storage);
  save.save(original);
  assert.deepEqual(second.load(),original);
  save.save(createGame());
  assert.throws(()=>second.save({...original,cash:0}),/вкладка/);
  assert.equal(save.load().day,1);
});
test('full shift, simultaneous reservations and restoration at every tick',()=>{
  for(let seed=1;seed<=8;seed++) {
    const g=fresh(seed);
    g.state.fixtures.push(fixture(g.state,'shelf',7));
    g.state.gear.shelf++;
    for (const p of sections(g.state)) put(g.state,p.id,'radish',1,p.capacity,1425);
    g.dispatch('open');
    for(let tick=0;tick<time.shiftSeconds+120;tick++) {
      g.tick();
      g.state=roundTrip(g.state);
      const c=queueHead(g.state);
      if (c && tick%19===0) {
        const {id}=serve(g);
        g.dispatch('pay',{id});
      }
    }
    assert.equal(g.state.customers.length,0);
    const rem=sections(g.state).flatMap(p=>p.lots);
    assert.equal(used(rem)+(g.state.stats.sold.radish||0),48);
    assert.equal(rem.reduce((n,l)=>n+l.cost,0)+g.state.stats.cogs,8550);
  }
});
test('upgraded tools, expansion and real delivery costs',()=>{
  const g=fresh();
  g.state.cash=20000;
  for(let i=0;i<4;i++) g.dispatch('nextDay');
  const before=capacity(g.state,'store');
  for(const item of ['rack','kit','till','sprinkler']) g.dispatch('order',{item,quantity:1});
  assert.throws(()=>g.dispatch('order',{item:'till',quantity:1}));
  g.dispatch('upgrade',{id:'beds'});
  g.dispatch('upgrade',{id:'room'});
  assert.equal(g.state.beds.length,9);
  assert.equal(g.state.rows,start.rows+1);
  assert.equal(capacity(g.state,'store'),before);
  g.dispatch('order',{item:'lettuce',quantity:2});
  const price=g.state.market.supplies.lettuce.price;
  g.state=roundTrip(g.state);
  g.dispatch('nextDay');
  assert.equal(capacity(g.state,'store'),before+equipment.rack.capacity);
  assert.equal(g.state.gear.till,1);
  for(let i=0;i<6;i++) {
    g.dispatch('farm',{index:i,tool:'hoe'});
    g.dispatch('farm',{index:i,tool:'seeds',seed:'lettuce'});
  }
  assert.equal(g.state.beds[5].cost,price*100);
  g.dispatch('farm',{index:4,tool:'water'});
  assert.deepEqual(g.state.beds.slice(0,6).map(b=>b.water),[0,0,0,1,1,1]);
  g.state.dirt.push(makeStain(g.state,'dust',3.5,.5));
  g.dispatch('scrub',{tool:'broom',points:[[3,.5],[4,.5]]});
  assert.equal(g.state.dirt.length,0);
  roundTrip(g.state);
});
test('price and budget limits, new crop gates, removed plants and consumed seeds',()=>{
  const g=fresh();
  assert.throws(()=>g.dispatch('setPrice',{product:'radish',price:0}));
  assert.throws(()=>g.dispatch('order',{item:'potato',quantity:1}));
  assert.throws(()=>g.dispatch('upgrade',{id:'potato'}));
  plant(g,0,'lettuce',true);
  g.dispatch('farm',{tool:'spade',index:0});
  assert.equal(g.state.stats.waste,(crops.lettuce.seed+market.fertilizer)*100);
  assert.equal(supplyCount(g.state,'lettuce'),start.seeds.lettuce-1);
  g.dispatch('nextDay');
  g.dispatch('upgrade',{id:'potato'});
  g.dispatch('order',{item:'potato',quantity:1});
  assert.throws(()=>g.dispatch('order',{item:'potato',quantity:99}));
  assert.equal(g.state.orders.length,1);
  g.dispatch('nextDay');
  assert.equal(supplyCount(g.state,'potato'),1);
  put(g.state,sections(g.state)[0].id,'radish',g.state.day,8,75);
  g.dispatch('setPrice',{product:'radish',price:market.priceLimit});
  g.dispatch('open');
  advance(g,time.shiftSeconds+10);
  assert.ok(g.state.stats.lost>0);
  assert.equal(used(sections(g.state)[0].lots),8);
  roundTrip(g.state);
});
