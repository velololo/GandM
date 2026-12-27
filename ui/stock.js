import { destinations } from './zones.js';
import { storeKeys, storeNames } from '../systems/storage.js';
import { fixtures } from '../data/equipment.js';
import { fits, section, sections, owner, rebuildIssue } from '../systems/shop.js';
import { sum } from '../systems/utils.js';
import { forecast, popularity, loosePrice } from '../systems/demand.js';
import { display } from './scene.js';
import { products, volume } from '../data/products.js';
import { crops } from '../data/crops.js';
import { catalogue } from '../data/suppliers.js';
import { market } from '../data/balance.js';
import { location, capacity, used, roomFor, objects, available, remaining, freshness, free } from '../systems/storage.js';
import { supplyCount } from '../systems/inventory.js';
import { unlocked } from '../systems/farming.js';
import { needsAid } from '../systems/suppliers.js';
import { panel, card, modal, btn, icon, rub, money, row, num, disabled, escape, daysText } from './common.js';

const places=s=>[...storeKeys(s),...s.fixtures.filter(f=>f.cell!==null).flatMap(f=>f.sections.map(p=>p.id))];
function nameOf(s,key) {
  if(storeNames[key]) return storeNames[key];
  const f=owner(s,key);
  return fixtures[f.type].name+' №'+(s.fixtures.indexOf(f)+1)+' / '+(f.sections.findIndex(p=>p.id===key)+1);
}
const label = (s,key) => `${nameOf(s,key)} · ${used(location(s,key))}/${capacity(s,key)}`;
const aidButton = s => needsAid(s)?btn('aid',icon('seeds')+'Получить бесплатные семена','primary'):'';

