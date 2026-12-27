import { retailStats } from '../systems/economy.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, Game } from '../systems/engine.js';
import { decode, validate } from '../systems/save.js';
import { upgrade, upgradeLimit } from '../systems/progression.js';
import { editCart, purchaseCart, cartTotal, order, affordable, quote } from '../systems/suppliers.js';
import { free, used, capacity } from '../systems/storage.js';
import { put, transferStock, supplyCount, giveSupply } from '../systems/inventory.js';
import { installMachine, expandMachine, planLines, startLines, collectLines } from '../systems/factory.js';
import { nextDay } from '../systems/time.js';
import { daysLeft } from '../systems/processing.js';
import { collectBulk } from '../systems/management.js';
import { care, readyCount } from '../systems/ranch.js';
import { selectZone, zoneItems } from '../systems/zones.js';
import { lineCount } from '../data/factory.js';
import { limits, backpacks } from '../data/scale.js';
import { traffic } from '../systems/demand.js';
import { sources } from '../systems/contracts.js';
import { commitments, schedule } from '../systems/planning.js';
import { industrial } from './fixtures/industrial.js';

function setup(...items) {
  const s=createGame(52);
  while(s.day<16) nextDay(s);
  s.cash=10000000;
  s.turnover=50000;
  for(const id of items) upgrade(s,{id});
  return s;
}
function workshop(type) {
  const s=setup('potato','orchard','factory','wheat',...(type==='butcher'?['ranch','pigsty']:[]),type);
  const house=s.factory.machines[0].id;
  installMachine(s,{id:house,plot:0});
  return {s,house};
}
function launch(s,options) {
  const plan=planLines(s,options);
  const params={options,expected:JSON.stringify(plan),confirm:true};
  startLines(s,params);
  return {plan,params};
}

test('v8 archive keeps 108 / 264 places, automation, reservation and running + finished jobs',()=>{
  const text=readFileSync(new URL('./fixtures/v8-industry.json',import.meta.url),'utf8');
  const old=JSON.parse(text),s=decode(text);
  for(const e of [...old.history,old.stats]) Object.assign(e,retailStats());
  assert.equal(s.version,15);
  for(const key of ['day','cash','stats','history','fixtures','ranch','contracts','supplies','store','bag','beds','orchard'])
    assert.deepEqual(s[key],old[key]);
  assert.ok(s.contracts.some(o=>o.lots.length));
  assert.equal(s.gear.irrigation,1);
  assert.equal(capacity(s,'bag'),108);
  assert.equal(capacity(s,'store'),264);
  assert.deepEqual(s.factory.batches.map(b=>daysLeft(s,b)),[0,1]);
  const m=s.factory.machines[0];
  assert.equal(m.level,0);
  expandMachine(s,{id:m.id});
  assert.deepEqual(s.factory.batches,old.factory.batches);
  nextDay(s);
  collectLines(s,{house:m.id,to:'store'});
  assert.equal(s.factory.batches.length,0);
  validate(s);
});

test('mixed land packages, last three beds, cart debit and shared boundaries',()=>{
  const s=setup('potato','orchard');
  for(const [key,quantity] of Object.entries({'up-bedEstate':63,'up-bedField':1,'up-beds':2,
    'up-treeField':4,'up-treeEstate':6,'up-orchardLand':3,'up-room':6,'up-widen':8}))
    editCart(s,{key,quantity});
  assert.equal(quote(s,'up-bedEstate').limit,63);
  const cash=s.cash,total=cartTotal(s);
  purchaseCart(s,{revision:s.cart.revision,day:s.day,total});
  assert.equal(s.cash,cash-total);
  assert.equal(s.beds.length,limits.garden);
  assert.equal(s.orchard.length,202);
  assert.equal(upgradeLimit(s,'beds'),0);
  assert.throws(()=>upgrade(s,{id:'bedEstate'}));
  selectZone(s,{area:'garden',page:31,name:'Пшеница'});
  assert.equal(zoneItems(s,'garden',(_,i)=>i).at(-1),1535);
  assert.deepEqual(decode(JSON.stringify(s)),s);
  assert.throws(()=>selectZone(s,{area:'garden',page:32}));
});

test('backpack sequence never shrinks and supplier counts paid orders and cart money',()=>{
  const s=setup();
  for(const [i,n] of backpacks.entries()) {
    if(i) upgrade(s,{id:'bag'});
    assert.equal(capacity(s,'bag'),n);
  }
  assert.throws(()=>upgrade(s,{id:'bag'}));
  editCart(s,{key:'carrot',quantity:1000});
  const price=s.market.supplies.radish.price;
  assert.equal(affordable(s,'radish'),Math.min(limits.order,Math.floor((s.cash-cartTotal(s))/price)));
  s.cash=price*limits.order;
  order(s,{item:'radish',quantity:limits.order});
  assert.throws(()=>order(s,{item:'radish',quantity:1}));
  assert.throws(()=>order(s,{item:'carrot',quantity:2.5}));
  validate(s);
  nextDay(s);
  assert.equal(supplyCount(s,'radish'),1000008);
});

