import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../systems/engine.js';
import { nextDay } from '../systems/time.js';
import { upgrade } from '../systems/progression.js';
import { decode } from '../systems/save.js';
import { editCart, purchaseCart, quote, cartTotal, offers } from '../systems/suppliers.js';
import { technology, linksFor } from '../ui/technology.js';
import { procurement } from '../ui/pages.js';

function setup() {
  const s=createGame(84);
  while(s.day<8) nextDay(s);
  s.cash=s.turnover=50000;
  return s;
}
function buy(s,key) {
  editCart(s,{key,quantity:1});
  purchaseCart(s,{revision:s.cart.revision,day:s.day,total:cartTotal(s)});
}
test('orchard and workshops require paid nodes, both directly and in procurement',()=>{
  const s=setup();
  assert.throws(()=>upgrade(s,{id:'orchard'}),/Картофель/);
  assert.throws(()=>upgrade(s,{id:'factory'}),/Фруктовый сад/);
  assert.throws(()=>buy(s,'up-orchard'),/Картофель/);
  buy(s,'up-potato');
  assert.throws(()=>buy(s,'up-factory'),/Фруктовый сад/);
  assert.equal(quote(s,'up-orchard').reason,'');
  buy(s,'up-orchard');
  buy(s,'up-factory');
  buy(s,'up-wheat');
  buy(s,'up-mill');
  assert.equal(decode(JSON.stringify(s)).levels.mill,1);
});
test('existing farms keep access when an earlier node was never purchased',()=>{
  const s=setup();
  for(const id of ['potato','orchard','factory']) upgrade(s,{id});
  s.levels.potato=0;
  const old=decode(JSON.stringify(s));
  buy(old,'up-tree-pear');
  buy(old,'up-wheat');
  assert.equal(old.levels.potato,0);
});
test('all public upgrades and gear share a map with distinct nodes and valid links',()=>{
  const s=setup(),map=technology(s);
  const keys=Array.from(map.matchAll(/data-node="([^"]+)"/g),m=>m[1]);
  assert.equal(new Set(keys).size,keys.length);
  for(const [key,spec] of Object.entries(offers)) {
    if(!spec.max || ['up-orchardSlot','up-orchardLand'].includes(key)) continue;
    assert.ok(keys.includes(key),key);
    for(const [,id] of linksFor(s,key).matchAll(/mapFind:([^"]+)"/g)) assert.ok(keys.includes(id),id);
  }
  for(const category of ['farm','unlock','factory','livestock']) assert.ok(procurement(s,{category}).includes(map));
  assert.match(linksFor(s,'up-bakery'),/mapFind:up-mill.*или.*mapFind:up-sugarPlant/);
});
