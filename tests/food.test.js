import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../systems/engine.js';
import { decode, validate } from '../systems/save.js';
import { recipes, foodGoods, materials, machineLevel } from '../data/factory.js';
import { products, packId } from '../data/products.js';
import { upgrade, install } from '../systems/progression.js';
import { nextDay } from '../systems/time.js';
import { installMachine, startLines, planLines, collectJob, expandMachine, outputAge } from '../systems/factory.js';
import { waitingForAging, daysLeft, readyDay } from '../systems/processing.js';
import { giveSupply, put, supplyCount } from '../systems/inventory.js';
import { setPrice, fits, assign } from '../systems/shop.js';
import { autoRefill } from '../systems/retail.js';
import { contract, contractGoods } from '../systems/contracts.js';
import { forecastSupply, schedule } from '../systems/planning.js';
import { machineBar, machineInfo, openStation, productionFloor } from '../ui/factory.js';
import { icon } from '../ui/common.js';

const reload=s=>decode(JSON.stringify(s));
function farm() {
  const s=createGame(891);s.cash=1e6;s.turnover=1e6;
  while(s.day<15) nextDay(s);
  for(const id of ['ranch','barn','coop','pigsty','potato','orchard','tree-plum','tree-orange','factory','wheat','tomato','sugarBeet','sunflower','sugarPlant','factoryLand','factoryLand','factoryLand','factoryLand','mill','butcher','cannery','dairyWorks','cheeseRoom','oilPress','ciderWorks','pastaWorks','mealsWorks','bakery','packer'])
    upgrade(s,{id});
  s.factory.machines.forEach((m,plot)=>installMachine(s,{id:m.id,plot}));
  install(s,'pallet',16);install(s,'coldRoom',2);
  return s;
}
const factory=(s,type)=>s.factory.machines.find(m=>m.type===type);
function ingredients(s,r,f=1) {
  for(const [id,n] of Object.entries(r.inputs)) put(s,'store',id,s.day,n*f,n*f*125);
  for(const [id,n] of Object.entries(r.materials??{})) giveSupply(s,id,n*f,materials[id].cost);
}
function launch(s,r,{quantity=1,load=1}={}) {
  const opt={house:factory(s,r.machine).id,recipe:r.id,quantity,load};
  const plan=planLines(s,opt);
  assert.equal(plan.jobs.length,quantity);
  startLines(s,{options:opt,expected:JSON.stringify(plan),confirm:true});
  validate(s);
  return s.factory.batches.filter(b=>b.recipe===r.id && b.day===s.day);
}

test('all food recipes, consumables, cost/age conservation, and ordinary packaging',()=>{
  const s=farm();
  for(const [id] of foodGoods) {
    const r=recipes[id];assert.ok(s.market.goods[id]);assert.ok(products[packId(id,5)]);
    ingredients(s,r);
    const [b]=launch(s,r);
    const total=b.cost;
    const initialDay=s.day;
    const feed=Object.fromEntries(Object.keys(r.byproducts).map(k=>[k,supplyCount(s,k)]));
    for(let i=0;i<r.days;i++) {nextDay(s);validate(s);}
    if(r.aging) assert.equal(b.house,factory(s,'cheeseRoom').id);
    assert.equal(readyDay(b),initialDay+r.days);
    assert.equal(daysLeft(s,b),0);
    assert.equal(outputAge(s,b,b.outputs[0]),0);
    assert.equal(b.outputs.reduce((n,x)=>n+x.cost,0),total);
    assert.equal(b.outputs.find(x=>x.item===id).quantity,r.outputs[id]);
    collectJob(s,{id:b.id,to:'store'});
    for(const [item,n] of Object.entries(r.byproducts))
      assert.equal(supplyCount(s,item),feed[item]+n);
    assert.ok(s.store.some(l=>l.product===id && l.age===0));
    validate(s);
  }
  assert.deepEqual(reload(s),s);
});

