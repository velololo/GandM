import { projectV5 } from './fixtures/project.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game, createGame, VERSION } from '../systems/engine.js';
import { decode, validate } from '../systems/save.js';
import { install } from '../systems/progression.js';
import { removalPlan, dismantle } from '../systems/removal.js';
import { makeStain, cleanliness, scrub } from '../systems/cleaning.js';
import { put } from '../systems/inventory.js';
import { capacity, used } from '../systems/storage.js';
import { arrive, depart, queueHead } from '../systems/customers.js';
import { canPlace, placement, footprint, reachable, threshold, serviceCell, entrance, queueCells, route,
  access, blocked, validLayout, place } from '../systems/shop.js';
import { cartTotal } from '../systems/suppliers.js';
import { fixtures } from '../data/equipment.js';

const raw=readFileSync(new URL('./fixtures/v4-hall.json',import.meta.url),'utf8');
const hall=()=>decode(raw);
const reload=s=>decode(JSON.stringify(s));
function add(s,type,cell) {
  install(s,type,1);
  const f=s.fixtures.at(-1);
  f.cell=cell;
  return f;
}
function advanceToBuyer(g,product) {
  const s=g.state;
  s.phase='closing';
  arrive(s);
  Object.assign(s.customers.at(-1),{method:'card',wants:[product],capacity:1});
  for(let i=0;i<60&&!queueHead(s);i++) {
    g.tick();
    for(const c of s.customers) assert.ok(reachable(s).has(c.cell) || c.cell===serviceCell(s) || c.cell===threshold(s));
  }
  assert.equal(queueHead(s)?.basket[0].product,product);
  return queueHead(s);
}

test('schema 4 adds exactly a quote and count, preserves the expanded hall, orchard, cart and deliveries',()=>{
  const s=hall(),old=JSON.parse(raw);
  assert.equal(s.version,VERSION);
  assert.equal(s.gear.large_bin,0);
  assert.deepEqual(s.market.supplies.large_bin,{price:750,trend:0,history:[750]});
  assert.deepEqual(reload(s),s);
  delete s.gear.large_bin;
  delete s.market.supplies.large_bin;
  projectV5(s,old);
  s.version=4;
  assert.deepEqual(s,old);
});

test('day 23 from the mobile report: a trace at 100% no longer blocks the shelf or disappears',()=>{
  const s=hall(), move={id:17,cell:1};
  assert.equal(cleanliness(s),100);
  assert.ok(s.dirt[0].parts.some(n=>n>0));
  const before=structuredClone(s);
  assert.ok(canPlace(s,move));
  place(s,move);
  assert.deepEqual(s.fixtures[4],{...before.fixtures[4],cell:1});
  const swipe={tool:'broom',points:[[1,.5],[2,.5],[1,.5]]};
  scrub(s,swipe);
  assert.deepEqual(s.dirt,before.dirt);
  assert.deepEqual(reload(s),s);
  place(s,{id:17,cell:5});
  assert.deepEqual(s,before);
  scrub(s,swipe);
  assert.equal(s.dirt.length,0);
  s.dirt.push(makeStain(s,'trash',1.5,.5));
  place(s,move);
  const pick={id:s.dirt[0].id,tool:'hand'};
  assert.throws(()=>scrub(s,pick));
  place(s,{id:17,cell:5});
  scrub(s,pick);
  assert.equal(s.dirt.length,0);
});

test('day 30: fill the top row from beside the register, then use the former register cell in a 5 × 5 store',()=>{
  const s=hall();
  s.dirt=[];
  s.fixtures[4].cell=19;
  add(s,'cooler',10);
  assert.ok(validLayout(s));
  place(s,{id:17,cell:1});
  assert.deepEqual(s.fixtures.slice(0,5).map(f=>f.cell),[0,2,3,4,1]);
  assert.throws(()=>place(s,{id:'register',cell:19}));
  place(s,{id:17,cell:18});
  assert.equal(entrance(s),22);
  assert.equal(reload(s).fixtures[4].cell,18);
  assert.ok(route(s,entrance(s),[queueCells(s)[0]]).length);
  assert.throws(()=>dismantle(s,{id:'register'}),/Кассу/);
});

