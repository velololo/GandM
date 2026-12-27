import { species } from '../data/ranch.js';
import { recipes } from '../data/factory.js';
import { inventories, freshness } from './storage.js';
import { commitments, schedule, forecastSupply } from './planning.js';
import { wholesale as cfg } from '../data/balance.js';
import { products, productAvailable, packId, formatsFor } from '../data/products.js';
import { check, sum, nextID, pick, roll, log } from './utils.js';
import { expireLots, objects, available, free, used } from './storage.js';
import { withdraw, put } from './inventory.js';
import { recordSale, addTurnover } from './economy.js';

export const missing=(order,line)=>line.quantity-objects(order.lots.filter(l=>l.product===line.product));
export const fresh=(lot,line)=>freshness(lot)>=line.minLife;
export const complete=o=>o.status==='active' && o.lines.every(line=>missing(o,line)===0 &&
  o.lots.filter(l=>l.product===line.product).every(l=>fresh(l,line)));
export const findContract=(s,id)=>s.contracts.find(o=>o.id===id);
export const amount=o=>sum(o.lines,line=>line.payment);

export const sources=(s,line)=>sourceSummary(s,line).list;
export function sourceSummary(s,line) {
  let rejected=0;
  const stock=[];
  const add=(from,lots)=>{
    for(const l of lots) {
      if(l.product!==line.product || !available(l)) continue;
      if(fresh(l,line)) stock.push({from,lot:l.id,quantity:available(l),age:l.age});
      else rejected+=available(l);
    }
  };
  for(const key of inventories) add(key,s[key]);
  for(const f of s.fixtures) if(f.cell!==null) for(const p of f.sections) add(p.id,p.lots);
  return {list:stock.sort((a,b)=>Number(typeof a.from==='number')-Number(typeof b.from==='number')||b.age-a.age),rejected};
}
const feasible=(s,p,lines)=>schedule(s,p,{lines,lots:[],due:s.day+cfg.leadDays});
export function contractGoods(s,plan=commitments(s)) {
  if(!plan) return [];
  return Object.values(products).filter(p=>!p.base && !p.technical && productAvailable(s,p) && p.id!=='wheat' &&
    feasible(s,plan,[{product:p.id,quantity:1,minLife:Math.min(2,p.life)}]));
}
function offerLine(s,rng,p,scale,packed,plan,other=[]) {
  const size=packed && plan.slots.packer?.length?formatsFor(p.id)[0]:1;
  const product=size>1?packId(p.id,size):p.id;
  const target=Math.ceil(roll(rng,[5,9])*scale/size);
  const minLife=Math.min(2,p.life);
  let quantity=0,high=target;
  while(quantity<high) {
    const n=Math.ceil((quantity+high)/2);
    if(feasible(s,plan,[...other,{product,quantity:n,minLife}])) quantity=n;
    else high=n-1;
  }
  if(!quantity) return size>1?offerLine(s,rng,p,scale,false,plan,other):null;
  const reference=s.market.goods[p.id].price*size*quantity;
  const material=size>1?s.market.supplies[products[product].format].price*quantity:0;
  const payment=Math.floor(Math.min(reference*cfg.maxRate,reference*cfg.minRate+material));
  return {product,quantity,minLife:Math.min(2,p.life),payment,reference};
}
// Generate once per morning using a separate stream. Browsing the board never
// consumes simulation randomness or changes an accepted price.
function productionVolumes(plan) {
  const values={};
  const add=(id,n)=>{values[id]=(values[id]??0)+n;};
  for(const l of [...plan.harvests,...plan.stock]) add(products[l.id].base??l.id,l.n*(products[l.id].units??1));
  for(const a of plan.herd) add(species[a.type].product,species[a.type].yield);
  for(const r of Object.values(recipes)) {
    const slots=plan.slots[r.machine];
    if(!slots) continue;
    const loads=r.id==='meat'?Math.min(plan.pigs.length,slots.length):sum(slots,l=>l.load);
    for(const [id,n] of Object.entries({...r.outputs,...r.byproducts})) if(products[id]) add(id,n*loads);
  }
  return values;
}
export function refreshContracts(s) {
  for(const order of s.contracts) {
    if(order.status==='completed') continue;
    expireLots(s,order.lots,'store');
    if(order.status==='active' && s.day>order.due) {
      order.status='expired';
      log(s,'Срок поставки истёк · '+order.client);
    }
  }
  const plan=commitments(s);
  s.contracts=s.contracts.filter(o=>{
    if(o.status==='offer') return s.day<=o.acceptBy && plan && schedule(s,plan,o);
    if(o.status==='cancelled') return o.lots.length>0;
    return o.status!=='expired' || o.lots.length || s.day<=o.due+2;
  });
  if(!plan) return;
  const rng={rng:(s.rng^Math.imul(s.day,0x9e3779b9))>>>0};
  const pool=contractGoods(s,plan);
  const volumes=productionVolumes(plan);
  const volume=p=>volumes[p.id]??0;
  const scale=p=>1+Math.pow(volume(p)/12,.9);
  const count=Math.min(cfg.maxOffers,cfg.offers+Math.floor(sum(pool,volume)/250));
  for(let i=0;i<count && pool.length;i++) {
    // Additional wholesale buyers favour larger available product groups.
    const options=i<cfg.offers?pool:pool.flatMap(p=>Array(1+Math.floor(Math.log2(1+volume(p)))).fill(p));
    const p=pick(rng,options);
    const lines=[offerLine(s,rng,p,scale(p),i%2===1,plan)];
    if(i%2===1 && pool.length>1) {
      const other=pick(rng,pool.filter(q=>q!==p));
      const second=offerLine(s,rng,other,scale(other),false,plan,lines);
      if(second) lines.push(second);
    }
    s.contracts.push({id:nextID(s),client:pick(rng,cfg.clients),status:'offer',day:s.day,
      acceptBy:s.day+cfg.acceptDays-1,due:s.day+cfg.leadDays,lines,lots:[]});
  }
}