test('aging room FIFO, blocked dairy line, larger loads, and reliable save/load',()=>{
  let s=farm(),dairy=factory(s,'dairyWorks'),room=factory(s,'cheeseRoom');
  expandMachine(s,{id:dairy.id});expandMachine(s,{id:dairy.id});
  const blue=recipes.gorgonzola;
  ingredients(s,blue,7);
  const a=launch(s,blue,{quantity:1,load:2})[0];
  launch(s,blue,{quantity:5}); // seven portions in six chamber slots
  nextDay(s);
  assert.equal(s.factory.batches.filter(b=>b.house===room.id).length,6);
  assert.equal(a.agingStart,s.day);
  assert.equal(daysLeft(s,a),6);
  assert.equal(machineLevel(room).slots,6);
  s=reload(s);dairy=factory(s,'dairyWorks');room=factory(s,'cheeseRoom');
  ingredients(s,recipes.gouda);
  const [b]=launch(s,recipes.gouda);
  nextDay(s);
  assert.ok(waitingForAging(s,b));assert.equal(b.house,dairy.id);
  assert.throws(()=>collectJob(s,{id:b.id,to:'store'}));
  for(let i=0;i<5;i++) nextDay(s);
  assert.equal(daysLeft(s,s.factory.batches.find(x=>x.id===a.id)),0);
  assert.ok(waitingForAging(s,b));
  const day=s.day;
  collectJob(s,{id:a.id,to:'store'});
  assert.equal(b.house,room.id);assert.equal(b.agingStart,day);
  assert.equal(daysLeft(s,b),1);
  nextDay(s);
  assert.equal(outputAge(s,b,b.outputs[0]),0);
  collectJob(s,{id:b.id,to:'store'});
  validate(s);
  assert.deepEqual(reload(s),s);
});

test('technical sunflower cannot be shelved or featured in wholesale, and food art is registered',()=>{
  const s=farm();
  assert.ok(products.sunflower.technical);
  assert.equal(products[packId('sunflower',5)],undefined);
  assert.equal(fits(s.fixtures[0],s.fixtures[0].sections[0],'sunflower'),false);
  assert.throws(()=>setPrice(s,{product:'sunflower',price:3}));
  put(s,'store','sunflower',s.day,30,1234);
  assert.ok(!contractGoods(s).some(p=>p.id==='sunflower'));
  const svg=readFileSync(new URL('../assets/food.svg',import.meta.url),'utf8');
  const spriteIds=[...svg.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(spriteIds).size,spriteIds.length,'SVG IDs must be unique');
  for(const id of ['sunflower','sunflowerShoot','sunflowerLeaves',...foodGoods.map(x=>x[0]),'dairyWorks','cheeseRoom','oilPress','ciderWorks','pastaWorks','mealsWorks','bakery','starter','rennet','blueMold','whiteMold','bottle','tin']){
    assert.match(svg,new RegExp('id="'+id+'"'));
    assert.match(icon(id),new RegExp('food.svg#'+id));
  }
  validate(s);
});

test('empty chamber UI has no loading action; contracts cannot promise seven-day blue cheese from scratch',()=>{
  const s=farm(),room=factory(s,'cheeseRoom'),ui={houseId:room.id};
  assert.match(productionFloor(s,ui),/Свободно/);
  assert.doesNotMatch(machineBar(s,ui),/data-action="bulkLoad"/);
  assert.match(machineInfo(s,ui),/6 партий/);
  assert.match(openStation(s,ui,0),/автоматически/);
  ingredients(s,recipes.gorgonzola);
  const order={lots:[],due:s.day+5,lines:[{product:'gorgonzola',quantity:1,minLife:2}]};
  assert.equal(schedule(s,forecastSupply(s),order),null);
  const [b]=launch(s,recipes.gorgonzola);
  nextDay(s);nextDay(s); // 5 days remaining — valid within order horizon
  order.due=s.day+5;
  assert.ok(schedule(s,forecastSupply(s),order));
  assert.equal(daysLeft(s,b),5);
});

