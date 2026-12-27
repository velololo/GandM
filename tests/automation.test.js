import { retailStats } from '../systems/economy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, Game } from '../systems/engine.js';
import { decode, validate } from '../systems/save.js';
import { migrateV3, migrateV4, migrateV5, migrateV6 } from '../systems/migrations.js';
import { queueHead } from '../systems/customers.js';
import { serviceCell, registerCell, threshold, blocked, occupant, reachable, entrance, neighbors } from '../systems/shop.js';
import { expandHouse, build, careWarning, places, feedReport, readyCount, hygiene, admit, vacancies } from '../systems/ranch.js';
import { supplyCount, makeSupply, giveSupply, put } from '../systems/inventory.js';
import { makeStain, cleanliness } from '../systems/cleaning.js';
import { toolPaths, wholesale } from '../data/balance.js';
import { toolLevel } from '../data/equipment.js';
import { units } from '../data/products.js';
import { schedule, forecastSupply, commitments } from '../systems/planning.js';
import { contract, complete, fresh, refreshContracts } from '../systems/contracts.js';
import { nextID } from '../systems/utils.js';
import { install, upgrade } from '../systems/progression.js';
import { farm as cultivate } from '../systems/farming.js';
import { tend } from '../systems/orchard.js';
import { buildings, species } from '../data/ranch.js';
import { nextDay, prepareFarm } from '../systems/time.js';

function farm() {
  const s=createGame(12);
  s.cash=200000;
  s.turnover=50000;
  while(s.day<16) nextDay(s);
  upgrade(s,{id:'ranch'});
  s.contracts=[];
  return s;
}
function house(s,type) {
  upgrade(s,{id:type});
  const id=s.ranch.buildings.at(-1).id;
  build(s,{house:id,plot:s.ranch.plots.indexOf(null)});
  return id;
}
function automate(s) {
  for(const path of Object.values(toolPaths)) for(const item of path) install(s,item,1);
}
function restore(s) {
  const r=decode(JSON.stringify(s));
  assert.deepEqual(r,s);
  return r;
}
function line(product,quantity,minLife=2) {
  return {product,quantity,minLife,reference:quantity*100,payment:quantity*80};
}
function offer(s,lines,age=0) {
  const day=s.day-age;
  return {id:nextID(s),day,client:wholesale.clients[0],lines,status:'offer',lots:[],
    acceptBy:day+wholesale.acceptDays-1,due:day+wholesale.leadDays};
}
const possible=(s,lines,days=5)=>!!schedule(s,forecastSupply(s),{lines,lots:[],due:s.day+days});

test('schema 7 moves an open cash receipt and next customer without touching money or claims',()=>{
  let s=JSON.parse(readFileSync(new URL('fixtures/v3-queue.json',import.meta.url)));
  for(const migrate of [migrateV3,migrateV4,migrateV5,migrateV6]) s=migrate(s);
  s.phase='open';
  const g=new Game(decode(JSON.stringify(s)));
  assert.equal(g.state.version,16);
  for(const e of [...s.history,s.stats]) Object.assign(e,retailStats());
  assert.equal(g.state.customers[0].cell,serviceCell(g.state));
  assert.equal(g.state.customers[1].cell,threshold(g.state));
  for(const k of ['fixtures','stats','history','rng','sequence','cash','turnover','orders']) assert.deepEqual(g.state[k],s[k]);
  const receipts=state=>state.customers.map(({cell,...rest})=>rest);
  assert.deepEqual(receipts(g.state),receipts(s));
  const {id}=queueHead(restore(g.state));
  g.dispatch('change',{id,note:5});
  g.dispatch('pay',{id});
  assert.equal(g.state.cash,s.cash+24);
  g.tick();
  assert.equal(queueHead(restore(g.state)).id,s.customers[1].id);
  assert.throws(()=>g.dispatch('pay',{id}));
  assert.equal(g.state.cash,s.cash+24);
});

