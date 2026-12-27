import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeStain } from '../systems/cleaning.js';
import { Game, createGame } from '../systems/engine.js';
import { decode, validate } from '../systems/save.js';
import { places, mature } from '../systems/ranch.js';
import { stock, supplyCount, giveSupply, put, useSupply } from '../systems/inventory.js';
import { capacity, free, used, objects } from '../systems/storage.js';
import { queueHead, arrive } from '../systems/customers.js';
import { procurement } from '../ui/pages.js';
import { cartTotal, purchased, orderLimit, quote, editCart } from '../systems/suppliers.js';
import { entrance, xy, fits, fixture, validLayout, reachable, queueCells } from '../systems/shop.js';
import { assortment, acceptance } from '../systems/demand.js';
import { amount, complete, contractGoods } from '../systems/contracts.js';
import { cashFlow, profit } from '../systems/economy.js';
import { packId, products, plant } from '../data/products.js';
import { crops } from '../data/crops.js';
import { market } from '../data/balance.js';

const day=g=>g.dispatch('nextDay');
const reload=g=>{
  const restored=decode(JSON.stringify(g.state));
  assert.deepEqual(restored,g.state);
  g.state=restored;
};
const upgrade=(g,id)=>g.dispatch('upgrade',{id});
function start(...machines) {
  const g=new Game(createGame(900));
  g.state.cash=200000;
  g.state.turnover=20000;
  while(g.state.day<12) day(g);
  for(const id of ['ranch','potato','orchard','factory','wheat']) upgrade(g,id);
  if(machines.includes('butcher')) upgrade(g,'pigsty');
  if(machines.length>4) upgrade(g,'factoryLand');
  for(const [plot,type] of machines.entries()) {
    upgrade(g,type);
    g.dispatch('installMachine',{id:g.state.factory.machines.at(-1).id,plot});
  }
  return g;
}
function build(g,type,plot) {
  if(!g.state.ranch.buildings.some(b=>b.type===type && !g.state.ranch.plots.includes(b.id))) upgrade(g,type);
  const house=g.state.ranch.buildings.find(b=>b.type===type && !g.state.ranch.plots.includes(b.id)).id;
  g.dispatch('build',{house,plot});
  return house;
}
const load=(g,recipe,inputs=[],extra={})=>g.dispatch('startJob',{
  house:g.state.factory.plots[0],slot:0,recipe,inputs,confirm:true,...extra,
});
const take=(g,product,quantity,from='bag')=>({from,quantity,id:g.state[from].find(l=>l.product===product)?.id});
const output=(g,to='bag')=>g.dispatch('collectJob',{id:g.state.factory.batches[0].id,to});
const care=(g,id,tool)=>g.dispatch('care',{id,tool});

test('schema 6 farm keeps partially milked cow, compost timer, delivered feed and prices',()=>{
  const text=readFileSync(new URL('./fixtures/v6-farm.json',import.meta.url),'utf8');
  const old=JSON.parse(text),s=decode(text),g=new Game(s);
  for(const key of ['day','cash','rng','prices','orders','store','bag','supplies','customers','fixtures','rows'])
    assert.deepEqual(s[key],old[key]);
  for(const [id,q] of Object.entries(old.market.supplies)) assert.deepEqual(s.market.supplies[id],q);
  assert.deepEqual(s.ranch.animals.map(({house,...a})=>a),old.ranch.animals);
  assert.equal(s.ranch.batches[0].house,s.ranch.plots[3]);
  assert.equal(s.ranch.batches[0].day,old.ranch.batches[0].day);
  assert.equal(s.levels.factory+s.levels.pigsty+s.levels.wheat,0);
  assert.equal(s.columns,5);
  reload(g);
  const cow=s.ranch.animals.find(a=>a.type==='cow');
  for(let i=cow.steps;i<3;i++) care(g,cow.id,'milk');
  assert.equal(used(g.state.bag),5);
  day(g);day(g);
  g.dispatch('processBatch',{mode:'collect'});
  assert.equal(supplyCount(g.state,'hay'),13);
  assert.equal(supplyCount(g.state,'fertilizer'),4);
  reload(g);
});

