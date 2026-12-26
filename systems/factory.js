import { recipes, machines, factoryLand, pigGrowth, nextLevel, machineLevel, lineCount } from '../data/factory.js';
import { products, plant, volume, productAvailable } from '../data/products.js';
import { check, positive, sum, nextID, log } from './utils.js';
import { mature, hygiene, fillFeeders } from './ranch.js';
import { spend, writeOff } from './economy.js';
import { withdraw, put, supplyCount, makeSupply, useSupply } from './inventory.js';
import { objects, free, inventories, oldest, available } from './storage.js';
import { beginBatch, takeBatch, distribute, readyDay, daysLeft, waitingForAging } from './processing.js';

export const emptyFactory=()=>({camera:{x:0,y:0,zoom:1},plots:Array(factoryLand.plots).fill(null),machines:[],batches:[]});
export const machine=(s,id)=>s.factory.machines.find(m=>m.id===id);
export function factoryUpgrade(s,id) {
  if(id==='factoryLand') s.factory.plots.push(...Array(factoryLand.extra).fill(null));
  if(Object.hasOwn(machines,id)) s.factory.machines.push({id:nextID(s),type:id,level:0});
}
export function installMachine(s,{id,plot}) {
  const plots=s.factory.plots;
  check(machine(s,id) && Number.isInteger(plot) && plots[plot]===null);
  const old=plots.indexOf(id);
  if(old>=0) plots[old]=null;
  plots[plot]=id;
  if(machine(s,id).type==='cheeseRoom') advanceAging(s);
}
export function meatFactor(a) {
  const {referenceWeight,conditionFloor}=pigGrowth;
  return a.weight/referenceWeight*(conditionFloor+(1-conditionFloor)*Math.min(a.mood,hygiene(a))/100);
}
export function eligible(recipe,product,format) {
  const p=products[product];
  if(!p || p.base) return false;
  if(recipe.id==='mix') return plant(p);
  if(recipe.id==='pack') return products[format]?.base===product;
  return Object.hasOwn(recipe.inputs,product);
}

// Validate the selection before withdrawing a single lot. The same plan drives
// the loading scene, confirmation and the transactional engine command.
export function planJob(s,{house,slot,recipe,inputs=[],format,animal}) {
  const spec=recipes[recipe],m=machine(s,house);
  check(m && s.factory.plots.includes(house) && spec?.machine===m.type && s.levels[spec.requires]);
  for(const id of Object.keys(spec.outputs)) if(products[id]) check(productAvailable(s,products[id]),'Откройте сырьё и оборудование');
  if(spec.aging) check(s.factory.machines.some(a=>a.type==='cheeseRoom' && s.factory.plots.includes(a.id)),'Установите камеру созревания');
  check(Number.isInteger(slot) && slot>=0 && slot<lineCount(m) &&
    !s.factory.batches.some(b=>b.house===house && b.slot===slot),'Нет свободного места');
  check(Array.isArray(inputs) && new Set(inputs.map(x=>x.id)).size===inputs.length);
  const lots=inputs.map(({from,id,quantity})=>{
    check(inventories.includes(from) && positive(quantity));
    const l=s[from].find(b=>b.id===id);
    check(l && eligible(spec,l.product,format) && l.age<products[l.product].life &&
      l.quantity-l.reserved>=quantity,'Сырьё недоступно');
    return {...l,quantity,cost:Math.floor(l.cost*quantity/l.quantity)};
  });
  const n=objects(lots);
  let factor=1,expense=spec.expense,pig;
  if(recipe==='mix') {
    factor=n/spec.inputs.plants;
    check(positive(factor) && factor<=machineLevel(m).load,'Нужно от 3 до '+3*machineLevel(m).load+' шт., кратно трём');
    expense*=factor;
  } else if(recipe==='pack') {
    const p=products[format];
    check(p?.base && n===p.units,'Загрузите точное количество для упаковки');
    check(s.supplies.some(l=>l.item===p.format),'Закажите тару в расходниках');
  } else if(recipe==='meat') {
    pig=s.ranch.animals.find(a=>a.id===animal);
    check(!n && pig && mature(pig),'Выберите зрелую свинью');
    factor=meatFactor(pig);
  } else {
    factor=n/sum(Object.values(spec.inputs),q=>q);
    check(positive(factor) && factor<=machineLevel(m).load,'Превышена загрузка линии или нарушены пропорции');
    for(const [item,count] of Object.entries(spec.inputs))
      check(sum(lots,l=>l.product===item?l.quantity:0)===count*factor,'Проверьте количество сырья');
    expense*=factor;
  }
  for(const [item,q] of Object.entries(spec.materials??{}))
    check(supplyCount(s,item)>=q*factor,'Не хватает расходников');
  check(s.cash>=expense,'Недостаточно денег на обработку');
  return {spec,lots,expense,pig,factor};
}

