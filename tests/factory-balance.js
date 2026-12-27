// Fixed 42-day windows. Fields, deliveries, perishability, customer choice,
// reservations, cash registers and penalties all run through game rules.
import assert from 'node:assert/strict';
import { visitors } from '../data/balance.js';
import { products, packId, plant } from '../data/products.js';
import { species } from '../data/ranch.js';
import { recipes } from '../data/factory.js';
import { createGame } from '../systems/engine.js';
import { nextDay, open, tick } from '../systems/time.js';
import { queueHead } from '../systems/customers.js';
import { scan, change, due, pay } from '../systems/checkout.js';
import { free, roomFor, objects } from '../systems/storage.js';
import { place, fits, sections } from '../systems/shop.js';
import { stock, supplyCount } from '../systems/inventory.js';
import { order } from '../systems/suppliers.js';
import { upgrade } from '../systems/progression.js';
import { care, build, readyCount, mature } from '../systems/ranch.js';
import { scrub, stains } from '../systems/cleaning.js';
import { cashFlow, profit } from '../systems/economy.js';
import { sum } from '../systems/utils.js';
import { validate } from '../systems/save.js';
import { contract, fresh } from '../systems/contracts.js';
import { farm, ripe, thirsty, harvestSize } from '../systems/farming.js';
import { tend, needsWater, fruitReady, fruitCount } from '../systems/orchard.js';
import { installMachine, startJob, collectJob } from '../systems/factory.js';
import { daysLeft } from '../systems/processing.js';

const capital=40000;
const basic=['radish','lettuce','carrot'];
const plans={
  garden:{start:2,seeds:basic},
  orchard:{start:5,seeds:basic,trees:2},
  supplier:{start:8,herd:true},
  crusher:{start:8,herd:true,production:['crusher'],seeds:['wheat']},
  mill:{start:8,production:['mill'],seeds:['wheat','wheat']},
  mixer:{start:10,production:['mixer'],seeds:[...basic,...basic],pig:true},
  butcher:{start:12,production:['butcher'],pig:true},
  packs:{start:8,production:['packer'],seeds:[...basic,...basic]},
  wholesale:{start:5,seeds:[...basic,...basic],wholesale:true},
  mixed:{start:12,herd:true,trees:1,pig:true,seeds:[...basic,'wheat'],
    production:['crusher','mixer','butcher','packer'],wholesale:true},
};
const stores=s=>['store','bag'].flatMap(from=>s[from].map(l=>({...l,from})));
function display(s) {
  for(const {product,from} of stores(s)) {
    if(product==='wheat'||!s[from].some(l=>l.product===product)) continue;
    const parts=s.fixtures.filter(f=>f.cell!==null).flatMap(f=>f.sections.filter(p=>
      fits(f,p,product)&&roomFor(s,p.id,product)>0));
    const part=parts.find(p=>p.product===product)??parts.find(p=>!p.product);
    if(part) stock(s,{from,to:part.id,product,quantity:'all'});
  }
  for(const {product} of [...s.bag]) if(roomFor(s,'store',product)>0 && s.bag.some(l=>l.product===product))
    stock(s,{from:'bag',to:'store',product,quantity:'all'});
}

function trade(s) {
  display(s);
  if(!sections(s).some(p=>p.lots.length)) return;
  open(s);
  while(s.phase==='open'||s.customers.length) {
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
    display(s);
  }
  for(const d of [...s.dirt]) {
    const tool=stains[d.type].tool;
    if(tool==='hand') scrub(s,{tool,id:d.id});
    else scrub(s,{tool,points:Array.from({length:6},(_,i)=>[d.x+(i%2?1:-1),d.y])});
  }
}

function ship(s) {
  for(const o of [...s.contracts]) {
    const ready=line=>stores(s).filter(l=>l.product===line.product && fresh(l,line));
    if(o.status!=='offer' || !o.lines.every(line=>objects(ready(line))>=line.quantity)) continue;
    const id=o.id;
    contract(s,{id,action:'accept'});
    for(const line of o.lines) {
      let left=line.quantity;
      for(const l of ready(line)) {
        const quantity=Math.min(left,l.quantity);
        contract(s,{id,action:'reserve',from:l.from,lot:l.id,quantity});
        left-=quantity;
        if(!left) break;
      }
    }
    contract(s,{id,action:'ship',confirm:true});
  }
}
function select(s,accept,n) {
  const inputs=[];
  for(const l of stores(s).filter(accept)) {
    const quantity=Math.min(n,l.quantity);
    inputs.push({from:l.from,id:l.id,quantity});
    n-=quantity;
    if(!n) return inputs;
  }
}
function produce(s,recipe,inputs,extra={}) {
  const m=s.factory.machines.find(m=>m.type===recipes[recipe].machine);
  if(!m || !inputs) return false;
  const slot=[0,1].find(i=>!s.factory.batches.some(b=>b.house===m.id && b.slot===i));
  if(slot===undefined) return false;
  startJob(s,{recipe,inputs,house:m.id,slot,confirm:true,...extra});
  return true;
}
function collect(s) {
  for(const b of [...s.factory.batches]) if(!daysLeft(s,b)) {
    const n=sum(b.outputs,l=>products[l.item]?l.quantity*(products[l.item].units??1):0);
    const to=free(s,'store')>=n?'store':'bag';
    if(free(s,to)>=n) collectJob(s,{id:b.id,to});
  }
}

