import { products } from '../data/products.js';
import { trees } from '../data/trees.js';
const orchardArt=Object.fromEntries(Object.values(trees).flatMap(t=>[[t.id,'fruit-'+t.id],[t.stock,t.stock]]));
Object.assign(orchardArt,{orchard:'orchard',saplings:'sapling-apple',uproot:'axe'});

export const screens = {
  factory:'Производство', ranch:'Животноводство', garden:'Огород', orchard:'Фруктовый сад', shop:'Магазин', crate:'Склад', register:'Касса',
  truck:'Закупки', upgrade:'Улучшения', stats:'Статистика', settings:'Настройки',
};
export const toolNames = {ration:'Корм',drink:'Вода',gather:'Яйца',milk:'Доить',clean:'Уборка',inspect:'Осмотр',yard:'Участок',dig:'Яма',saplings:'Саженцы',uproot:'Убрать',hoe:'Мотыга',seeds:'Семена',water:'Лейка',feed:'Компост',basket:'Сбор',spade:'Лопата',
  hand:'Руками',mop:'Швабра',broom:'Веник',shelf:'Витрины',stats:'Цены',cursor:'Выбор',rebuild:'Перестройка'};
export const escape = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sheet = [
  'raptor','garden','shop','crate','register','truck','upgrade','stats',
  'hoe','seeds','water','feed','basket','spade','bag','settings',
  'radish','lettuce','carrot','potato','tomato','berry','pumpkin','sprout',
  'coin','sun','clock','star','broom','mop','shelf','drop',
];
const paths = {
  rotate:'<path d="M3 11a9 9 0 1 1 4 9M3 4v7h7"/><rect x="10" y="9" width="5" height="7" stroke-width="1.5"/>',
  rebuild:'<path fill="#e2bb79" stroke="#674025" d="M3 20 17 6l3 3L6 23H3z"/><path fill="#97bad0" stroke="#473735" d="M4 6 9 1l4 4 2-1 6 6-4 4-6-6-2 2z"/>',
  pan:'<path d="M12 2v20M2 12h20M9 5l3-3 3 3M5 9l-3 3 3 3M19 9l3 3-3 3M9 19l3 3 3-3"/>',
  more:'<path d="M4 5h16M4 12h16M4 19h16"/>',
  fold:'<path d="M5 15l7-7 7 7"/>',
  pause:'<rect x="5" y="4" width="4" height="16" rx="1" fill="currentColor"/><rect x="15" y="4" width="4" height="16" rx="1" fill="currentColor"/>',
  play:'<path d="M6 4v16l13-8z" fill="currentColor"/>',
  minus:'<path d="M5 12h14"/>',plus:'<path d="M5 12h14M12 5v14"/>',
  close:'<path d="M6 6l12 12M6 18L18 6"/>',arrow:'<path d="M9 6l6 6-6 6"/>',
  check:'<path d="M4 13l5 5L20 6"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/>',
  help:'<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 13.5m0 3v.1"/>',
  bell:'<path d="M9 5a5 5 0 0 1 6 0c5 3 1 7 6 12H3c5-5 1-9 6-12Zm2-2h2m-3 17q2 2 4 0"/>',
  people:'<circle cx="9" cy="8" r="3.5" /><path d="M2 20v-1a7 5 0 0 1 14 0v1M16 5a3 3 0 0 1 0 6m2 3q4 1 4 6"/>',
  moon:'<path fill="#ffe59a" stroke="#ffe59a" d="M11 3a9 9 0 1 0 10 11A8 8 0 0 1 11 3Z"/><path stroke="#ffe59a" d="M18 3v5m-2.5-2.5h5"/>',
  expand:'<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',
  exit:'<path d="M13 4H4v16h9m-3-8h12m-5-5 5 5-5 5"/>',
  pin:'<path d="M12 22q-8-8-8-13a8 8 0 1 1 16 0q0 5-8 13Z"/><circle cx="12" cy="9" r="2.5"/>',
  cursor:'<path fill="ivory" d="M3 3l18 8-8 2-2 8z"/>',
  hand:'<path fill="#ffda9d" d="M6 14V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v7c0 12-10 10-13 5l-3-6q1-3 4 2z"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  trash:'<path fill="#fff" d="M3 8l5-6 8 4 5 7-6 7-9-2z"/><path d="M6 8l8 3 2-4m-5 3-3 6"/>',
  prints:'<path fill="currentColor" d="M5 13C-3 2 12-5 10 12zm1 3 4-1q2 5-3 4zm9-1c-6-13 11-11 5 1zm0 3 4 1q-3 5-4-1Z"/>',
  dust:'<path fill="#d2a872" d="M2 15q1-5 5-5 5-9 10 1 5 0 5 6H2zM4 5h.2M19 3h.2"/>',
  spot:'<path fill="#895335" d="M3 7q3-4 9 1Q23 3 20 12q-1 6-7 4Q4 23 3 7zm15-3h.1m-15 15h.1"/>',
  scan:'<path d="M3 5v14M6 5v14m4-14v14m5-14v14m3-14v14m4-14v14"/>',
};
const sweet=new Set(['sugarBeet','beetShoot','beetLeaves','sugar','jar','jarBox','sugarPlant','cannery','festival','calendar','discount',
  ...Object.keys(products).filter(id=>products[id].category==='preserve' && !products[id].base)]);
