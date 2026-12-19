import { visitors, time } from '../data/balance.js';
import { categories, catalogue, supplierFor } from '../data/suppliers.js';
import { products } from '../data/products.js';
import { upgrades } from '../data/upgrades.js';
import { equipment } from '../data/equipment.js';
import { queueHead, queue, total } from '../systems/customers.js';
import { due, changeGiven } from '../systems/checkout.js';
import { orderLimit, pending, needsAid } from '../systems/suppliers.js';
import { priceOf, condition } from '../systems/progression.js';
import { profit } from '../systems/economy.js';
import { supplyCount } from '../systems/inventory.js';
import { chart, delta } from './stock.js';
import { panel, card, modal, btn, row, icon, rub, money, num, empty, disabled, escape } from './common.js';

function bill(s,c) {
  const ready=c.scanned===c.basket.length, cash=c.method==='cash';
  let payment='<p>Обработайте каждый товар</p>';
  if (ready && cash) {
    const target=due(c)-changeGiven(c);
    const suggested=s.gear.till && visitors.denominations.find(v=>v<=target);
    payment=row('Получено',rub(c.tender))+row('Нужно сдать',rub(due(c)))+
      `<div class="notes">${visitors.denominations.map(n=>btn('note:'+c.id+':'+n,rub(n),n===suggested?'primary':'soft')).join('')}</div>
      ${row('Выбрано',rub(changeGiven(c)))}
      <div class="actions">${btn('note:'+c.id+':0','Сбросить','soft')}
      ${s.gear.till?btn('note:'+c.id+':-1','Отменить','soft'):''}</div>`;
  } else if (ready) payment='<p>Карта приложена к терминалу</p>';
  return card(icon('register')+'Оплата',`
    ${row('Способ',cash?'Наличные':'Карта')}
    ${row('Итого',rub(total(c)))}
    ${payment}
    ${btn('pay:'+c.id,cash?'Выдать сдачу и закрыть чек':'Принять оплату','primary wide',disabled(!ready))}`);
}
export function checkout(s) {
  const c=queueHead(s);
  if (!c) return panel('register',card('Очередь свободна',empty('register',s.customers.length?'Покупатели выбирают товары':'Покупателей пока нет')+
    `<div class="actions center">${btn('go:shop','В торговый зал','primary')}</div>`));
  const items=c.basket.map((l,i)=>i<c.scanned?'':btn('scan:'+c.id+':'+i,icon(products[l.product].icon)+rub(l.price),'item',
    `aria-label="Сканировать · ${products[l.product].name}"`)).join('');
  const receipt=c.basket.slice(0,c.scanned).map(l=>row(icon(products[l.product].icon)+products[l.product].name,rub(l.price))).join('');
  return panel('register',`<div class="columns checkout">
    ${card('Корзина покупателя',`
      <progress id="patience" value="${c.left}" max="${c.patience}"></progress>
      <p>Нажмите на товар или перетащите его в сканер</p>
      <div class="belt">${items || 'Всё отсканировано'}</div>
      <div id="scanner">${icon('scan')} Сканер</div>
      <h3>В чеке · ${c.scanned}/${c.basket.length}</h3>${receipt}`)}
    ${bill(s,c)}
  </div>`,`<b>В очереди · ${queue(s).length}</b>`);
}
export function purchase(s,id) {
  const p=catalogue[id], q=s.market.supplies[id], limit=orderLimit(s,id);
  const allow=Math.min(limit, Math.floor(s.cash/q.price));
  const reason=condition(s,p)||(!limit?(p.max?'Уже приобретено':'Откройте культуру в улучшениях'):'Недостаточно денег');
  return modal(icon(p.icon)+p.name,`<p>${p.info}</p>${row('Цена за единицу',rub(q.price)+' · '+delta(q))}${chart(s,q)}
    ${row('Доставка','День '+(s.day+1))}
    ${allow?`<div class="actions">${num('quantity',allow)}${btn('order:'+id,'Заказать за '+rub(q.price),'primary',`id="order" data-price="${q.price}"`)}</div>`:`<p>${reason}</p>`}
    ${pending(s,id)?'<small>Уже в пути · '+pending(s,id)+'</small>':''}`);
}
export function procurement(s,ui) {
  const tabs=Object.entries(categories).map(([id,name])=>btn('category:'+id,name,id===ui.category?'primary':'soft')).join('');
  const goods=Object.entries(catalogue).filter(([,p])=>p.category===ui.category).map(([id,p])=>{
    const q=s.market.supplies[id];
    const reason=condition(s,p)||(!orderLimit(s,id)?(p.max?'Приобретено':'Нужна разблокировка'):'');
    return card(icon(p.icon)+p.name,`<p>${p.info}</p>
      ${row('В наличии',p.max?s.gear[id]:supplyCount(s,id))}
      ${row('Цена',rub(q.price)+' · '+delta(q))}
      ${btn('buy:'+id,reason?icon('lock')+reason:'Заказать',reason?'soft wide':'primary wide')}`);
  }).join('');
  const orders=s.orders.map(o=>row(icon(catalogue[o.item].icon)+catalogue[o.item].name+' × '+o.quantity,rub(o.quantity*o.unit))).join('');
  const aid=needsAid(s)?btn('aid',icon('seeds')+'Получить бесплатные семена','primary'):'';
  return panel('truck',`<div class="tabs">${tabs}</div>${aid}
    <h2>${supplierFor(ui.category).name}</h2><div class="catalogue">${goods}</div>
    ${card('В пути · доставка в день '+(s.day+1),orders||'<p>Заказов пока нет</p>')}`,btn('prices','Рынок','soft'));
}
export function improvements(s) {
  const projects=Object.entries(upgrades).map(([id,p])=>{
    const max=s.levels[id]>=p.max;
    const hint=max?'Приобретено':condition(s,p);
    return card(icon(p.icon)+p.name,`<p>${p.info}</p>
      ${p.max>1?row('Уровень',s.levels[id]+' / '+p.max):''}
      ${btn('upgrade:'+id,hint?(max?icon('check'):icon('lock'))+hint:rub(priceOf(s,id)),hint?'soft wide':'primary wide',disabled(hint))}`);
  }).join('');
  const tools=Object.entries(equipment).map(([id,p])=>card(icon(p.icon)+p.name,
    `<p>${p.info}</p>${btn('buy:'+id,'К поставщику · '+rub(s.market.supplies[id].price),'soft wide')}`)).join('');
  return panel('upgrade',`<div class="catalogue">${projects}</div><h2>Оборудование с доставкой</h2><div class="catalogue">${tools}</div>`,
    '<b>Оборот · '+rub(s.turnover)+'</b>');
}
export function summary(e) {
  return row('Выручка',money(e.revenue))+row('Расходы на закупки',money(e.purchases))+
    row('Улучшения и оборудование',money(e.investments))+row('Себестоимость продаж',money(e.cogs))+
    row('Списания · '+e.discarded+' шт.',money(e.waste))+row('Ошибки сдачи',money(e.changeError))+
    `<div class="total">${row('Чистая прибыль',money(profit(e)))}</div>`+row('Обслужено',e.served)+row('Потеряно',e.lost);
}
export function statistics(s) {
  const demand=Object.entries(s.stats.demand).sort((a,b)=>b[1]-a[1]).map(([id,n])=>
    row(icon(products[id].icon)+products[id].name,n+' / '+(s.stats.sold[id]||0))).join('');
  const history=s.history.slice().reverse().map(e=>
    `<details><summary>День ${e.day} · прибыль ${money(profit(e))}</summary>${summary(e)}</details>`).join('');
  return panel('stats',`<div class="columns">
    ${card('День '+s.day,summary(s.stats)+'<small>Семена и компост входят в себестоимость при продаже или списании.</small>')}
    ${card('Спрос и продажи',row('Товар','Запросы / продано, шт.')+(demand||empty('basket','Сегодня спроса ещё не было'))+
      row('Общий оборот',rub(s.turnover))+'<p>'+escape(s.market.label||'Сегодня рынок спокоен')+'</p>')}
    </div>${card('Финансовая история',history||'<p>Здесь появятся итоги завершённых дней.</p>')}`,btn('prices','Рынок и цены','primary'));
}
export function settings(s,ui) {
  const o=s.settings;
  const select=(key,label,values,labels)=>`<label class="pair">${label}<select data-option="${key}">
    ${values.map((v,i)=>`<option value="${v}" ${o[key]===v?'selected':''}>${labels?.[i]??v+'×'}</option>`).join('')}</select></label>`;
  return panel('settings',`<div class="columns">
    ${card('Интерфейс',select('scale','Масштаб',[0.85,1,1.15,1.3],['85%','100%','115%','130%'])+
      select('theme','Цветовая схема',['light','dark'],['Светлая','Тёмная'])+
      select('background','Фон локаций',['farm','dusk','plain','custom'],['Солнечный','Вечерний','Однотонный','Свой фон'])+
      btn('background','Загрузить фон огорода','soft')+
      '<small>PNG, JPEG или WebP до 1 МБ. Картинка хранится только в этом браузере.</small>'+
      '<label class="pair">Анимации<input type="checkbox" data-option="animations" '+(o.animations?'checked':'')+'></label>')}
    ${card('Игра',select('speed','Скорость смены',time.speeds)+`
      <label class="pair">Громкость<input type="range" min="0" max="1" step="0.05" value="${o.volume}" data-option="volume"></label>
      <div class="actions">${btn('help','Как играть','soft')}${ui.embedded?btn('exit','Закрыть игру','soft'):''}</div>`)}
    ${card('Сохранение',`<p>Игра сохраняется в этом браузере после действий и во время смены.</p>
      <div class="actions">${btn('export','Экспорт JSON','primary')}${btn('import','Импорт','soft')}${btn('reset','Новая игра','danger')}</div>`)}
    </div><small>Raptor’s Garden &amp; Market · v0.1.0</small>`);
}
export function help() {
  return modal(icon('raptor')+'Как играть',`
    <ol><li>Проведите мотыгой по грядкам. Выберите семена, посадите и полейте их. Компост увеличит урожай.</li>
    <li>В первый день можно сразу нажать «Завершить день». Рост происходит ночью. Неполитые растения пропускают день.</li>
    <li>Инструментом «Сбор» соберите урожай. Откройте рюкзак и перенесите товар на полку или на склад.</li>
    <li>В магазине нажмите «Цены» или выберите полку. Откройте магазин и следите за очередью.</li>
    <li>На кассе отсканируйте товары, примите оплату и выдайте сдачу. Покупатели могут уйти, если долго ждать.</li>
    <li>Соберите мусор рукой, подметите пыль веником, протрите следы и пятна шваброй. Проведите несколько раз по грязи.</li>
    <li>Заказы прибудут на следующее утро. До открытия и после ухода последнего посетителя время стоит.</li></ol>
    <p>Клавиши 1–6 выбирают инструмент, пробел включает паузу. Для прокрутки тяните за свободное место между грядками.</p>`);
}
