import { surplus } from '../systems/surplus.js';
import { storeKeys, storeNames } from '../systems/storage.js';
import { products, baseId } from '../data/products.js';
import { missing, fresh, complete, amount, sources, sourceSummary } from '../systems/contracts.js';
import { free, used, freshness } from '../systems/storage.js';
import { sum } from '../systems/utils.js';
import { modal, icon, row, rub, btn, disabled, daysText } from './common.js';

const labels={offer:'Новый',active:'Принят',preparing:'Подготовка',ready:'К отправке',
  completed:'Выполнен',expired:'Просрочен',cancelled:'Отменён'};
const status=o=>complete(o)?'ready':o.status==='active' && o.lots.length?'preparing':o.status;
const left=(s,o)=>o.due===s.day?'Сегодня':(o.due-s.day)+' дн.';
const goods=l=>products[baseId(l.product)].name;
function quantity(l) {
  const p=products[l.product];
  return p.base?l.quantity+' уп. × '+p.units+' шт. = '+l.quantity*p.units+' шт.':l.quantity+' шт.';
}
function notice(s,o) {
  const state=status(o);
  const items=o.lines.map(l=>`<span title="${goods(l)} · ${quantity(l)}">${icon(l.product)}
    <strong>${l.quantity}${products[l.product].base?' уп.':''}</strong></span>`).join('');
  return btn('contract:'+o.id,`<b>${o.client}</b>
    <span class="requested">${items}</span>
    <span class="reward">${icon('coin')}${rub(amount(o))}</span>
    <span class="stamp ${state}">${labels[state]}</span>
    ${['active','offer'].includes(o.status)?'<span class="deadline">'+icon('clock')+left(s,o)+'</span>':''}`,
    'contract-link',`aria-label="${o.client} · ${o.lines.map(l=>goods(l)+' '+quantity(l)).join(', ')} · ${rub(amount(o))} · ${labels[state]}"`);
}
export function board(s,archivePage=null) {
  const page=archivePage??0;
  const open=s.contracts.filter(o=>['active','offer'].includes(o.status)||o.lots.length);
  const closed=s.contracts.filter(o=>!open.includes(o)).reverse();
  const size=12,offset=page*size;
  const pages=closed.length<=size?'':'<div class="actions">'+
    btn('archive:'+(page-1),'Назад','soft',disabled(!page))+
    btn('archive:'+(page+1),'Дальше','soft',disabled(offset+size>=closed.length))+'</div>';
  const grid=list=>'<div class="notices">'+list.map(o=>notice(s,o)).join('')+'</div>';
  return modal(icon('truck')+'Оптовые заказы',
    btn('surplus',icon('crate')+'Продать излишки','primary')+
    (open.length?grid(open.sort((a,b)=>a.status.localeCompare(b.status))):'<p>Новые предложения появятся утром.</p>')+
    (closed.length?'<details '+(archivePage!==null?'open':'')+'><summary>Архив · '+closed.length+'</summary>'+grid(closed.slice(offset,offset+size))+pages+'</details>':''));
}
function requirement(s,o,line) {
  const {list,rejected}=sourceSummary(s,line);
  const stock=sum(list,l=>l.quantity),need=missing(o,line);
  const stale=sum(o.lots,l=>l.product===line.product && !fresh(l,line)?l.quantity:0);
  const prepared=line.quantity-need-stale;
  const unit=products[line.product].base?' уп.':' шт.';
  const source=list[0];
  const from=source?.from;
  return `<section class="requirement">
    <h3>${icon(line.product)}<span>${goods(line)}<small>${quantity(line)}</small></span></h3>
    ${row('Без охлаждения при отгрузке','от '+daysText(line.minLife))}
    ${o.status==='completed'?row('Отправлено',line.quantity+unit):
      row('Подходит для заказа',stock+unit)+
      (rejected?row('Не проходит по свежести',rejected+unit):'')+row('Подготовлено',prepared+unit)+
      row('Не хватает',Math.max(0,need+stale-stock)+unit)}
    ${stale?'<small class="warn">Верните партии, которые потеряли свежесть.</small>':''}
    ${o.status==='active' && need && stock?btn('reserve:'+o.id+':'+source.lot+':'+from,
      icon(from==='bag'?'bag':from==='store'?'crate':from==='cold'?'fridge':'shelf')+'Взять партию · '+Math.min(need,source.quantity)+unit,'soft'):''}
  </section>`;
}
export function dispatchArea(s,o) {
  const returns=o.lots.length>1?'<div class="actions">'+storeKeys(s).map(to=>
    btn('returnAll:'+o.id+':all:'+to,icon(to==='bag'?'bag':to==='cold'?'fridge':'crate')+'Вернуть всё','soft',
      disabled(free(s,to)<used(o.lots))+' title="Вернуть всё '+storeNames[to]+'"')).join('')+'</div>':'';
  const active=o.status==='active',reserved=o.lots.map(l=>{
    const line=o.lines.find(x=>x.product===l.product);
    return `<div class="shipment ${fresh(l,line)?'':'warn'}">${icon(l.product)}
      <span>${goods(l)} · ${quantity(l)}<small>Осталось ${daysText(freshness(l))}</small></span>
      ${btn('restore:'+o.id+':'+l.id+':bag',icon('bag'),'soft','title="Вернуть в рюкзак"')}
      ${btn('restore:'+o.id+':'+l.id+':store',icon('crate'),'soft','title="Вернуть на склад"')}
      ${s.gear.coldRoom?btn('restore:'+o.id+':'+l.id+':cold',icon('fridge'),'soft','title="Вернуть в холодильную камеру"'):''}</div>`;
  }).join('');
  return modal(o.client+' · '+rub(amount(o)),btn('contracts','Все заказы','soft')+
    row(labels[status(o)],'Срок · день '+o.due)+o.lines.map(l=>requirement(s,o,l)).join('')+
    (active?btn('prepare:'+o.id,'Собрать из рюкзака и со складов','primary',
      disabled(!o.lines.some(l=>missing(o,l) && sources(s,l).some(x=>typeof x.from!=='number'))))+
      (o.lines.some(l=>missing(o,l) && sources(s,l).some(x=>typeof x.from==='number'))?
        btn('prepareShelves:'+o.id,'Собрать, включая витрины','soft')+'<small>Резерв покупателей сохраняется.</small>':''):'')+

    (active?btn('ship:'+o.id,'Отгрузить за '+rub(amount(o)),'primary',disabled(!complete(o)))+
      (o.canCancel?'<small>По старым условиям поставка может быть невыполнима. После отмены товары останутся в зоне отгрузки.</small>'+
        btn('cancel:'+o.id,'Отменить без штрафа','soft'):''):
      o.status==='offer'?btn('accept:'+o.id,'Принять до дня '+o.acceptBy,'primary'):'')+
    (reserved?'<h3>Зона отгрузки · '+used(o.lots)+' мест</h3><small>Без охлаждения. Кнопки справа возвращают товар.</small>'+returns+reserved:''));
}

export function surplusBoard(s) {
  const groups=surplus(s);
  return modal('Продать излишки',
    '<p>Скупщик платит 65% рынка с округлением вниз. Берёт только со склада и из холода. Оставляет минимум 24 единицы с округлением до целой упаковки, учитывает резервы и принятые заказы.</p>'+
    (groups.map(g=>row(icon(g.id)+products[g.id].name+' · '+g.max,
      btn('surplusItem:'+g.id,rub(g.price)+' за шт.','primary'))).join('')||'<p>Свободных излишков пока нет.</p>')+
    btn('contracts','К заказам','soft'));
}
