import { visitors } from '../data/balance.js';
import { products } from '../data/products.js';
import { queueHead, total } from '../systems/customers.js';
import { due, changeGiven } from '../systems/checkout.js';
import { sum } from '../systems/utils.js';
import { btn, icon, rub, row } from './common.js';

function denomination(n) {
  return `<span class="currency v${n} ${n>=50?'note':'coin'}"><b>${n}</b></span>`;
}

// Install the counter and every payment control just once per visit.
export function checkout() {
  const slots=visitors.denominations.map(n=>btn('',denomination(n),'compartment',
    `data-value="${n}" aria-label="Добавить ${n} ₽"`)).join('');
  return `<section class="checkout-scene">
    <div class="station">
      <div class="worktop">
        <div class="till-top">
          <div class="monitor">
            <small class="payment-type"></small>
            <strong class="amount"></strong>
            <span class="scan-count"></span>
            <progress id="patience" aria-label="Терпение"></progress>
            <div class="account">
              ${row('Получено','')}${row('Сдать','')}${row('Выбрано','')}
            </div>
            ${btn('go:shop','В магазин','soft')}
          </div>
          <div class="receipt">
            <div><b>GARDEN</b><small></small></div>
            <div class="bill-lines" tabindex="0" aria-label="Позиции чека"></div>
            ${row('Итого','')}
          </div>
          ${btn('',`<span class="reader"></span><span class="pos-lcd"></span>
            <span class="keypad">${'<i></i>'.repeat(12)}</span><span class="bank-card"></span>`,'terminal')}
        </div>
        <div class="scanner-line">
          <div class="conveyor">
            ${btn('','','belt-tap','aria-label="Сканировать ближайший товар"')}
          </div>
          <div id="scanner" aria-label="Сканер"><i></i>${icon('scan')}</div>
          <div class="packed"></div>
        </div>
        <div class="strip-labels"><span>Лента</span><span>Сканер</span><span>В пакет</span></div>
      </div>
      <div class="till-bottom">
        <div class="drawer" inert aria-hidden="true">
          <div class="cash-slots">${slots}</div>
          <div class="change-line">
            <div id="change-tray" aria-label="Выдаваемая сдача"></div>
            ${btn('','Отменить','soft')}${btn('','','primary')}
          </div>
          <div class="handle"></div>
        </div>
      </div>
    </div>
  </section>`;
}
function setText(node,value) {
  if(node.textContent!==value) node.textContent=value;
}
function bind(button,key) {
  button.disabled=!key;
  button.dataset.action=key||'';
}

// Only materialise the visible window. The order and identities of units
// belong to the simulation, even when the belt is resized midway through a sale.
function belt(container,items,incoming,customer) {
  const count=Math.max(1,Math.min(5,Math.floor(container.clientWidth/46)));
  container.style.setProperty('--places',count);
  const visible=incoming?items.slice(0,count):items.slice(-count).reverse();
  const old=new Map([...container.querySelectorAll('[data-unit]')].map(el=>[+el.dataset.unit,el]));
  const moving=old.size>0 && container.dataset.customer===String(customer?.id);
  container.dataset.customer=customer?.id??'';
  visible.forEach((line,i)=>{
    let el=old.get(line.unit);
    if(!el) {
      el=document.createElement(incoming?'button':'span');
      el.dataset.unit=line.unit;
      el.className=incoming?'item':'parcel';
      if(incoming) {
        el.type='button';
        el.dataset.action='scan:'+customer.id+':'+line.unit;
        el.setAttribute('aria-label','Сканировать '+products[line.product].name);
      }
      el.innerHTML=icon(products[line.product].icon);
      if(moving) el.classList.add('arriving');
      container.append(el);
    }
    // Fast scans may move an entering unit to the front before its animation ends.
    if(incoming && i===0) el.classList.remove('arriving');
    old.delete(line.unit);
    el.style.setProperty('--place',i);
  });
  for(const el of old.values()) el.remove();
  if(incoming) bind(container.querySelector('.belt-tap'),visible.length && 'scan:'+customer.id+':'+visible[0].unit);
}
export function resizeBelts(root,s) {
  const customer=queueHead(s);
  const incoming=root.querySelector('.conveyor');
  if(!incoming) return;
  belt(incoming,customer?.basket.slice(customer.scanned)??[],true,customer);
  belt(root.querySelector('.packed'),customer?.basket.slice(0,customer.scanned)??[],false,customer);
}