test('all candidate cells use one decision for preview and commit, including rotation and old footprint',()=>{
  const s=hall();
  for(const id of ['register',...s.fixtures.map(f=>f.id)]) {
    const f=s.fixtures.find(p=>p.id===id);
    for(const turn of f?fixtures[f.type].turns:[0]) for(let cell=-1;cell<=s.rows*5;cell++) {
      const m={id,cell,turn}, result=placement(s,m), copy=structuredClone(s);
      assert.equal(canPlace(s,m),result.ok);
      if(result.ok) {
        place(copy,m);
        assert.equal(id==='register'?copy.register:copy.fixtures.find(p=>p.id===id).cell,cell);
        validate(copy);
      } else {
        assert.ok(result.reason);
        assert.throws(()=>place(copy,m),{message:result.reason});
        assert.deepEqual(copy,s);
      }
    }
  }
  for(const [id,cell,code] of [[17,22,'door'],[17,3,'overlap'],[21,14,'bounds'],
    [17,9,'section'],['register',17,'fixed']]) assert.equal(placement(s,{id,cell}).code,code);
  const before=structuredClone(s.fixtures[5]);
  place(s,{id:21,cell:15,turn:90});
  assert.deepEqual(footprint(s,s.fixtures[5]),[15,20]);
  assert.deepEqual(reload(s).fixtures[5],{...before,turn:90,cell:15});
});

test('an isolated corner is allowed but customers and the queue must stay on the reachable floor',()=>{
  const s=hall();
  place(s,{id:17,cell:14});
  add(s,'bin',18);
  assert.equal(reachable(s).has(19),false);
  assert.equal(blocked(s).has(19),false);
  assert.ok(!queueCells(s).includes(19));
  assert.deepEqual(route(s,entrance(s),[19]),[]);
  assert.deepEqual(route(s,18,[17]),[]);
  validate(s);
  const other=createGame(6);
  add(other,'bin',5);
  other.fixtures[0].cell=1;
  assert.ok(validLayout(other));
  assert.ok(!reachable(other).has(0));
  assert.equal(queueCells(other)[0],serviceCell(other));
  arrive(other);
  other.phase='open';
  Object.assign(other.customers[0],{cell:0,stage:'search'});
  assert.throws(()=>reload(other));
});

test('navigation skips an isolated first interaction point, reaches the till and exits',()=>{
  const s=createGame(2),g=new Game(s),f=s.fixtures[0];
  f.cell=1;
  for(const cell of [5,7,11]) add(s,'bin',cell);
  assert.equal(access(s,f,f.sections[0])[0],6);
  assert.ok(!reachable(s).has(6));
  put(s,f.sections[0].id,'radish',1,3,300);
  s.prices.radish=1;
  const c=advanceToBuyer(g,'radish');
  depart(s,c,false);
  for(let i=0;i<40 && s.customers.length;i++) g.tick();
  assert.equal(s.customers.length,0);
  assert.equal(f.sections[0].lots[0].reserved,0);
  validate(s);
});

test('empty removal, free reinstallation and prevention of duplicates and uninstalled storage',()=>{
  const g=new Game(hall()), before=structuredClone(g.state);
  g.dispatch('dismantle',{id:1});
  assert.equal(g.state.fixtures[0].cell,null);
  assert.throws(()=>g.dispatch('dismantle',{id:1}));
  assert.throws(()=>put(g.state,2,'apple',23,2,0));
  const bad=structuredClone(g.state);
  bad.fixtures[4].cell=null;
  assert.throws(()=>reload(bad));
  g.state=reload(g.state);
  g.dispatch('place',{id:1,cell:0});
  assert.deepEqual(g.state,before);
});

