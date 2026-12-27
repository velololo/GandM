import { technology, linksFor } from './technology.js';
import { ripe } from '../systems/farming.js';
import { fruitReady } from '../systems/orchard.js';
import { lineCount } from '../data/factory.js';
import { backpacks } from '../data/scale.js';
import { affordable } from '../systems/suppliers.js';
import { feedReport } from '../systems/ranch.js';
import { toolLevel } from '../data/equipment.js';
import { siteLimit } from '../systems/orchard.js';
import { time } from '../data/balance.js';
import { categories, catalogue, supplierFor } from '../data/suppliers.js';
import { baseId, units, products } from '../data/products.js';
import { purchased, cartTotal, offers, quote, pending, needsAid } from '../systems/suppliers.js';
import { chart, delta } from './stock.js';
import { profit, gross, cashFlow, goal, won } from '../systems/economy.js';
import { reasons } from '../systems/demand.js';
import { sum } from '../systems/utils.js';
import { panel, card, modal, btn, row, icon, rub, money, disabled, escape } from './common.js';

const roman=['','I','II','III'];
const title=(spec,s)=>spec.name+(s && spec.id==='bag'?' · '+backpacks[s.levels.bag]+' → '+(backpacks[s.levels.bag+1]??'макс.'):'')+(spec.tier?' · '+roman[spec.tier]:'');
const owned=(s,spec,count)=>spec.path?'Уровень '+roman[toolLevel(s,spec.path)]:'Есть '+count;
function picture(spec) {
  return spec.sprite?`<img alt="" src="${spec.sprite}">`:icon(spec.icon);
}
function counter(s,key) {
  const n=s.cart.items[key]||0, {limit,reason}=quote(s,key);
  return `<div class="stepper">${btn('cart:'+key+':-1','−','soft',disabled(!n))}${btn('quantity:'+key,String(n),'pick-quantity','aria-label="Ввести количество"')}${btn('cart:'+key+':1','+','primary',disabled(reason||n>=limit))}</div>`;
}
function itemRow(s,key,review=false) {
  const {spec,instant,count,cost,reason}=quote(s,key,review?s.cart.items[key]:1);
  const seats=key==='up-orchardSlot' && s.levels.orchard?' · Места '+s.orchard.length+'/'+siteLimit(s):'';
  return `<div class="order-line">${btn('buy:'+key,picture(spec)+
    `<div>${title(spec,s)} · ${rub(cost)}<small>${spec.path?spec.info:reason||spec.short||spec.info}</small>
      <small>${owned(s,spec,count)}${seats}${spec.path && reason?" · "+reason:""} · ${instant?'Сразу':'День '+(s.day+1)}</small></div>`,'inspect')}
    ${counter(s,key)}</div>`;
}
function resourcePlan(s,key,spec) {
  const count=spec.category==='seed'?s.beds.filter(b=>!b.crop).length:
    spec.category==='sapling'?s.orchard.filter(t=>!t.tree).length:
    key==='fertilizer'?s.beds.filter(b=>b.crop && !ripe(b) && !b.fed).length+
      s.orchard.filter(t=>t.tree && !fruitReady(t) && !t.fed).length:
    spec.category==='packaging'?sum(s.factory.machines.filter(m=>m.type==='packer' && s.factory.plots.includes(m.id)),lineCount):0;
  if(!count) return '';
  const label=spec.category==='packaging'?'На все линии фасовки':key==='fertilizer'?'На растущие посадки':'На свободные места';
  return row(label,count+' шт.')+row('Стоимость у поставщика',rub(count*s.market.supplies[key].price));
}
export function quantityPicker(s,key) {
  const {spec,limit,reason}=quote(s,key);
  const max=affordable(s,key),n=s.cart.items[key]??Math.min(1,max);
  const feed=feedReport(s).find(f=>f.item===key);
  const daily=feed?.daily?row('Суточная потребность',feed.daily+' шт.')+
    row('Осталось раздать',feed.need+' шт. · запас '+feed.stock)+
    row('Цена дневного рациона',rub(feed.daily*s.market.supplies[key].price)):resourcePlan(s,key,spec);
  return modal(title(spec,s),daily+'<small>'+escape(reason||'Доступно с учётом корзины · '+max)+'</small>'+
    '<label class="destination">Количество<input type="number" inputmode="numeric" min="0" max="'+limit+'" step="1" id="cartQty" value="'+n+'"></label>'+
    '<div class="actions quick">'+[0,10,100,1000].filter(q=>q<=limit).map(q=>btn('quick:'+q,''+q,'soft',disabled(q>max))).join('')+
    (feed?.daily?btn('quick:'+feed.daily,'На день','soft',disabled(feed.daily>max)):'')+btn('quick:'+max,'Макс.','soft')+'</div>'+
    '<div id="cartCosts"></div>'+btn('setQuantity:'+key,'В корзину','primary')+'<small>Укажите 0, чтобы убрать товар из корзины.</small>');
}
export function quantityCosts(s,key) {
  const el=document.querySelector('#cartQty'),n=el.valueAsNumber,max=affordable(s,key);
  const ok=Number.isSafeInteger(n) && n>=0 && n<=max;
  document.querySelector('[data-action^="setQuantity:"]').disabled=!ok;
  const items={...s.cart.items,[key]:n};
  document.querySelector('#cartCosts').innerHTML=ok?row('За позицию',rub(quote(s,key,n).cost))+
    row('Вся корзина',rub(cartTotal({...s,cart:{...s.cart,items}}))):'<p class="warn">Укажите целое число от 0 до '+max+'</p>';
}
export function purchase(s,key) {
  const {spec,instant,cost,count,limit,reason}=quote(s,key);
  const q=s.market.supplies[key];
  return modal(picture(spec)+title(spec,s),`<p>${spec.info??''}</p>${linksFor(s,key)}${spec.path?row('Сейчас',owned(s,spec,count)):row('В наличии',count)}
    ${spec.size?row('Размер',spec.size.join(' × '))+row('Подходит',Object.values(products).filter(p=>!p.base && spec.allowed.includes(p.category)).map(p=>p.name).join(', ')):''}
    ${row(instant?'Получение':'Доставка',instant?'Сразу':'День '+(s.day+1))}
    ${row('Цена',rub(cost)+(q?' · '+delta(q):''))}${q?chart(s,q):''}
    ${row('Можно купить',limit)}${reason?'<p>'+reason+'</p>':''}
    ${pending(s,key)?row('В пути',pending(s,key)):''}
    ${limit>1?btn('quantity:'+key,'Ввести количество','soft'):''}
    <div class="actions">${counter(s,key)}${btn('back','Готово','soft')}</div>`);
}
const groups=[
  {name:'Расходники',icon:'seeds',keys:['seed','sapling','fodder','packaging']},
  {name:'Хозяйство',icon:'garden',keys:['farm','livestock','factory']},
  {name:'Оборудование',icon:'shelf',keys:['trade','storage','garden','clean']},
  {name:'Развитие',icon:'upgrade',keys:['unlock']},
];
// Stable display order only. The market and cart keep their own iteration order.
const shelfOrder={
  trade:'bin shelf counter large_bin cooler bulkRack fridge bulkCooler deepBin industrialFridge marketIsland coldIsland till autoTill bulkStock autoStock kiosk',
  farm:'up-bag up-beds up-bedField up-bedEstate up-widen up-room up-orchard up-treeField up-treeEstate',
  livestock:'up-ranch up-coop hen up-barn goat cow up-pigsty pig up-composter up-ranchLand stableKit autoClean pipe autoDrink dispenser autoFeed eggCollector milker',
  factory:'up-factory up-crusher up-mill up-mixer up-packer up-factoryLand up-sugarPlant up-pastaWorks up-bakery up-oilPress up-cannery up-dairyWorks up-cheeseRoom up-ciderWorks up-butcher up-mealsWorks',
  packaging:'sack crateBox carton milkBox tray jar jarBox bottle tin starter rennet whiteMold blueMold',
  seed:'fertilizer radish lettuce carrot potato tomato wheat sugarBeet sunflower berry pumpkin',
  unlock:'up-potato up-tomato up-wheat up-sugarBeet up-sunflower up-berry up-pumpkin up-tree-pear up-tree-raspberry up-tree-currant up-tree-plum up-tree-blueberry up-tree-cherry up-tree-apricot up-tree-peach up-tree-orange',
  sapling:'sapling-apple sapling-pear sapling-raspberry sapling-currant sapling-plum sapling-blueberry sapling-cherry sapling-apricot sapling-peach sapling-orange',
  garden:'sprinkler irrigation cultivator seeder spreader harvester',
  fodder:'grain hay pigFeed',
};
const rank=Object.fromEntries(Object.values(shelfOrder).flatMap(keys=>keys.split(' ').map((key,i)=>[key,i])));
export function procurement(s,ui) {
  const active=groups.find(group=>group.keys.includes(ui.category));
  // Legacy orchard items are still valid in saved carts and can be removed in review.
  const categoryOf=id=>id==='fertilizer'?'seed':
    id.startsWith('up-') && offers[id].max===1?'unlock':offers[id].category;
  const visible=Object.keys(offers).filter(id=>!['up-orchardSlot','up-orchardLand'].includes(id)).filter(id=>s.cart.items[id] ||
    ((!offers[id].previous || s.gear[offers[id].previous]) && (ui.showBought || !purchased(s,id))));
  const nonempty=id=>id==='unlock' || id===ui.category || visible.some(key=>categoryOf(key)===id);
  const groupsBar=groups.filter(g=>g.keys.some(nonempty)).map(group=>btn('category:'+(group===active?ui.category:group.keys.find(nonempty)),
    icon(group.icon)+group.name,group===active?'primary':'soft',`aria-pressed="${group===active}"`)).join('');
  const map=ui.category==='unlock';
  const tabs=active.keys.filter(nonempty).map(id=>btn('category:'+id,({factory:'Цеха',farm:'Расширения',livestock:'Ферма'})[id]??categories[id],id===ui.category?'primary':'soft',
    `aria-pressed="${id===ui.category}"`)).join('');
  const ids=visible.filter(id=>categoryOf(id)===ui.category);
  ids.sort((a,b)=>(rank[a]??Infinity)-(rank[b]??Infinity));
  const goods=map?technology(s):ids.map(id=>itemRow(s,id)).join('')||'<small>Всё приобретено</small>';
  const orders=s.orders.map(o=>row(picture(catalogue[o.item])+catalogue[o.item].name+' × '+o.quantity,rub(o.quantity*o.unit))).join('');
  const aid=needsAid(s)?btn('aid',icon('seeds')+'Получить бесплатные семена','primary'):'';
  return panel('truck',`<div class="catalog-nav">
      <div class="groups" role="group" aria-label="Категории">${groupsBar}</div>
      ${map?'':`<div class="subgroups" role="group" aria-label="${active.name}">${tabs}</div>
      <label class="show-bought"><input type="checkbox" id="showBought" ${ui.showBought?'checked':''}> Показать приобретённое</label>`}
    </div>${aid}
    <div class="card goods${map?' map-card':''}"><h2>${map?'Развитие хозяйства':({factory:'Цеха и площадки',farm:'Расширения и рюкзак',livestock:'Постройки, животные и уход'})[ui.category]??supplierFor(ui.category)?.name??'Покупка без ожидания'}</h2>${ui.category==='livestock' && !s.gear.cooler && !s.gear.fridge && !s.gear.bulkCooler && !s.gear.industrialFridge && !s.gear.coldIsland?
      '<p class="warn">До покупки хлева учтите, что для продажи молока понадобится холодильная витрина или закрытый холодильник.</p>':''}${goods}</div>
    ${orders?card('В пути · день '+(s.day+1),orders):''}
    <div class="cart-bar">${btn('review',icon('basket')+'Корзина · '+rub(cartTotal(s)),'primary',disabled(!cartTotal(s)))}</div>`,
    btn('plan','План закупок','soft')+btn('prices','Рынок','soft'));
}
export function reviewCart(s) {
  const total=cartTotal(s);
  return modal('Проверка заказа',Object.keys(s.cart.items).map(k=>itemRow(s,k,true)).join('')+
    row('Баланс',rub(s.cash))+row('Итого',rub(total))+
    (total>s.cash?'<span class="warn">Недостаточно денег</span>':'')+
    btn(`payCart:${s.cart.revision}:${s.day}:${total}`,'Подтвердить за '+rub(total),'primary',disabled(!total||total>s.cash)));
}
export function summary(e) {
  return row('Выручка',money(e.revenue))+
    (e.advertising?row('Реклама',money(e.advertising)):'')+
    (e.promoObjects?'<details><summary>Акции · '+e.promoObjects+' поз. / '+e.promoUnits+' шт.</summary>'+
      row('Выручка',money(e.promoRevenue))+row('Скидки',money(e.discount))+
      row('Валовая прибыль',money(e.promoRevenue-e.promoCost))+'</details>':'')+
    (e.turnedAway?row('Не вошли из-за заполненности',e.turnedAway):'')+
    (e.wholesale||e.operations||e.factorySales||e.animalSales||e.gardenSales||e.fruitSales||e.factoryInvestments?
      '<details><summary>Направления продаж и производства</summary>'+
      row('Розница',money(e.revenue-e.wholesale))+row('Опт · заказов '+e.shipped,money(e.wholesale))+
      row('Себестоимость опта',money(e.wholesaleCost))+row('Огород',money(e.gardenSales))+
      row('Сад',money(e.fruitSales))+row('Животноводство',money(e.animalSales))+
      row('Цеха',money(e.factorySales))+row('Фасовка',e.packed+' шт.')+
      row('Обработка',money(e.operations))+row('Вложения в цеха',money(e.factoryInvestments))+
      '<small>Суммы по отраслям и каналам описывают одни и те же продажи. Внутренние перемещения не дают выручки.</small></details>':'')+
    (e.pigCost?row('Себестоимость проданных свиней',money(e.pigCost)):'')+row('Из неё фрукты по чекам',money(e.fruitRevenue))+
    row('Себестоимость продаж',money(e.cogs))+
    row('Валовая прибыль',money(gross(e)))+row('Закупки и производственные операции',money(e.purchases))+
    row('Потери от списаний · '+e.discarded+' шт.',money(e.waste))+row('Вложения в хозяйство',money(e.investments))+
    row('Из них в сад и саженцы',money(e.orchardInvestments))+
    (e.ranchInvestments?row('Из них в животноводство',money(e.ranchInvestments)):'')+
    (e.consumedFeed?row('Справочно · корм за цикл',money(e.consumedFeed)):'')+
    (e.resale>e.fixtureResale?row('Выкуп животных',money(e.resale-e.fixtureResale)):'')+
    (e.fixtureResale?row('Продажа оборудования',money(e.fixtureResale)):'')+
    '<details><summary>Кассы и выкладка</summary>'+
    row('Ручная · покупателей',e.served-e.selfServed)+row('Выручка ручной кассы',money(e.revenue-e.wholesale-e.selfRevenue))+
    row('Самообслуживание · покупателей',e.selfServed)+row('Выручка терминалов',money(e.selfRevenue))+
    row('Среднее ожидание',e.served?(e.waitTicks/e.served).toFixed(1)+' с':'—')+
    row('Ушли из очереди',e.queueLost)+row('Переводы',e.transfers)+
    row('Продано единиц',e.retailUnits)+row('Продано упаковок',e.retailPacks)+
    row('Автовыкладка',e.autoUnits+' шт.')+row('Не хватило на складе',e.stockMiss+' шт.')+'</details>'+
    row('Ошибки сдачи',money(e.changeError))+row('Чистая прибыль',money(profit(e)))+
    `<div class="total">${row('Изменение баланса',money(cashFlow(e)))}</div>`+
    row('Жалобы на грязь',e.complaints??0)+row('Продано излишков, шт.',e.surplus??0)+row('Посетители',e.visitors)+row('Обслужено',e.served)+row('Ушли без покупки',e.lost);
}
export function breakdown(e) {
  const lost=Object.values(e.missed);
  return `<div class="sales"><small>Товар</small><small>Спрос</small><small>Продано</small><small>Упущено</small>
    ${Object.values(products).filter(p=>!p.base && !p.technical).map(p=>`<span>${icon(p.icon)}${p.name}</span><b>${e.demand[p.id]||0}</b><b>${e.sold[p.id]||0}</b>
      <b>${sum(Object.values(e.missed[p.id]||{}),x=>x)}</b>`).join('')}</div>
    ${e.legacyDemand?'<small>Запросы v0.1 отдельно · '+Object.entries(e.legacyDemand).map(([id,n])=>products[id].name+' × '+n).join(', ')+'</small>':''}
    <h3>Причины отказов · шт.</h3>${Object.entries(reasons).map(([id,why])=>row(why,sum(lost,l=>l[id]||0))).join('')}`;
}
export function prestigePanel(s) {
  const done=won(s);
  return modal('Престиж',`
    <div class="milestone ${done?'won':''}">
      <span aria-hidden="true">${done?'🏆':'🌱'}</span>
      <h3>Первый миллион</h3>
      <strong>${done?'Достижение получено · Игра пройдена':'Оборот за одну игру'}</strong>
      <progress aria-label="Общий оборот" value="${Math.min(s.turnover,goal)}" max="${goal}"></progress>
      <b>${rub(s.turnover)} / ${rub(goal)}</b>
    </div>
    ${row('Престиж',s.prestige??0)}
    <p>${done?'Можешь продолжать играть на этой ферме сколько угодно.':'Учитываются продажи в магазине и оптовые поставки. До цели осталось '+rub(goal-s.turnover)+'.'}</p>
    <p>При перезапуске ферма начнётся с первого дня. Престиж увеличится на 1. Бонусов нет.</p>
    ${btn('back',done?'Продолжить игру':'Вернуться','primary')}
    ${done?btn('prestige','Начать заново · +1 к престижу','soft'):''}`);
}

