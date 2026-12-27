import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from '../systems/engine.js';
import {open,tick,ticking} from '../systems/time.js';
import {arrive} from '../systems/customers.js';
import {fixture} from '../systems/shop.js';
import {put} from '../systems/inventory.js';
import {registerGoods} from '../systems/market.js';
import {nextID} from '../systems/utils.js';

// Synthetic peak load. Clear day with the reputation and complaint rules of 0.14.
test('fair day with 80 simultaneous visitors, 34 displays and 20 self-checkouts',()=>{
 const s=createGame(123);
 Object.assign(s,{day:133,rating:4.5,columns:18,rows:14,fixtures:[]});
 s.settings.speed=3;
 Object.assign(s.gear,{robot:1,autoStock:1,pallet:50,kiosk:20});
 Object.assign(s.retail,{enabled:true,interval:3});
 const ids=['carrot','radish','lettuce','pumpkin','berry','tomato','potato'];
 for(const id of ids)s.levels[id]=1;
 registerGoods(s);
 for(const id of ids)put(s,'store',id,s.day,1200,120000);
 for(let i=0;i<34;i++){
  const f=fixture(s,i<17?'deepBin':'shelf',Math.floor(i/8)*36+(i%8)*2);
  s.fixtures.push(f);
  for(const [j,p] of f.sections.entries())put(s,p.id,ids[(i+j)%ids.length],s.day,p.capacity,p.capacity*100);
 }
 for(let i=0;i<20;i++)s.terminals.push({id:nextID(s),enabled:true,elapsed:0,line:[],served:0,revenue:0,paid:0});
 open(s);
 for(let i=0;i<80;i++)arrive(s);
 let steps=0;
 while(ticking(s) && steps<500) {
   tick(s);
   steps++;
   const ids=s.terminals.flatMap(t=>t.line);
   assert.equal(new Set(ids).size,ids.length);
   for(const id of ids) assert.ok(s.customers.some(c=>c.id===id));
 }
 assert.equal(steps,236);
 assert.equal(s.customers.length,0);
 assert.equal(s.stats.visitors,234);
 assert.equal(s.stats.selfServed,227);
 assert.equal(s.stats.revenue,6192000);
 assert.equal(s.stats.complaints,89);
 assert.ok(s.terminals.every(t=>!t.line.length));
 assert.ok(s.fixtures.every(f=>f.sections.every(p=>p.lots.every(l=>l.reserved===0))));
});
