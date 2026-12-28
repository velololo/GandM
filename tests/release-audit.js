import assert from 'node:assert/strict';
import { createGame } from '../systems/engine.js';
import { weather } from '../systems/weather.js';
import { traffic } from '../systems/demand.js';
import { depart, queueHead } from '../systems/customers.js';
import { makeStain, scrub, stains } from '../systems/cleaning.js';
import { nextDay, open, tick, ticking } from '../systems/time.js';
import { farm, ripe, thirsty, harvestSize } from '../systems/farming.js';
import { supplyCount, stock, put, move } from '../systems/inventory.js';
import { order, quote } from '../systems/suppliers.js';
import { upgrade, priceOf } from '../systems/progression.js';
import { sections, place } from '../systems/shop.js';
import { free } from '../systems/storage.js';
import { pay, change, scan, due } from '../systems/checkout.js';
import { visitors } from '../data/balance.js';
import { validate, decode } from '../systems/save.js';
const counts={};for(let d=1;d<=280;d++) counts[weather(d).name]=(counts[weather(d).name]??0)+1;
console.log('weather 280 days',counts);
const r=createGame(6);put(r,sections(r)[0].id,'radish',1,8,1600);
const reputation=[];for(const rating of [1,2,3,4,5]){r.rating=rating;reputation.push([rating,+traffic(r).toFixed(3)]);}
console.log('traffic at identical stock, rating 1..5',reputation);
r.rating=4;r.dirt=Array.from({length:6},()=>makeStain(r,'prints',1,1));
for(let i=0;i<30;i++)depart(r,{satisfaction:1,left:10,patience:10},true);
const dirty=r.rating;r.dirt=[];let recover=0;while(r.rating<4 && recover<200){depart(r,{satisfaction:1,left:10,patience:10},true);recover++;}
console.log('30 dirty fully satisfied visitors', {reputation:dirty,complaints:r.stats.complaints,recoverClean:recover});
function supply(s){
  for(const from of ['store','bag'])for(const product of new Set(s[from].map(l=>l.product))) {
    for(const p of sections(s).filter(p=>p.product===product||!p.product)) {
      if(!s[from].some(l=>l.product===product))break;
      if(free(s,p.id))try{stock(s,{from,to:p.id,product,quantity:'all'});}catch{}
    }
  }
  for(const lot of [...s.bag]){const n=Math.min(free(s,'store'),lot.quantity);if(n)move(s,{from:'bag',to:'store',id:lot.id,quantity:n});}
}
function tidy(s){for(const d of [...s.dirt]){const tool=stains[d.type].tool;try{if(tool==='hand')scrub(s,{tool,id:d.id});else scrub(s,{tool,points:Array.from({length:6},(_,i)=>[d.x+(i%2?1:-1),d.y])});}catch{}}}
function run(seed){
  let s=createGame(seed), expansionDay=0,tomatoDay=0, totalComplaints=0;
  for(let day=1;day<=28;day++){
    assert.equal(s.day,day);
    for(const [id,q] of Object.entries(s.market.goods))s.prices[id]=q.price;
    for(const f of s.fixtures.filter(f=>f.cell===null))for(let cell=0;cell<s.rows*s.columns;cell++){try{place(s,{id:f.id,cell});break;}catch{}}
    supply(s);
    if(day>=5&&!s.levels.beds&&s.cash>=priceOf(s,'beds')+350){upgrade(s,{id:'beds'});expansionDay=day;}
    if(day>=5&&!s.levels.tomato&&!quote(s,'up-tomato').reason&&s.cash>=priceOf(s,'tomato')+350){upgrade(s,{id:'tomato'});tomatoDay=day;}
    if(day>=3&&s.gear.shelf===1&&!s.orders.some(o=>o.item==='shelf')&&s.cash>=s.market.supplies.shelf.price+350)order(s,{item:'shelf',quantity:1});
    const veg=['radish','lettuce','carrot'];if(s.levels.tomato)veg.push('tomato');
    for(const [index,b] of s.beds.entries()){
      if(ripe(b)&&free(s,'bag')>=harvestSize(b)){farm(s,{index,tool:'basket',to:'bag'});supply(s);}
      const p=s.beds[index],id=veg[index%veg.length];
      if(!p.crop&&supplyCount(s,id)){if(!p.tilled)farm(s,{index,tool:'hoe'});farm(s,{index,tool:'seeds',seed:id});}
      if(thirsty(s.beds[index]))farm(s,{index,tool:'water'});
    }
    if(sections(s).some(p=>p.lots.length)){
      open(s);let steps=0;
      while(ticking(s)&&steps++<500){tick(s);const c=queueHead(s);if(c){const id=c.id;for(const {unit} of [...c.basket])scan(s,{id,unit});if(c.method==='cash'){let left=due(c);for(const note of visitors.denominations)while(left>=note){change(s,{id,note});left-=note;}}pay(s,{id});supply(s);}if(steps%12===0)tidy(s);}
      assert.equal(s.customers.length,0);
    }
    tidy(s);totalComplaints+=s.stats.complaints??0;
    // Reinvest only cash earned in actual sales; do not inject any money or goods.
    for(const item of veg){const n=s.beds.filter((_,i)=>veg[i%veg.length]===item).length-supplyCount(s,item);if(n>0&&s.cash>=n*s.market.supplies[item].price)order(s,{item,quantity:n});}
    validate(s);s=decode(JSON.stringify(s));if(day<28)nextDay(s);
  }
  return {cash:s.cash,turnover:s.turnover,expansionDay,tomatoDay,rating:+s.rating.toFixed(2),complaints:totalComplaints};
}
const runs=Array.from({length:16},(_,i)=>run(101+i));
const average=Object.fromEntries(Object.keys(runs[0]).map(k=>[k,+(runs.reduce((sum,r)=>sum+r[k],0)/runs.length).toFixed(2)]));
assert.ok(runs.every(r=>r.expansionDay>0 && r.tomatoDay>0 && r.cash>0));
console.log('28 days from real initial state, 16 seeds', {average,minCash:Math.min(...runs.map(r=>r.cash)),allExpanded:true,allTomato:true});