test('schema 7 converts only existing houses and tools, keeps impossible reserved shipment cancellable',()=>{
  const s=farm(),coop=house(s,'coop'),barn=house(s,'barn');
  s.version=7;
  s.register=18;
  s.levels.coopPlus=s.levels.barnPlus=s.gear.sprinkler=s.gear.kit=1;
  admit(s,'cow',720);
  Object.assign(s.ranch.animals[0],{name:'Луна',food:2,cost:2800,water:2,manure:2});
  const order=offer(s,[line('cowMilk',12)]);
  order.status='active';
  put(s,'bag','cowMilk',s.day,1,25);
  order.lots=s.bag.splice(0);
  s.contracts.push(order);
  const g=new Game(decode(JSON.stringify(s)));
  assert.deepEqual(g.state.ranch.animals,s.ranch.animals);
  assert.equal(places(g.state,barn),4);
  assert.equal(places(g.state,coop),8);
  assert.equal(toolLevel(g.state,'shop'),2);
  assert.equal(toolLevel(g.state,'irrigation'),2);
  assert.ok(Object.values(toolPaths).every(([,id])=>!g.state.gear[id]));
  assert.equal(places(g.state,house(g.state,'barn')),2);
  assert.equal(places(g.state,house(g.state,'coop')),4);
  const cash=g.state.cash;
  g.dispatch('contract',{id:order.id,action:'cancel'});
  assert.deepEqual(restore(g.state).contracts[0].lots,order.lots);
  const spoiled=restore(g.state);
  nextDay(spoiled);
  assert.ok(restore(spoiled).contracts.some(o=>o.id===order.id));
  nextDay(spoiled);
  assert.ok(!restore(spoiled).contracts.some(o=>o.id===order.id));
  assert.equal(spoiled.stats.waste,25);
  g.dispatch('contract',{id:order.id,action:'return',lot:order.lots[0].id,to:'store'});
  assert.equal(g.state.cash,cash);
  assert.equal(g.state.store[0].cost,25);
  restore(g.state);
});

test('four independent capacity levels, pending arrivals, compatible moves and over twelve plots',()=>{
  const s=farm(),a=house(s,'coop'),b=house(s,'coop'),c=house(s,'barn'),d=house(s,'barn');
  const g=new Game(s);
  for(let i=2;i<=4;i++) {
    for(const id of [a,c]) g.dispatch('expandHouse',{id});
    assert.deepEqual([a,b,c,d].map(h=>places(g.state,h)),[4*i,4,2*i,2]);
  }
  assert.throws(()=>g.dispatch('expandHouse',{id:a}));
  for(const item of ['hen','cow','goat']) g.dispatch('order',{item,quantity:1});
  assert.equal(vacancies(g.state,'barn'),8);
  g.dispatch('nextDay');
  for(const animal of g.state.ranch.animals) {
    const id=animal.id;
    g.dispatch('care',{id,tool:'name',name:'Фиалка'});
    const target=animal.type==='hen'?b:d;
    assert.throws(()=>g.dispatch('care',{id,tool:'move',house:target===b?d:b}));
    g.dispatch('care',{id,tool:'move',house:target});
    assert.equal(g.state.ranch.animals.find(x=>x.id===id).name,'Фиалка');
  }
  assert.equal(g.state.ranch.animals.filter(x=>x.house===d).length,2);
  for(let i=0;i<6;i++) g.dispatch('upgrade',{id:'ranchLand'});
  for(let i=0;i<10;i++) house(g.state,'coop');
  assert.equal(places(g.state,'coop'),60);
  restore(g.state);
});

test('tier II groups care within one building, cleaning transfers only actual manure',()=>{
  const s=farm();
  house(s,'coop');house(s,'coop');
  for(let i=0;i<5;i++) admit(s,'hen',125);
  for(const [i,a] of s.ranch.animals.entries()) Object.assign(a,{dirt:[1,2,3],litter:[1,1,1],manure:i});
  giveSupply(s,'grain',5,9);
  for(const id of ['stableKit','pipe','dispenser']) install(s,id,1);
  const g=new Game(s);
  for(const tool of ['clean','clean','ration','drink']) g.dispatch('care',{id:s.ranch.animals[0].id,tool});
  assert.equal(g.state.ranch.manure,6);
  assert.ok(g.state.ranch.animals.slice(0,4).every(a=>a.food && a.water && hygiene(a)===100));
  assert.deepEqual(g.state.ranch.animals[4],s.ranch.animals[4]);
  restore(g.state);
});

