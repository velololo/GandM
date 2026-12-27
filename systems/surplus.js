import { products, units } from '../data/products.js';
import { available, freshness } from './storage.js';
import { missing } from './contracts.js';
import { commitments } from './planning.js';
import { withdraw } from './inventory.js';
import { addTurnover, recordSale } from './economy.js';
import { check, positive } from './utils.js';

export function surplus(s) {
  const groups=new Map();
  for(const from of ['store','cold']) for(const lot of s[from]) {
    const id=lot.product, quote=s.market.goods[id];
    if(!quote || products[id].technical || !available(lot) || freshness(lot)<1) continue;
    if(!groups.has(id)) groups.set(id,{
      id,price:Math.max(1,Math.floor(quote.price*.65)),lots:[],stock:0,
      keep:Math.max(Math.ceil(24/units(id)),s.retail.minimum[id]??0,s.factory.reserves?.[id]??0)
    });
    const group=groups.get(id);
    group.stock+=available(lot);
    group.lots.push({from,lot});
  }
  for(const o of s.contracts) if(o.status==='active') for(const line of o.lines) {
    const g=groups.get(line.product);
    if(g) g.keep+=Math.max(0,missing(o,line));
  }
  return [...groups.values()].map(g=>({...g,max:g.stock-g.keep})).filter(g=>g.max>0)
    .sort((a,b)=>b.max*units(b.id)-a.max*units(a.id));
}

export function sellSurplus(s,{product,quantity,price}) {
  const group=surplus(s).find(g=>g.id===product);
  check(group && group.price===price && positive(quantity) && quantity<=group.max,'Цена или остаток изменились. Проверьте предложение');
  const protect=s.contracts.some(o=>o.status==='active') && commitments(s);
  let cost=0,left=quantity;
  for(const {from,lot} of group.lots.sort((a,b)=>b.lot.age-a.lot.age)) {
    const n=Math.min(left,available(lot));
    cost+=withdraw(s,{from,id:lot.id,quantity:n}).cost;
    left-=n;
    if(!left) break;
  }
  check(!protect || commitments(s),'Это сырьё нужно для принятого заказа. Уменьшите партию');
  const payment=quantity*price;
  recordSale(s,product,quantity,payment*100);
  s.cash+=payment;
  addTurnover(s,payment);
  s.stats.revenue+=payment*100;
  s.stats.wholesale+=payment*100;
  s.stats.cogs+=cost;
  s.stats.wholesaleCost+=cost;
  s.stats.surplus=(s.stats.surplus??0)+quantity*units(product);
  return 'Продано · +'+payment+' ₽';
}
