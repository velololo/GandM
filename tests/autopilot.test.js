import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../systems/engine.js';
import { upgrade } from '../systems/progression.js';
import { installMachine, startJob } from '../systems/factory.js';
import { configureLine, setReserve, runFactory } from '../systems/autopilot.js';
import { nextDay } from '../systems/time.js';
import { put, giveSupply } from '../systems/inventory.js';
import { capacity } from '../systems/storage.js';
import { decode } from '../systems/save.js';
import { quote } from '../systems/suppliers.js';
import { technology } from '../ui/technology.js';
import { machines } from '../data/factory.js';

const reload=s=>decode(JSON.stringify(s));
function farm(...ids) {
  const s=createGame(129);
  s.cash=s.turnover=100000;
  while(s.day<12) nextDay(s);
  for(const id of ['potato','orchard','factory',...ids]) upgrade(s,{id});
  s.factory.machines.forEach((m,plot)=>installMachine(s,{id:m.id,plot}));
  return s;
}
function enable(s,recipe,target=0,plot=0,extra={}) {
  configureLine(s,{house:s.factory.plots[plot],slot:0,all:true,
    rule:{recipe,load:1,paused:false,to:'store',item:'',target,...extra}});
}
test('tree covers every workshop and both bakery paths, checks cart and direct purchases',()=>{
  const s=farm(),html=technology(s);
  for(const key of Object.keys(machines)) assert.ok(html.includes('milestone:up-'+key+'"'));
  assert.match(quote(s,'up-mill').reason,/Пшеница/);
  assert.throws(()=>upgrade(s,{id:'mill'}),/Пшеница/);
  assert.throws(()=>upgrade(s,{id:'cheeseRoom'}),/Молочный/);
  assert.throws(()=>upgrade(s,{id:'bakery'}),/или/);
  reload(farm('wheat','mill','bakery'));
  reload(farm('sugarBeet','sugarPlant','ranch','coop','bakery'));
});
test('morning cycles protect reserves and respect output already in progress after reload',()=>{
  let s=farm('wheat','mill');
  put(s,'store','wheat',s.day,30,300);
  enable(s,'grind',10);
  setReserve(s,{item:'wheat',count:15});
  nextDay(s);
  assert.equal(s.factory.batches.length,1);
  assert.equal(s.store[0].quantity,20);
  s=reload(s);
  setReserve(s,{item:'wheat',count:10});
  runFactory(s);
  assert.equal(s.factory.batches.length,2);
  nextDay(s);
  assert.equal(s.factory.batches.length,0);
  assert.equal(s.store.find(l=>l.product==='flour').quantity,14);
  reload(s);
});
test('full store leaves finished batch intact and a manual slot remains untouched',()=>{
  const s=farm('wheat','mill');
  put(s,'store','wheat',s.day,20,200);
  startJob(s,{house:s.factory.plots[0],slot:0,recipe:'grind',confirm:true,inputs:[{from:'store',id:s.store[0].id,quantity:10}]});
  enable(s,'grind');
  runFactory(s);
  put(s,'store','radish',s.day,capacity(s,'store'),100);
  nextDay(s);
  assert.equal(s.factory.batches.length,2);
  s.store=[];
  runFactory(s);
  assert.equal(s.factory.batches.length,1);
  assert.equal(s.factory.batches[0].slot,0);
  assert.equal(s.store[0].quantity,7);
});
test('cheese keeps its automatic destination through aging',()=>{
  let s=farm('ranch','barn','dairyWorks','cheeseRoom');
  put(s,'store','cowMilk',s.day,10,200);
  for(const key of ['starter','rennet']) giveSupply(s,key,1,12);
  enable(s,'gouda',1);
  runFactory(s);
  nextDay(s);
  s=reload(s);
  assert.equal(s.factory.batches[0].house,s.factory.plots[1]);
  nextDay(s);
  assert.ok(s.store.some(l=>l.product==='gouda'));
  reload(s);
});
test('automatic slaughter and corrupted slot numbers are rejected',()=>{
  const s=farm('ranch','pigsty','butcher');
  assert.throws(()=>enable(s,'meat'));
  const m=farm('wheat','mill');
  enable(m,'grind');
  m.factory.machines[0].rules[55]=m.factory.machines[0].rules[0];
  assert.throws(()=>reload(m));
});
test('four bakery lines share a target and leave eggs for other uses',()=>{
  let s=farm('sugarBeet','sugarPlant','ranch','coop','bakery');
  put(s,'store','eggs',s.day,56,100);
  put(s,'store','sugar',s.day,12,100);
  enable(s,'meringue',15,1);
  runFactory(s);
  assert.equal(s.factory.batches.length,3);
  assert.equal(s.store.find(l=>l.product==='eggs').quantity,14);
  s=reload(s);
  nextDay(s);
  assert.equal(s.store.find(l=>l.product==='meringue').quantity,15);
  assert.equal(s.factory.batches.length,0);
});
test('packing a single unit of target stock does not loop or duplicate it',()=>{
  const s=farm('packer');
  put(s,'store','radish',s.day,10,100);
  giveSupply(s,'sack',2,5);
  enable(s,'pack',1,0,{item:'radish-pack-5'});
  runFactory(s);
  runFactory(s);
  assert.equal(s.store.find(l=>l.product==='radish').quantity,5);
  assert.equal(s.store.find(l=>l.product==='radish-pack-5').quantity,1);
  reload(s);
});