test('tier gates enforce separate deliveries and prevent duplicate payment or free automation',()=>{
  const g=new Game(createGame());
  assert.throws(()=>g.dispatch('order',{item:'robot',quantity:1}));
  g.state=farm();
  for(const tier of [0,1]) {
    for(const [name,path] of Object.entries(toolPaths)) {
      const item=path[tier];
      g.dispatch('order',{item,quantity:1});
      const money=g.state.cash;
      assert.throws(()=>g.dispatch('order',{item,quantity:1}));
      if(!tier) assert.throws(()=>g.dispatch('order',{item:path[1],quantity:1}));
      assert.equal(toolLevel(g.state,name),tier+1);
      assert.equal(g.state.cash,money);
    }
    restore(g.state);
    g.dispatch('nextDay');
  }
  for(const name of Object.keys(toolPaths)) assert.equal(toolLevel(g.state,name),3);
  const invalid=structuredClone(g.state);
  invalid.gear.kit=0;
  assert.throws(()=>validate(invalid));
  restore(g.state);
});

test('automatic care accounts for bought and manufactured feed once, shortages, opt-out and later deliveries',()=>{
  const s=farm();
  automate(s);
  const barn=house(s,'barn'),coop=house(s,'coop');
  house(s,'pigsty');
  for(const [id,price] of [['cow',720],['goat',480],['hen',125],['pig',190]]) admit(s,id,price);
  for(const a of s.ranch.animals) Object.assign(a,{dirt:[6,6,6],litter:[5,5,5],manure:2});
  giveSupply(s,'hay',1,14);
  makeSupply(s,'hay',1,327);
  giveSupply(s,'pigFeed',1,27);
  giveSupply(s,'grain',1,9);
  const g=new Game(s);
  g.dispatch('care',{id:s.ranch.animals[0].id,tool:'ration'});
  g.dispatch('toggleFeed',{house:coop});
  g.dispatch('order',{item:'hay',quantity:3});
  assert.match(careWarning(g.state),/не хватает 1/);
  assert.equal(feedReport(g.state).find(r=>r.item==='hay').daily,3);
  g.state=restore(g.state);
  g.dispatch('nextDay');
  assert.deepEqual(g.state.ranch.animals.map(readyCount),[5,0,0,0]);
  assert.equal(g.state.history.at(-1).consumedFeed,1727+2700);
  assert.equal(g.state.ranch.animals[0].lots[0].cost,1727);
  assert.equal(g.state.ranch.animals[3].growth,100);
  assert.equal(g.state.ranch.manure,12); // 8 existing + cow and pig
  assert.equal(supplyCount(g.state,'grain'),1);
  assert.equal(supplyCount(g.state,'hay'),0);
  assert.deepEqual(g.state.ranch.animals.map(a=>a.food),[2,1,0,0]);
  assert.ok(g.state.news.some(n=>n.text.includes('не хватает')));
  g.dispatch('toggleFeed',{house:coop});
  g.state=restore(g.state);
  g.dispatch('nextDay');
  assert.deepEqual(g.state.ranch.animals.map(readyCount),[5,3,2,0]);
  assert.equal(g.state.ranch.manure,16); // cow, goat and hen
  assert.equal(places(g.state,barn),2);
  assert.equal(supplyCount(g.state,'hay'),0);
  restore(g.state);
});

test('irrigation restores water after growth on later beds and trees, skips ripe and empty plots',()=>{
  const s=farm();
  automate(s);
  for(const id of ['beds','potato','orchard','orchardLand']) upgrade(s,{id});
  const b=s.beds.at(-1),t=s.orchard.at(-1);
  Object.assign(b,{crop:'carrot',tilled:true});
  Object.assign(t,{tree:'apple',tilled:true});
  nextDay(s);
  assert.equal(b.growth,1);
  assert.equal(t.progress,1);
  assert.equal(b.water,1);
  assert.equal(t.water,1);
  assert.ok(s.beds.slice(0,-1).every(p=>!p.water) && s.orchard.slice(0,-1).every(p=>!p.water));
  restore(s);
  for(let i=0;i<4;i++) nextDay(s);
  assert.equal(t.progress,5);
  assert.equal(b.growth,2);
  assert.equal(t.cycles,0);
  assert.equal(t.water+b.water,0);
  restore(s);
});

test('robot navigates expanded shop only on game ticks and finishes inaccessible dirt on closing',()=>{
  const s=farm();
  automate(s);
  for(const id of ['room','widen']) upgrade(s,{id});
  assert.ok(registerCell(s)>=s.rows*s.columns);
  assert.ok(!blocked(s).has(18) && !occupant(s,18));
  for(const [i,type] of ['trash','dust','prints','spot'].entries()) s.dirt.push(makeStain(s,type,i+.5,.5));
  s.dirt.push(makeStain(s,'dust',1.5,1.5));
  s.phase='open';
  s.nextArrival=150;
  const g=new Game(s);
  let prev=entrance(s);
  for(let i=0;i<18;i++) {
    g.tick();
    assert.ok(prev===s.robot || neighbors(s,prev).includes(s.robot));
    assert.ok(reachable(s).has(s.robot));
    prev=s.robot;
    restore(s);
  }
  assert.equal(cleanliness(s),100);
  s.dirt.push(makeStain(s,'dust',1.5,1.5));
  g.dispatch('close');
  assert.equal(cleanliness(g.state),100);
  g.dispatch('nextDay');
  assert.equal(g.state.robot,null);
});

