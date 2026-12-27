import { threshold } from './shop.js';
import { duration, rebalance } from './terminals.js';
import { products, units } from '../data/products.js';
import { visitors } from '../data/balance.js';
import { check, sum } from './utils.js';
import { queueHead, total, depart } from './customers.js';
import { settleUnit } from './inventory.js';
import { revenue, recordSale } from './economy.js';

export const changeGiven = c => sum(c.change,x=>x);
export const due = c => c.tender-total(c);
function current(s,id) {
  const c = queueHead(s);
  check(c && c.id === id, 'Покупатель уже ушёл');
  return c;
}
export function scan(s,{id,index,unit}) {
  const c = current(s,id);
  if(unit!==undefined) index=c.basket.findIndex(l=>l.unit===unit);
  check(Number.isInteger(index) && index>=c.scanned && index<c.basket.length, 'Товар уже отсканирован');
  // Keep the scanned items together at the front of the basket.
  c.basket.splice(c.scanned,0,...c.basket.splice(index,1));
  if(!c.scanned) c.waited=c.patience-c.left;
  c.scanned++;
  if(s.gear.autoTill && c.method==='cash' && c.scanned===c.basket.length) {
    let left=due(c);
    for(const n of visitors.denominations) while(left>=n) {
      c.change.push(n);
      left-=n;
    }
  }
}
export function change(s,{id,note,remove}) {
  const c = current(s,id);
  check(!s.gear.autoTill && c.method==='cash' && c.scanned===c.basket.length);
  if (Number.isInteger(remove) && remove>=0 && remove<c.change.length) c.change.splice(remove,1);
  else if (note===0) c.change=[];
  else if (note===-1) c.change.pop();
  else {
    check(visitors.denominations.includes(note) && changeGiven(c)+note<=c.tender,'Сдача больше полученной суммы');
    c.change.push(note);
  }
}
export function pay(s,{id}) {
  const c = current(s,id);
  check(c.scanned===c.basket.length && c.scanned>0,'Сначала отсканируйте всю корзину');
  const difference = c.method === 'cash' ? due(c)-changeGiven(c) : 0;
  check(!s.gear.autoTill || !difference);
  if (difference) c.satisfaction -= visitors.error;
  return complete(s,c,difference);
}
function complete(s,c,difference,terminal) {
  let cost = 0;
  for (const line of c.basket) {
    s.stats.retailUnits+=units(line.product);
    if(units(line.product)>1) s.stats.retailPacks++;
    const basis=settleUnit(s,line,true);
    cost+=basis;
    if(line.regular>line.price) {
      s.stats.promoObjects++;
      s.stats.promoUnits+=units(line.product);
      s.stats.promoRevenue+=line.price*100;
      s.stats.discount+=(line.regular-line.price)*100;
      s.stats.promoCost+=basis;
    }
    if(products[line.product].source==='orchard') s.stats.fruitRevenue+=line.price*100;
    recordSale(s,line.product,1,line.price*100);
  }
  const amount = total(c)+difference;
  revenue(s,amount,cost,difference);
  s.stats.waitTicks+=c.waited??(c.patience-c.left);
  if(terminal) {
    terminal.served++;
    terminal.revenue+=amount*100;
    s.stats.selfServed++;
    s.stats.selfRevenue+=amount*100;
  }
  depart(s,c,true);
  return `+${amount} ₽ · ${difference ? 'Ошибка сдачи, репутация снижена' : 'Покупка оплачена'}`;
}

export function serveTerminals(s) {
  for(const t of s.terminals) {
    if(!t.line.length) continue;
    const c=s.customers.find(customer=>customer.id===t.line[0]);
    if(!c || c.stage!=='queue' || c.cell!==threshold(s)) continue;
    if(++t.elapsed<duration(c)) continue;
    complete(s,c,0,t);
    t.elapsed=0;
  }
  rebalance(s);
}
