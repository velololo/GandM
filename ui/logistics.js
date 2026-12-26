import { fixtures } from '../data/equipment.js';
import { products, productAvailable, volume } from '../data/products.js';
import { storeKeys, storeNames, free, used, objects } from '../systems/storage.js';
import { fits, section, owner, defaultPlan } from '../systems/shop.js';
import { retailRows, intervals } from '../systems/retail.js';
import { laneCapacity, laneOf, progress } from '../systems/terminals.js';
import { disposalPlan } from '../systems/removal.js';
import { btn, icon, modal, money, rub, row, disabled } from './common.js';

const categories={root:'Корнеплоды',greens:'Зелень',fruit:'Плоды',berry:'Ягоды',egg:'Яйца',
  cereal:'Зерно',flour:'Мука',preserve:'Консервы',sugar:'Сахар',meat:'Мясо и полуфабрикаты',dairy:'Молочная продукция',oil:'Растительное масло',drink:'Напитки',pasta:'Макароны и семечки'};
const filters={all:'Все секции',empty:'Пустые',partial:'Частично заполнены',free:'Без назначения',
  need:'Требуют пополнения',auto:'Автовыкладка'};
const options=(list,selected)=>Object.entries(list).map(([v,label])=>
  `<option value="${v}" ${String(selected)===v?'selected':''}>${label}</option>`).join('');
const toggle=(key,label,value,lock=false)=>`<label class="pair">${label}
  <input type="checkbox" data-retail="${key}" ${value?'checked':''} ${disabled(lock)}></label>`;
const sku=p=>p.name+(p.base?' · уп.':' · шт.');
const goods=s=>Object.values(products).filter(p=>s.market.goods[p.id] && !p.technical && productAvailable(s,p));

export function sectionPlan(s,id) {
  const p=section(s,id),f=owner(s,id),a=s.retail.plans[id]??{...defaultPlan(''),auto:!!s.gear.autoStock};
  const sources={default:'По правилам магазина',store:'Только склад'};
  if(s.gear.coldRoom) sources.cold='Только холод';
  if(s.retail.bag || a.source==='bag') sources.bag='Только рюкзак';
  const choices=goods(s).filter(q=>fits(f,p,q.id) && volume(q.id)<=p.capacity);
  return modal('Секция '+(f.sections.indexOf(p)+1)+' · '+fixtures[f.type].name,
    row('На витрине',p.product?sku(products[p.product])+' × '+objects(p.lots):'Пусто')+
    `<label class="pair">Назначение <select id="sku">${options({'':'Без назначения',
      ...Object.fromEntries(choices.map(q=>[q.id,sku(q)]))},a.product)}</select></label>
    <label class="pair">Заполнить до, % <input type="number" id="goal" value="${a.target}" min="1" max="100"></label>
    <label class="pair">Источник <select id="origin">${options(sources,a.source)}</select></label>
    <label class="pair">Приоритет <select id="priority">${options(['Низкий','Обычный','Высокий'],a.priority)}</select></label>
    <label class="pair">Автовыкладка ${s.gear.autoStock?'':'· нужен III уровень'}
      <input id="automatic" type="checkbox" ${a.auto?'checked':''} ${disabled(!s.gear.autoStock)}></label>
    <small>При смене товара снимите остаток вручную или назначьте замену после продажи. До опустошения секция не пополняется.</small>
    <div class="actions">${btn('savePlan:'+id,'Сохранить','primary')}
    ${f.sections.length>1?btn('savePlan:'+id+':all','На все совместимые','soft'):''}</div>
    <div class="actions">${btn('distribution','Все секции','soft')}
    ${s.gear.bulkStock?btn('refill:'+f.id,'Пополнить витрину','soft'):''}</div>`);
}

