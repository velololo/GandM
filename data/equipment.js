import { limits } from './scale.js';
import { retail, toolPaths, toolPrices, automation } from './balance.js';
const produce = ['root','greens','fruit','berry'];
const doubleWidth={size:[2,1],turns:[0,90],points:[[0,1],[1,1],[0,-1],[1,-1],[-1,0],[2,0]]};
function fixture(id,name,cost,day,capacities,allowed,options={}) {
  const {size=[1,1], turns=[0], preservation=1, points=[[0,1],[1,0],[-1,0],[0,-1]],layout='levels'}=options;
  // Per-section rules are immutable catalogue data, never trusted from an import.
  const sections=capacities.map((capacity,i)=>({capacity,allowed:options.rules?.[i]??allowed}));
  return {id,name,cost,day,category:'trade',max:limits.fixtures,sections,allowed,size,turns,preservation,points,layout,
    sprite:'assets/shop/'+(options.art??id)+'.svg', open:'assets/shop/'+(options.art??id)+'-open.svg',
    info:capacities.length+' секц. по '+capacities[0]+' мест'+(preservation<1?' · хранение ×'+1/preservation:'')};
}
function perimeter(n) {
  return Array.from({length:n},(_,i)=>[[i,n],[i,-1],[-1,i],[n,i]]).flat();
}
const chilled=[...produce,'meat','dairy','egg','drink'];
const island={size:[4,4],points:perimeter(4),layout:'island'};
export const fixtures = {
  deepBin:fixture('deepBin','Глубокая корзина',1550,8,[96],[...produce,'pasta','flour'],{...doubleWidth,layout:'woven'}),
  industrialFridge:fixture('industrialFridge','Промышленный холодильник',4700,12,[40,40,40,40],chilled,{
    size:[2,2],points:perimeter(2),preservation:.25,layout:'quad'}),
  marketIsland:fixture('marketIsland','Торговый остров',7900,14,Array(5).fill(96),
    [...produce,'egg','cereal','flour','sugar','preserve','oil','pasta','bakery','drink'],island),
  coldIsland:fixture('coldIsland','Холодильный остров',10600,16,Array(5).fill(80),chilled,{...island,preservation:.25}),
  bin:fixture('bin','Торговая корзина',145,1,[10],produce),
  counter:fixture('counter','Овощной прилавок',540,1,[12,12,12],['root','fruit'],{
    ...doubleWidth,layout:'bins'}),
  shelf:fixture('shelf','Торговый стеллаж',390,1,[8,8,8],[...produce,'egg','cereal','flour','sugar','preserve','oil','pasta','bakery','drink']),
  cooler:fixture('cooler','Холодильная витрина',950,3,[10,10,10],['greens','berry','fruit','egg','meat','dairy','drink'],{
    size:[2,1],preservation:0.5,layout:'bins',points:[[0,1],[1,1]]}),
  large_bin:fixture('large_bin','Большая торговая корзина',750,1,[48],produce,{...doubleWidth,layout:'woven'}),
  bulkRack:fixture('bulkRack','Оптовый стеллаж',950,5,[30,30,30],[...produce,'egg','flour','sugar','preserve','oil','pasta','bakery','drink'],{art:'shelf'}),
  bulkCooler:fixture('bulkCooler','Вместительный холодильник',2450,7,[30,30,30,30],['meat','dairy','egg','drink'],{art:'fridge',preservation:.25,points:[[0,1]]}),
  fridge:fixture('fridge','Закрытый холодильник',1750,5,[8,8,8,8],[...produce,'egg','meat','dairy','drink'],{
    preservation:0.25,points:[[0,1]]}),
};
const descriptions={
  sprinkler:['Широкая лейка','water','garden','Три соседние грядки или дерева за один полив.'],
  irrigation:['Автополив','water','garden','Автоматически поливает растущие посадки утром и при посадке.'],
  kit:['Набор для уборки','mop','clean','Шире захват и быстрее уборка пола.'],
  robot:['Робот-уборщик','broom','clean','Сам собирает мусор, подметает и моет весь зал, включая закрытие.'],
  stableKit:['Широкая щётка','clean','livestock','Уборка до '+automation.cleanSpan+' соседних стойл за одно действие.'],
  autoClean:['Очистка стойл','clean','livestock','Ежедневно очищает все стойла и собирает навоз без участия игрока.'],
  pipe:['Общие поилки','drink','livestock','Одно касание наполняет все поилки в помещении.'],
  autoDrink:['Автопоилки','drink','livestock','Утром поилки всех животных наполняются водой.'],
  dispenser:['Раздатчик корма','ration','livestock','Одно касание наполняет кормушки в помещении из запасов.'],
  autoFeed:['Автокормушки','ration','livestock','Корм из ваших запасов раздаётся ежедневно. Можно отключить в отдельной постройке.'],
};
const tools={};
for(const [path,ids] of Object.entries(toolPaths)) {
  for(const [i,id] of ids.entries()) {
    const [name,icon,category,info]=descriptions[id];
    tools[id]={name,icon,category,info,path,tier:i+2,max:1,previous:ids[i-1],
      requires:category==='livestock'?'ranch':undefined,fixed:!['kit','sprinkler'].includes(id),...toolPrices[id]};
  }
}
export const bulkTools={
  harvester:{name:'Сборщик урожая',icon:'basket',cost:2900,day:7,info:'Собрать зрелый урожай огорода и сада по участкам или целиком.'},
  seeder:{name:'Сеялка',icon:'seeds',cost:2200,day:6,info:'Засеять подготовленные грядки по назначениям.'},
  cultivator:{name:'Сеялка с культиватором',icon:'hoe',cost:1400,day:9,previous:'seeder',info:'При посеве автоматически готовит почву под доступные семена.'},
  spreader:{name:'Разбрасыватель компоста',icon:'feed',cost:1800,day:7,info:'Удобрить растущие посадки в огороде и саду.'},
  eggCollector:{name:'Яйцесборник',icon:'eggs',cost:2100,day:8,requires:'coop',info:'Собрать готовые яйца из всех курятников.'},
  milker:{name:'Доильная установка',icon:'milk',cost:3500,day:9,requires:'barn',info:'Подоить коров и коз во всех хлевах, вместе или по отдельности.'},
};
export const equipment = {
  ...Object.fromEntries(Object.entries(bulkTools).map(([id,t])=>[id,{
    ...t,category:t.requires?'livestock':'garden',fixed:true,max:1,
  }])),
  ...fixtures,
  bulkStock:{name:'Массовая выкладка II',icon:'shelf',category:'trade',cost:2800,day:7,max:1,fixed:true,
    info:'Заполнение назначенных секций из запасов по всему магазину, по витрине или по группе.'},
  autoStock:{name:'Автовыкладка III',icon:'crate',category:'trade',cost:9600,day:14,turnover:12000,previous:'bulkStock',max:1,fixed:true,
    info:'Утренняя выкладка и регулярное пополнение секций в течение смены. Настройте в «Витринах».'},
  kiosk:{name:'Касса самообслуживания',icon:'register',category:'trade',cost:14800,day:18,turnover:20000,max:retail.terminal.limit,fixed:true,
    info:'Отдельная очередь за пределами зала. Принимает наличные и карты.'},
  rack:{name:'Стеллаж', icon:'crate', category:'storage', cost:640, capacity:48, max:limits.storageUnits, info:'Ещё 48 мест на складе.'},
  pallet:{name:'Палетный стеллаж',icon:'crate',category:'storage',cost:1680,fixed:true,day:5,capacity:240,
    max:limits.storageUnits,info:'Ещё 240 мест на обычном складе.'},
  coldRoom:{name:'Холодильная камера',icon:'fridge',category:'storage',cost:2250,fixed:true,day:6,capacity:144,
    preservation:.25,max:limits.storageUnits,info:'144 места отдельно от обычного склада. За ночь товар стареет на ¼ дня.'},
  ...tools,
  autoTill:{name:'Касса III',icon:'register',category:'trade',cost:3900,day:10,previous:'till',max:1,fixed:true,info:'Подбирает точную сдачу после сканирования. Выдачу подтверждаете вы.'},
  till:{name:'Умная касса II', icon:'register', category:'trade', cost:1850, day:5, max:1, info:'Подсветка подходящего номинала сдачи.'},
};

export const toolLevel=(s,path)=>1+toolPaths[path].filter(id=>s.gear[id]).length;
