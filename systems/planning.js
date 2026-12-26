// A conservative, finite delivery plan. Dates are offsets from this morning.
// Each trial owns its resources. Nothing here ticks the game or draws RNG.
import { crops } from '../data/crops.js';
import { trees } from '../data/trees.js';
import { products, volume } from '../data/products.js';
import { lineCount, machineLevel, recipes, pigGrowth } from '../data/factory.js';
import { species } from '../data/ranch.js';
import { wholesale } from '../data/balance.js';
import { harvestSize } from './farming.js';
import { cycleDays, fruitCount } from './orchard.js';
import { readyDay, distribute } from './processing.js';
import { free, available, rate, used } from './storage.js';
import { fixtures } from '../data/equipment.js';
import { meatFactor } from './factory.js';
import { sum } from './utils.js';

export function forecastSupply(s) {
  const plan={cash:s.cash,bag:free(s,'bag'),store:free(s,'store'),chilled:free(s,'cold'),coldSpeed:rate(s,'cold'),stock:[],supplies:{},slots:{},
    beds:[],harvests:[],herd:[],pigs:[],cold:[]};
  const add=(l,speed=1,shelf=false)=>plan.stock.push({shelf,id:l.product,n:available(l),day:0,age:l.age,speed});
  for(const l of [...s.bag,...s.store]) add(l);
  for(const l of s.cold) add(l,plan.coldSpeed);
  for(const f of s.fixtures) if(f.cell!==null) for(const part of f.sections) {
    const speed=fixtures[f.type].preservation;
    for(const l of part.lots) add(l,speed,true);
    const n=part.capacity-used(part.lots);
    if(speed<1 && n) plan.cold.push({n,speed,product:part.lots.length?part.product:null,
      categories:fixtures[f.type].sections[f.sections.indexOf(part)].allowed});
  }
  for(const l of s.supplies) plan.supplies[l.item]=(plan.supplies[l.item]??0)+l.quantity;
  plan.deliveries=Object.fromEntries(s.orders.map(o=>[o.item,o.quantity]));
  for(const b of s.beds) {
    if(!b.crop) plan.beds.push(0);
    else plan.harvests.push({id:b.crop,n:harvestSize(b),day:crops[b.crop].days-b.growth});
  }
  for(const t of s.orchard) if(t.tree) {
    const spec=trees[t.tree];
    for(let d=cycleDays(t)-t.progress;d<=wholesale.leadDays;d+=spec.repeat)
      plan.harvests.push({id:t.tree,n:d===cycleDays(t)-t.progress?fruitCount(t):spec.yieldCount,day:d});
  }
  for(const a of s.ranch.animals) {
    const t=species[a.type];
    if(a.type==='pig') {
      const nights=Math.ceil(pigGrowth.days-a.growth/100);
      const weight=Math.min(pigGrowth.referenceWeight,a.weight+Math.round((pigGrowth.days-a.growth/100)*pigGrowth.gain));
      plan.pigs.push({nights,weight,food:a.food,today:meatFactor(a)});
      continue;
    }
    const lots=sum(a.lots,l=>l.quantity);
    for(const l of a.lots) plan.harvests.push({id:t.product,n:l.quantity,day:0,age:s.day-l.day,
      nest:a.type==='hen'?plan.herd.length:undefined});
    plan.herd.push({type:a.type,food:a.food,days:[],clear:a.type==='hen'?lots:0});
  }
  const batches=new Map(s.factory.batches.map(b=>[b.house+':'+b.slot,b]));
  const pending=[];
  for(const m of s.factory.machines) if(s.factory.plots.includes(m.id)) {
    const slots=plan.slots[m.type]??=[];
    for(let slot=0;slot<lineCount(m);slot++) {
      const b=batches.get(m.id+':'+slot),load=machineLevel(m).load;
      if(!b) {slots.push({ready:0,booked:[],load});continue;}
      if(recipes[b.recipe].aging && b.agingStart===undefined) {pending.push({b,load});continue;}
      const day=Math.max(0,readyDay(b)-s.day);
      const goods=b.outputs.filter(l=>products[l.item]);
      if(!space(plan,sum(goods,l=>l.quantity*volume(l.item)))) continue;
      for(const l of goods) plan.stock.push({id:l.item,n:l.quantity,day,speed:1,
        age:(l.age??0)+Math.max(0,s.day-readyDay(b))});
      slots.push({ready:day,booked:[],load});
    }
  }
  // Pending cheeses have first claim on chamber space, even before a new
  // wholesale order is considered. Forecast collection only with actual room.
  for(const {b,load} of pending.sort((a,b)=>a.b.day-b.b.day||a.b.id-b.b.id)) {
    const rooms=plan.slots.cheeseRoom??[];
    const ready=rooms.reduce((best,c,i)=>best<0 || c.ready<rooms[best].ready?i:best,-1);
    if(ready<0) continue;
    const start=Math.max(0,b.day+1-s.day,rooms[ready].ready);
    const finish=start+recipes[b.recipe].days-1;
    const goods=b.outputs.filter(l=>products[l.item]);
    if(!space(plan,sum(goods,l=>l.quantity*volume(l.item)))) continue;
    rooms[ready]={...rooms[ready],ready:finish};
    plan.slots.dairyWorks.push({ready:start,booked:[],load});
    for(const l of goods) plan.stock.push({id:l.item,n:l.quantity,day:finish,age:0,speed:1});
  }
  return plan;
}

