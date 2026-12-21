import { species } from '../data/ranch.js';
import { pigGrowth, recipes } from '../data/factory.js';
import { cycleDays } from './orchard.js';
import { sections } from './shop.js';
import { wholesale as cfg } from '../data/balance.js';
import { products, productAvailable, packId, formatsFor, baseId } from '../data/products.js';
import { check, sum, nextID, pick, roll, log } from './utils.js';
import { expireLots, objects } from './storage.js';
import { withdraw, put } from './inventory.js';
import { recordSale } from './economy.js';

export const missing=(order,line)=>line.quantity-objects(order.lots.filter(l=>l.product===line.product));
export const fresh=(lot,line)=>products[lot.product].life-lot.age>=line.minLife;
export const complete=o=>o.status==='active' && o.lines.every(line=>missing(o,line)===0 &&
  o.lots.filter(l=>l.product===line.product).every(l=>fresh(l,line)));
export const findContract=(s,id)=>s.contracts.find(o=>o.id===id);
export const amount=o=>sum(o.lines,line=>line.payment);

export function contractGoods(s) {
  // A building unlocks the market quote, but an empty barn cannot supply milk.
  const stock=new Set([...s.bag,...s.store,...sections(s).flatMap(p=>p.lots)].map(l=>baseId(l.product)));
  for(const batch of s.factory.batches) for(const output of batch.outputs) stock.add(baseId(output.item));
  return Object.values(products).filter(p=>{
    if(p.base || !productAvailable(s,p) || p.id==='wheat') return false;
    if(stock.has(p.id)) return true;
    if(p.source==='orchard') return s.orchard.some(t=>t.tree===p.id && cycleDays(t)-t.progress<=cfg.leadDays);
    if(p.source==='ranch') return s.ranch.animals.some(a=>species[a.type].product===p.id);
    if(p.source==='factory' && !s.factory.machines.some(m=>m.type===p.unlock && s.factory.plots.includes(m.id))) return false;
    if(p.category==='meat') return s.ranch.animals.some(a=>a.type==='pig' &&
      a.growth/100+cfg.leadDays-recipes.meat.days>=pigGrowth.days);
    return p.id!=='flour' || s.levels.wheat>0;
  });
}
function offerLine(s,rng,p,scale,packed) {
  const size=packed && s.factory.machines.some(m=>m.type==='packer' && s.factory.plots.includes(m.id))?formatsFor(p.id)[0]:1;
  const product=size>1?packId(p.id,size):p.id;
  const quantity=Math.max(1,Math.ceil(roll(rng,[5,9])*scale/size));
  const reference=s.market.goods[p.id].price*size*quantity;
  const material=size>1?s.market.supplies[products[product].format].price*quantity:0;
  const payment=Math.floor(Math.min(reference*cfg.maxRate,reference*cfg.minRate+material));
  return {product,quantity,minLife:Math.min(2,p.life),payment,reference};
}
// Generate once per morning using a separate stream. Browsing the board never
// consumes simulation randomness or changes an accepted price.
export function refreshContracts(s) {
  for(const order of s.contracts) {
    expireLots(s,order.lots,'store');
    if(order.status==='active' && s.day>order.due) {
      order.status='expired';
      log(s,'Срок поставки истёк · '+order.client);
    }
  }
  s.contracts=s.contracts.filter(o=>o.status==='active'||o.lots.length||
    (o.status==='offer' && s.day<=o.acceptBy));
  const rng={rng:(s.rng^Math.imul(s.day,0x9e3779b9))>>>0};
  const pool=contractGoods(s);
  const scale=1+s.levels.beds*.25+s.orchard.length*.025+s.ranch.animals.length*.025;
  for(let i=0;i<cfg.offers;i++) {
    const p=pick(rng,pool);
    const lines=[offerLine(s,rng,p,scale,i===1)];
    if(i===1) lines.push(offerLine(s,rng,pick(rng,pool.filter(q=>q!==p)),scale,false));
    s.contracts.push({id:nextID(s),client:pick(rng,cfg.clients),status:'offer',day:s.day,
      acceptBy:s.day+cfg.acceptDays-1,due:s.day+cfg.leadDays,lines,lots:[]});
  }
}
export function contract(s,{id,action,from,lot,quantity,to,confirm}) {
  const order=findContract(s,id);
  check(order,'Заказ уже закрыт');
  if(action==='accept') {
    check(order.status==='offer' && s.day<=order.acceptBy);
    order.status='active';
    return;
  }
  if(action==='return') {
    const l=order.lots.find(x=>x.id===lot);
    check(l && ['bag','store'].includes(to));
    put(s,to,l.product,l.day,l.quantity,l.cost,l.age,l.pack,l.pack?l.id:null);
    order.lots.splice(order.lots.indexOf(l),1);
    if(order.status==='expired' && !order.lots.length) s.contracts.splice(s.contracts.indexOf(order),1);
    return;
  }
  check(order.status==='active' && s.day<=order.due);
  if(action==='reserve') {
    const piece=withdraw(s,{from,id:lot,quantity});
    const line=order.lines.find(l=>l.product===piece.product);
    check(line && fresh(piece,line) && missing(order,line)>=piece.quantity,'Проверьте товар, количество и свежесть');
    order.lots.push(piece);
    return;
  }
  check(action==='ship' && confirm===true && complete(order),'Проверьте количество и свежесть всей поставки');
  const payment=amount(order),cost=sum(order.lots,l=>l.cost);
  for(const line of order.lines) recordSale(s,line.product,line.quantity,line.payment*100);
  s.cash+=payment;
  s.turnover+=payment;
  s.stats.revenue+=payment*100;
  s.stats.wholesale+=payment*100;
  s.stats.cogs+=cost;
  s.stats.wholesaleCost+=cost;
  s.stats.shipped++;
  s.contracts.splice(s.contracts.indexOf(order),1);
  return 'Отгружено · +'+payment+' ₽';
}
