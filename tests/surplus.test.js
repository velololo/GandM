import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, Game } from '../systems/engine.js';
import { put } from '../systems/inventory.js';
import { registerGoods } from '../systems/market.js';
import { surplus } from '../systems/surplus.js';
import { decode } from '../systems/save.js';
import { achievements } from '../systems/achievements.js';
import { weather } from '../systems/weather.js';
import { traffic } from '../systems/demand.js';
import { depart } from '../systems/customers.js';
import { makeStain } from '../systems/cleaning.js';
import { products } from '../data/products.js';
import { preserves, recipes, materials } from '../data/factory.js';
import { condition } from '../systems/progression.js';
import { offers } from '../systems/suppliers.js';

test('600 pasta, no matching buyer, partial lot, exact margin and atomic stale quote',()=>{
  const s=createGame(124);
  Object.assign(s.levels,{potato:1,orchard:1,factory:1,wheat:1,mill:1,pastaWorks:1});
  s.gear.pallet=4;
  registerGoods(s);
  put(s,'store','pasta',1,600,600000);
  put(s,'bag','pasta',1,3,3000);
  const g=new Game(s),[offer]=surplus(s);
  assert.equal(offer.max,576);
  const params={product:'pasta',quantity:576,price:offer.price};
  for(const change of [{quantity:577},{price:offer.price+1},{quantity:-1}])
    assert.throws(()=>g.dispatch('sellSurplus',{...params,...change}));
  const cash=s.cash;
  g.dispatch('sellSurplus',params);
  assert.equal(g.state.store[0].quantity,24);
  assert.equal(g.state.bag[0].quantity,3);
  assert.equal(g.state.cash,cash+576*offer.price);
  assert.equal(g.state.stats.wholesaleCost,576000);
  assert.equal(g.state.stats.sold.pasta,576);
  assert.equal(g.state.stats.shipped,0);
  assert.ok(achievements(g.state).some(x=>x.name==='Разгрузочный день' && x.done));
  assert.throws(()=>g.dispatch('sellSurplus',params));
});
test('cold, normal store, reserves and active orders are counted once',()=>{
  const s=createGame(145);
  s.gear.coldRoom=1;
  put(s,'cold','carrot',1,40,4000);
  put(s,'store','carrot',1,45,4500);
  s.retail.minimum.carrot=28;
  s.factory.reserves={carrot:31};
  s.contracts=[{status:'active',lines:[{product:'carrot',quantity:18}],lots:[{product:'carrot',quantity:5}]}];
  assert.equal(surplus(s)[0].max,85-31-13);
});
test('old saves, achieved sale and complaint counters round trip',()=>{
  const s=createGame(15);
  put(s,'store','carrot',1,50,5000);
  const g=new Game(decode(JSON.stringify(s)));
  g.dispatch('sellSurplus',{product:'carrot',price:surplus(s)[0].price,quantity:10});
  g.state.stats.complaints=2;
  const n=decode(JSON.stringify(g.state));
  assert.equal(n.stats.complaints,2);
  assert.equal(n.stats.surplus,10);
  assert.equal(n.stats.cogs,1000);
  n.stats.complaints=-1;
  assert.throws(()=>decode(JSON.stringify(n)));
});
test('forecast, dirt complaints and recovery',()=>{
  const s=createGame(1),rng=s.rng;
  const days=Array.from({length:40},(_,i)=>i+1);
  for(const flow of [1,.85,.65]){
    const day=days.find(d=>weather(d).flow===flow);
    assert.equal(traffic(s,day),.8*flow);
  }
  assert.equal(s.rng,rng);
  const visit=()=>depart(s,{satisfaction:1,left:10,patience:10},true);
  s.dirt=Array.from({length:6},()=>makeStain(s,'prints',1,1));
  const initial=s.rating;
  visit();
  assert.ok(s.rating<initial);
  const low=s.rating;
  s.dirt=[];
  visit();
  assert.ok(s.rating>low);
  assert.equal(s.stats.complaints,1);
});
test('all dishes in preserve line give approximately 32% on ingredients, glass and processing',()=>{
  for(const [id] of [...preserves,['ketchup']]){
    const r=recipes[id];
    let cost=r.expense;
    for(const [key,n] of Object.entries(r.inputs)) cost+=products[key].price*n;
    for(const [key,n] of Object.entries(r.materials)) cost+=materials[key].cost*n;
    assert.equal(products[id].price,Math.round(cost*1.32/r.outputs[id]));
  }
});
test('all development paths reject incomplete branches even at unlimited turnover',()=>{
  const s=createGame(222);
  s.day=300;
  s.turnover=1e7;
  for(const [key,spec] of Object.entries(offers)){
    if(!spec.paths) continue;
    for(const path of spec.paths) for(const missing of path){
      const levels={...s.levels};
      if(spec.requires) levels[spec.requires]=1;
      for(const k of path) levels[k]=Number(k!==missing);
      assert.ok(condition({...s,levels},spec),key+' needs '+missing);
      levels[missing]=1;
      assert.equal(condition({...s,levels},spec),'',key);
    }
  }
});