test('one tool stroke changes only its own plots and preserves the previous state',()=>{
  const g=new Game(setup('bedEstate'));
  g.state.gear.sprinkler=1;
  for(let i=0;i<4;i++) {
    g.dispatch('farm',{index:i,tool:'hoe'});
    g.dispatch('farm',{index:i,tool:'seeds',seed:'carrot'});
  }
  const old=g.state;
  g.dispatch('farm',{index:2,tool:'water'});
  assert.deepEqual(old.beds.slice(0,4).map(b=>b.water),[0,0,0,0]);
  assert.deepEqual(g.state.beds.slice(0,4).map(b=>b.water),[1,1,1,0]);
  validate(g.state);
});

test('cold storage retains exact age, costs and partial transfer capacity',()=>{
  const s=setup();
  s.gear.coldRoom=1;
  put(s,'cold','carrot',s.day,100,123400);
  nextDay(s);
  assert.equal(s.cold[0].age,.25);
  assert.equal(sources(s,{product:'carrot',minLife:1})[0].from,'cold');
  transferStock(s,{from:'cold',to:'store'});
  assert.equal(free(s,'store'),0);
  assert.equal(used(s.cold),28);
  assert.equal(s.store[0].age,.25);
  assert.equal(s.cold[0].cost+s.store[0].cost,123400);
  nextDay(s);
  transferStock(s,{from:'store',to:'cold'});
  assert.deepEqual(s.cold.map(l=>l.age).sort(),[.5,1.25]);
  validate(s);
});

test('all machine levels are independent and an out-of-range save is rejected',()=>{
  for(const type of ['mill','crusher','mixer','packer','butcher']) {
    const {s,house}=workshop(type);
    upgrade(s,{id:type});
    const [a,b]=s.factory.machines,counts=[lineCount(a)];
    for(let i=0;i<4;i++) {expandMachine(s,{id:house});counts.push(lineCount(a));}
    assert.deepEqual(counts,type==='packer'?[3,6,12,18,24]:type==='butcher'?[2,3,4,6,8]:[2,4,8,12,16]);
    assert.equal(b.level,0);
    assert.throws(()=>expandMachine(s,{id:house}));
    validate(s);
    a.level++;
    assert.throws(()=>decode(JSON.stringify(s)));
  }
});

test('bulk grind handles shortage, FIFO split, proportional charge, stale preview and exact output cost',()=>{
  const {s,house}=workshop('mill');
  s.gear.coldRoom=1;
  expandMachine(s,{id:house});
  put(s,'store','wheat',s.day,25,10001);
  put(s,'cold','wheat',s.day,15,2002);
  const options={house,recipe:'grind',load:2,quantity:4};
  assert.equal(planLines(s,{...options,from:'store'}).jobs.length,1);
  assert.throws(()=>planLines(s,{...options,load:3}));
  const cash=s.cash,{plan,params}=launch(s,options);
  assert.equal(plan.jobs.length,2);
  assert.match(plan.reason,/сырья/);
  assert.equal(plan.outputs.flour,28);
  assert.equal(s.cash,cash-48);
  assert.equal(used(s.cold)+used(s.store),0);
  assert.throws(()=>startLines(s,params));
  const jobs=s.factory.batches;
  assert.equal(jobs.reduce((v,b)=>v+b.cost,0),12003+4800);
  validate(s);
  nextDay(s);
  collectLines(s,{house,to:'cold',ids:[jobs[0].id]});
  assert.equal(used(s.cold),14);
  collectLines(s,{house,to:'store'});
  assert.equal(used(s.store),14);
  assert.throws(()=>collectLines(s,{house,to:'store'}));
  validate(s);
});

test('packaging from cold stock keeps age and consumes only available materials, whole packages fit',()=>{
  const {s,house}=workshop('packer');
  s.gear.coldRoom=1;
  put(s,'cold','carrot',s.day,30,901);
  nextDay(s);
  giveSupply(s,'sack',2,4);
  const {plan}=launch(s,{house,quantity:3,recipe:'pack',format:'carrot-pack-5',from:'cold'});
  assert.equal(plan.jobs.length,2);
  assert.equal(supplyCount(s,'sack'),0);
  put(s,'store','carrot',s.day,69,1000);
  collectLines(s,{house,to:'store'});
  assert.equal(free(s,'store'),1);
  assert.equal(s.factory.batches.length,1);
  assert.throws(()=>collectLines(s,{house,to:'store'}));
  collectLines(s,{house,to:'cold'});
  assert.equal(s.cold.find(l=>l.pack).age,.25);
  assert.equal(used(s.cold),22);
  validate(s);
});

