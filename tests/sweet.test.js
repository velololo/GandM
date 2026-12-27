import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../systems/engine.js';
import { open, tick, nextDay, close, setShift, ticking } from '../systems/time.js';
import { decode, validate } from '../systems/save.js';
import { dateOf, eventAt } from '../systems/calendar.js';
import { traffic, intensity } from '../systems/demand.js';
import { order, orderLimit } from '../systems/suppliers.js';
import { supplyCount, giveSupply, put, stock } from '../systems/inventory.js';
import { volume, products, packId, units } from '../data/products.js';
import { preserves, lineCount } from '../data/factory.js';
import { contents, used } from '../systems/storage.js';
import { upgrade, install } from '../systems/progression.js';
import { planLines, startLines, collectLines, unpack, expandMachine, installMachine } from '../systems/factory.js';
import { farm, harvestSize } from '../systems/farming.js';
import { forecastSupply, schedule } from '../systems/planning.js';
import { contractGoods, contract } from '../systems/contracts.js';
import { promote, offer } from '../systems/promotions.js';
import { arrive, queueHead, total } from '../systems/customers.js';
import { pay, change, scan, changeGiven, due } from '../systems/checkout.js';
import { entrance } from '../systems/shop.js';

const reload=s=>decode(JSON.stringify(s));
function farmstead(...ids) {
  const s=createGame(37);
  while(s.day<17) nextDay(s);
  Object.assign(s,{cash:250000,turnover:40000});
  for(const id of ids) upgrade(s,{id});
  s.factory.machines.forEach((m,plot)=>installMachine(s,{id:m.id,plot}));
  return s;
}
function launch(s,recipe,plot,options={}) {
  const params={recipe,house:s.factory.plots[plot],quantity:1,...options};
  const before=structuredClone(s),plan=planLines(s,params);
  assert.deepEqual(s,before);
  startLines(s,{options:params,expected:JSON.stringify(plan),confirm:true});
  validate(s);
  return plan;
}
const take=(s,plot,to='store')=>collectLines(s,{house:s.factory.plots[plot],to});