function lots(s,key,batches=location(s,key)) {
  return batches.map(b=>{
    const item=products[b.product];
    const left=freshness(b),stored=remaining(s,key,b);
    const life=key==='cold'?'В камере '+daysText(stored)+' · Без охлаждения '+daysText(left):'Осталось '+daysText(left);
    return `<div class="entry">${icon(item.icon)}<div><b>${item.name} × ${b.quantity}</b>
      <small class="${left<=1?'warn':''}">Сбор · день ${b.day} · ${life}${b.reserved?' · В резерве '+b.reserved:''}</small>
      ${b.pack?'<small>'+volume(b.product)+' мест · содержимое '+money(b.pack.content)+' · тара '+money(b.pack.material)+'</small>'+
      btn('unpack:'+key+':'+b.id,'Распаковать','soft'):''}</div>${btn('move:'+key+':'+b.id,'Перенести','soft',disabled(!available(b)))}</div>`;
  }).join('') || '<p class="muted">Здесь пока пусто</p>';
}
function supplies(s) {
  return `<div class="chips">${Object.entries(catalogue).filter(([id])=>supplyCount(s,id)).map(([id,c])=>
    `<span>${icon(c.icon)}${c.name} × ${supplyCount(s,id)}</span>`).join('')||'Запасов нет'}${s.levels.ranch?'<span>'+icon('manure')+'Навоз × '+s.ranch.manure+'</span>':''}</div>${aidButton(s)}`;
}
function inventoryCard(s,key,ui) {
  const size=36,total=s[key].length,at=Math.min(ui.stockPages[key]??0,Math.max(0,Math.ceil(total/size)-1));
  const buttons=total?'<div class="actions">'+storeKeys(s).filter(k=>k!==key).map(k=>
    btn('transferStock:'+key+':'+k,'Всё → '+storeNames[k],'soft',disabled(!free(s,k)))).join('')+'</div>':'';
  const paging=total>size?'<div class="actions">'+btn('stockPage:'+key+':'+(at-1),'‹','soft',disabled(!at))+
    (at+1)+' / '+Math.ceil(total/size)+btn('stockPage:'+key+':'+(at+1),'›','soft',disabled((at+1)*size>=total))+'</div>':'';
  const heading=icon(key==='store'?'crate':key==='cold'?'fridge':'bag')+label(s,key);
  return card(heading,'<small>Свободно '+free(s,key)+(key==='cold'?' · старение ¼ дня за ночь':'')+'</small>'+
    buttons+paging+lots(s,key,s[key].slice(at*size,at*size+size)));
}
export function warehouse(s,ui) {
  return panel('crate',`<div class="columns">
    ${storeKeys(s).map(k=>inventoryCard(s,k,ui)).join('')}
    ${card(icon('seeds')+'Припасы для хозяйства',supplies(s)+btn('go:truck','Заказать','soft'))}
    ${card(icon('shelf')+'Витрины',shelfList(s))}
    </div>`,btn('prices','Рыночные цены','soft'));
}
export function bag(s,ui) {
  return modal(icon('bag')+label(s,'bag'),destinations(s,ui.harvestTo)+
    (s.bag.length?'<div class="actions">'+storeKeys(s).slice(1).map(k=>btn('transferStock:bag:'+k,'Всё → '+storeNames[k],'soft')).join('')+'</div>':'')+lots(s,'bag')+'<h3>Припасы для хозяйства</h3>'+supplies(s)+btn('go:crate','Открыть склад','primary'));
}
export function transfer(s,from,id,destination) {
  const l=location(s,from).find(l=>l.id===id);
  if (!l || !available(l)) return modal('Партия недоступна','Товар зарезервирован или уже продан.');
  const targets=places(s).filter(k=>k!==from && (!destination || k===destination) &&
    (typeof k!=='number' || (fits(owner(s,k),section(s,k),l.product) && (!section(s,k).lots.length || section(s,k).product===l.product))));
  const space=k=>roomFor(s,k,l.product);
  const options=targets.map(k=>`<option value="${k}" data-space="${space(k)}" ${disabled(!space(k))}>${label(s,k)}</option>`).join('');
  const max=Math.min(available(l),space(targets.find(space)??from));
  const item=products[l.product];
  return modal(icon(item.icon)+item.name,`<p>${nameOf(s,from)} · доступно ${available(l)} шт.</p>`+
    (targets.some(space)?`<label class="pair">Куда <select id="to" data-available="${available(l)}">${options}</select></label>
    <div class="actions">${num('quantity',max)}${btn('all','Максимум','soft')}${btn('send:'+from+':'+id,'Перенести','primary')}</div>
    <small id="limit">Вместится до ${max} шт.</small>`:'Нет подходящего места. Освободите склад или полку.'));
}
export function seeds(s) {
  const choices=Object.values(crops).filter(c=>unlocked(s,c)).map(c=>{
    const n=supplyCount(s,c.id);
    return btn('seed:'+c.id,`${icon(c.id)}<div><b>${c.name} × ${n}</b><small>Рост · ${c.days} дн. · Урожай ${c.yieldCount} шт. · ${products[c.id].technical?'Только переработка':rub(s.market.goods[c.id].price)+'/шт.'}</small></div>${icon('arrow')}`,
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
  const present=new Set([...s.bag,...s.store,...s.cold,...sections(s).flatMap(part=>part.lots)].map(l=>l.product));
  return modal(icon('stats')+'Рынок и цены',`<p>${escape(s.market.label)||'Сегодня рынок спокоен'}</p>`+
    Object.values(products).filter(p=>s.market.goods[p.id] && !p.technical && (!p.base || present.has(p.id))).map(p=>{
      const q=s.market.goods[p.id];
      return `<div class="entry">${icon(p.icon)}<div><b>${p.name}</b>
        <small>Рынок · ${rub(q.price)} (${delta(q)})</small></div>
        ${btn('price:'+p.id,rub(s.prices[p.id])+icon('arrow'),'soft')}</div>`;
    }).join(''));
}
function shelfList(s,page=0) {
  const size=32;
  const list=s.fixtures.map((f,i)=>({f,i})).sort((a,b)=>Number(a.f.cell!==null)-Number(b.f.cell!==null));
  const group=(installed,label)=>{
    const entries=list.slice(page*size,(page+1)*size).map(({f,i})=>{
      if((f.cell!==null)!==installed) return '';
      const spec=fixtures[f.type],qty=sum(f.sections,p=>used(p.lots));
      return `<div class="entry fixture-entry"><img src="${spec.sprite}" width="46" alt="">
        <div>${spec.name} №${i+1}<small>${qty} из ${sum(f.sections,p=>p.capacity)} мест</small></div>
        ${installed?btn('fixture:'+f.id,'Открыть','soft'):btn('place:'+f.id,'Разместить','primary',disabled(!!rebuildIssue(s)))}</div>`;
    }).join('');
    return `<section class="fixture-group"><h3>${label}</h3>${entries||'<small>Пока нет</small>'}</section>`;
  };
  const problem=rebuildIssue(s);
  const pages=Math.ceil(s.fixtures.length/size);
  const pagination=pages<=1?'':'<div class="actions">'+btn('shelfPage:'+(page-1),'‹','soft',disabled(!page))+
    (page+1)+' / '+pages+btn('shelfPage:'+(page+1),'›','soft',disabled(page+1===pages))+'</div>';
  return pagination+(problem?'<small>'+problem+'</small>':'')+group(false,'Не установлено')+group(true,'В торговом зале');
}
export function shelves(s,page=0) {
  return modal('Витрины','<div class="actions">'+btn('distribution','Выкладка','primary')+btn('lanes','Кассы','soft')+
    (s.fixtures.some(f=>f.cell===null)?btn('unused','Продажа','soft',disabled(!!rebuildIssue(s))):'')+'</div>'+shelfList(s,page)+`<div class="actions">${btn('category:trade','Каталог','primary')}</div>`);
}
export function fixtureView(s,ui) {
  const part=section(s,ui.part),f=owner(s,ui.part),spec=fixtures[f.type];
  const qty=sum(part.lots,available),key=ui.source;
  const items=Object.values(products).filter(p=>!p.technical).map(p=>{
    const lots=location(s,key).filter(l=>l.product===p.id);
    if(!lots.length) return '';
    return btn('load:'+p.id,`${icon(p.icon)}<span>${p.name}<b>×${objects(lots)}</b></span>`,
      'supply'+(fits(f,part,p.id)?'':' incompatible'),`data-drag="${p.id}"`);
  }).join('');
  const shelfLife=part.lots.length?Math.min(...part.lots.map(l=>remaining(s,part.id,l))):0;
  const transfer=ui.transferFrom?`<span>Выберите секцию назначения</span>${btn('shiftPart','Отмена','soft')}`:
    part.product?`<strong>${products[part.product].name} · ${shelfLife} дн.</strong>
    ${btn('take','Снять','soft',disabled(!qty))}${btn('take:all','Всё','soft',disabled(!qty))}
    ${btn('shiftPart','Переложить','soft',disabled(!qty))}`:
    '<small>Выберите товар внизу или перетащите его в секцию</small>';
  return `<section class="display-page">
    <div class="display-head">${btn('leaveFixture',icon('arrow'),'soft reverse','title="Назад"')}
      <h2>${spec.name}</h2>${btn('sectionPlan:'+part.id,icon('settings'),'soft','title="Назначение секции" aria-label="Назначение секции"')}${part.lots.length?btn('promo',part.promo?'−'+part.promo.percent+'%':'Акция','soft'):''}</div>
    <div class="showcase">${display(f,s,true,ui.part)}</div>
    <div class="part-actions">${s.gear.bulkStock?btn('refill:'+f.id,'Пополнить','soft','title="Пополнить витрину"'):''}${s.retail.plans[part.id]?btn('sectionPlan:'+part.id,icon(products[s.retail.plans[part.id].product].icon)+
      products[s.retail.plans[part.id].product].name+' · '+s.retail.plans[part.id].target+'%'+(s.retail.plans[part.id].auto?' ↻':''),'soft plan-chip'):''}${transfer}</div>
    <div class="stock-tray"><div class="tray-head">
      ${storeKeys(s).map(k=>btn('source:'+k,icon(k==='store'?'crate':k==='cold'?'fridge':k)+storeNames[k],key===k?'primary':'soft')).join('')}
      <label>Шт. <input id="units" type="number" min="1" max="${part.capacity}" inputmode="numeric" value="${ui.units}" ${disabled(ui.fill)}></label>
      ${btn('fill','Макс.',ui.fill?'primary':'soft','title="Заполнить свободное место"')}
    </div><div class="supply-strip">${items||'Нет урожая в этом хранилище'}</div></div>
  </section>`;
}
export function priceInfo(s,id,price) {
  const lots=[...s.bag,...s.store,...s.cold,...sections(s).flatMap(p=>p.lots)].filter(l=>l.product===id);
  const cost=objects(lots)?sum(lots,l=>l.cost)/objects(lots):null;
  const p=products[id],unit=price/(p.units??1);
  const q=s.market.goods[id];
  const diff=Math.round(100*(price/q.price-1));
  const margin=cost===null?'—':money(price*100-cost)+' · '+Math.round((1-cost/100/price)*100)+'%';
  return (p.base?row('Содержимое',p.units+' шт.')+row('Цена за единицу',rub(unit))+
    row('Скидка к поштучной цене',Math.round((1-unit/loosePrice(s,id))*100)+'%'):'')+
    row('Средняя себестоимость',cost===null?'Нет остатков':money(cost))+
    row('Рыночная цена',rub(q.price))+row('Отклонение от рынка',(diff>0?'+':'')+diff+'%')+
    row('Маржа',margin)+row('Текущий спрос',Math.round(popularity(s,id)*100)+'%')+
    row('Вероятность покупки',Math.round(forecast(s,id,price)*100)+'%');
}
export function priceView(s,id) {
  const p=products[id], q=s.market.goods[id];
  if(id==='wheat') return modal(icon('wheat')+p.name,priceInfo(s,id,1)+
    '<small>Предельная цена — 1 ₽. Для прибыли переработайте зерно в корм или муку.</small>');
  return modal(icon(p.icon)+p.name,`<div id="predictions">${priceInfo(s,id,s.prices[id])}</div>
    <small>Прогноз для первой единицы у заинтересованного покупателя с учётом бюджета и репутации.</small>
    <div class="actions adjust">${btn('adjust:0','По рынку','soft')}${btn('adjust:-1','−','soft')}
      <select id="percent" aria-label="Шаг в процентах"><option>5</option><option>10</option><option>15</option><option>25</option></select>%
      ${btn('adjust:1','+','soft')}</div>
    <div class="actions"><label>Цена ${num('price',market.priceLimit,s.prices[id])} ₽</label> ${btn('set:'+id,'Сохранить цену','primary')}</div>
    <details><summary>История рынка</summary>${chart(s,q)}</details>`);
}