const food=new Set(['bakery','meringue','loaf','spongeCake','milkMuffin','applePie','sunflower','sunflowerShoot','sunflowerLeaves','dairyWorks','cheeseRoom','oilPress','ciderWorks','pastaWorks','mealsWorks',
 'starter','rennet','blueMold','whiteMold','bottle','tin','gouda','parmesan','gorgonzola','chevre','valencay','yogurt','butter','sunflowerOil','roastedSeeds','stew','ketchup','mayonnaise','cider','plumJuice','orangeJuice','appleSoda','plumSoda','orangeSoda','cutlets','dumplings','pasta','eggNoodles']);
const industrial=new Set(['factory','crusher','mill','mixer','butcher','packer','pad','pigsty','pig','pigHead',
  'pigGrowing','pigGrowingHead','pigAdult','pigAdultHead','pigFeed','wheat','shoot','ears','flour','pork','fat','offal',
  'sack','crateBox','carton','tray','milkBox','bran']);
export function art(id,cls='') {
  return `<svg aria-hidden="true" class="ranch-art ${cls}"><use href="assets/${food.has(id)?'food.svg':sweet.has(id)?'sweet.svg':industrial.has(id)?'factory/sprites.svg':'ranch/sprites.svg'}#${id}" width="100%" height="100%"/></svg>`;
}
const ranchIcons={ranch:'barn',yard:'pasture',ration:'grain',gather:'eggs',drink:'water',clean:'broom',inspect:'info'};
export function icon(name, cls='') {
  if(name==='fridge') return '<i class="pixel" style="background:url(assets/shop/fridge.svg) center/contain no-repeat"></i>';
  const p=products[name];
  if(p?.base) return `<i class="pixel livestock-icon parcel-art ${cls}">${art(p.format)}${icon(p.base)}</i>`;
  if(food.has(name)||industrial.has(name)||sweet.has(name)) return `<i class="pixel livestock-icon ${cls}">${art(name)}${name==='pig'?art('pigHead'):''}</i>`;
  if(Object.hasOwn(ranchIcons,name)) name=ranchIcons[name];
  if(['hen','cow','goat','eggs','cowMilk','goatMilk','barn','coop','composter','pasture','hay','grain','milk','fork','rake','manure'].includes(name))
    return `<i class="pixel livestock-icon ${cls}">${art(name)}${['hen','cow','goat'].includes(name)?art(name+'Head'):''}</i>`;
  if(Object.hasOwn(orchardArt,name))
    return `<i aria-hidden="true" class="pixel ${cls}" style="background:url(assets/orchard/${orchardArt[name]}.svg) center/contain no-repeat"></i>`;
  const i=sheet.indexOf(name==='dig'||name==='pit'?'spade':name);
  if (i<0) return `<svg aria-hidden="true" class="symbol ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${paths[name]||paths.info}</svg>`;
  return `<i aria-hidden="true" class="pixel ${i>=16?'items':''} ${cls}" style="--x:${i%4*100/3}%;--y:${Math.floor(i%16/4)*100/3}%"></i>`;
}
export function btn(action, label, cls='', extra='') {
  return `<button type="button" class="${cls}" data-action="${action}" ${extra}>${label}</button>`;
}
export const control = (action, symbol, label, cls='') => btn(action,icon(symbol),'control '+cls,`aria-label="${label}" title="${label}"`);
const numberFormat=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
export const rub = amount => numberFormat.format(amount)+' ₽';
export const money = cost => rub(cost/100);
export const disabled = test => test ? 'disabled' : '';
export const num = (id,max,value=1) => `<input type="number" id="${id}" min="1" max="${max}" step="1" value="${value}" inputmode="numeric" aria-label="${id==='price'?'Цена':'Количество'}">`;
export const panel = (title, body, extra='') => `<section class="page"><div class="page-title"><h1>${icon(title)}${screens[title]}</h1>${extra}</div>${body}</section>`;
export const card = (title, body, cls='') => `<section class="card ${cls}"><h2>${title}</h2>${body}</section>`;
export const row = (title, value) => `<div class="pair"><span>${title}</span><b>${value}</b></div>`;
export const modal = (title, body) => `<div class="dialog-title"><h2>${title}</h2>${control('back','close','Закрыть')}</div><div class="dialog-body">${body}</div>`;
export const empty = (iconName,text) => `<div class="empty">${icon(iconName)}<span>${text}</span></div>`;

export const daysText=n=>numberFormat.format(n)+' дн.';