test('schema 12 saves receive only new technology/material keys',()=>{
  const s=createGame(17);s.version=12;
  const keys=['sunflower','dairyWorks','cheeseRoom','oilPress','ciderWorks','pastaWorks','mealsWorks'];
  for(const id of keys) delete s.levels[id];
  for(const id of ['sunflower','starter','rennet','blueMold','whiteMold','bottle','tin']) delete s.market.supplies[id];
  const old=structuredClone(s),n=reload(s);
  assert.equal(n.version,16);
  assert.deepEqual(n.beds,old.beds);assert.deepEqual(n.supplies,old.supplies);
  for(const id of keys) assert.equal(n.levels[id],0);
  assert.deepEqual(reload(n),n);
});

test('bulk pasta packaging, auto-refill and cold-only dairy rules use existing retail systems',()=>{
  const s=farm(),r=recipes.pasta;
  ingredients(s,r,2);
  const batches=launch(s,r,{quantity:2});
  nextDay(s);
  for(const b of batches) collectJob(s,{id:b.id,to:'store'});
  const product=packId('pasta',5);
  giveSupply(s,'sack',2,4);
  const options={house:factory(s,'packer').id,recipe:'pack',format:product,quantity:2};
  const plan=planLines(s,options);
  assert.equal(plan.jobs.length,2);
  startLines(s,{options,expected:JSON.stringify(plan),confirm:true});
  for(const b of s.factory.batches.filter(b=>b.recipe==='pack')) collectJob(s,{id:b.id,to:'store'});
  install(s,'bulkStock',1);install(s,'autoStock',1);
  const f=s.fixtures[0],p=f.sections[0];
  assert.ok(fits(f,p,product));
  assert.equal(fits(f,p,'gorgonzola'),false);
  assign(s,{id:p.id,product});
  autoRefill(s,true);
  assert.equal(p.lots.length,2);
  assert.equal(s.stats.autoUnits,10);
  assert.ok(p.lots.every(l=>l.product===product && l.pack.base==='pasta' && l.age===0));
  validate(s);
});

test('sauce menu counts free ingredients and materials, shows output and sorts available recipes',()=>{
  const s=farm(),m=factory(s,'cannery');
  ingredients(s,recipes.ketchup,2);
  put(s,'bag','tomato',s.day,6,0);
  put(s,'store','ketchup',s.day,4,0);
  const html=openStation(s,{houseId:m.id},0);
  assert.match(html,/station:0:ketchup/);
  assert.match(html,/Порций: 2/);
  assert.match(html,/Томаты <b>18\/6/);
  assert.match(html,/Бутылка с крышкой <b>6\/3/);
  assert.match(html,/В запасах: Кетчуп: 4/);
  assert.ok(html.indexOf('station:0:ketchup')<html.indexOf('station:0:mayonnaise'));
});

test('schema 13 sauce migration preserves old market and progress',()=>{
  const s=farm();
  s.version=13;
  for(const id of Object.keys(products).filter(id=>/^(ketchup|mayonnaise)(-|$)/.test(id))) {
    delete s.market.goods[id];delete s.prices[id];
  }
  const old=structuredClone(s),n=reload(s);
  assert.equal(n.version,16);
  assert.equal(n.market.goods.ketchup.price,products.ketchup.price);
  assert.equal(n.market.goods.mayonnaise.price,120);
  for(const id of Object.keys(old.market.goods)) assert.deepEqual(n.market.goods[id],old.market.goods[id]);
  for(const key of ['cash','day','factory','fixtures','store','bag','rng']) assert.deepEqual(n[key],old[key]);
  assert.deepEqual(reload(n),n);
});