export function startJob(s,params) {
  const {house,slot,recipe,inputs=[],format,confirm}=params;
  check(confirm===true,'Подтвердите запуск');
  const {spec,lots,expense,pig,factor}=planJob(s,params);
  spend(s,expense);
  s.stats.operations+=expense*100;
  const details={expense:expense*100,inputs:lots.map(({product,quantity,cost})=>({product,quantity,cost}))};
  let cost=details.expense;
  for(const input of inputs) cost+=withdraw(s,input).cost;
  for(const [item,q] of Object.entries(spec.materials??{})) {
    const quantity=q*factor;
    let basis=0;
    for(let i=0;i<quantity;i++) basis+=useSupply(s,item);
    (details.materials??=[]).push({item,quantity,cost:basis});
    cost+=basis;
  }
  if(pig) {
    // Piglets are purchased as work in progress. Their basis was never expensed.
    details.basis=pig.price*100+pig.expenses+pig.cost;
    cost+=details.basis;
    details.animal=pig.id;
    details.factor=factor;
    s.ranch.animals.splice(s.ranch.animals.indexOf(pig),1);
  }
  if(recipe==='pack') {
    const {base,units,format:material}=products[format];
    const day=Math.min(...lots.map(l=>l.day)),age=Math.max(...lots.map(l=>l.age));
    const pack={base,units,format:material,content:cost-details.expense,
      material:useSupply(s,material),operation:details.expense};
    cost+=pack.material;
    details.outputs=[{item:format,quantity:1,cost,day,age,pack}];
    s.stats.packed+=units;
  } else details.outputs=distribute(spec,cost,factor);
  beginBatch(s,s.factory.batches,house,slot,recipe,{...details,cost});
  return 'Партия запущена · '+spec.name;
}
export function outputAge(s,b,l) {
  return (l.age??0)+s.day-readyDay(b);
}
export function collectJob(s,{id,to='bag',routes={}}) {
  check(inventories.includes(to));
  const batch=s.factory.batches.find(b=>b.id===id);
  check(batch && !daysLeft(s,batch),'Партия ещё не готова');
  const needed={};
  for(const l of batch.outputs) if(products[l.item]) {
    const key=routes[l.item]??to;
    check(inventories.includes(key));
    needed[key]=(needed[key]??0)+l.quantity*volume(l.item);
  }
  for(const [key,n] of Object.entries(needed)) check(free(s,key)>=n,'Нужно свободных мест · '+n);
  takeBatch(s,s.factory.batches,id);
  for(const l of batch.outputs) {
    if(products[l.item]) put(s,routes[l.item]??to,l.item,l.day??readyDay(batch),l.quantity,l.cost,outputAge(s,batch,l),l.pack);
    else makeSupply(s,l.item,l.quantity,l.cost);
  }
  if(batch.outputs.some(l=>!products[l.item])) fillFeeders(s);
  advanceAging(s);
  return 'Партия получена';
}
// Preserve each batch ID and cost when moving it. Maturation starts only
// when a physical chamber slot is available; queued cheese never expires.
export function advanceAging(s) {
  const chambers=s.factory.machines.filter(m=>m.type==='cheeseRoom' && s.factory.plots.includes(m.id));
  const pending=s.factory.batches.filter(b=>waitingForAging(s,b)).sort((a,b)=>a.day-b.day||a.id-b.id);
  for(const b of pending) {
    let target;
    for(const m of chambers) {
      const occupied=new Set(s.factory.batches.filter(a=>a.house===m.id).map(a=>a.slot));
      const slot=Array.from({length:lineCount(m)},(_,i)=>i).find(i=>!occupied.has(i));
      if(slot!==undefined) {target={house:m.id,slot};break;}
    }
    if(!target) break;
    Object.assign(b,target,{agingStart:s.day,origin:b.house});
  }
}
export function expireOutputs(s) {
  const batches=s.factory.batches;
  for(const b of [...batches]) {
    if(daysLeft(s,b)) continue;
    b.outputs=b.outputs.filter(l=>{
      const p=products[l.item];
      if(!p || outputAge(s,b,l)<p.life) return true;
      writeOff(s,l.cost,l.quantity*(p.units??1));
      log(s,'Списано в цехе · '+p.name);
      return false;
    });
    if(!b.outputs.length) batches.splice(batches.indexOf(b),1);
  }
}
export function unpackSpace(s,{from,id}) {
  check(inventories.includes(from));
  const l=s[from].find(l=>l.id===id);
  check(l?.pack,'Выберите упаковку');
  return Math.max(0,l.pack.units-volume(l.product)-free(s,from));
}
export function unpack(s,{from,id}) {
  const missing=unpackSpace(s,{from,id});
  check(!missing,'Освободите ещё мест · '+missing);
  const lot=withdraw(s,{from,id,quantity:1});
  check(lot.pack,'Выберите упаковку');
  const {base,units,content,material,operation}=lot.pack;
  put(s,from,base,lot.day,units,content,lot.age);
  writeOff(s,material+operation);
}