test('multiple independent composters, bulk load and harvest, move and extend in progress',()=>{
  const g=start();
  upgrade(g,'ranchLand');
  const a=build(g,'composter',0),b=build(g,'composter',4);
  g.state.ranch.manure=90;
  const bulk=(house,mode)=>g.dispatch('processBatch',{house,mode});
  bulk(a,'load');
  day(g);
  for(const n of [6,12,24]) {
    g.dispatch('expandHouse',{id:a});
    assert.equal(places(g.state,a),n);
  }
  bulk(b,'load');
  g.dispatch('build',{house:a,plot:2});
  bulk(a,'load');
  assert.equal(places(g.state,b),3);
  assert.equal(g.state.ranch.batches.length,27);
  reload(g);
  day(g);bulk(a,'collect');
  assert.throws(()=>bulk(b,'collect'));
  assert.equal(supplyCount(g.state,'fertilizer'),6);
  day(g);bulk(a,'collect');bulk(b,'collect');
  assert.throws(()=>bulk(a,'collect'));
  assert.equal(g.state.ranch.manure,9);
  assert.equal(supplyCount(g.state,'fertilizer'),30);
  reload(g);
});

test('expanded store preserves rotated stock, register and entrance column, navigation and cart price',()=>{
  const g=start(),s=g.state;
  const f=fixture(s,'large_bin',3);
  s.gear.large_bin++;s.fixtures.push(f);
  f.turn=90;
  put(s,f.sections[0].id,'carrot',s.day,5,1200);
  const coords=t=>t.fixtures.map(x=>x.cell).map(c=>xy(t,c));
  s.dirt.push(makeStain(s,'dust',3.3,1.45,.5));
  const before=coords(s);
  g.dispatch('editCart',{key:'up-room',quantity:1});
  g.dispatch('editCart',{key:'up-widen',quantity:2});
  const total=cartTotal(g.state);
  g.dispatch('purchaseCart',{total,revision:g.state.cart.revision,day:s.day});
  assert.equal(g.state.cash,s.cash-total);
  assert.deepEqual(coords(g.state),before);
  assert.deepEqual(g.state.dirt,s.dirt);
  assert.deepEqual(xy(g.state,entrance(g.state)),[2,4]);
  assert.deepEqual(g.state.fixtures.at(-1).sections,f.sections);
  assert.equal(g.state.fixtures.at(-1).turn,90);
  assert.ok(validLayout(g.state) && queueCells(g.state).slice(2).every(n=>reachable(g.state).has(n)));
  g.dispatch('place',{id:f.id,cell:12,turn:0});
  assert.throws(()=>g.dispatch('place',{id:f.id,cell:13,turn:0}));
  g.dispatch('open');
  assert.throws(()=>upgrade(g,'widen'));
  g.tick();g.tick();g.tick();
  g.dispatch('close');
  assert.throws(()=>upgrade(g,'room'));
  reload(g);
});