test('simultaneous fresh milk is bounded by the herd, effective age, cold capacity and reservations',()=>{
  const s=farm();
  house(s,'barn');
  for(let i=0;i<2;i++) admit(s,'cow',720);
  giveSupply(s,'hay',40,14);
  assert.ok(possible(s,[line('cowMilk',10)]));
  assert.ok(!possible(s,[line('cowMilk',12)]));
  assert.ok(!possible(s,[line('cowMilk',21,1)]));
  install(s,'fridge',1);
  assert.ok(!possible(s,[line('cowMilk',21,1)])); // Unplaced.
  const fridge=s.fixtures.at(-1);
  fridge.cell=0;
  assert.ok(possible(s,[line('cowMilk',21,1)]));
  assert.ok(!possible(s,[line('cowMilk',11)]));
  const part=fridge.sections[0];
  put(s,part.id,'cowMilk',s.day-1,8,900,.25);
  assert.ok(!fresh(part.lots[0],line('cowMilk',1)));
  assert.ok(!possible(s,[line('cowMilk',1)],0));
  const active=offer(s,[line('cowMilk',10)],4);
  active.status='active';
  s.contracts.push(active);
  assert.ok(!schedule(s,commitments(s),{lots:[],due:s.day+1,lines:[line('cowMilk',1)]}));
  assert.ok(schedule(s,commitments(s),{lots:[],due:s.day+2,lines:[line('cowMilk',10)]}));
  restore(s);
});

test('generated milk and packs never require more than two cows can supply at full freshness',t=>{
  const s=farm();
  house(s,'barn');
  for(let i=0;i<2;i++) admit(s,'cow',720);
  for(const id of ['beds','beds','beds','potato','orchard','factory','packer']) upgrade(s,{id});
  s.factory.plots[0]=s.factory.machines[0].id;
  let samples=0,packed=0;
  for(let i=1;i<=200;i++) {
    s.contracts=[];
    s.rng=Math.imul(i,2654435761)>>>0;
    refreshContracts(s);
    for(const o of s.contracts) {
      assert.ok(possible(s,o.lines));
      for(const l of o.lines) if(l.product.startsWith('cowMilk')) {
        samples++;
        if(units(l.product)>1) packed++;
        assert.ok(l.quantity*units(l.product)<=10 && l.minLife===2);
      }
    }
  }
  assert.ok(samples>60 && packed>15);
  t.diagnostic('Cow milk lines: '+samples+', including '+packed+' packaged');
});

test('one plot, one pig, cold stock and machine time cannot be promised twice',()=>{
  const s=farm();
  for(const b of s.beds.slice(1)) Object.assign(b,{tilled:true,crop:'carrot'});
  assert.ok(!possible(s,[line('radish',6),line('lettuce',4)],1));
  assert.ok(possible(s,[line('radish',6)],1));
  house(s,'pigsty');
  for(const id of ['potato','orchard','factory','butcher']) upgrade(s,{id});
  admit(s,'pig',190);
  Object.assign(s.ranch.animals[0],{growth:800,weight:98});
  assert.ok(!possible(s,[line('pork',1)]));
  s.factory.plots[0]=s.factory.machines[0].id;
  assert.ok(!possible(s,[line('pork',1)],0));
  assert.ok(possible(s,[line('pork',12),line('offal',3)],1));
  assert.ok(!possible(s,[line('pork',13)]));
  const first=offer(s,[line('pork',12)]),second=offer(s,[line('pork',1)]);
  s.contracts.push(first,second);
  contract(s,{id:first.id,action:'accept'});
  assert.ok(!s.contracts.includes(second));
  restore(s);
});

