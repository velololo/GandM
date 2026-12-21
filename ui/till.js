import { visitors } from '../data/balance.js';
import { products } from '../data/products.js';
import { queueHead, total } from '../systems/customers.js';
import { due, changeGiven } from '../systems/checkout.js';
import { sum } from '../systems/utils.js';
import { btn, icon, rub, row } from './common.js';

function denomination(n) {
  return `<span class="currency v${n} ${n>=50?'note':'coin'}"><b>${n}</b></span>`;
}
function drawer(s,c) {
  const hint=s.gear.till && visitors.denominations.find(n=>n<=due(c)-changeGiven(c));
  const compartments=visitors.denominations.map(n=>btn('note:'+c.id+':'+n,denomination(n),
    'compartment'+(n===hint?' suggested':''),`aria-label="Добавить ${n} ₽"`)).join('');
  return `<div class="drawer"><div class="cash-slots">${compartments}</div>
    <div class="change-line">
      <div id="change-tray">${c.change.map((n,i)=>btn('return:'+c.id+':'+i,denomination(n),'',`title="Вернуть ${n} ₽"`)).join('')||'Сдача'}</div>
      ${btn('note:'+c.id+':-1','Отменить','soft')}${btn('pay:'+c.id,'Выдать '+rub(changeGiven(c)),'primary')}
    </div></div>`;
}
function terminal(c,ready,success) {
  const value=success?'Оплачено':!ready?'Ожидание':'Принять '+rub(total(c));
  return btn('pay:'+(c?.id||0),`<span class="reader"></span><span class="pos-lcd">${value}</span>
    <span class="keypad">${'<i></i>'.repeat(12)}</span><span class="bank-card"></span>`,'terminal',
  !ready?'disabled':`aria-label="Принять оплату картой ${total(c)} ₽"`);
}
export function checkout(s,ui) {
  const c=queueHead(s);
  const done=!c && ui.sale;
  const ready=c && c.scanned===c.basket.length;
  const cash=c?.method==='cash';
  const lines=c?.basket.slice(0,c.scanned)??[];
  const amount=done?done.amount:sum(lines,l=>l.price);
  const items=c?.basket.slice(c.scanned).map(l=>btn('scan:'+c.id+':'+l.unit,icon(l.product),'item',
    `aria-label="Сканировать ${products[l.product].name}"`)).join('')||'';
  const bill=lines.map(l=>row(products[l.product].name,rub(l.price))).join('');
  return `<section class="checkout-scene">
    <div class="worktop">
      <div class="till-top">
        <div class="monitor ${done?'paid':''}">
          <small>${c?(cash?'Наличные':'Банковская карта'):'Касса'}</small>
          <strong>${c?rub(amount):done?'Оплачено · '+rub(done.amount):'Нет очереди'}</strong>
          ${c?`<span>${c.scanned}/${c.basket.length} шт.</span><progress id="patience" value="${c.left}" max="${c.patience}"></progress>`:
            btn('go:shop','В магазин','soft')}
          ${ready && cash?row('Получено',rub(c.tender))+row('Сдать',rub(due(c)))+row('Выбрано',rub(changeGiven(c))):''}
        </div>
        <div class="receipt"><b>GARDEN</b><small>Чек · день ${s.day}</small>${bill||'<small>— — —</small>'}${row('Итого',rub(amount))}</div>
        ${terminal(c,ready&&!cash,done)}
      </div>
      <div class="scanner-line">
        <div class="conveyor">${items}</div>
        <div id="scanner" aria-label="Сканер"><i></i>${icon('scan')}</div>
        <div class="packed">${lines.map(l=>icon(l.product)).join('')}</div>
      </div>
      <div class="till-bottom">${ready&&cash?drawer(s,c):`<div class="strip-labels"><span>Лента</span><span>Сканер</span><span>В пакет</span></div>`}</div>
    </div>
  </section>`;
}