function receipt(root,lines,amount,day) {
  const groups=new Map();
  for(const {product,price} of lines) {
    const key=product+':'+price;
    const entry=groups.get(key)??{product,price,count:0};
    entry.count++;
    groups.set(key,entry);
  }
  const bills=root.querySelector('.bill-lines');
  const html=[...groups.values()].map(({product,price,count})=>
    row(products[product].name+(count>1?' ×'+count:''),rub(price*count))).join('');
  if(bills.markup!==html) {
    bills.innerHTML=html;
    bills.markup=html;
    bills.scrollTop=bills.scrollHeight;
  }
  setText(root.querySelector('.receipt small'),'Чек · день '+day);
  setText(root.querySelector('.receipt > .pair b'),rub(amount));
}

function drawer(root,c,smart,auto) {
  const box=root.querySelector('.drawer');
  const open=!!c;
  box.classList.toggle('open',open);
  box.inert=!open;
  box.setAttribute('aria-hidden',String(!open));
  if(!open) return;
  if(box.dataset.customer!==String(c.id)) box.scrollTop=0;
  box.dataset.customer=c.id;
  const given=changeGiven(c);
  const hint=smart && visitors.denominations.find(n=>n<=due(c)-given);
  const action='note:'+c.id+':';
  for(const slot of box.querySelectorAll('.compartment')) {
    bind(slot,!auto && action+slot.dataset.value);
    slot.classList.toggle('suggested',Number(slot.dataset.value)===hint);
  }
  const tray=box.querySelector('#change-tray');
  const change=c.change.map((n,i)=>btn('return:'+c.id+':'+i,denomination(n),'',auto?'disabled':`title="Вернуть ${n} ₽"`)).join('');
  if(tray.markup!==change) {
    tray.innerHTML=change;
    tray.markup=change;
    tray.scrollLeft=tray.scrollWidth;
  }
  bind(box.querySelector('.soft'),!auto && given && action+'-1');
  setText(box.querySelector('.soft'),auto?'Авто':'Отменить');
  const pay=box.querySelector('.primary');
  bind(pay,'pay:'+c.id);
  setText(pay,'Выдать '+rub(given));
}

export function updateCheckout(root,s,ui) {
  const c=queueHead(s);
  const done=!c && ui.sale;
  const ready=c && c.scanned===c.basket.length;
  const cash=c?.method==='cash';
  const lines=c?.basket.slice(0,c.scanned)??[];
  const amount=done?done.amount:sum(lines,l=>l.price);
  const monitor=root.querySelector('.monitor');
  setText(monitor.querySelector('.payment-type'),c?(cash?'Наличные':'Банковская карта'):done?'Оплачено':'Касса');
  setText(monitor.querySelector('.amount'),c||done?rub(amount):'Нет очереди');
  setText(monitor.querySelector('.scan-count'),c?c.scanned+'/'+c.basket.length+' шт.':'');
  monitor.querySelector('button').hidden=!!c;
  const progress=monitor.querySelector('#patience');
  progress.hidden=!c;
  if(c) {
    progress.max=c.patience;
    progress.value=c.left;
  }
  const account=monitor.querySelector('.account');
  account.hidden=!(ready && cash);
  if(!account.hidden) {
    const figures=[c.tender,due(c),changeGiven(c)];
    account.querySelectorAll('b').forEach((el,i)=>setText(el,rub(figures[i])));
  }
  const terminal=root.querySelector('.terminal');
  bind(terminal,ready&&!cash && 'pay:'+c.id);
  const value=done?'Оплачено':ready&&!cash?'Принять '+rub(total(c)):'Ожидание';
  setText(terminal.querySelector('.pos-lcd'),value);
  terminal.setAttribute('aria-label',terminal.disabled?value:'Принять оплату картой '+rub(amount));
  receipt(root,lines,amount,s.day);
  resizeBelts(root,s);
  drawer(root,ready&&cash?c:null,s.gear.till,s.gear.autoTill);
}