test('schema 9 from 88d19ab keeps a live smart till, running mill, age, basis and active dispatch',()=>{
  const text=readFileSync(new URL('fixtures/v9-market.json',import.meta.url),'utf8');
  const old=JSON.parse(text),s=decode(text);
  assert.equal(s.version,15);
  assert.equal(s.gear.till,1);
  assert.equal(s.gear.autoTill,0);
  assert.equal(queueHead(s).scanned,1);
  assert.equal(used(s.bag),6);
  assert.equal(contents(s.bag),12);
  assert.equal(eventAt(s).id,'family');
  for(const [k,v] of Object.entries(old)) {
    if(k==='version') continue;
    if(['gear','levels','market','stats','history'].includes(k)) {
      const match=(current,previous)=>{
        for(const [key,value] of Object.entries(previous)) {
          if(value && typeof value==='object') match(current[key],value);
          else assert.equal(current[key],value);
        }
      };
      match(s[k],v);
    } else assert.deepEqual(s[k],v);
  }
  assert.deepEqual(reload(s),s);
});
test('calendar is saved, repeats on day 29, and simulation speed does not alter demand',()=>{
  const s=createGame(4);
  s.calendar[0].day=6;
  assert.equal(eventAt(reload(s),34).name,'День рынка');
  assert.deepEqual(dateOf(29),{date:1,month:2});
  assert.equal(eventAt(s,5),undefined);
  assert.ok(intensity(18)>intensity(54) && intensity(91)>intensity(128) && intensity(162)>intensity(130));
  for(const p of s.fixtures[0].sections) put(s,p.id,'carrot',1,8,900);
  assert.ok(traffic(s,21)>traffic(s,20));
  const run=speed=>{
    const a=reload(s);
    a.settings.speed=speed;
    setShift(a,{seconds:300});
    open(a);
    assert.throws(()=>setShift(a,{seconds:180}));
    while(ticking(a)) tick(a);
    return a.stats;
  };
  assert.deepEqual(run(.5),run(3));
});
test('same SKU at two prices, locked reservation, automatic change restored, only one settlement',()=>{
  let s=createGame(3);
  assert.equal(orderLimit(s,'autoTill'),0);
  install(s,'till',1);
  install(s,'autoTill',1);
  const [a,b]=s.fixtures[0].sections;
  for(const p of [a,b]) put(s,p.id,'carrot',1,1,400);
  const opts={id:b.id,product:'carrot',percent:25};
  promote(s,opts);
  assert.deepEqual([offer(s,a).price,offer(s,b).price,s.prices.carrot],[24,18,24]);
  open(s);
  s.nextArrival=150;
  arrive(s);
  Object.assign(s.customers[0],{wants:['carrot'],cursor:1,capacity:3,stage:'search',cell:entrance(s),
    request:{product:'carrot',original:2,remaining:2,substitute:false},method:'cash',budget:500});
  for(let i=0;i<50&&!queueHead(s);i++) tick(s);
  let c=queueHead(s);
  assert.deepEqual(c.basket.map(l=>l.price),[18,24]);
  promote(s,{...opts,percent:0});
  s.prices.carrot=40;
  close(s);
  const {id}=c,cash=s.cash;
  scan(s,{id,index:0});
  assert.deepEqual(c.change,[]);
  scan(s,{id,index:1});
  assert.equal(total(c),42);
  assert.equal(changeGiven(c),due(c));
  assert.equal(s.cash,cash);
  s=reload(reload(s));
  assert.deepEqual(queueHead(s).change,c.change);
  assert.throws(()=>change(s,{id,note:1}));
  pay(s,{id});
  assert.throws(()=>pay(s,{id}));
  assert.equal(s.cash,cash+42);
  assert.deepEqual([s.stats.promoObjects,s.stats.promoRevenue,s.stats.promoCost,s.stats.discount],[1,1800,400,600]);
  validate(s);
});
test('display-wide sale expires by day or close and never follows a replacement product',()=>{
  let s=createGame(8);
  const [p,q]=s.fixtures[0].sections;
  for(const a of [p,q]) put(s,a.id,'carrot',1,3,200);
  const opts={id:p.id,product:p.product,percent:30,days:2,all:true};
  assert.throws(()=>promote(s,{...opts,percent:61}));
  promote(s,opts);
  stock(s,{from:p.id,to:'bag',product:'carrot',quantity:'all'});
  put(s,p.id,'radish',1,4,270);
  assert.equal(offer(s,p).percent,0);
  s=reload(s);
  nextDay(s);
  assert.equal(offer(s,s.fixtures[0].sections[1]).percent,30);
  nextDay(s);
  assert.ok(s.fixtures[0].sections.every(a=>!a.promo));
  promote(s,{...opts,product:'radish',days:0});
  open(s);close(s);
  assert.ok(s.fixtures[0].sections.every(a=>!a.promo));
});
test('sugar beet and compost, sugar plus pulp have one basis, jars create fresh stock',()=>{
  let s=farmstead('factory','sugarBeet','sugarPlant','cannery','orchard','packer');
  order(s,{item:'sugarBeet',quantity:1});
  order(s,{item:'jar',quantity:6});
  nextDay(s);
  for(const tool of ['hoe','seeds','feed']) farm(s,{tool,index:0,seed:'sugarBeet'});
  for(let i=0;i<3;i++) {farm(s,{tool:'water',index:0});nextDay(s);}
  assert.equal(harvestSize(s.beds[0]),24);
  farm(s,{tool:'basket',index:0,to:'store'});
  const expected=Math.floor(s.store[0].cost*10/24)+1400;
  launch(s,'refine',0);
  nextDay(s);
  take(s,0);
  const sugar=s.store.find(l=>l.product==='sugar');
  assert.equal(sugar.quantity,4);
  assert.equal(sugar.cost+s.supplies.find(l=>l.item==='hay').cost,expected);
  assert.equal(supplyCount(s,'hay'),2);
  const sugarCost=sugar.cost,jars=s.supplies.find(l=>l.item==='jar').unit*600;
  put(s,'bag','apple',s.day-5,12,1051);
  launch(s,'appleJam',1,{quantity:2});
  assert.equal(supplyCount(s,'jar'),0);
  assert.equal(s.stats.revenue,0);
  s=reload(s);
  nextDay(s);
  take(s,1);
  const jam=s.store.find(l=>l.product==='appleJam');
  assert.deepEqual([jam.quantity,jam.age,jam.cost],[6,0,sugarCost+jars+1051+3000]);
  giveSupply(s,'jarBox',1,12);
  launch(s,'pack',2,{format:'appleJam-pack-5'});
  take(s,2,'bag');
  assert.equal(used(s.bag),2);
  assert.equal(contents(s.bag),5);
  put(s,'bag','radish',s.day,34,400);
  const before=structuredClone(s),params={from:'bag',id:s.bag.find(l=>l.pack).id};
  assert.throws(()=>unpack(s,params),/3/);
  assert.deepEqual(s,before);
  stock(s,{from:'bag',to:'store',product:'radish',quantity:3});
  unpack(s,params);
  assert.equal(used(s.bag),36);
  assert.equal(supplyCount(s,'jarBox'),0);
  validate(s);
});
test('all eleven flavours, ingredient locks, capacity growth, shelf lives and packaging formats',()=>{
  const s=farmstead('factory','sugarBeet','sugarPlant','cannery','packer','orchard');
  assert.ok(!s.market.goods.raspberryJam);
  assert.equal(preserves.length,11);
  for(const id of ['potato','tomato','berry','pumpkin','tree-pear','tree-plum','tree-cherry','tree-peach',
    'tree-raspberry','tree-currant','tree-blueberry','tree-apricot']) upgrade(s,{id});
  const m=s.factory.machines[1];
  for(const count of [2,4,8,12,16]) {
    if(m.level<4 && count>2) expandMachine(s,{id:m.id});
    assert.equal(lineCount(m),count);
  }
  giveSupply(s,'jar',33,8);
  put(s,'store','sugar',s.day,22,4000);
  for(const [id,,fruit] of preserves) {
    put(s,'bag',fruit,s.day,fruit==='pumpkin'?4:6,304);
    assert.equal(launch(s,id,1).outputs[id],3);
    assert.ok(products[id].life>=20 && products[id].life>products[fruit].life);
    assert.equal(products[packId(id,5)].format,'jarBox');
  }
  nextDay(s);take(s,1);
  assert.equal(used(s.store),33);
  for(const [n,v] of [[5,2],[6,2],[10,4],[20,7],[30,10]]) {
    const id=packId([6,30].includes(n)?'eggs':'sugar',n);
    assert.equal(units(id),n);
    assert.equal(volume(id),v);
  }
  validate(s);
});
test('multi-line mixer uses selected types and leaves an incomplete triple intact',()=>{
  const s=farmstead('factory','mixer');
  put(s,'store','carrot',s.day,32,701);
  put(s,'bag','lettuce',s.day,20,501);
  const plan=launch(s,'mix',0,{quantity:2,load:12,selection:{carrot:32,lettuce:11}});
  assert.equal(plan.outputs.pigFeed,14);
  assert.equal(plan.jobs.length,2);
  assert.equal(used(s.bag)+used(s.store),10);
  validate(s);
});
test('wholesale reserves installed capacity, sugar chain, glass, fruit and time once',()=>{
  const s=farmstead('factory','sugarBeet','sugarPlant','cannery','orchard');
  put(s,'store','apple',s.day,6,400);
  put(s,'store','sugarBeet',s.day,10,500);
  s.cash=29;
  const possible=days=>schedule(s,forecastSupply(s),{lines:[{product:'appleJam',quantity:3,minLife:2}],lots:[],due:s.day+days});
  assert.ok(!possible(2));
  giveSupply(s,'jar',3,8);
  assert.ok(!possible(1));
  assert.ok(possible(2));
  assert.ok(contractGoods(s).some(p=>p.id==='appleJam'));
  s.factory.plots[0]=null;
  assert.ok(!possible(5));
});