test('catalogue keeps temporary limits and consumables, hides permanent unlocks',()=>{
  const g=start();
  for(const key of ['up-factory','up-wheat','up-ranch']) assert.ok(purchased(g.state,key));
  for(const key of ['wheat','hay','hen','up-orchardSlot','up-composter','fridge']) assert.ok(!purchased(g.state,key));
  build(g,'coop',0);
  assert.ok(!purchased(g.state,'up-coop'));
  g.dispatch('order',{item:'kit',quantity:1});
  assert.ok(purchased(g.state,'kit'));
  day(g);
  assert.ok(purchased(g.state,'kit'));
});
test('wheat never covers even the cheapest seed, outputs carry exact costs into daily feed',()=>{
  const g=start('crusher','mill');
  assert.ok(Math.round(crops.wheat.seed*market.bounds[0])>30);
  giveSupply(g.state,'wheat',1,51);
  for(const tool of ['hoe','seeds','water']) g.dispatch('farm',{tool,index:0,seed:'wheat'});
  day(g);g.dispatch('farm',{tool:'water',index:0});day(g);
  g.dispatch('farm',{tool:'basket',index:0});
  assert.equal(used(g.state.bag),20);
  assert.throws(()=>g.dispatch('setPrice',{product:'wheat',price:2}));
  load(g,'crush',[take(g,'wheat',10)]);
  assert.throws(()=>load(g,'crush',[take(g,'wheat',10)]));
  load(g,'grind',[take(g,'wheat',10)],{house:g.state.factory.plots[1]});
  assert.throws(()=>output(g));
  reload(g);
  build(g,'coop',0);build(g,'barn',1);
  for(const item of ['hen','cow']) g.dispatch('order',{item,quantity:1});
  day(g);output(g);output(g);
  assert.deepEqual([supplyCount(g.state,'grain'),supplyCount(g.state,'hay'),used(g.state.bag)],[8,5,7]);
  const cost=g.state.bag[0].cost+g.state.supplies.reduce((n,b)=>n+(b.cost??0),0);
  assert.equal(cost,5100+1900);
  for(const a of g.state.ranch.animals) {
    care(g,a.id,'ration');care(g,a.id,'drink');
  }
  day(g);
  const consumed=g.state.ranch.animals.reduce((n,a)=>n+a.lots[0].cost,0);
  assert.ok(consumed>0);
  assert.equal(g.state.supplies.reduce((n,b)=>n+(b.cost??0),0)+consumed+g.state.bag[0].cost,cost);
  reload(g);
});
test('mixer uses named lots at actual cost and rejects spoiled, animal, packaged or processed goods',()=>{
  const g=start('mixer','mill','packer');
  build(g,'coop',0);
  for(const id of ['eggs','wheat','cowMilk','pork','flour',packId('carrot',5)]) assert.ok(!plant(products[id]));
  for(const id of ['eggs','wheat','flour']) {
    put(g.state,'bag',id,g.state.day,3,200);
    assert.throws(()=>load(g,'mix',[take(g,id,3)]));
  }
  put(g.state,'bag','radish',g.state.day,5,999);
  put(g.state,'store','carrot',g.state.day,7,572);
  const inputs=[take(g,'radish',5),take(g,'carrot',7,'store')];
  g.state.bag.at(-1).age=4;
  assert.throws(()=>load(g,'mix',inputs));
  g.state.bag.at(-1).age=0;
  load(g,'mix',inputs);
  day(g);output(g);
  assert.equal(supplyCount(g.state,'pigFeed'),4);
  assert.equal(Array.from({length:4},()=>useSupply(g.state,'pigFeed')).reduce((a,b)=>a+b),2371);
  reload(g);
});
test('pig housing and maturity, independent care, confirmed processing and one-time cost',()=>{
  const g=start('butcher');
  const a=build(g,'pigsty',0),b=build(g,'pigsty',1);
  g.dispatch('expandHouse',{id:a});
  assert.equal(orderLimit(g.state,'pig'),10);
  g.dispatch('order',{item:'pig',quantity:7});
  g.dispatch('order',{item:'pigFeed',quantity:10});
  const basis=g.state.orders[0].unit*100,feed=g.state.orders[1].unit*100;
  const cash=g.state.cash;
  assert.equal(g.state.stats.purchases,basis*7+feed*10);
  day(g);
  assert.equal(g.state.ranch.animals.at(-1).house,b);
  const animal=g.state.ranch.animals[0].id;
  assert.throws(()=>load(g,'meat',[],{animal}));
  day(g);
  for(let i=0;i<8;i++) {
    for(const tool of ['ration','drink','clean']) care(g,animal,tool);
    day(g);
    reload(g);
  }
  assert.ok(mature(g.state.ranch.animals[0]));
  for(const tool of ['clean']) care(g,animal,tool);
  assert.throws(()=>load(g,'meat',[],{animal,confirm:false}));
  load(g,'meat',[],{animal});
  assert.throws(()=>g.dispatch('care',{id:animal,tool:'sell',confirm:true}));
  assert.throws(()=>load(g,'meat',[],{animal,slot:1}));
  assert.equal(g.state.cash,cash-60);
  assert.equal(profit(g.state.stats),0);
  assert.equal(cashFlow(g.state.stats),-6000);
  reload(g);
  day(g);output(g);
  assert.equal(used(g.state.bag),20);
  assert.equal(g.state.bag.reduce((n,l)=>n+l.cost,0),basis+feed*8+6000);
  assert.ok(!fits(g.state.fixtures[0],g.state.fixtures[0].sections[0],'pork'));
  const cooler=fixture(g.state,'cooler');
  assert.ok(fits(cooler,cooler.sections[0],'offal'));
  reload(g);
});
function pack(g,product,n,inputs) {
  const format=packId(product,n);
  giveSupply(g.state,products[format].format,1,7);
  load(g,'pack',inputs??[take(g,product,n)],{format});
  return format;
}
test('pack and unpack preserve oldest age, compact volume, exact material and content costs at capacity',()=>{
  const g=start('packer');
  put(g.state,'bag','carrot',g.state.day-2,4,451,1.5);
  put(g.state,'store','carrot',g.state.day,6,749);
  const format=pack(g,'carrot',10,[take(g,'carrot',4),take(g,'carrot',6,'store')]);
  const id=g.state.factory.batches[0].id;
  put(g.state,'bag','lettuce',g.state.day,33,403);
  assert.throws(()=>output(g));
  reload(g);
  output(g,'store');
  assert.throws(()=>g.dispatch('collectJob',{id}));
  const lot=g.state.store[0];
  assert.equal(lot.cost,2100);
  assert.equal(lot.age,1.5);
  assert.equal(used(g.state.store),4);
  assert.equal(objects(g.state.store),1);
  const shelf=g.state.fixtures[0].sections[0].id;
  g.dispatch('stock',{product:format,quantity:1,from:'store',to:shelf});
  assert.equal(free(g.state,shelf),4);
  g.dispatch('stock',{product:format,quantity:1,from:shelf,to:'store'});
  day(g);
  g.dispatch('unpack',{id:lot.id,from:'store'});
  assert.equal(g.state.store[0].age,2.5);
  assert.equal(g.state.store[0].cost,1200);
  assert.equal(g.state.stats.waste,900);
  assert.equal(supplyCount(g.state,'sack'),0);
  assert.equal(free(g.state,'store'),capacity(g.state,'store')-10);
  reload(g);
});
test('one package is one scan and contributes the contents to sales, not assortment',()=>{
  const g=start('packer');
  put(g.state,'bag','radish',g.state.day,6,1200);
  const product=pack(g,'radish',5);output(g);
  const s=g.state,parts=s.fixtures[0].sections;
  stock(s,{from:'bag',to:parts[0].id,product,quantity:1});
  stock(s,{from:'bag',to:parts[1].id,product:'radish',quantity:1});
  assert.deepEqual(assortment(s),['radish']);
  assert.ok(acceptance(s,product,50,1,1000)>acceptance(s,product,80,1,1000));
  s.phase='closing';
  arrive(s);
  Object.assign(s.customers[0],{method:'card',wants:['radish'],capacity:1,profile:'business',budget:500});
  s.rng=1200; // Business profile requests 9 units and prefers the discounted pack.
  s.prices[product]=50;
  for(let i=0;i<60&&!queueHead(s);i++) g.tick();
  const c=queueHead(s);
  assert.equal(c.basket[0].product,product);
  assert.equal(c.basket.length,1);
  reload(g);
  g.dispatch('scan',{id:c.id,unit:c.basket[0].unit});
  reload(g);
  g.dispatch('pay',{id:c.id});
  assert.equal(g.state.stats.sold.radish,5);
  assert.equal(g.state.stats.cogs,1900);
  assert.equal(g.state.stats.gardenSales,5000);
  assert.throws(()=>g.dispatch('pay',{id:c.id}));
});
test('shipping area, packed composite order, frozen amount, return and single settlement',()=>{
  const g=start('packer');day(g);
  const o=g.state.contracts.find(o=>o.lines.some(l=>products[l.product].base)),id=o.id;
  const act=(action,extra={})=>g.dispatch('contract',{id,action,...extra});
  act('accept');
  assert.throws(()=>act('ship',{confirm:true}));
  let cost=0;
  for(const l of o.lines) {
    const p=products[l.product];
    if(p.base) {
      for(let i=0;i<l.quantity;i++) {
        put(g.state,'bag',p.base,g.state.day,p.units,342);
        pack(g,p.base,p.units);output(g,'store');
        const lot=g.state.store.at(-1);
        act('reserve',{lot:lot.id,from:'store',quantity:1});
        cost+=lot.cost;
      }
    } else {
      put(g.state,'bag',p.id,g.state.day,l.quantity,971);
      act('reserve',{lot:g.state.bag[0].id,from:'bag',quantity:l.quantity});
      cost+=971;
    }
  }
  const current=()=>g.state.contracts.find(c=>c.id===id);
  assert.ok(complete(current()));
  act('return',{lot:current().lots[0].id,to:'bag'});
  assert.ok(!complete(current()));
  act('reserve',{from:'bag',lot:g.state.bag[0].id,quantity:g.state.bag[0].quantity});
  reload(g);day(g);
  assert.equal(amount(current()),amount(o));
  const cash=g.state.cash;
  act('ship',{confirm:true});
  assert.equal(g.state.cash,cash+amount(o));
  assert.equal(g.state.stats.wholesaleCost,cost);
  assert.equal(g.state.stats.served,0);
  assert.throws(()=>act('ship',{confirm:true}));
  reload(g);
});
test('stale reserved lots expire, overdue order cannot ship, production output also ages',()=>{
  const g=start('packer');day(g);
  const o=g.state.contracts.find(o=>o.lines.length===1),id=o.id;
  const {product,quantity}=o.lines[0];
  g.dispatch('contract',{id,action:'accept'});
  put(g.state,'bag',product,g.state.day,quantity,444);
  g.dispatch('contract',{id,action:'reserve',lot:g.state.bag[0].id,from:'bag',quantity});
  put(g.state,'bag','lettuce',g.state.day-2,5,333);
  pack(g,'lettuce',5);
  day(g);
  assert.equal(g.state.factory.batches.length,0);
  for(let i=0;i<8;i++) {day(g);reload(g);}
  assert.ok(!g.state.contracts.some(x=>x.id===id));
  assert.throws(()=>g.dispatch('contract',{id,action:'ship',confirm:true}));
  assert.equal(g.state.history.reduce((n,e)=>n+e.waste,0),444+333+900);
});
test('malformed machine slots, output costs, duplicate ids and forged packs cannot load',()=>{
  const g=start('packer');
  put(g.state,'bag','carrot',g.state.day,5,555);
  pack(g,'carrot',5);
  for(const damage of [b=>b.slot=9,b=>b.outputs[0].pack.units=200,b=>b.outputs[0].cost++,
    b=>b.id=b.house,b=>b.day++]) {
    const copy=structuredClone(g.state);
    damage(copy.factory.batches[0]);
    assert.throws(()=>validate(copy));
  }
});

