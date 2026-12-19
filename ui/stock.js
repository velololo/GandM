import { products } from '../data/products.js';
import { crops } from '../data/crops.js';
import { catalogue } from '../data/suppliers.js';
import { market } from '../data/balance.js';
import { location, capacity, used, available, expires, free } from '../systems/storage.js';
import { supplyCount } from '../systems/inventory.js';
import { unlocked } from '../systems/farming.js';
import { needsAid } from '../systems/suppliers.js';
import { panel, card, modal, btn, icon, rub, num, empty, disabled, escape } from './common.js';

const places = s => ['bag','store', ...s.shelves.filter(p=>p.cell!==null).map(p=>p.id)];
const nameOf = (s,key) => key==='bag'?'Рюкзак':key==='store'?'Склад':'Полка '+(s.shelves.findIndex(p=>p.id===key)+1);
const shelfFor = (s,key) => s.shelves.find(p=>p.id===key);
const label = (s,key) => `${nameOf(s,key)} · ${used(location(s,key))}/${capacity(s,key)}`;
const aidButton = s => needsAid(s)?btn('aid',icon('seeds')+'Получить бесплатные семена','primary'):'';

function lots(s,key) {
  const batches=location(s,key);
  return batches.map(b=>{
    const item=products[b.product];
    const left=expires(b)-s.day;
    return `<div class="entry">${icon(item.icon)}<div><b>${item.name} × ${b.quantity}</b>
      <small class="${left<=1?'warn':''}">Сбор · день ${b.day} · Осталось ${left} дн.${b.reserved?' · В резерве '+b.reserved:''}</small>
      </div>${btn('move:'+key+':'+b.id,'Перенести','soft',disabled(!available(b)))}</div>`;
  }).join('') || '<p class="muted">Здесь пока пусто</p>';
}
function supplies(s) {
  return `<div class="chips">${Object.entries(catalogue).filter(([id])=>supplyCount(s,id)).map(([id,c])=>
    `<span>${icon(c.icon)}${c.name} × ${supplyCount(s,id)}</span>`).join('')||'Запасов нет'}</div>${aidButton(s)}`;
}
export function warehouse(s) {
  return panel('crate',`<div class="columns">
    ${card(icon('bag')+label(s,'bag'),lots(s,'bag'))}
    ${card(icon('crate')+label(s,'store'),lots(s,'store'))}
    ${card(icon('seeds')+'Семена и удобрения',supplies(s)+btn('go:truck','Заказать','soft'))}
    ${card(icon('shelf')+'В торговом зале',shelfList(s))}
    </div>`,btn('prices','Рыночные цены','soft'));
}
export function bag(s) {
  return modal(icon('bag')+label(s,'bag'),lots(s,'bag')+'<h3>Семена и удобрения</h3>'+supplies(s)+btn('go:crate','Открыть склад','primary'));
}
function shelfList(s) {
  return s.shelves.map(p=>`<div class="entry">${icon(products[p.product]?.icon||'shelf')}
    <div><b>${label(s,p.id)}</b><small>${p.cell===null?'Не установлена':products[p.product]?.name||'Свободна'}</small></div>
    ${p.cell===null?btn('place:'+p.id,'Разместить','primary'):btn('shelf:'+p.id,'Открыть','soft')}</div>`).join('');
}
export function shelves(s) {
  return modal('Торговые полки',shelfList(s)+`<div class="actions">${btn('buy:shelf','Купить полку','primary')}${btn('place:register','Переместить кассу','soft')}</div>`);
}
export function shelfView(s,id) {
  const p=shelfFor(s,id);
  const options=Object.values(products).filter(item=>!crops[item.id] || unlocked(s,crops[item.id])).map(item=>
    `<option value="${item.id}" ${p.product===item.id?'selected':''}>${item.name}</option>`).join('');
  const assign=`<label class="pair">Назначение <select id="assignment" data-shelf="${id}" ${disabled(p.lots.length)}><option value="">Любой товар</option>${options}</select></label>`;
  const price=p.product ? btn('price:'+p.product,'Цена · '+rub(s.prices[p.product]),'soft'):'';
  const restock=['bag','store'].flatMap(key=>location(s,key).filter(l=>!p.product||l.product===p.product).map(l=>{
    const item=products[l.product];
    return `<div class="entry">${icon(item.icon)}<div>${item.name} × ${l.quantity}<small>${nameOf(s,key)} · день ${l.day}</small></div>
    ${btn(`move:${key}:${l.id}:${id}`,'Выложить','soft',disabled(!free(s,id)))}</div>`;
  })).join('');
  return modal(icon('shelf')+label(s,id), assign+lots(s,id)+`
    <div class="actions">${price}${btn('place:'+id,'Переместить полку','soft')}</div>
    <h3>Пополнение</h3>${restock||'<p class="muted">Подходящих партий в рюкзаке и на складе нет.</p>'}`);
}
export function transfer(s,from,id,destination) {
  const l=location(s,from).find(l=>l.id===id);
  if (!l || !available(l)) return modal('Партия недоступна','Товар зарезервирован или уже продан.');
  const targets=places(s).filter(k=>k!==from && (!destination || k===destination) &&
    (!shelfFor(s,k)?.product || shelfFor(s,k).product===l.product));
  const options=targets.map(k=>`<option value="${k}" data-space="${free(s,k)}" ${disabled(!free(s,k))}>${label(s,k)}</option>`).join('');
  const max=Math.min(available(l),free(s,targets.find(k=>free(s,k))??from));
  const item=products[l.product];
  return modal(icon(item.icon)+item.name,`<p>${nameOf(s,from)} · доступно ${available(l)} шт.</p>`+
    (targets.some(k=>free(s,k))?`<label class="pair">Куда <select id="to" data-available="${available(l)}">${options}</select></label>
    <div class="actions">${num('quantity',max)}${btn('all','Максимум','soft')}${btn('send:'+from+':'+id,'Перенести','primary')}</div>
    <small id="limit">Вместится до ${max} шт.</small>`:'Нет подходящего места. Освободите склад или полку.'));
}
export function seeds(s) {
  const choices=Object.values(crops).filter(c=>unlocked(s,c)).map(c=>{
    const n=supplyCount(s,c.id);
    return btn('seed:'+c.id,`${icon(c.id)}<div><b>${c.name} × ${n}</b><small>Рост · ${c.days} дн. · Урожай ${c.yieldCount} шт. · ${rub(s.market.goods[c.id].price)}/шт.</small></div>${icon('arrow')}`,
      'entry',disabled(!n));
  }).join('');
  return modal(icon('seeds')+'Выбор семян',choices+aidButton(s)+btn('go:truck','Закупить семена','soft'));
}
export function delta(q) {
  if(q.history.length===1) return 'первый день';
  const diff=q.price-q.history.at(-2);
  return `<span class="${diff>=0?'good':'warn'}">${diff>0?'+':''}${rub(diff)}</span>`;
}
export function chart(s,q) {
  const max=Math.max(...q.history);
  return `<div class="chart">${q.history.map((v,i)=>`<div><span>${v}</span><b style="height:${v/max*70}px"></b>Д${s.day-q.history.length+i+1}</div>`).join('')}</div>`;
}
export function prices(s) {
  return modal(icon('stats')+'Рынок и цены',`<p>${escape(s.market.label)||'Сегодня рынок спокоен'}</p>`+
    Object.values(products).map(p=>{
      const q=s.market.goods[p.id];
      return `<div class="entry">${icon(p.icon)}<div><b>${p.name}</b>
        <small>Рынок · ${rub(q.price)} (${delta(q)})</small></div>
        ${btn('price:'+p.id,rub(s.prices[p.id])+icon('arrow'),'soft')}</div>`;
    }).join(''));
}
export function priceView(s,id) {
  const p=products[id], q=s.market.goods[id];
  return modal(icon(p.icon)+p.name,`<p>Рынок · ${rub(q.price)} (${delta(q)}) · Спрос ${Math.round(q.demand*100)}%</p>
    ${chart(s,q)}
    <p>Розничная цена за штуку на всех полках. Чем она выше рыночной, тем реже покупают.</p>
    <div class="actions">${num('price',market.priceLimit,s.prices[id])} ₽ ${btn('set:'+id,'Установить цену','primary')}</div>`);
}
