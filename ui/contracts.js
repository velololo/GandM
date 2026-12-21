import { products } from '../data/products.js';
import { missing, fresh, complete, amount } from '../systems/contracts.js';
import { remaining } from '../systems/storage.js';
import { modal, icon, row, rub, btn, disabled } from './common.js';

const status={offer:'Предложение',active:'Принят',expired:'Срок истёк'};
export function board(s) {
  const list=s.contracts.slice().sort((a,b)=>a.status.localeCompare(b.status));
  return modal(icon('truck')+'Оптовые заказы',list.map(o=>
    btn('contract:'+o.id,`<div><b>${o.client} · ${rub(amount(o))}</b>
      <small>${o.lines.map(l=>products[l.product].name+' · '+l.quantity+' шт.').join(', ')}</small>
      <small>${status[o.status]} · ${o.status==='offer'?'принять до дня '+o.acceptBy:'отгрузка до дня '+o.due}</small></div>`+icon('arrow'),'entry contract-link')
  ).join('')||'Новые предложения появятся утром.');
}
export function dispatchArea(s,o) {
  const active=o.status==='active',reserved=o.lots.map(l=>{
    const line=o.lines.find(x=>x.product===l.product);
    return `<div class="shipment ${fresh(l,line)?'':'warn'}">${icon(l.product)}
      <span>${products[l.product].name} · ${l.quantity} шт.<small>Осталось ${remaining(s,'store',l)} дн.</small></span>
      ${btn('restore:'+o.id+':'+l.id+':bag',icon('bag'),'soft','title="Вернуть в рюкзак"')}
      ${btn('restore:'+o.id+':'+l.id+':store',icon('crate'),'soft','title="Вернуть на склад"')}</div>`;
  }).join('');
  return modal(o.client+' · '+rub(amount(o)),btn('contracts','Все заказы','soft')+
    row(status[o.status]+' · день '+o.day,'Сдать до дня '+o.due)+
    o.lines.map(l=>{
      const need=missing(o,l);
      const lots=['bag','store'].flatMap(from=>s[from].filter(x=>x.product===l.product && fresh(x,l)).map(x=>{
        const n=Math.min(need,x.quantity);
        return btn('reserve:'+o.id+':'+x.id+':'+from,icon(from==='bag'?'bag':'crate')+
          (from==='bag'?'Рюкзак':'Склад')+' · '+remaining(s,from,x)+' дн. · +'+n,'soft');
      }));
      return row(icon(l.product)+products[l.product].name,(l.quantity-need)+' / '+l.quantity)+
        '<small>Остаток срока при отгрузке от '+l.minLife+' дн. · '+rub(l.payment)+'</small>'+
        (active&&need?'<div class="actions">'+(lots.join('')||'<small>Нет подходящих партий</small>')+'</div>':'');
    }).join('')+
    (reserved?'<h3>Зона отгрузки</h3><small>Без охлаждения. Кнопки справа возвращают товар.</small>'+reserved:'')+
    (active?btn('ship:'+o.id,'Отгрузить за '+rub(amount(o)),'primary',disabled(!complete(o))):
      o.status==='offer'?btn('accept:'+o.id,'Принять до дня '+o.acceptBy,'primary'):''));
}