test('prepare only collects display batches on request, settlement remains archived across days',()=>{
  const s=farm(),part=s.fixtures[0].sections[0];
  put(s,part.id,'radish',s.day,4,600);
  put(s,'store','radish',s.day,2,360);
  const o=offer(s,[line('radish',5)]);
  s.contracts.push(o);
  contract(s,{id:o.id,action:'accept'});
  part.lots[0].reserved=1;
  contract(s,{id:o.id,action:'prepare'});
  assert.equal(part.lots[0].quantity,4);
  assert.equal(o.lots[0].quantity,2);
  assert.ok(!complete(o));
  contract(s,{id:o.id,action:'prepare',includeDisplays:true});
  assert.ok(complete(o));
  assert.equal(part.lots[0].reserved,1);
  assert.equal(part.lots[0].quantity,1);
  part.lots[0].reserved=0;
  const cash=s.cash;
  contract(s,{id:o.id,action:'ship',confirm:true});
  nextDay(s);
  assert.equal(s.cash,cash+400);
  assert.equal(restore(s).contracts[0].status,'completed');
  assert.throws(()=>contract(s,{id:o.id,action:'ship',confirm:true}));
});

test('two full-freshness packs can actually ship from two cows in one day without a fridge',()=>{
  const s=farm();
  house(s,'barn');
  for(let i=0;i<2;i++) admit(s,'cow',720);
  for(const id of ['potato','orchard','factory','packer']) upgrade(s,{id});
  const machine=s.factory.machines[0].id;
  s.factory.plots[0]=machine;
  giveSupply(s,'hay',4,14);
  const o=offer(s,[line('cowMilk-pack-5',2)]);
  s.contracts.push(o);
  const g=new Game(s);
  g.dispatch('contract',{id:o.id,action:'accept'});
  g.dispatch('order',{item:'milkBox',quantity:2});
  for(const a of s.ranch.animals) for(const tool of ['ration','drink']) g.dispatch('care',{id:a.id,tool});
  g.dispatch('nextDay');
  for(const a of s.ranch.animals) {
    for(let i=0;i<3;i++) g.dispatch('care',{id:a.id,tool:'milk'});
    g.dispatch('startJob',{house:machine,slot:0,recipe:'pack',format:'cowMilk-pack-5',confirm:true,
      inputs:[{from:'bag',id:g.state.bag[0].id,quantity:5}]});
    g.dispatch('collectJob',{id:g.state.factory.batches[0].id,to:'store'});
  }
  g.dispatch('contract',{id:o.id,action:'prepare'});
  g.dispatch('contract',{id:o.id,action:'returnAll',to:'bag'});
  assert.equal(restore(g.state).bag.length,2);
  g.dispatch('contract',{id:o.id,action:'prepare'});
  g.dispatch('contract',{id:o.id,action:'ship',confirm:true});
  assert.equal(g.state.stats.sold.cowMilk,10);
  assert.equal(g.state.stats.shipped,1);
  restore(g.state);
});

test('trees, current growth, zero funds and free space bound harvest projections',()=>{
  const s=farm();
  upgrade(s,{id:'potato'});
  upgrade(s,{id:'orchard'});
  const t=s.orchard[0];
  Object.assign(t,{tree:'apple',tilled:true,progress:3,age:3});
  assert.ok(!possible(s,[line('apple',1)],1));
  assert.ok(possible(s,[line('apple',8)],2));
  assert.ok(!possible(s,[line('apple',9)],2));
  s.cash=0;
  s.supplies=[];
  assert.ok(!possible(s,[line('carrot',1)]));
  Object.assign(s.beds[0],{crop:'carrot',tilled:true,growth:1});
  assert.ok(possible(s,[line('carrot',8)],1));
  put(s,'bag','radish',s.day,36,0);
  put(s,'store','radish',s.day,72,0);
  assert.ok(!possible(s,[line('carrot',1)],1));
  assert.ok(possible(s,[line('radish',108)],0));
  restore(s);
});

test('one mill can use two slots per day, with running jobs and their output counted once',()=>{
  const s=farm();
  for(const id of ['potato','orchard','factory','wheat','mill']) upgrade(s,{id});
  const machine=s.factory.machines[0].id;
  s.factory.plots[0]=machine;
  put(s,'store','wheat',s.day,40,1200);
  assert.ok(!possible(s,[line('flour',15)],1));
  assert.ok(possible(s,[line('flour',28)],2));
  const g=new Game(s);
  for(const slot of [0,1]) g.dispatch('startJob',{house:machine,slot,recipe:'grind',confirm:true,
    inputs:[{from:'store',id:s.store[0].id,quantity:10}]});
  assert.ok(!possible(g.state,[line('flour',1)],0));
  assert.ok(possible(g.state,[line('flour',14)],1));
  assert.ok(!possible(g.state,[line('flour',15)],1));
  assert.ok(possible(g.state,[line('flour',28)],2));
  restore(g.state);
});