// Keep room for whole harvests and all byproducts, even for partial orders.
// No reliance on future retail sales to free space or pay for supplies.
const room=p=>Math.max(p.store,p.bag,p.chilled);
function space(p,n,refrigerated=false) {
  const key=refrigerated?'chilled':p.store>=n?'store':p.bag>=n?'bag':'chilled';
  if(p[key]<n) return false;
  p[key]-=n;
  return true;
}
function supply(s,p,id,n,day) {
  const held=Math.min(p.supplies[id]??0,n);
  const pending=day>0?Math.min(p.deliveries[id]??0,n-held):0;
  const buy=n-held-pending;
  const cost=buy*s.market.supplies[id].price;
  if((buy && !day) || cost>p.cash) return false;
  p.cash-=cost;
  if(held) p.supplies[id]-=held;
  if(pending) p.deliveries[id]-=pending;
  return true;
}
function take(p,id,n,day,minLife,processing=false) {
  const life=products[id].life;
  for(const lot of p.stock) {
    if(lot.id!==id || !lot.n || lot.day>day) continue;
    const age=lot.age+(day-lot.day)*lot.speed;
    if(age>=life || life-age<minLife) continue;
    if(processing && lot.shelf && !space(p,Math.min(lot.n,n))) continue;
    const count=Math.min(lot.n,n);
    n-=count;
    lot.n-=count;
    if(!n) break;
  }
  return n;
}
function harvest(s,p,id,n,day,minLife) {
  const life=products[id].life;
  for(const [index,h] of p.harvests.entries()) {
    if(h.id!==id || !h.n || h.day>day) continue;
    const age=(h.age??0)+day-h.day;
    const cool=life-age<minLife;
    if(cool && life-(h.age??0)-(day-h.day)*p.coldSpeed<minLife) continue;
    // A single collection empties the entire nest, including older eggs.
    // Reserve room once, independently of how many lots go into the order.
    const hen=p.herd[h.nest];
    if(!space(p,hen?hen.clear:h.n,cool)) continue;
    if(hen) p.herd[h.nest]={...hen,clear:0};
    const count=Math.min(h.n,n);
    p.stock.push({...h,n:h.n-count,age:h.age??0,speed:1});
    p.harvests[index]={...h,n:0};
    n-=count;
    if(!n) return 0;
  }
  const crop=crops[id];
  if(crop && (!crop.unlock || s.levels[crop.unlock])) {
    // Plant just in time. An occupied plot isn't promised to a second crop.
    const start=day-crop.days;
    for(let i=0;i<p.beds.length && n;i++) {
      if(p.beds[i]>start || room(p)<crop.yieldCount || !supply(s,p,id,1,start)) continue;
      p.beds[i]=day;
      space(p,crop.yieldCount);
      p.stock.push({id,n:Math.max(0,crop.yieldCount-n),day,age:0,speed:1});
      n=Math.max(0,n-crop.yieldCount);
    }
  }
  return n;
}
function livestock(s,p,id,n,day,minLife) {
  const spec=products[id];
  for(let d=day;d>0 && n;d--) {
    const elapsed=day-d;
    for(const [index,a] of p.herd.entries()) {
      const t=species[a.type];
      if(t.product!==id || a.days.includes(d) || room(p)<t.yield+a.clear) continue;
      // Only count extra nights in installed, compatible cold space. Each
      // section is exclusive to a single product and each unit is used once.
      const cold=elapsed>spec.life-minLife;
      const shelf=cold && p.cold.find(c=>c.n && (!c.product || c.product===id) &&
        c.categories.includes(spec.category) && elapsed*c.speed<=spec.life-minLife);
      const warehouse=cold && p.chilled>=t.yield+a.clear && elapsed*p.coldSpeed<=spec.life-minLife;
      if(cold && !shelf && !warehouse) continue;
      if(!supply(s,p,t.feed,t.ration-(d===1?a.food:0),d-1)) continue;
      space(p,t.yield+a.clear,warehouse);
      p.herd[index]={...a,clear:0,days:[...a.days,d]};
      const count=Math.min(t.yield,n,shelf && !warehouse?shelf.n:Infinity);
      if(shelf && !warehouse) {shelf.product=id;shelf.n-=count;}
      n-=count;
      if(!n) return 0;
    }
  }
  return n;
}
function manufacture(s,p,id,n,day,minLife) {
  const spec=Object.values(recipes).find(r=>r.days>0 && (Object.hasOwn(r.outputs,id) || Object.hasOwn(r.byproducts,id)));
  if(!spec) return n;
  const slots=p.slots[spec.machine];
  if(!slots?.length) return n;
  for(let finish=day;finish>=spec.days && day-finish<=products[id].life-minLife;finish-=spec.days) {
    const start=finish-spec.days;
    for(let i=0;i<slots.length && n;i++) {
      const slot=slots[i];
      if(slot.ready>start || slot.booked.some(t=>Math.abs(t-start)<spec.days) || p.cash<spec.expense) continue;
      const roomSlot=spec.aging?p.slots.cheeseRoom?.findIndex(c=>c.ready<=start+1 &&
        !c.booked.some(t=>Math.abs(t-(start+1))<7)):-1;
      if(spec.aging && !(roomSlot>=0)) continue;
      let factor=1;
      if(spec!==recipes.meat) {
        factor=Math.min(slot.load,Math.ceil(n/(spec.outputs[id]??spec.byproducts[id])));
        if(p.cash<spec.expense*factor) return n;
        p.cash-=spec.expense*factor;
        for(const [item,q] of Object.entries(spec.materials??{}))
          if(!supply(s,p,item,q*factor,start)) return n;
        for(const [input,amount] of Object.entries(spec.inputs)) {
          const left=take(p,input,amount*factor,start,0,true);
          if(left) {
            const source=products[input].source;
            const missing=source==='factory'?manufacture(s,p,input,left,start,0):
              source==='ranch'?livestock(s,p,input,harvest(s,p,input,left,start,.25),start,.25):
                harvest(s,p,input,left,start,.25);
            if(missing) return n;
          }
        }
      } else {
        p.cash-=spec.expense;
        const pig=p.pigs.find(a=>!a.used && a.nights<=start);
        if(!pig) return n;
        // Even a mature pig loses condition after an unfed night. Count
        // tonight's filled trough only for tonight, never as future stock.
        const firstNight=Math.max(0,start-Math.max(1,pig.nights));
        for(let d=firstNight;d<start;d++) {
          const needed=species.pig.ration-(d===0?pig.food:0);
          if(!supply(s,p,species.pig.feed,needed,d)) return n;
        }
        pig.used=true;
        factor=start?pig.weight/pigGrowth.referenceWeight:pig.today;
      }
      slots[i]={...slot,booked:[...slot.booked,start]};
      if(spec.aging) {
        const c=p.slots.cheeseRoom[roomSlot];
        p.slots.cheeseRoom[roomSlot]={...c,booked:[...c.booked,start+1]};
      }
      const out=distribute(spec,0,factor).filter(l=>products[l.item]);
      if(!space(p,sum(out,l=>l.quantity))) return n;
      for(const l of out) p.stock.push({id:l.item,n:l.quantity,day:finish,age:0,speed:1});
      n=take(p,id,n,day,minLife);
    }
  }
  return n;
}
function fill(s,p,order,line,day) {
  const {product,minLife}=line;
  const reserved=sum(order.lots,l=>l.product===product && products[product].life-l.age-day>=minLife?l.quantity:0);
  let n=take(p,product,line.quantity-reserved,day,minLife);
  if(!n) return true;
  const spec=products[product],id=spec.base??product;
  if(spec.base) {
    const start=day-recipes.pack.days;
    // Zero-day recipes can reuse the same slot after manual collection.
    if(!p.slots.packer?.some(slot=>slot.ready<=start) || !supply(s,p,spec.format,n,start) ||
      (p.cash-=recipes.pack.expense*n)<0 || room(p)<volume(product)) return false;
    n=take(p,id,n*spec.units,day,minLife,true);
    if(!n) return true;
  }
  if(spec.source==='factory') return !manufacture(s,p,id,n,day,minLife);
  n=harvest(s,p,id,n,day,minLife);
  if(n && spec.source==='ranch') n=livestock(s,p,id,n,day,minLife);
  return !n;
}

// A large herd and its nests are by far the biggest part of a plan.
// Share untouched records, replacing just the animals and harvests used
// by this trial. All mutable stock, slot calendars and budgets are private.
function trialPlan(plan) {
  return {...plan,herd:plan.herd.slice(),harvests:plan.harvests.slice(),beds:plan.beds.slice(),
    supplies:{...plan.supplies},deliveries:{...plan.deliveries},
    stock:plan.stock.map(l=>({...l})),cold:plan.cold.map(c=>({...c})),
    pigs:plan.pigs.map(a=>({...a})),slots:Object.fromEntries(Object.entries(plan.slots).map(([id,a])=>[id,a.slice()]))};
}
export function schedule(s,plan,order) {
  for(let day=0;day<=Math.min(wholesale.leadDays,order.due-s.day);day++) {
    const trial=trialPlan(plan);
    if(order.lines.every(line=>fill(s,trial,order,line,day))) return trial;
  }
  return null;
}
export function commitments(s) {
  let plan=forecastSupply(s);
  for(const o of s.contracts.filter(o=>o.status==='active').sort((a,b)=>a.due-b.due || a.id-b.id)) {
    plan=schedule(s,plan,o);
    if(!plan) return null;
  }
  return plan;
}