export function selectionRows(s,ui) {
  return retailRows(s).filter(({a,p,count,need})=>
    (!ui.group || products[a?.product]?.category===ui.group) &&
    ({all:true,empty:!count,partial:count && used(p.lots)<p.capacity,free:!a,need:need>0,auto:a?.auto})[ui.filter??'all']);
}
export function distributionList(s,ui) {
  const rows=selectionRows(s,ui),size=24,pages=Math.ceil(rows.length/size);
  const page=Math.min(ui.distPage||0,Math.max(0,pages-1));
  const pagination=pages>1?`<div class="actions">${btn('distPage:'+(page-1),'‹','soft',disabled(!page))}
    ${page+1} / ${pages} ${btn('distPage:'+(page+1),'›','soft',disabled(page+1===pages))}</div>`:'';
  return pagination+rows.slice(page*size,(page+1)*size).map(({a,f,p,i,count,target,stock,need,pending})=>{
    const item=products[a?.product];
    return btn('sectionPlan:'+p.id,(item?icon(item.icon):icon('plus'))+
      `<div><small>${fixtures[f.type].name} №${s.fixtures.indexOf(f)+1} · секция ${i+1}</small>
      <b>${item?sku(item):'Без назначения'}</b>
      <small>${pending?'Сначала продать · '+products[p.product].name+' × '+count:
        'Выложено '+count+(a?' / '+target+' · доступно '+stock+' · нужно '+need:'')}
      ${a?'<br>Цель '+a.target+'% · авто '+(a.auto?s.retail.enabled?'вкл.':'на паузе':'выкл.'):''}</small></div>`+icon('arrow'),'entry');
  }).join('') || '<p>По этому фильтру секций нет.</p>';
}
export function distribution(s,ui) {
  return modal('Выкладка',`<div class="actions">${btn('rules',icon('settings')+'Правила','soft')}
    ${btn('lanes','Кассы','soft')}</div>
    <div class="dist-filters"><select id="distFilter" aria-label="Секции">${options(filters,ui.filter)}</select>
    <select id="distGroup" aria-label="Группа товаров">${options({'':'Все товары',...categories},ui.group)}</select></div>
    ${s.gear.bulkStock?btn('refill',ui.group?'Пополнить группу':'Пополнить все витрины','primary'):
      btn('category:trade','Купить массовую выкладку II','soft')}
    ${s.gear.autoStock?toggle('enabled','Автовыкладка магазина',s.retail.enabled)+
      '<div class="actions">По фильтру '+btn('bulkAuto:1','Вкл.','soft')+btn('bulkAuto:0','Выкл.','soft')+'</div>':''}
    <div id="distList">${distributionList(s,ui)}</div>`);
}
export function rules(s) {
  const r=s.retail;
  return modal('Правила выкладки',toggle('labels','Ценники в зале',r.labels)+
    toggle('bag','Разрешить брать из рюкзака',r.bag)+toggle('enabled','Автовыкладка III',r.enabled,!s.gear.autoStock)+
    toggle('afterClose','При закрытии до выхода покупателей',r.afterClose)+
    `<label class="pair">Источники <select data-retail="order">${options({fefo:'По сроку годности',store:'Сначала склад',cold:'Сначала холод'},r.order)}</select></label>
    <label class="pair">Интервал <select data-retail="interval">${options(Object.fromEntries(intervals.map(n=>[n,n+' с'])),r.interval)}</select></label>
    <h3>Оставлять на складах</h3><small>Суммарный запас двух складов. Для фасованных товаров укажите число упаковок.</small>
    <label class="pair">Товар <select id="reserveSku">${options(Object.fromEntries(goods(s).map(q=>[q.id,sku(q)])))}</select></label>
    <div class="actions"><input id="minimum" type="number" min="0" value="${r.minimum[goods(s)[0].id]??0}">
    ${btn('minimum','Запомнить','primary')}</div>
    ${Object.entries(r.minimum).map(([id,n])=>row(sku(products[id]),n)).join('')}
    ${btn('distribution','К выкладке','soft')}`);
}

export function lanes(s) {
  return modal('Кассовая зона',`<div id="lanes">${laneList(s)}</div>
    <div class="actions">${btn('go:register','Ручная касса','primary')+btn('category:trade','Купить терминал','soft')}</div>`);
}
export function laneList(s) {
  const manual=s.customers.filter(c=>c.ticket && !laneOf(s,c));
  return row('Ручная касса · в очереди',manual.length)+s.terminals.map((t,i)=>{
    const {phase,total,active}=progress(s,t);
    return `<div class="entry"><div><b>№${i+1} · ${phase}</b>
      <small>Ожидают ${t.line.length-Number(active)} · всего ${t.line.length}/${laneCapacity}</small>
      <progress value="${t.elapsed}" max="${total}"></progress>
      <small>Обслужено ${t.served} · ${money(t.revenue)}</small></div>
      ${btn('toggleTerminal:'+t.id,t.enabled?'Выкл.':'Вкл.','soft')}</div>`;
  }).join('');
}
export function unused(s) {
  const list=s.fixtures.filter(f=>f.cell===null);
  return modal('Не установлено',`<div class="actions">${btn('selectUnused','Выбрать все','soft')}
    ${btn('disposal:sell','Продать','primary')+btn('disposal:discard','Утилизировать','danger')}</div>`+
    list.map(f=>`<label class="pair">${fixtures[f.type].name} №${s.fixtures.indexOf(f)+1}
      <input type="checkbox" data-unused="${f.id}"></label>`).join(''));
}
export function disposal(s,ids,mode) {
  const {items,count,refund}=disposalPlan(s,ids,mode);
  const names={};
  for(const f of items) names[f.type]=(names[f.type]??0)+1;
  const label=mode==='sell'?'Продать':'Утилизировать';
  const choices=storeKeys(s).map(key=>btn('dispose:'+key,storeNames[key]+' · '+free(s,key)+' мест','danger',disabled(free(s,key)<count))).join('');
  return modal(label+' навсегда?',Object.entries(names).map(([type,n])=>row(fixtures[type].name,'× '+n)).join('')+
    row('Всего объектов',items.length)+row('Компенсация',rub(refund))+row('Товары внутри',count+' мест')+
    (count?'<p>Перенести товары целыми партиями и подтвердить удаление. Охлаждение сохранится только в холодильной камере.</p><div class="actions">'+choices+'</div>'+
      (storeKeys(s).some(k=>free(s,k)>=count)?'':'<small class="warn">Недостаточно места. Снимите часть товара вручную.</small>'):
      btn('dispose',label,'danger'))+btn('back','Отмена','soft'));
}