export function expandMachine(s,{id}) {
  const m=machine(s,id),next=m && nextLevel(m);
  check(next,'Нет следующего уровня');
  spend(s,next.price,'factory');
  m.level++;
  if(m.type==='cheeseRoom') advanceAging(s);
}

export const machineRecipes=m=>Object.values(recipes).filter(r=>r.machine===m.type);
export function lineInputs(spec,load,format) {
  if(spec.id==='pack') {
    const p=products[format];
    check(p?.base,'Выберите упаковку');
    return {[p.base]:p.units};
  }
  return Object.fromEntries(Object.entries(spec.inputs).map(([id,n])=>[id,n*load]));
}

// A preview consumes a private ledger, never actual batches or animal IDs.
// Input ordering and cost remainder match withdraw() on each consecutive line.
export function planLines(s,{house,recipe,quantity,from='any',load=1,format,selection,firstSlot=0,maximize=false}) {
  const m=machine(s,house),spec=recipes[recipe];
  check(m && s.factory.plots.includes(house) && spec?.machine===m.type && s.levels[spec.requires]);
  for(const id of Object.keys(spec.outputs)) if(products[id]) check(productAvailable(s,products[id]),'Откройте сырьё и оборудование');
  if(spec.aging) check(s.factory.machines.some(a=>a.type==='cheeseRoom' && s.factory.plots.includes(a.id)),'Установите камеру созревания');
  check(positive(load) && load<=machineLevel(m).load && positive(quantity) && quantity<=lineCount(m));
  check(from==='any' || inventories.includes(from));
  check(Number.isInteger(firstSlot) && firstSlot>=0 && firstSlot<lineCount(m));
  let expense=0;
  if(selection) check(recipe==='mix' && Object.entries(selection).every(([id,n])=>products[id] && plant(products[id]) && positive(n)));
  const occupied=new Set(s.factory.batches.filter(b=>b.house===house).map(b=>b.slot));
  const stock=(from==='any'?inventories:[from]).flatMap(key=>s[key].map(l=>
    ({...l,from:key,free:available(l)}))).sort(oldest);
  if(selection) {
    const left={...selection};
    for(const l of stock) {
      l.free=Math.min(l.free,left[l.product]??0);
      if(l.free) left[l.product]-=l.free;
    }
  }
  const pigs=s.ranch.animals.filter(mature);
  if(recipe==='pack') check(products[format]?.base && s.market.goods[format],'Выберите продукт и формат упаковки');
  const material=recipe==='pack'?products[format].format:null;
  const supplies=material?{[material]:1}:spec.materials??{};
  let reason='Нет свободных линий';
  const jobs=[],inputs={},outputs={};
  for(let i=0;i<lineCount(m) && jobs.length<quantity;i++) {
    const slot=(firstSlot+i)%lineCount(m);
    if(occupied.has(slot)) continue;
    let factor=selection?Math.min(load,Math.floor(sum(stock,l=>l.free)/spec.inputs.plants)):load;
    if(selection) factor=Math.min(factor,Math.floor((s.cash-expense)/spec.expense));
    if(maximize && !['mix','pack','meat'].includes(recipe)) {
      for(const [id,q] of Object.entries(spec.inputs))
        factor=Math.min(factor,Math.floor(sum(stock,l=>l.product===id?l.free:0)/q));
      for(const [id,q] of Object.entries(supplies))
        factor=Math.min(factor,Math.floor((supplyCount(s,id)-(inputs[id]??0))/q));
      factor=Math.min(factor,Math.floor((s.cash-expense)/spec.expense));
    }
    if(!factor) {reason='Не хватает сырья, тары или денег';break;}
    const required=lineInputs(spec,factor,format);
    if(expense+spec.expense*factor>s.cash) {reason='Недостаточно денег';break;}
    if(Object.entries(supplies).some(([id,q])=>supplyCount(s,id)<(inputs[id]??0)+q*factor)) {
      reason='Не хватает расходников';break;
    }
    const job={house,recipe,slot,inputs:[]};
    if(material) job.format=format;
    if(recipe==='meat') {
      const pig=pigs[jobs.length];
      if(!pig) {reason='Не хватает зрелых свиней';break;}
      job.animal=pig.id;
    } else {
      for(const [id,n] of Object.entries(required)) {
        let left=n;
        for(const l of stock) {
          if(!l.free || (id==='plants'?!plant(products[l.product]):id!==l.product)) continue;
          const count=Math.min(l.free,left);
          job.inputs.push({from:l.from,id:l.id,quantity:count});
          l.free-=count;
          left-=count;
          if(!left) break;
        }
        if(left) {reason='Не хватает сырья';break;}
      }
      if(reason==='Не хватает сырья') break;
    }
    const plan=planJob(s,job);
    for(const l of plan.lots) inputs[l.product]=(inputs[l.product]??0)+l.quantity;
    if(job.animal) inputs.pig=(inputs.pig??0)+1;
    expense+=plan.expense;
    for(const [id,q] of Object.entries(supplies)) inputs[id]=(inputs[id]??0)+q*factor;
    const out=material?[{item:format,quantity:1}]:distribute(spec,0,plan.factor);
    for(const l of out) outputs[l.item]=(outputs[l.item]??0)+l.quantity;
    jobs.push(job);
  }
  return {jobs,inputs,outputs,expense,reason:jobs.length<quantity?reason:''};
}
export function startLines(s,{options,confirm,expected}) {
  const plan=planLines(s,options);
  check(confirm===true && plan.jobs.length && JSON.stringify(plan)===expected,'Обновите расчёт загрузки');
  for(const job of plan.jobs) startJob(s,{...job,confirm:true});
  return 'Запущено линий · '+plan.jobs.length;
}
export function collectLines(s,{house,ids,to}) {
  check(inventories.includes(to) && machine(s,house));
  const ready=s.factory.batches.filter(b=>b.house===house && !daysLeft(s,b)).sort((a,b)=>a.slot-b.slot);
  const selected=ids===undefined?ready:ready.filter(b=>ids.includes(b.id));
  check(selected.length && (!ids || ids.length===selected.length),'Обновите список готовых партий');
  let done=0;
  for(const batch of selected) {
    const n=sum(batch.outputs,l=>products[l.item]?l.quantity*volume(l.item):0);
    if(free(s,to)<n) continue;
    collectJob(s,{id:batch.id,to});
    done++;
  }
  check(done,'Недостаточно места для целой партии');
  return 'Собрано партий · '+done+' из '+selected.length+(done<selected.length?' · не хватает места':'');
}
