import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, createGame } from '../systems/engine.js';
import { upgrade, install } from '../systems/progression.js';
import { nextDay } from '../systems/time.js';
import { installMachine, expandMachine } from '../systems/factory.js';
import { assign, sections } from '../systems/shop.js';
import { objects } from '../systems/storage.js';
import { put, giveSupply } from '../systems/inventory.js';
import { decode } from '../systems/save.js';
import { dashboard, recipeFilter } from '../ui/autopilot.js';

function setup(...ids) {
  const s=createGame(122);
  while(s.day<16) nextDay(s);
  s.cash=s.turnover=100000;
  for(const id of ['potato','orchard','factory','wheat',...ids]) upgrade(s,{id});
  s.factory.machines.forEach((m,plot)=>installMachine(s,{id:m.id,plot}));
  const g=new Game(s);
  g.dispatch('factoryMode',{mode:'button'});
  return g;
}
function reload(g) {g.state=decode(JSON.stringify(g.state));}
const rule={recipe:'grind',item:'',target:0,load:1,to:'store',paused:false};
function retail(g,product) {
  const s=g.state;
  for(const id of ['bulkStock','autoStock']) install(s,id,1);
  assign(s,{id:sections(s)[0].id,product,auto:true});
}
test('harvest immediately tops up the missing shelf quantity; backpack and opt-out are respected',()=>{
  const g=setup();
  retail(g,'radish');
  const s=g.state;
  put(s,sections(s)[0].id,'radish',s.day,5,50);
  for(const bed of s.beds) Object.assign(bed,{crop:'radish',growth:1,tilled:true});
  g.dispatch('farm',{index:0,tool:'basket',to:'store'});
  assert.equal(objects(sections(g.state)[0].lots),8);
  assert.equal(objects(sections(s)[0].lots),5);
  assert.equal(objects(g.state.store),3);
  assert.equal(g.state.stats.autoUnits,3);
  reload(g);
  const h=setup();
  retail(h,'radish');
  Object.assign(h.state.beds[0],{crop:'radish',growth:1,tilled:true});
  h.dispatch('farm',{index:0,tool:'basket'});
  assert.equal(objects(h.state.bag),6);
  h.dispatch('configureRetail',{key:'afterHarvest',value:false});
  Object.assign(h.state.beds[1],{crop:'radish',growth:1,tilled:true});
  h.dispatch('farm',{index:1,tool:'basket',to:'store'});
  assert.equal(objects(h.state.store),6);
});
test('retail first, one portion per machine per pass, production minimum protected',()=>{
  const g=setup('mill','crusher');
  retail(g,'wheat');
  const s=g.state;
  expandMachine(s,{id:s.factory.plots[0]});
  put(s,'store','wheat',s.day,58,580);
  g.dispatch('setReserve',{item:'wheat',count:10});
  g.dispatch('distributeStock');
  assert.equal(objects(g.state.store),10);
  assert.equal(objects(sections(g.state)[0].lots),8);
  for(const r of ['grind','crush']) assert.equal(g.state.factory.batches.filter(b=>b.recipe===r).length,2);
  assert.equal(s.cash-g.state.cash,38);
  reload(g);
  g.dispatch('nextDay');
  assert.equal(g.state.factory.batches.length,0);
  reload(g);
});
test('two modes never compete; exclusions survive reload and only govern the button',()=>{
  const g=setup('mill','crusher');
  const house=g.state.factory.plots[0];
  g.dispatch('configureLine',{house,slot:0,rule});
  put(g.state,'store','wheat',g.state.day,40,400);
  g.dispatch('includeRecipe',{recipe:'grind',enabled:false});
  reload(g);
  assert.match(recipeFilter(g.state),/data-include="grind" >/);
  g.dispatch('nextDay');
  assert.equal(g.state.factory.batches.length,0);
  g.dispatch('distributeStock');
  assert.deepEqual(g.state.factory.batches.map(b=>b.recipe),['crush','crush']);
  g.dispatch('factoryMode',{mode:'auto'});
  assert.throws(()=>g.dispatch('distributeStock'));
  g.dispatch('nextDay');
  assert.deepEqual(g.state.factory.batches.map(b=>b.recipe),['grind']);
  assert.doesNotMatch(dashboard(g.state),/data-action="distributeStock"/);
  reload(g);
});
test('shared target, pause and material limits apply to free and configured lines',()=>{
  const g=setup('mill','mill');
  put(g.state,'store','wheat',g.state.day,50,500);
  g.dispatch('configureLine',{house:g.state.factory.plots[0],slot:0,rule:{...rule,target:7}});
  g.dispatch('distributeStock');
  assert.equal(g.state.factory.batches.length,1);
  g.dispatch('nextDay');
  g.dispatch('distributeStock');
  assert.equal(g.state.factory.batches.length,0);
  const h=setup('ranch','barn','dairyWorks','cheeseRoom');
  put(h.state,'store','cowMilk',h.state.day,20,200);
  for(const item of ['starter','rennet']) giveSupply(h.state,item,1,1);
  h.dispatch('includeRecipe',{recipe:'butter',enabled:false});
  h.dispatch('distributeStock');
  assert.equal(h.state.factory.batches.length,1);
  reload(h);
});
test('bulk harvest refills once and mixer takes only leftover produce',()=>{
  const g=setup('mixer');
  retail(g,'radish');
  install(g.state,'harvester',1);
  for(const bed of g.state.beds.slice(0,3)) Object.assign(bed,{crop:'radish',growth:1,tilled:true});
  g.dispatch('collectBulk',{area:'garden',all:true,to:'store'});
  assert.equal(objects(g.state.store),10);
  assert.equal(g.state.stats.autoUnits,8);
  g.dispatch('distributeStock');
  assert.equal(objects(g.state.store),1);
  reload(g);
});
test('a configured packer spends only supplied packaging and respects a paused slot',()=>{
  const g=setup('packer');
  put(g.state,'store','radish',g.state.day,15,150);
  giveSupply(g.state,'sack',3,5);
  const house=g.state.factory.plots[0],pack={...rule,recipe:'pack',item:'radish-pack-5'};
  g.dispatch('configureLine',{house,slot:0,rule:pack,all:true});
  g.dispatch('configureLine',{house,slot:1,rule:{...pack,paused:true}});
  g.dispatch('distributeStock');
  assert.equal(g.state.store.filter(l=>l.product===pack.item).length,2);
  assert.equal(g.state.store.find(l=>l.product==='radish').quantity,5);
  reload(g);
});
