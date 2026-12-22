// Reproducible, financed working farm and a separate technical boundary test.
import assert from 'node:assert/strict';
import { industrial } from './fixtures/industrial.js';
import { createGame } from '../systems/engine.js';
import { nextDay, open, tick, ticking } from '../systems/time.js';
import { upgrade, install, upgradeLimit } from '../systems/progression.js';
import { order } from '../systems/suppliers.js';
import { stock, transferStock } from '../systems/inventory.js';
import { collectLines, expandMachine, installMachine } from '../systems/factory.js';
import { lineCount } from '../data/factory.js';
import { limits } from '../data/scale.js';
import { visitors, toolPaths } from '../data/balance.js';
import { readyCount, build, expandHouse } from '../systems/ranch.js';
import { selectZone, harvestZone, collectAnimals, zoneCount } from '../systems/zones.js';
import { ripe } from '../systems/farming.js';
import { fruitReady } from '../systems/orchard.js';
import { roomFor, used } from '../systems/storage.js';
import { contract, sources } from '../systems/contracts.js';
import { commitments, schedule } from '../systems/planning.js';
import { queueHead } from '../systems/customers.js';
import { scan, change, due, pay } from '../systems/checkout.js';
import { sum } from '../systems/utils.js';
import { fits, blocked, serviceCell, threshold, navigation } from '../systems/shop.js';
import { profit } from '../systems/economy.js';
import { decode } from '../systems/save.js';

const ms=(fn)=>{
  const t=performance.now();
  fn();
  return Math.round((performance.now()-t)*10)/10;
};
function restore(s) {
  const serialized=JSON.stringify(s);
  let loaded;
  const loadMs=ms(()=>{loaded=decode(serialized);});
  assert.deepEqual(loaded,s);
  return {bytes:Buffer.byteLength(serialized),loadMs};
}
function shift(s) {
  for(const [id,q] of Object.entries(s.market.goods)) s.prices[id]=q.price;
  for(const from of ['cold','store']) for(const product of new Set(s[from].map(l=>l.product))) {
    for(const f of s.fixtures) for(const p of f.sections) {
      if(!s[from].some(l=>l.product===product)) break;
      if(f.cell!==null && fits(f,p,product) && (!p.product || p.product===product) && roomFor(s,p.id,product))
        stock(s,{from,to:p.id,product,quantity:'all'});
    }
  }
  open(s);
  const walls=blocked(s);
  let steps=0;
  while(ticking(s)) {
    assert.ok(++steps<2000);
    tick(s);
    for(const c of s.customers) {
      assert.ok(!walls.has(c.cell));
      assert.ok(c.stage==='entry' || (c.cell>=0 && c.cell<s.rows*s.columns) ||
        [threshold(s),serviceCell(s)].includes(c.cell));
    }
    const c=queueHead(s);
    if(!c) continue;
    const id=c.id;
    for(const {unit} of [...c.basket]) scan(s,{id,unit});
    if(c.method==='cash') {
      let left=due(c);
      for(const note of visitors.denominations) while(left>=note) {
        change(s,{id,note});
        left-=note;
      }
    }
    pay(s,{id});
  }
  assert.equal(s.dirt.length,0);
}