test('a full 64-plot ranch produces once per day, with no side effects from repeated planning',()=>{
  const s=farm();
  s.cash=5000000;
  automate(s);
  for(let i=0;i<30;i++) upgrade(s,{id:'ranchLand'});
  for(let i=0;i<64;i++) {
    const id=house(s,'coop');
    for(let j=0;j<3;j++) expandHouse(s,{id});
  }
  assert.equal(places(s,'coop'),1024);
  for(let i=0;i<1024;i++) admit(s,'hen',125);
  giveSupply(s,'grain',2048,9);
  nextDay(s);
  const plan=forecastSupply(s),original=structuredClone(plan);
  for(let i=0;i<2;i++) assert.ok(schedule(s,plan,{lots:[],due:s.day+3,lines:[line('eggs',12)]}));
  assert.deepEqual(plan,original);
  nextDay(s);
  assert.equal(s.ranch.manure,2048);
  assert.equal(s.history.at(-1).consumedFeed,1024*900);
  assert.equal(supplyCount(s,'grain'),0);
  assert.ok(s.ranch.animals.every(a=>readyCount(a)===4 && a.mood===100));
  restore(s);
});

test('automatic rations use house and stall order, skipping incomplete rations without losing cost',()=>{
  const s=farm();
  automate(s);
  house(s,'barn');house(s,'barn');
  for(const type of ['cow','cow','goat']) admit(s,type,type==='cow'?720:480);
  s.ranch.animals.reverse();
  makeSupply(s,'hay',2,311);
  giveSupply(s,'hay',1,14);
  assert.match(careWarning(s),/не хватает 2/);
  nextDay(s);
  assert.deepEqual(s.ranch.animals.map(readyCount),[3,0,5]);
  assert.deepEqual(s.ranch.animals.map(a=>a.expenses),[1400,0,311]);
  assert.equal(supplyCount(s,'hay'),0);
  assert.equal(restore(s).history.at(-1).consumedFeed,1711);
});

test('one slot of fresh eggs in an occupied nest requires space for both dated lots',()=>{
  const s=farm();
  house(s,'coop');admit(s,'hen',125);
  s.ranch.animals[0].lots=[{day:s.day-4,quantity:2,cost:900},{day:s.day,quantity:2,cost:900}];
  put(s,'bag','radish',s.day,34,0);
  put(s,'store','radish',s.day,72,0);
  assert.ok(!possible(s,[line('eggs',2)],0));
  s.bag[0].quantity-=2;
  assert.ok(possible(s,[line('eggs',2)],0));
  assert.ok(possible(s,[line('eggs',4,1)],0));
  restore(s);
});

// Exported from v0.5.0 (d1ae8a0), day 14, with a partially scanned card purchase.
test('a live 0.5.0 shop, mill, compost, pending goat and wholesale reserve migrate together',()=>{
  const text=readFileSync(new URL('fixtures/v7-shift.json',import.meta.url),'utf8');
  const old=JSON.parse(text),s=decode(text);
  for(const e of [...old.history,old.stats]) Object.assign(e,retailStats());
  for(const m of old.factory.machines) m.level=0;
  for(const key of ['day','cash','rng','sequence','stats','history','turnover','bag','store','supplies',
      'orders','prices','fixtures','rows','columns','dirt','factory','orchard','beds','contracts'])
    assert.deepEqual(s[key],old[key],key);
  for(const key of ['plots','animals','batches','manure']) assert.deepEqual(s.ranch[key],old.ranch[key]);
  assert.deepEqual(s.customers.map(c=>({...c,cell:null})),old.customers.map(c=>({...c,cell:null})));
  assert.equal(places(s,'coop'),8);
  assert.equal(places(s,'barn'),4);
  const g=new Game(restore(s));
  const {id,basket,scanned}=queueHead(s);
  assert.equal(scanned,1);
  assert.equal(basket.length,3);
  for(const {unit} of basket.slice(scanned)) g.dispatch('scan',{id,unit});
  g.dispatch('pay',{id});
  assert.equal(g.state.cash,old.cash+24);
  g.state=restore(g.state);
  assert.throws(()=>g.dispatch('pay',{id}));
  g.dispatch('close');
  for(let i=0;i<200 && g.state.customers.length;i++) g.tick();
  assert.equal(g.state.customers.length,0);
  assert.equal(g.state.cash,old.cash+24);
  g.dispatch('nextDay');
  assert.equal(g.state.ranch.animals.at(-1).type,'goat');
  g.dispatch('collectJob',{id:s.factory.batches[0].id,to:'store'});
  assert.equal(g.state.store.find(l=>l.product==='flour').quantity,7);
  assert.equal(g.state.contracts.find(o=>o.status==='active').lots[0].quantity,3);
  g.dispatch('nextDay');
  g.dispatch('processBatch',{mode:'collect'});
  assert.equal(restore(g.state).ranch.batches.length,0);
});

