import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../systems/engine.js';
import { nextDay } from '../systems/time.js';
import { upgrade } from '../systems/progression.js';
import { decode } from '../systems/save.js';
import { editCart, purchaseCart, quote, cartTotal, offers } from '../systems/suppliers.js';
import { technology, linksFor, milestone } from '../ui/technology.js';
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
test('only one-time purchases have buy controls on the development map',()=>{
  const s=setup(),map=technology(s);
  const keys=Array.from(map.matchAll(/data-node="([^"]+)"/g),m=>m[1]);
  assert.equal(new Set(keys).size,keys.length);
  for(const [key,spec] of Object.entries(offers)) {
    assert.equal(map.includes('data-action="buy:'+key+'"'),spec.max===1,key);
    if(keys.includes(key) && spec.max!==1) {
      assert.match(map,new RegExp('milestone:'+key+'"'));
      assert.doesNotMatch(milestone(s,key),/data-action="(cart|buy|quantity):/);
    }
    for(const [,id] of linksFor(s,key).matchAll(/mapFind:([^"]+)"/g)) assert.ok(keys.includes(id),id);
  }
  assert.ok(procurement(s,{category:'unlock'}).includes(map));
  assert.match(linksFor(s,'up-bakery'),/mapFind:up-mill.*или.*mapFind:up-sugarPlant/);
  for(const id of ['hen','up-room','up-treeField','kiosk','rack','up-bag','shelf']) assert.ok(!keys.includes(id));
});
test('catalogues keep repeat purchases accessible, including the second mill',()=>{
  const s=setup();
  for(const id of ['potato','orchard','factory','wheat','ranch']) upgrade(s,{id});
  const catalogues=['farm','factory','livestock','trade','storage'].map(category=>procurement(s,{category})).join('');
  for(const [key,spec] of Object.entries(offers)) {
    if(!(spec.max>1 || ['hen','goat','pig','cow'].includes(key)) || ['up-orchardSlot','up-orchardLand'].includes(key)) continue;
    assert.ok(catalogues.includes('data-action="buy:'+key+'"'),key);
  }
  for(let i=0;i<2;i++) {
    assert.match(procurement(s,{category:'factory'}),/cart:up-mill:1/);
    buy(s,'up-mill');
  }
  assert.equal(s.levels.mill,2);
  assert.doesNotMatch(technology(s),/buy:up-mill/);
});