// Legacy terms stay frozen. A cancellation leaves every reserved lot
// accessible in dispatch, even when both player inventories are full.
export function reviewLegacy(s) {
  let plan=forecastSupply(s);
  for(const order of s.contracts.filter(o=>o.status==='active').sort((a,b)=>a.due-b.due || a.id-b.id)) {
    const next=schedule(s,plan,order);
    if(!next) order.canCancel=true;
    else plan=next;
  }
}
export function contract(s,{id,action,from,lot,quantity,to,confirm,includeDisplays=false}) {
  const order=findContract(s,id);
  check(order,'Заказ уже закрыт');
  if(action==='accept') {
    check(order.status==='offer' && s.day<=order.acceptBy);
    const plan=commitments(s);
    const remaining=plan && schedule(s,plan,order);
    check(remaining,'Не хватает ресурсов с учётом принятых заказов');
    order.status='active';
    s.contracts=s.contracts.filter(o=>o.status!=='offer' || schedule(s,remaining,o));
    return;
  }
  if(action==='returnAll') {
    check(inventories.includes(to) && order.lots.length && free(s,to)>=used(order.lots),'Недостаточно места');
    for(const l of [...order.lots]) contract(s,{id,action:'return',lot:l.id,to});
    return;
  }
  if(action==='return') {
    const l=order.lots.find(x=>x.id===lot);
    check(l && inventories.includes(to));
    put(s,to,l.product,l.day,l.quantity,l.cost,l.age,l.pack,l.pack?l.id:null);
    order.lots.splice(order.lots.indexOf(l),1);
    if(['expired','cancelled'].includes(order.status) && !order.lots.length) s.contracts.splice(s.contracts.indexOf(order),1);
    return;
  }
  check(order.status==='active' && s.day<=order.due);
  if(action==='cancel') {
    check(order.canCancel);
    order.status='cancelled';
    if(!order.lots.length) s.contracts.splice(s.contracts.indexOf(order),1);
    return 'Заказ отменён без штрафа';
  }
  if(action==='prepare') {
    for(const line of order.lines) for(const source of sources(s,line)) {
      if(!includeDisplays && typeof source.from==='number') continue;
      const count=Math.min(missing(order,line),source.quantity);
      if(!count) break;
      contract(s,{id,action:'reserve',...source,quantity:count});
    }
    return;
  }
  if(action==='reserve') {
    const piece=withdraw(s,{from,id:lot,quantity},true);
    const line=order.lines.find(l=>l.product===piece.product);
    check(line && fresh(piece,line) && missing(order,line)>=piece.quantity,'Проверьте товар, количество и свежесть');
    order.lots.push(piece);
    return;
  }
  check(action==='ship' && confirm===true && complete(order),'Проверьте количество и свежесть всей поставки');
  const payment=amount(order),cost=sum(order.lots,l=>l.cost);
  for(const line of order.lines) recordSale(s,line.product,line.quantity,line.payment*100);
  s.cash+=payment;
  addTurnover(s,payment);
  s.stats.revenue+=payment*100;
  s.stats.wholesale+=payment*100;
  s.stats.cogs+=cost;
  s.stats.wholesaleCost+=cost;
  s.stats.shipped++;
  order.status='completed';
  order.lots=[];
  return 'Отгружено · +'+payment+' ₽';
}