test('fresh offal due with a later harvest needs a full ration before tomorrow’s processing',()=>{
  const s=farm();
  house(s,'pigsty');
  for(const id of ['potato','orchard','factory','butcher']) upgrade(s,{id});
  s.factory.plots[0]=s.factory.machines[0].id;
  admit(s,'pig',190);
  Object.assign(s.ranch.animals[0],{growth:800,weight:98});
  const combined=[line('offal',3),line('carrot',8)];
  assert.ok(possible(s,[combined[0]],1));
  assert.ok(!possible(s,combined,2)); // Delivery tomorrow misses tonight's feeding.
  giveSupply(s,'pigFeed',1,27);
  assert.ok(possible(s,combined,2));
  restore(s);
});

test('auto-water covers planting, repeat harvest and fallen fruit without advancing growth',()=>{
  let s=farm();
  automate(s);
  for(const id of ['potato','orchard','tree-raspberry','tomato']) upgrade(s,{id});
  giveSupply(s,'tomato',1,64);
  for(const tool of ['hoe','seeds']) cultivate(s,{index:0,tool,seed:'tomato'});
  for(const [index,species] of ['apple','raspberry'].entries()) {
    giveSupply(s,'sapling-'+species,1,205);
    for(const tool of ['dig','saplings']) tend(s,{index,tool,species});
  }
  for(let i=0;i<5;i++) {
    prepareFarm(s);
    assert.deepEqual(s.orchard.slice(0,2).map(p=>[p.water,p.progress,p.age]),[[1,i,i],[1,i%4,i]]);
    assert.equal(s.beds[0].growth,i%3);
    assert.equal(s.beds[0].water,1);
    s=restore(s);
    nextDay(s);
    if(i===2) cultivate(s,{index:0,tool:'basket'});
    if(i===3) tend(s,{index:1,tool:'basket'});
  }
  assert.equal(s.orchard[1].cycles,1);
  assert.equal(s.orchard[0].water,0);
  for(let i=0;i<3;i++) nextDay(s);
  assert.deepEqual(s.orchard.slice(0,2).map(p=>[p.water,p.progress,p.cycles]),[[1,0,1],[1,0,2]]);
  restore(s);
});

for(const type of ['coop','barn','pigsty']) test(type+': morning care at each upgrade, incl. last stall',()=>{
  let s=farm();
  const id=house(s,type);
  automate(s);
  for(const [level,n] of buildings[type].sizes.entries()) {
    if(level) expandHouse(s,{id});
    while(s.ranch.animals.length<n) {
      const kind=type==='coop'?'hen':type==='pigsty'?'pig':s.ranch.animals.length%2?'goat':'cow';
      admit(s,kind,species[kind].cost);
    }
    const before=s.ranch.manure;
    let manure=0,expense=0;
    for(const a of s.ranch.animals) {
      const spec=species[a.type];
      manure+=spec.manure;
      expense+=spec.ration*700;
      giveSupply(s,spec.feed,2*spec.ration,7);
    }
    prepareFarm(s);
    const prepared=structuredClone(s);
    prepareFarm(s);
    assert.deepEqual(s,prepared);
    nextDay(s);
    s=restore(s);
    assert.equal(s.ranch.manure,before+manure);
    assert.equal(s.history.at(-1).consumedFeed,expense);
    assert.equal(s.stats.consumedFeed,0);
    for(const a of s.ranch.animals) {
      const spec=species[a.type];
      assert.deepEqual([hygiene(a),a.manure,...a.dirt,...a.litter],[100,0,0,0,0,0,0,0]);
      assert.deepEqual([a.mood,a.food,a.cost,a.water],[100,spec.ration,700*spec.ration,spec.water]);
    }
    const morning=structuredClone(s);
    prepareFarm(s);
    assert.deepEqual(s,morning);
    nextDay(s);
    assert.equal(s.ranch.manure,before+2*manure);
    assert.equal(s.history.at(-1).consumedFeed,expense);
    assert.ok(s.ranch.animals.every(a=>a.food===0 && a.cost===0 && hygiene(a)===100));
    assert.match(s.news[0].text,/не хватает/);
  }
});