test('packed meat keeps its id, age and volume in a cooled section and after dismantling',()=>{
  const g=start('butcher','packer');
  build(g,'pigsty',1);
  g.dispatch('order',{item:'bulkCooler',quantity:1});
  day(g);
  const cooler=g.state.fixtures.at(-1),section=cooler.sections[0].id;
  g.dispatch('place',{id:cooler.id,cell:0,turn:0});
  put(g.state,'store','pork',g.state.day-1,20,10999);
  giveSupply(g.state,'tray',1,8);
  const format=packId('pork',20);
  load(g,'pack',[take(g,'pork',20,'store')],{house:g.state.factory.plots[1],format});
  output(g);
  const id=g.state.bag[0].id;
  assert.throws(()=>g.dispatch('move',{from:'bag',id,quantity:1,to:g.state.fixtures[0].sections[0].id}));
  g.dispatch('move',{from:'bag',id,quantity:1,to:section});
  assert.equal(free(g.state,section),23);
  for(let i=0;i<4;i++) day(g);
  reload(g);
  g.dispatch('dismantle',{id:cooler.id,to:'store'});
  const [box]=g.state.store;
  assert.deepEqual([box.id,box.age,box.quantity,box.cost],[id,2,1,11999]);
  day(g);
  assert.equal(g.state.store.length,0);
  assert.equal(g.state.stats.discarded,20);
  assert.equal(g.state.stats.waste,11999);
  reload(g);
});

