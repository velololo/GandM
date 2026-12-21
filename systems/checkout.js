import { products } from '../data/products.js';
import { visitors } from '../data/balance.js';
import { check, sum } from './utils.js';
import { queueHead, total, depart } from './customers.js';
import { settleUnit } from './inventory.js';
import { revenue } from './economy.js';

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
  c.scanned++;
}
export function change(s,{id,note,remove}) {
  const c = current(s,id);
  check(c.method==='cash' && c.scanned===c.basket.length);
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
  if (difference) c.satisfaction -= visitors.error;
  let cost = 0;
  for (const line of c.basket) {
    cost += settleUnit(s,line,true);
    if(products[line.product].source==='orchard') s.stats.fruitRevenue+=line.price*100;
    const sold = s.stats.sold;
    sold[line.product] = (sold[line.product] ?? 0) + 1;
  }
  const amount = total(c)+difference;
  revenue(s,amount,cost,difference);
  depart(s,c,true);
  return `+${amount} ₽ · ${difference ? 'Ошибка сдачи, репутация снижена' : 'Покупка оплачена'}`;
}