test('same delivery of livestock, gear and feed supplies only the new day in either order',()=>{
  for(const reversed of [false,true]) {
    const s=farm();
    house(s,'barn');
    for(const item of ['pipe','stableKit','dispenser']) install(s,item,1);
    const g=new Game(s);
    const order=['autoDrink','autoClean','autoFeed','cow','hay'];
    for(const item of reversed?order.reverse():order)
      g.dispatch('order',{item,quantity:item==='hay'?4:1});
    const cost=g.state.orders.find(o=>o.item==='hay').unit*200;
    g.dispatch('nextDay');
    for(let i=0;i<3;i++) {
      const s=g.state=restore(g.state),a=s.ranch.animals[0];
      assert.equal(s.ranch.manure,2*i);
      assert.equal(s.history.at(-1).consumedFeed,i?cost:0);
      assert.equal(a.expenses,cost*i);
      assert.equal(readyCount(a),i?5:0);
      assert.equal(a.food,i<2?2:0);
      assert.equal(a.cost,i<2?cost:0);
      assert.equal(supplyCount(s,'hay'),i?0:2);
      assert.equal(a.water,2);
      prepareFarm(s);
      g.dispatch('nextDay');
    }
    assert.equal(g.state.ranch.animals[0].mood,0);
    assert.equal(g.state.history.at(-1).consumedFeed,0);
    assert.equal(g.state.ranch.manure,4);
    g.dispatch('order',{item:'hay',quantity:2});
    g.dispatch('nextDay');
    const a=g.state.ranch.animals[0];
    assert.deepEqual([a.mood,readyCount(a),a.food,a.water],[0,0,2,2]);
    assert.doesNotMatch(g.state.news[0].text,/не хватает/);
    g.dispatch('nextDay');
    assert.equal(readyCount(g.state.ranch.animals[0]),5);
  }
});

test('mill feed fills empty troughs and preserves each share of the batch cost',()=>{
  const s=farm();
  const barn=house(s,'barn');
  admit(s,'cow',720);
  admit(s,'goat',480);
  automate(s);
  for(const id of ['potato','orchard','factory','wheat','mill']) upgrade(s,{id});
  const g=new Game(s),houseId=s.factory.machines[0].id;
  g.dispatch('installMachine',{id:houseId,plot:0});
  put(g.state,'store','wheat',s.day,10,507);
  g.dispatch('startJob',{house:houseId,slot:0,recipe:'grind',confirm:true,
    inputs:[{from:'store',id:g.state.store[0].id,quantity:10}]});
  g.dispatch('nextDay');
  const batch=g.state.factory.batches[0],basis=batch.outputs.find(l=>l.item==='hay').cost;
  assert.equal(g.state.history.at(-1).consumedFeed,0);
  assert.deepEqual(g.state.ranch.animals.map(a=>a.mood),[0,0]);
  g.dispatch('collectJob',{id:batch.id,to:'store'});
  const [cow,goat]=g.state.ranch.animals;
  assert.deepEqual([cow.food,goat.food],[2,1]);
  assert.equal(cow.cost+goat.cost,basis);
  assert.equal(supplyCount(g.state,'hay'),0);
  giveSupply(g.state,'hay',3,14);
  for(let i=0;i<3;i++) g.dispatch('toggleFeed',{house:barn});
  assert.equal(supplyCount(g.state,'hay'),3);
  g.state=restore(g.state);
  g.dispatch('nextDay');
  assert.equal(g.state.history.at(-1).consumedFeed,basis);
  assert.deepEqual(g.state.ranch.animals.map(a=>a.lots[0].cost),[cow.cost,goat.cost]);
  assert.deepEqual(g.state.ranch.animals.map(a=>a.food),[0,0]);
  assert.equal(supplyCount(g.state,'hay'),3);
  g.dispatch('toggleFeed',{house:barn});
  assert.equal(supplyCount(g.state,'hay'),0);
  assert.deepEqual(g.state.ranch.animals.map(a=>a.cost),[2800,1400]);
  restore(g.state);
});