function simulate(seed,{start,seeds=[],production=[],trees=0,pig,herd,wholesale},days=42) {
  const s=createGame(seed);
  while(s.day<start) nextDay(s);
  s.cash=capital;
  s.turnover=start===2?0:start===5?950:5000;
  const first=s.history.length;
  const buy=(item,quantity=1)=>order(s,{item,quantity});
  const unlock=id=>upgrade(s,{id});
  if(herd||pig) {
    unlock('ranch');
    const houses=[...(herd?['coop','barn']:[]),...(pig?['pigsty']:[])];
    houses.forEach((house,plot)=>{unlock(house);build(s,{house,plot});});
    if(herd) {buy('hen',4);buy('goat');}
    if(pig) buy('pig',2);
    buy('cooler');
  }
  if(trees||production.length) {unlock('potato');unlock('orchard');}
  if(trees) {buy('sapling-apple',trees);}
  if(production.length) unlock('factory');
  if(seeds.includes('wheat')) unlock('wheat');
  production.forEach((type,plot)=>{
    unlock(type);installMachine(s,{id:s.factory.machines.at(-1).id,plot});
  });
  if(seeds.length>3||trees) buy('shelf');
  for(let d=0;d<days;d++) {
    if(d) nextDay(s);
    for(const [id,q] of Object.entries(s.market.goods)) s.prices[id]=q.price;
    for(const f of s.fixtures.filter(f=>f.cell===null)) place(s,{id:f.id,cell:f.type==='cooler'?2:0});
    collect(s);
    seeds.forEach((id,index)=>{
      const b=s.beds[index],act=tool=>farm(s,{tool,index,seed:id});
      if(ripe(b) && free(s,'bag')>=harvestSize(b)) {
        act('basket');
        if(free(s,'store')>=harvestSize(b)) stock(s,{from:'bag',to:'store',product:id,quantity:'all'});
      }
      const stocked=id==='wheat' && herd && supplyCount(s,'grain')>8;
      if(!stocked && !s.beds[index].crop && supplyCount(s,id)) {act('hoe');act('seeds');}
      if(thirsty(s.beds[index])) act('water');
    });
    if(d) for(let index=0;index<trees;index++) {
      const t=s.orchard[index],act=tool=>tend(s,{index,tool,species:'apple'});
      if(!t.tree) {act('dig');act('saplings');}
      if(fruitReady(t)&&free(s,'bag')>=fruitCount(t)) act('basket');
      if(needsWater(t)) act('water');
    }
    for(const a of [...s.ranch.animals]) {
      const id=a.id,t=species[a.type],act=tool=>care(s,{tool,id,confirm:true});
      if(readyCount(a)&&free(s,'bag')>=readyCount(a))
        for(let i=0;i<(a.type==='hen'?1:3);i++) act(a.type==='hen'?'gather':'milk');
      act('clean');
      if(mature(a)) {
        if(!produce(s,'meat',[],{animal:id})) act('sell');
        if(d<days-9) buy('pig');
      } else {
        if(supplyCount(s,t.feed)>=t.ration) act('ration');
        act('drink');
      }
    }
    if(wholesale) ship(s);
    if(d<days-1) {
      for(const item of new Set(seeds)) {
        const n=seeds.filter(id=>id===item).length-supplyCount(s,item);
        if(n>0) buy(item,n);
      }
      if(seeds.includes('wheat')) for(let i=0;i<2;i++)
        produce(s,herd?'crush':'grind',select(s,l=>l.product==='wheat',10));
      if(s.levels.mixer && supplyCount(s,'pigFeed')<3)
        produce(s,'mix',select(s,l=>plant(products[l.product]),6));
      for(const [item,need] of Object.entries({grain:herd?4:0,hay:herd?1:0,pigFeed:pig?2:0})) {
        const incoming=sum(s.factory.batches,b=>sum(b.outputs,l=>l.item===item?l.quantity:0));
        const n=need-supplyCount(s,item)-incoming;
        if(n>0) buy(item,n);
      }
      if(s.levels.packer) {
        if(!supplyCount(s,'sack')) buy('sack',4);
        else if(produce(s,'pack',select(s,l=>l.product==='radish',5),{format:packId('radish',5)})) collect(s);
      }
    }
    if(wholesale) ship(s);
    trade(s);
    validate(s);
  }
  nextDay(s);
  const history=s.history.slice(first);
  const metric=key=>sum(history,e=>e[key])/100;
  const delta=sum(history,cashFlow)/100;
  assert.equal(s.cash,capital+delta);
  return {sales:metric('revenue'),wholesale:metric('wholesale'),feed:metric('consumedFeed'),
    investment:metric('investments'),net:sum(history,profit)/100,cashChange:delta,
    packed:sum(history,e=>e.packed),orders:sum(history,e=>e.shipped)};
}
function compare(names,days) {
  const result={};
  for(const name of names) {
    const samples=[51,82,141].map(seed=>simulate(seed,plans[name],days));
    result[name]=Object.fromEntries(Object.keys(samples[0]).map(k=>[k,Math.round(sum(samples,s=>s[k])/samples.length)]));
  }
  console.log(days+' days');
  console.table(result);
  return result;
}
const result=compare(Object.keys(plans),42);
const long=compare(['supplier','crusher','butcher'],84);
assert.ok(long.crusher.net>long.supplier.net && long.butcher.net>0);
assert.ok(result.crusher.feed<result.supplier.feed);
assert.ok(result.wholesale.orders>0 && result.packs.packed>0);