test('mixer V handles 144 inputs in one day with 48 times the base expense',()=>{
  const {s,house}=workshop('mixer');
  for(let i=0;i<4;i++) expandMachine(s,{id:house});
  s.gear.pallet=1;
  put(s,'store','carrot',s.day,144,14400);
  const {plan}=launch(s,{house,quantity:1,recipe:'mix',load:48});
  assert.equal(plan.expense,96);
  validate(s);
  nextDay(s);
  collectLines(s,{house,to:'bag'});
  assert.equal(supplyCount(s,'pigFeed'),48);
  assert.equal(s.supplies.find(l=>l.item==='pigFeed').cost,24000);
  validate(s);
});

test('empty acreage alone creates no sales, stock and packaging drive traffic',()=>{
  const s=setup(),before=traffic(s);
  for(let i=0;i<8;i++) for(const id of ['bedEstate','room','widen']) upgrade(s,{id});
  assert.equal(traffic(s),before);
  put(s,s.fixtures[0].sections[0].id,'carrot',s.day,8,500);
  assert.ok(traffic(s)>before);
  s.customers=Array.from({length:6},()=>({ticket:1}));
  assert.ok(traffic(s)<traffic({...s,customers:[]}));
});

test('industrial farm grows off screen and keeps all jobs and feasible wholesale offers',()=>{
  const {s}=industrial();
  assert.equal(s.factory.batches.length,320);
  assert.equal(s.factory.machines.reduce((n,m)=>n+lineCount(m),0),496);
  nextDay(s);
  nextDay(s);
  assert.ok(s.ranch.animals.every(a=>a.mood===100));
  assert.ok(s.orchard.every(p=>p.progress===2));
  selectZone(s,{area:'garden',page:6});
  const before=used(s.cold);
  s.gear.harvester=1;
  collectBulk(s,{area:'garden',to:'cold',all:false});
  assert.equal(used(s.cold)-before,12*20);
  assert.equal(s.beds.filter(b=>b.crop).length,288);
  const plan=commitments(s),offers=s.contracts.filter(o=>o.status==='offer');
  assert.equal(offers.filter(o=>o.day===s.day).length,6);
  for(const o of offers) assert.ok(schedule(s,plan,o));
  assert.deepEqual(decode(JSON.stringify(s)),s);
});

// Exercise each stall with the basic tools, without the paid milking upgrade.
function collectAnimals(s,{tool,to}) {
  let visited=0;
  for(const a of s.ranch.animals) {
    if(!readyCount(a) || (tool==='gather')!==(a.type==='hen') || readyCount(a)>free(s,to)) continue;
    care(s,{tool,id:a.id,to});
    visited++;
  }
  if(!visited) throw new Error('No ready stall with room');
}
test('manual zone collection leaves overflow in nests and requires all three milk strokes',()=>{
  const {s}=industrial();
  nextDay(s);
  put(s,'bag','wheat',s.day,597,1000);
  collectAnimals(s,{tool:'gather',to:'bag'});
  assert.equal(free(s,'bag'),1);
  assert.throws(()=>collectAnimals(s,{tool:'gather',to:'bag'}));
  collectAnimals(s,{tool:'gather',to:'store'});
  assert.equal(s.store.find(l=>l.product==='eggs').quantity,318);
  for(let i=0;i<2;i++) collectAnimals(s,{tool:'milk',to:'cold'});
  assert.equal(used(s.cold),3000);
  const loaded=decode(JSON.stringify(s));
  collectAnimals(loaded,{tool:'milk',to:'cold'});
  assert.equal(used(loaded.cold),3160);
  assert.throws(()=>collectAnimals(loaded,{tool:'milk',to:'cold'}));
  validate(loaded);
});

test('warehouse cooling contributes only free capacity and never makes yesterday’s milk fully fresh',()=>{
  const {s}=industrial();
  const possible=(quantity,minLife)=>!!schedule(s,commitments(s),{
    due:s.day+5,lots:[],lines:[{product:'cowMilk',quantity,minLife}],
  });
  // Only the warehouse participates. Uninstalled retail coolers cannot help.
  for(const f of s.fixtures.slice(1)) f.cell=null;
  assert.ok(possible(160,2));
  assert.ok(!possible(161,2));
  assert.ok(possible(480,1));
  put(s,'cold','carrot',s.day,free(s,'cold'),10);
  assert.ok(possible(320,1));
  assert.ok(!possible(321,1));
  nextDay(s);
  collectAnimals(s,{tool:'milk',to:'store'});
  collectAnimals(s,{tool:'milk',to:'store'});
  collectAnimals(s,{tool:'milk',to:'store'});
  transferStock(s,{from:'cold',to:'store'});
  transferStock(s,{from:'store',to:'cold',product:'cowMilk'});
  nextDay(s);
  assert.equal(s.cold[0].age,.25);
  assert.equal(sources(s,{product:'cowMilk',minLife:2}).length,0);
  assert.equal(sources(s,{product:'cowMilk',minLife:1})[0].quantity,160);
  validate(s);
});