test('dismantle a full cooled fixture to the bag or store atomically with original ages and costs',()=>{
  for(const to of ['bag','store']) {
    const s=hall(),f=add(s,'fridge',10);
    for(const [i,p] of f.sections.entries()) put(s,p.id,i%2?'carrot':'apple',22,8,51+i,.25);
    const lots=structuredClone(f.sections.flatMap(p=>p.lots));
    const g=new Game(s);
    assert.equal(removalPlan(s,f.id).count,32);
    g.dispatch('dismantle',{id:f.id,to});
    const result=reload(g.state);
    assert.deepEqual(result[to],lots);
    assert.equal(result.fixtures.at(-1).cell,null);
    assert.ok(result.fixtures.at(-1).sections.every(p=>!p.lots.length && p.product===null));
    for(const key of ['cash','gear','day','elapsed','stats','sequence']) assert.deepEqual(result[key],s[key]);
    g.dispatch('place',{id:f.id,cell:10});
    assert.equal(used(g.state[to]),32);
    assert.equal(g.state.gear.fridge,1);
  }
});

test('short capacity and missing destination preserve every lot and all furniture',()=>{
  const s=hall(),f=s.fixtures[5];
  put(s,f.sections[0].id,'carrot',s.day,8,452);
  put(s,'store','apple',s.day,capacity(s,'store')-10,800);
  const before=structuredClone(s);
  for(const to of [undefined,'store',f.sections[0].id]) {
    assert.throws(()=>dismantle(s,{id:f.id,to}));
    assert.deepEqual(s,before);
  }
  validate(s);
});

test('no rebuilding during a shift, queue or departure',()=>{
  const s=createGame();
  const locked=()=>{
    assert.equal(canPlace(s,{id:'register',cell:8}),false);
    assert.throws(()=>place(s,{id:1,cell:11}));
    assert.throws(()=>dismantle(s,{id:1}));
  };
  s.phase='open';
  locked();
  s.phase='closing';
  arrive(s);
  locked();
  depart(s,s.customers[0],false);
  locked();
  new Game(s).tick();
  assert.ok(canPlace(s,{id:1,cell:8}));
});

test('large basket order, delivery, two harvests, price, reservation, sale, expiry and free return',()=>{
  const g=new Game(createGame(81));
  g.dispatch('editCart',{key:'large_bin',quantity:1});
  const order={revision:g.state.cart.revision,day:1,total:cartTotal(g.state)};
  assert.equal(order.total,750);
  g.dispatch('purchaseCart',order);
  assert.throws(()=>g.dispatch('purchaseCart',order));
  g.state=reload(g.state);
  assert.equal(g.state.gear.large_bin,0);
  g.dispatch('nextDay');
  const f=g.state.fixtures.at(-1),id=f.id,part=f.sections[0].id;
  assert.equal(f.type,'large_bin');
  assert.equal(f.cell,null);
  g.dispatch('place',{id,cell:2,turn:90});
  assert.deepEqual(footprint(g.state,g.state.fixtures.at(-1)),[2,7]);
  put(g.state,'store','radish',1,20,555);
  put(g.state,'store','radish',2,29,701);
  g.dispatch('stock',{from:'store',to:part,product:'radish',quantity:20});
  assert.throws(()=>put(g.state,part,'lettuce',2,1,1));
  g.dispatch('stock',{from:'store',to:part,product:'radish',quantity:'all'});
  const section=()=>g.state.fixtures.at(-1).sections[0];
  assert.equal(used(section().lots),48);
  assert.equal(section().lots.length,2);
  assert.equal(used(g.state.store),1);
  assert.throws(()=>put(g.state,part,'radish',2,1,5));
  g.dispatch('setPrice',{product:'radish',price:1});
  const c=advanceToBuyer(g,'radish');
  assert.equal(section().lots[0].reserved,1);
  assert.throws(()=>g.dispatch('dismantle',{id,to:'store'}));
  g.state=reload(g.state);
  g.dispatch('scan',{id:c.id,unit:c.basket[0].unit});
  g.dispatch('pay',{id:c.id});
  assert.throws(()=>g.dispatch('pay',{id:c.id}));
  assert.equal(g.state.cash,451);
  assert.equal(used(section().lots),47);
  for(let i=0;i<40 && g.state.customers.length;i++) g.tick();
  for(let i=0;i<4;i++) g.dispatch('nextDay');
  assert.equal(section().lots.length,0);
  g.dispatch('dismantle',{id});
  assert.equal(g.state.fixtures.at(-1).turn,90);
  g.dispatch('place',{id,cell:0,turn:0});
  assert.equal(g.state.gear.large_bin,1);
  assert.equal(g.state.cash,451);
  validate(g.state);
});