test('one packed promotional scan accounts for all five units and the actual saving',()=>{
  const s=farmstead('factory','sugarBeet','sugarPlant','packer');
  giveSupply(s,'sack',1,5);
  put(s,'bag','sugar',s.day,5,1200);
  launch(s,'pack',1,{format:'sugar-pack-5'});
  take(s,1);
  const [p]=s.fixtures[0].sections;
  stock(s,{from:'store',to:p.id,product:'sugar-pack-5',quantity:1});
  s.prices[p.product]=100;
  promote(s,{id:p.id,product:p.product,percent:20,days:2});
  open(s);
  s.nextArrival=150;
  arrive(s);
  Object.assign(s.customers[0],{wants:['sugar'],method:'card',capacity:1,profile:'business',budget:500});
  s.rng=1200;
  for(let i=0;i<60&&!queueHead(s);i++) tick(s);
  const c=queueHead(s);
  assert.equal(total(c),80);
  scan(s,{id:c.id,index:0});
  pay(s,{id:c.id});
  assert.deepEqual([s.stats.promoObjects,s.stats.promoUnits,s.stats.sold.sugar,s.stats.discount,s.stats.promoCost],[1,5,5,2000,1900]);
  assert.ok(!p.promo);
  validate(s);
});

test('generated jam order is feasible and pays exactly once after dispatch',()=>{
  const s=farmstead('factory','sugarBeet','sugarPlant','cannery','orchard');
  put(s,'store','appleJam',s.day,45,45001);
  let order;
  for(let i=0;i<15 && !order;i++) {
    nextDay(s);
    order=s.contracts.find(o=>o.status==='offer' && o.lines.length===1 && o.lines[0].product==='appleJam');
  }
  assert.ok(order);
  const cash=s.cash,id=order.id;
  for(const action of ['accept','prepare','ship']) contract(s,{id,action,confirm:true});
  assert.equal(s.cash,cash+order.lines[0].payment);
  assert.equal(s.stats.sold.appleJam,order.lines[0].quantity);
  assert.throws(()=>contract(s,{id,action:'ship',confirm:true}));
  validate(s);
});

test('unstocked expansion and idle machines do not increase traffic, events boost available categories',()=>{
  const s=farmstead('orchard','tree-raspberry','factory');
  const p=s.fixtures[0].sections[0];
  put(s,p.id,'raspberry',s.day,8,700);
  const base=traffic(s);
  for(const id of ['room','widen','packer','ranch','pigsty','butcher','cannery']) upgrade(s,{id});
  assert.equal(traffic(s),base);
  assert.ok(!s.market.goods.sugar && !s.market.goods.raspberryJam);
  assert.equal(traffic(s,10)>traffic(s,9),true);
  s.calendar=[{...s.calendar.find(e=>e.id==='berries'),day:s.day}];
  for(let i=0;i<32;i++) arrive(s);
  assert.ok(s.customers.every(c=>c.wants.every(id=>!['sugar','raspberryJam','appleJam','berry'].includes(id))));
});
