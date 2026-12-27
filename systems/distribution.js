import { recipes, lineCount, machineLevel } from '../data/factory.js';
import { products, productAvailable, plant, volume } from '../data/products.js';
import { machine, machineRecipes, startJob, collectJob } from './factory.js';
import { inventories, available, oldest, free } from './storage.js';
import { check, log } from './utils.js';
import { fillAssigned } from './retail.js';

export function includeRecipe(s,{recipe,enabled}) {
  check(Object.hasOwn(recipes,recipe) && !['meat','compost'].includes(recipe) && typeof enabled==='boolean');
  const excluded=s.factory.excluded??={};
  if(enabled) delete excluded[recipe];
  else excluded[recipe]=true;
}

// Keep warehouse minimums there, then protect any additional production reserve.
function ledger(s) {
  const lots=inventories.flatMap(from=>s[from].filter(l=>l.age<products[l.product].life && available(l))
    .map(l=>({...l,from,left:available(l)}))).sort(oldest);
  const minimum={...s.retail.minimum},reserve={...s.factory.reserves};
  for(const l of [...lots].reverse()) {
    if(l.from==='bag') continue;
    const k=l.product,n=Math.min(minimum[k]||0,l.left);
    l.left-=n;
    minimum[k]=(minimum[k]||0)-n;
    reserve[k]=Math.max(0,(reserve[k]||0)-n);
  }
  for(const l of [...lots].reverse()) {
    const n=Math.min(reserve[l.product]||0,l.left);
    l.left-=n;
    if(n) reserve[l.product]-=n;
  }
  const raw={},stock={},materials={};
  for(const l of lots) {
    raw[l.product]=(raw[l.product]||0)+l.left;
    stock[l.product]=(stock[l.product]||0)+available(l);
  }
  for(const l of s.supplies) {
    materials[l.item]=(materials[l.item]||0)+l.quantity;
    stock[l.item]=materials[l.item];
  }
  for(const b of s.factory.batches) for(const l of b.outputs) stock[l.item]=(stock[l.item]||0)+l.quantity;
  return {lots,raw,stock,materials,cash:s.cash};
}

function portion(pool,line,r) {
  const rule=line.rule,item=rule?.item,pack=r.id==='pack';
  const output=pack?item:Object.keys(r.outputs)[0];
  if(pool.cash<r.expense || (rule?.target && (pool.stock[output]||0)>=rule.target)) return false;
  const materials=pack?{[products[item].format]:1}:r.materials??{};
  for(const [id,n] of Object.entries(materials)) if((pool.materials[id]||0)<n) return false;
  let inputs=r.inputs;
  if(pack) inputs={[products[item].base]:products[item].units};
  if(r.id==='mix') {
    inputs={};
    let left=r.inputs.plants;
    for(const id of item?[item]:Object.keys(pool.raw)) {
      if(!plant(products[id]) || !pool.raw[id]) continue;
      const n=Math.min(left,pool.raw[id]);
      inputs[id]=n;
      left-=n;
      if(!left) break;
    }
    if(left) return false;
  }
  for(const [id,n] of Object.entries(inputs)) if((pool.raw[id]||0)<n) return false;
  pool.cash-=r.expense;
  for(const [id,n] of Object.entries(materials)) pool.materials[id]-=n;
  for(const [id,n] of Object.entries(inputs)) {
    pool.raw[id]-=n;
    line.inputs[id]=(line.inputs[id]||0)+n;
  }
  pool.stock[output]=(pool.stock[output]||0)+(pack?1:r.outputs[output]);
  line.recipe=r;
  line.load++;
  return true;
}

// One portion per machine per pass. Rotate its lines and recipes before
// increasing a line's batch size. A line can only contain one recipe.
function fill(stations,pool) {
  let progress;
  do {
    progress=false;
    for(const station of stations) {
      const {lines,choices}=station;
      for(let i=0;i<lines.length;i++) {
        const line=lines[station.next++%lines.length];
        if(line.load>=line.limit) continue;
        const fixed=line.recipe||recipes[line.rule?.recipe];
        const candidates=fixed?[fixed]:choices;
        const found=candidates.find(r=>portion(pool,line,r));
        if(!found) continue;
        if(!fixed) choices.push(...choices.splice(0,choices.indexOf(found)+1));
        progress=true;
        break;
      }
    }
  } while(progress);
}

export function distributeStock(s) {
  check(s.factory.mode==='button','Выберите режим «По кнопке»');
  const before=s.stats.autoUnits,cash=s.cash;
  fillAssigned(s);
  const pool=ledger(s),stations=[];
  const chamber=s.factory.machines.some(m=>m.type==='cheeseRoom' && s.factory.plots.includes(m.id));
  const allowed=r=>!s.factory.excluded?.[r.id] && (!r.aging||chamber) &&
    Object.keys(r.outputs).every(id=>!products[id]||productAvailable(s,products[id]));
  const controlled=new Set();
  for(const m of s.factory.machines) if(s.factory.plots.includes(m.id))
    for(const rule of Object.values(m.rules??{})) if(rule.target||rule.paused) controlled.add(rule.recipe);
  for(const house of s.factory.plots) {
    if(!house) continue;
    const m=machine(s,house);
    if(['butcher','cheeseRoom'].includes(m.type)) continue;
    const busy=new Set(s.factory.batches.filter(b=>b.house===house).map(b=>b.slot));
    const choices=machineRecipes(m).filter(r=>r.id!=='pack' && !controlled.has(r.id) && allowed(r));
    const lines=[];
    for(let slot=0;slot<lineCount(m);slot++) {
      const rule=m.rules?.[slot];
      if(busy.has(slot) || (rule?rule.paused||!allowed(recipes[rule.recipe]):!choices.length)) continue;
      lines.push({house,slot,rule,limit:rule?.load??machineLevel(m).load,load:0,inputs:{}});
    }
    lines.sort((a,b)=>Number(!!b.rule)-Number(!!a.rule));
    if(lines.length) stations.push({lines,choices,next:0,mixer:m.type==='mixer'});
  }
  fill(stations.filter(x=>!x.mixer),pool);
  fill(stations.filter(x=>x.mixer),pool);
  let started=0;
  for(const {lines} of stations) for(const line of lines) {
    if(!line.load) continue;
    const {house,slot,recipe,rule}=line,inputs=[];
    for(const [id,n] of Object.entries(line.inputs)) {
      let left=n;
      for(const lot of pool.lots) {
        if(lot.product!==id || !lot.left) continue;
        const quantity=Math.min(lot.left,left);
        inputs.push({from:lot.from,id:lot.id,quantity});
        lot.left-=quantity;
        left-=quantity;
        if(!left) break;
      }
      check(!left,'Недостаточно сырья для распределения');
    }
    startJob(s,{house,slot,recipe:recipe.id,format:rule?.item,inputs,confirm:true});
    const b=s.factory.batches.at(-1);
    b.autoTo=rule?.to??'store';
    if(recipe.id==='pack' && free(s,b.autoTo)>=volume(rule.item)) collectJob(s,{id:b.id,to:b.autoTo});
    started++;
  }
  const sent=s.stats.autoUnits-before;
  const msg=(sent?'В магазин · '+sent+' шт. / ':'')+(started?'Запущено линий · '+started+' / расходы · '+(cash-s.cash)+' ₽':'Нет подходящих свободных линий или ресурсов');
  log(s,msg);
  return msg;
}