test('mature pig buyback charges the piglet and all feed once and precludes processing',()=>{
  const g=start('butcher');
  build(g,'pigsty',1);
  for(const [item,quantity] of [['pig',1],['pigFeed',8]]) g.dispatch('order',{item,quantity});
  const spent=g.state.stats.purchases;
  day(g);
  const animal=g.state.ranch.animals[0].id;
  for(let i=0;i<8;i++) {
    for(const tool of ['ration','drink','clean']) care(g,animal,tool);
    day(g);
  }
  g.dispatch('care',{id:animal,tool:'sell',confirm:true});
  assert.equal(g.state.stats.pigCost,spent);
  assert.equal(profit(g.state.stats),51000-spent);
  assert.throws(()=>load(g,'meat',[],{animal}));
  reload(g);
});

test('expired contract releases its obligation, preserves long-lived lots and cannot pay',()=>{
  const g=start('mill');
  let o;
  for(let i=0;i<60&&!o;i++) {
    day(g);
    o=g.state.contracts.find(c=>c.day===g.state.day && c.lines[0].product==='flour');
  }
  assert.ok(o);
  const id=o.id,quantity=o.lines[0].quantity;
  g.dispatch('contract',{id,action:'accept'});
  put(g.state,'bag','flour',g.state.day,quantity,778);
  const lot=g.state.bag[0].id,cash=g.state.cash;
  g.dispatch('contract',{id,action:'reserve',lot,quantity,from:'bag'});
  while(g.state.day<=o.due) day(g);
  assert.equal(g.state.contracts.find(c=>c.id===id).status,'expired');
  assert.throws(()=>g.dispatch('contract',{id,action:'ship',confirm:true}));
  reload(g);
  g.dispatch('contract',{id,action:'return',lot,to:'store'});
  assert.equal(g.state.cash,cash);
  assert.ok(!g.state.contracts.some(c=>c.id===id));
  assert.equal(g.state.store[0].cost,778);
  assert.equal(g.state.store[0].age,6);
  assert.equal(used(g.state.store),quantity);
  reload(g);
});