test('v14 stock survives migration and a starter bakery uses 56 cold eggs without a mill',()=>{
  let s=createGame(811);
  s.cash=100000;s.turnover=50000;
  while(s.day<15) nextDay(s);
  for(const id of ['potato','orchard','factory','ranch','coop','sugarBeet','sugarPlant']) upgrade(s,{id});
  install(s,'coldRoom',5);
  put(s,'cold','eggs',s.day,149,14900);
  put(s,'store','sugar',s.day,12,1200);
  delete s.levels.bakery;
  s.version=14;
  const before=structuredClone(s);
  s=reload(s);
  assert.deepEqual(s,{...before,version:16,levels:{...before.levels,bakery:0}});
  assert.ok(!s.market.goods.meringue);
  upgrade(s,{id:'bakery'});
  const oven=factory(s,'bakery');
  installMachine(s,{id:oven.id,plot:0});
  assert.ok(!s.market.goods.applePie && !s.market.goods.loaf);
  const menu=openStation(s,{houseId:oven.id},0);
  assert.match(menu,/149\/14/);
  assert.match(menu,/12\/3/);
  const jobs=launch(s,recipes.meringue,{quantity:4});
  assert.equal(s.cold.filter(l=>l.product==='eggs').reduce((n,l)=>n+l.quantity,0),93);
  assert.ok(!s.store.some(l=>l.product==='sugar'));
  s=reload(s);nextDay(s);
  for(const {id} of jobs) collectJob(s,{id,to:'store'});
  assert.equal(s.store.filter(l=>l.product==='meringue').reduce((n,l)=>n+l.quantity,0),20);
  assert.ok(fits(s.fixtures[0],s.fixtures[0].sections[0],'meringue'));
  assert.ok(contractGoods(s).some(p=>p.id==='meringue'));
  let order;
  for(let i=0;i<15 && !order;i++) {
    order=s.contracts.find(o=>o.status==='offer' && o.lines.length===1 && o.lines[0].product==='meringue');
    if(!order) nextDay(s);
  }
  assert.ok(order);
  const cash=s.cash;
  for(const action of ['accept','prepare','ship']) contract(s,{id:order.id,action,confirm:true});
  assert.equal(s.cash,cash+order.lines[0].payment);
  assert.equal(s.stats.sold.meringue,order.lines[0].quantity);
  validate(s);
});

test('v15 juicer keeps its upgrades, stock and active apple batch, then unlocks orange drinks',()=>{
  let s=createGame(891);
  s.cash=1e6;s.turnover=1e6;
  while(s.day<15) nextDay(s);
  for(const id of ['potato','orchard','factory','ciderWorks']) upgrade(s,{id});
  const press=factory(s,'ciderWorks');
  installMachine(s,{id:press.id,plot:0});
  expandMachine(s,{id:press.id});
  put(s,'store','cider',s.day,3,200);
  ingredients(s,recipes.cider);
  const [batch]=launch(s,recipes.cider);
  nextDay(s);
  const before=structuredClone(s);
  delete s.levels['tree-orange'];
  delete s.market.supplies['sapling-orange'];
  s.version=15;
  s=reload(s);
  assert.deepEqual(s.factory,before.factory);
  assert.deepEqual(s.store,before.store);
  assert.deepEqual(s.market.goods.cider,before.market.goods.cider);
  assert.equal(products.cider.name,'Яблочный сок');
  assert.equal(daysLeft(s,batch),2);
  assert.ok(!s.market.goods.orangeJuice && !s.market.goods.appleSoda);
  upgrade(s,{id:'tree-orange'});
  assert.ok(s.market.goods.orange && s.market.goods.orangeJuice && !s.market.goods.orangeSoda);
  for(const id of ['sugarBeet','sugarPlant']) upgrade(s,{id});
  assert.ok(s.market.goods.appleSoda && s.market.goods.orangeSoda && !s.market.goods.plumSoda);
  nextDay(s);nextDay(s);
  collectJob(s,{id:batch.id,to:'store'});
  assert.equal(s.store.filter(l=>l.product==='cider').reduce((n,l)=>n+l.quantity,0),9);
  validate(s);
});
