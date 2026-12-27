// Controlled 24-day comparison. Run with node tests/orchard-balance.js.
import assert from 'node:assert/strict';
import { visitors } from '../data/balance.js';
import { trees } from '../data/trees.js';
import { createGame } from '../systems/engine.js';
import { nextDay, open, tick } from '../systems/time.js';
import { farm, ripe, thirsty, harvestSize } from '../systems/farming.js';
import { tend, needsWater, fruitReady, fruitCount } from '../systems/orchard.js';
import { order } from '../systems/suppliers.js';
import { upgrade, install } from '../systems/progression.js';
import { free, used } from '../systems/storage.js';
import { sections, place } from '../systems/shop.js';
import { move, stock, supplyCount } from '../systems/inventory.js';
import { queueHead } from '../systems/customers.js';
import { scan, change, due, pay } from '../systems/checkout.js';
import { scrub, stains } from '../systems/cleaning.js';
import { profit, cashFlow } from '../systems/economy.js';
import { sum } from '../systems/utils.js';
import { validate } from '../systems/save.js';

const vegetables=['radish','lettuce','carrot'];
const fruit=['apple','pear','apple'];
const strategies={
  garden:[...vegetables,...vegetables],
  orchard:[...fruit,...fruit],
  mixed:[...vegetables,...fruit],
};
const days=24, runs=16;
function supplyShelves(s) {
  const slots=sections(s);
  for(const from of ['store','bag']) {
    for(const product of new Set(s[from].map(l=>l.product))) {
      const part=slots.find(p=>p.product===product)??slots.find(p=>!p.product);
      if(part && free(s,part.id)) stock(s,{from,to:part.id,product,quantity:'all'});
    }
  }
  for(const lot of [...s.bag]) {
    const quantity=Math.min(free(s,'store'),lot.quantity);
    if(quantity) move(s,{from:'bag',to:'store',id:lot.id,quantity});
  }
}
function sell(s) {
  if(!sections(s).some(p=>p.lots.length)) return;
  open(s);
  for(let i=0;i<400 && (s.phase==='open'||s.customers.length);i++) {
    tick(s);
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
    supplyShelves(s);
  }
  assert.equal(s.customers.length,0);
  for(const d of [...s.dirt]) {
    const tool=stains[d.type].tool;
    if(tool==='hand') scrub(s,{tool,id:d.id});
    else scrub(s,{tool,points:Array.from({length:6},(_,i)=>[d.x+(i%2?1:-1),d.y])});
  }
}
function simulate(seed,plan) {
  const s=createGame(seed);
  while(s.day<5) nextDay(s);
  s.cash=3000;
  s.turnover=850;
  install(s,'shelf',1);
  place(s,{id:s.fixtures.at(-1).id,cell:0});
  const veg=plan.filter(id=>!trees[id]), orchard=plan.filter(id=>trees[id]);
  if(orchard.length) {
    for(const id of ['potato','orchard','tree-pear']) upgrade(s,{id});
    while(s.orchard.length<orchard.length) upgrade(s,{id:'orchardSlot'});
    for(const id of orchard) order(s,{item:trees[id].stock,quantity:1});
  }
  const metrics={revenue:0,fruit:0,investments:0,change:0,profit:0,sold:0,discarded:0};
  let harvested=0;
  for(let d=0;d<days;d++) {
    if(d) nextDay(s);
    for(const [product,q] of Object.entries(s.market.goods)) s.prices[product]=q.price;
    supplyShelves(s);
    veg.forEach((seed,index)=>{
      const b=s.beds[index];
      if(ripe(b) && free(s,'bag')>=harvestSize(b)) {
        harvested+=harvestSize(b);
        farm(s,{index,tool:'basket'});
        supplyShelves(s);
      }
      if(!s.beds[index].crop && supplyCount(s,seed)) {
        farm(s,{index,tool:'hoe'});
        farm(s,{index,tool:'seeds',seed});
      }
      if(thirsty(s.beds[index])) farm(s,{index,tool:'water'});
    });
    if(d) orchard.forEach((species,index)=>{
      const p=s.orchard[index];
      if(!p.tree) {
        tend(s,{index,tool:'dig'});
        tend(s,{index,tool:'saplings',species});
      }
      if(fruitReady(p) && free(s,'bag')>=fruitCount(p)) {
        harvested+=fruitCount(p);
        tend(s,{index,tool:'basket'});
        supplyShelves(s);
      }
      if(needsWater(p)) tend(s,{index,tool:'water'});
    });
    sell(s);
    for(const item of new Set(veg)) {
      const quantity=veg.filter(id=>id===item).length-supplyCount(s,item);
      if(quantity>0 && d<days-1 && s.cash>=quantity*s.market.supplies[item].price) order(s,{item,quantity});
    }
    const e=s.stats;
    metrics.revenue+=e.revenue/100;
    metrics.fruit+=e.fruitRevenue/100;
    metrics.investments+=e.orchardInvestments/100;
    metrics.profit+=profit(e)/100;
    metrics.change+=cashFlow(e)/100;
    metrics.sold+=sum(Object.values(e.sold),n=>n);
    metrics.discarded+=e.discarded;
    assert.equal(s.cash,3000+metrics.change);
    assert.equal(e.visitors,e.served+e.lost);
    validate(s);
  }
  const left=used([...s.bag,...s.store,...sections(s).flatMap(p=>p.lots)]);
  assert.equal(harvested,metrics.sold+metrics.discarded+left);
  return metrics;
}
for(const [name,plan] of Object.entries(strategies)) {
  const sums={};
  for(let seed=41;seed<41+runs;seed++) {
    const sample=simulate(seed,plan);
    for(const [key,n] of Object.entries(sample)) sums[key]=(sums[key]??0)+n/runs;
  }
  console.log(name,...Object.entries(sums).map(([k,v])=>k+'='+v.toFixed(1)));
}