export function statistics(s) {
  const stock={};
  for(const l of [...s.bag,...s.store,...s.cold,...s.fixtures.flatMap(f=>f.sections.flatMap(p=>p.lots))]) {
    const id=baseId(l.product);
    stock[id]=(stock[id]??0)+units(l.product)*(l.quantity-l.reserved);
  }
  const history=s.history.slice().reverse().map(e=>
    `<details><summary>День ${e.day} · прибыль ${money(profit(e))}</summary>${summary(e)}${breakdown(e)}</details>`).join('');
  return panel('stats',`<div class="columns">
    ${card('Престиж · '+(s.prestige??0),btn('prestigeInfo',won(s)?'🏆 Первый миллион · Игра пройдена':'Первый миллион · '+rub(s.turnover)+' / '+rub(goal),'soft'))}
    ${card('День '+s.day,summary(s.stats)+'<small>Операционные покупки входят в себестоимость при продаже или списании.</small>')}
    ${s.levels.orchard?card(icon('orchard')+' Сад за всё время',
      row('Деревья',s.orchard.filter(p=>p.tree).length+' / '+s.orchard.length)+
      row('Вложения',money(sum([...s.history,s.stats],e=>e.orchardInvestments)))+
      row('Продажи фруктов',money(sum([...s.history,s.stats],e=>e.fruitSales||e.fruitRevenue)))):''}
    ${card('Свободные остатки · шт.',Object.entries(stock).map(([k,n])=>row(icon(k)+products[k].name,n)).join('')||'Нет запасов')}
    ${card('Спрос и продажи · шт.',breakdown(s.stats)+row('Общий оборот',rub(s.turnover))+'<p>'+escape(s.market.label||'Сегодня рынок спокоен')+'</p>')}
    </div>${card('История смен',history||'<p>Здесь появятся итоги завершённых дней.</p>')}`,btn('prices','Рынок и цены','primary'));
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
    </div><small>Raptor’s Garden &amp; Market · v0.14.0</small>`);
}
export function help() {
  return modal(icon('raptor')+'Как играть',`
    <p><b>Цель — миллион рублей оборота.</b> Продавайте урожай в магазине и выполняйте оптовые заказы. В «Ещё → Престиж» можно проверить прогресс и после победы начать заново без бонусов.</p>
    <h3>От грядки до первой продажи</h3>
    <ol><li>Проведите мотыгой по грядкам. В «Семенах» выберите редис, посадите его и полейте лейкой.</li>
    <li>Нажмите «Завершить день». Магазин в первый день можно не открывать. Редис вырастет за ночь. Без полива рост остановится.</li>
    <li>Утром проведите инструментом «Сбор» по грядкам. Урожай попадёт в рюкзак.</li>
    <li>Откройте вкладку «Магазин» и коснитесь стеллажа. Выберите полку и редис из рюкзака или перетащите его на полку.</li>
    <li>Нажмите «Открыть магазин». Когда появится очередь, перейдите на вкладку «Касса».</li>
    <li>Касайтесь ленты, чтобы сканировать товары. Примите оплату картой или выдайте сдачу из ящика.</li>
    <li>До открытия и после ухода последнего посетителя время стоит. Заказы из «Закупок» прибудут на следующее утро.</li></ol>
    <details><summary>Развитие хозяйства и опт</summary><ol>
    <li>В «Закупки → Развитие» откройте сад. В «Расходниках» закажите саженцы на завтра. В «Хозяйстве» переключитесь на сад, выкопайте ямы, посадите и поливайте деревья. После сбора начнётся новый цикл.</li>
    <li>В «Закупки → Развитие» купите луг и постройку. Коснитесь площадки, установите постройку и закажите животных и корм. Внутри наполните кормушки и поилки. Утром соберите яйца из гнёзд или подоите животных. Проведите инструментом «Уборка» по стойлам. В меню «Дом» доступны расширение и настройки кормушек. Нажмите «Осмотр» и выберите животное для переселения. В яме нажмите на отсек для закладки и через два дня для сбора компоста.</li>
    <li>Откройте «Управление» для перестройки, назначения культур и выбора хранилищ. Массовые инструменты закажите в закупках. В «Плане закупок» задайте цели, затем нажмите «Пополнить запасы» и проверьте сумму перед оплатой.</li>
    <li>В «Производстве» установите станок на площадку и коснитесь его. Выберите слот и партии сырья, проверьте затраты и подтвердите запуск. Заберите результат до истечения срока хранения. Свиньям нужно восемь полных дней ухода для передачи в цех.</li>
    <li>Закажите тару в расходниках. Фасовка сохраняет возраст и объём продукции. На кассе сканируйте упаковку один раз. В магазине коснитесь деревянной доски «Опт» на стене, примите предложение и перенесите свежие партии в зону отгрузки. Оплата приходит после отправки всего заказа.</li>
    </ol></details>
    <details><summary>Магазин и уборка</summary><ol>
    <li>Для перестановки закройте магазин и дождитесь выхода всех покупателей. В «Перестройке» перетащите витрину либо коснитесь объекта и места. Нажмите «Поставить». «Убрать» вернёт витрину в список «Витрины».</li>
    <li>В магазине нажмите «Цены» или нажмите ценник на открытой витрине. Откройте магазин и следите за очередью.</li>
    <li>Соберите мусор рукой, подметите пыль веником, протрите следы и пятна шваброй. Проведите несколько раз по грязи.</li>
    </ol></details>
    <h3>Управление</h3>
    <p>Клавиши 1–6 в хозяйстве и 1–7 в магазине выбирают инструмент, пробел включает паузу. Один палец работает инструментом. Двигайте и масштабируйте поле двумя пальцами или включите «Камера». В этом режиме коснитесь грядки для подробностей.</p>`);
}
