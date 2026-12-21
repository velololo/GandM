import { recipes, machines, factoryLand, pigGrowth } from '../data/factory.js';
import { products, plant } from '../data/products.js';
import { check, positive, sum, nextID, log } from './utils.js';
import { mature, hygiene } from './ranch.js';
import { spend, writeOff } from './economy.js';
import { withdraw, put, makeSupply, useSupply } from './inventory.js';
import { used, free } from './storage.js';
import { beginBatch, takeBatch, distribute, readyDay, daysLeft } from './processing.js';

export const emptyFactory=()=>({camera:{x:0,y:0,zoom:1},plots:Array(factoryLand.plots).fill(null),machines:[],batches:[]});
export const machine=(s,id)=>s.factory.machines.find(m=>m.id===id);
export function factoryUpgrade(s,id) {
  if(id==='factoryLand') s.factory.plots.push(...Array(factoryLand.extra).fill(null));
  if(Object.hasOwn(machines,id)) s.factory.machines.push({id:nextID(s),type:id});
}
export function installMachine(s,{id,plot}) {
  const plots=s.factory.plots;
  check(machine(s,id) && Number.isInteger(plot) && plots[plot]===null);
  const old=plots.indexOf(id);
  if(old>=0) plots[old]=null;
  plots[plot]=id;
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
  check(Number.isInteger(slot) && slot>=0 && slot<machines[m.type].slots &&
    !s.factory.batches.some(b=>b.house===house && b.slot===slot),'Нет свободного места');
  check(Array.isArray(inputs) && new Set(inputs.map(x=>x.id)).size===inputs.length);
  const lots=inputs.map(({from,id,quantity})=>{
    check(['bag','store'].includes(from) && positive(quantity));
    const l=s[from].find(b=>b.id===id);
    check(l && eligible(spec,l.product,format) && l.age<products[l.product].life &&
      l.quantity-l.reserved>=quantity,'Сырьё недоступно');
    return {...l,quantity,cost:Math.floor(l.cost*quantity/l.quantity)};
  });
  const n=used(lots);
  let factor=1,expense=spec.expense,pig;
  if(recipe==='mix') {
    factor=n/spec.inputs.plants;
    check(positive(factor) && factor<=spec.max,'Нужно от 3 до 36 шт., кратно трём');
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
    for(const [item,count] of Object.entries(spec.inputs))
      check(sum(lots,l=>l.product===item?l.quantity:0)===count,'Проверьте количество сырья');
  }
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
export function collectJob(s,{id,to='bag'}) {
  check(['bag','store'].includes(to));
  const batch=takeBatch(s,s.factory.batches,id);
  const needed=sum(batch.outputs,l=>products[l.item]?l.quantity*(products[l.item].units??1):0);
  check(free(s,to)>=needed,'Нужно свободных мест · '+needed);
  for(const l of batch.outputs) {
    if(products[l.item]) put(s,to,l.item,l.day??readyDay(batch),l.quantity,l.cost,outputAge(s,batch,l),l.pack);
    else makeSupply(s,l.item,l.quantity,l.cost);
  }
  return 'Партия получена';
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
export function unpack(s,{from,id}) {
  const lot=withdraw(s,{from,id,quantity:1});
  check(lot.pack,'Выберите упаковку');
  const {base,units,content,material,operation}=lot.pack;
  put(s,from,base,lot.day,units,content,lot.age);
  writeOff(s,material+operation);
}