function workingFarm() {
  let farm;
  const setupMs=ms(()=>{farm=industrial();});
  const {s,spendLand,construction,delivered}=farm;
  console.log('Setup',{setupMs,spendLand,construction,delivered,store:used(s.store),cold:used(s.cold),
    lines:sum(s.factory.machines,lineCount),jobs:s.factory.batches.length,...restore(s)});
  const days=[],shifts=[],restores=[],ledgers=[];
  let offers=0,large=0,harvested=0,animalUnits=0;
  transferStock(s,{from:'cold',to:'store'});
  for(let day=1;day<=8;day++) {
    days.push(ms(()=>nextDay(s)));
    assert.ok(s.ranch.animals.every(a=>a.mood===100));
    if(day===1) {
      const collectMs=ms(()=>{
        for(const m of s.factory.machines.slice(0,20)) collectLines(s,{house:m.id,to:'store'});
      });
      assert.equal(s.factory.batches.length,0);
      console.log('320 jobs',{collectMs});
    }
    for(const area of ['garden','orchard']) {
      const ready=area==='garden'?s.beds.every(ripe):s.orchard.every(fruitReady);
      if(!ready) continue;
      const before=used(s.store);
      for(let page=0;page<zoneCount(s,area);page++) {
        selectZone(s,{area,page});
        harvestZone(s,{area,to:'store'});
      }
      harvested+=used(s.store)-before;
    }
    animalUnits+=sum(s.ranch.animals,readyCount);
    collectAnimals(s,{tool:'gather',to:'store'});
    for(let i=0;i<3;i++) collectAnimals(s,{tool:'milk',to:'cold'});
    assert.equal(sum(s.ranch.animals,readyCount),0);
    const plan=commitments(s);
    for(const o of s.contracts.filter(o=>o.status==='offer' && o.day===s.day)) {
      offers++;
      assert.ok(schedule(s,plan,o));
      large=Math.max(large,...o.lines.map(l=>l.quantity));
    }
    // Sell only complete contracts from present inventory. No emergency purchases.
    for(const o of [...s.contracts]) {
      if(o.status!=='offer' || !s.contracts.includes(o) ||
        !o.lines.every(l=>sum(sources(s,l),x=>x.quantity)>=l.quantity)) continue;
      for(const action of ['accept','prepare','ship']) contract(s,{id:o.id,action,confirm:true});
    }
    shifts.push(ms(()=>shift(s)));
    ledgers.push(s.stats);
    restores.push(restore(s));
  }
  const total=id=>sum(ledgers,l=>l[id]);
  const sold={};
  for(const l of ledgers) for(const [id,n] of Object.entries(l.sold)) sold[id]=(sold[id]??0)+n;
  console.log('Eight mornings',{days,shifts,restores,animalUnits,harvested,offers,large,sold,
    served:total('served'),shipped:total('shipped'),wholesale:total('wholesale')/100,
    retail:(total('revenue')-total('wholesale'))/100,wasteUnits:total('discarded'),
    feed:total('consumedFeed')/100,operating:sum(ledgers,profit)/100});
  assert.ok(total('served') && total('shipped') && large>99);
}
function boundaries() {
  const s=createGame(52);
  while(s.day<16) nextDay(s);
  s.cash=10000000000;
  s.turnover=50000;
  function buy(id,n=1) {for(let i=0;i<n;i++) upgrade(s,{id});}
  buy('beds',2);buy('bedEstate',63);buy('bedField');
  buy('orchard');buy('treeEstate',6);buy('orchardLand',210);buy('orchardSlot',632);
  buy('room',28);buy('widen',27);
  buy('factory');buy('factoryLand',94);buy('packer',limits.machines);
  buy('ranch');buy('ranchLand',30);buy('coop',64);
  for(const [plot,b] of s.ranch.buildings.entries()) {
    build(s,{house:b.id,plot});
    for(let i=0;i<3;i++) expandHouse(s,{id:b.id});
  }
  for(const [plot,m] of s.factory.machines.slice(0,limits.factory).entries()) {
    installMachine(s,{id:m.id,plot});
    for(let i=0;i<4;i++) expandMachine(s,{id:m.id});
  }
  for(const path of Object.values(toolPaths)) for(const item of path) install(s,item,1);
  for(const id of ['beds','orchardSlot','orchardLand','treeField','room','widen','factoryLand','mill','coop'])
    assert.equal(upgradeLimit(s,id),0,id);
  for(const [item,quantity] of Object.entries({bin:2047,hen:1024,grain:1024,rack:limits.storageUnits,
    coldRoom:limits.storageUnits,pallet:limits.storageUnits,radish:limits.order})) order(s,{item,quantity});
  assert.throws(()=>order(s,{item:'shelf',quantity:1}));
  nextDay(s);
  const dayMs=ms(()=>nextDay(s));
  assert.equal(s.orchard.length,limits.orchard);
  assert.equal(s.beds.length,limits.garden);
  assert.equal(s.fixtures.length,limits.fixtures);
  assert.equal(s.ranch.animals.length,1024);
  const nav=navigation(s);
  assert.equal(nav.floor.size,1023);
  assert.ok(nav.towards(0,serviceCell(s))>=0);
  console.log('Technical boundary',{dayMs,lines:sum(s.factory.machines.slice(0,limits.factory),lineCount),...restore(s)});
}
workingFarm();
boundaries();