test('offers require an actual producer, stock or a maturing animal within the delivery window',()=>{
  const g=start('butcher');
  build(g,'barn',0);
  build(g,'pigsty',1);
  const offered=()=>contractGoods(g.state).map(p=>p.id);
  assert.deepEqual(offered().sort(),['carrot','lettuce','potato','radish']);
  for(const item of ['pig','goat']) g.dispatch('order',{item,quantity:1});
  day(g);
  assert.ok(offered().includes('goatMilk'));
  assert.ok(!offered().includes('cowMilk') && !offered().includes('pork'));
  const id=g.state.ranch.animals.find(a=>a.type==='pig').id;
  giveSupply(g.state,'pigFeed',4,27);
  for(let i=0;i<4;i++) {
    for(const tool of ['ration','drink','clean']) care(g,id,tool);
    day(g);
  }
  assert.ok(!offered().includes('pork')); // Feed ordered now cannot support tonight.
  giveSupply(g.state,'pigFeed',1,27);
  assert.ok(offered().includes('pork'));
  reload(g);
});

test('industrial crops require production for new unlocks, not for legacy seed orders',()=>{
  const g=new Game(createGame(900));
  g.state.cash=200000;
  g.state.turnover=20000;
  while(g.state.day<6) day(g);
  const ids=['wheat','sugarBeet','sunflower'];
  for(const id of ids) {
    assert.match(quote(g.state,id).reason,/Производство/);
    assert.throws(()=>editCart(g.state,{key:'up-'+id,quantity:1}),/Производство/);
    assert.throws(()=>upgrade(g,id),/Производство/);
    assert.equal(orderLimit(g.state,id),0);
  }
  upgrade(g,'potato');
  upgrade(g,'orchard');
  upgrade(g,'factory');
  for(const id of ids) upgrade(g,id);
  g.state.levels.factory=0;
  reload(g);
  for(const id of ids) {
    assert.equal(quote(g.state,id).reason,'');
    g.dispatch('order',{item:id,quantity:1});
  }
  reload(g);
});

test('procurement lists starter equipment and plots before advanced purchases',()=>{
  const s=createGame(52);
  for(const [category,first,last] of [['trade','shelf','industrialFridge'],['livestock','up-ranch','up-ranchLand'],['farm','up-orchard','up-treeField'],['factory','up-mill','up-pastaWorks']]) {
    const html=procurement(s,{category,showBought:true});
    const index=id=>html.indexOf('data-action="buy:'+id+'"');
    assert.ok(index(first)>=0 && index(first)<index(last),category);
  }
});
