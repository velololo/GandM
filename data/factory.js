import { limits } from './scale.js';
export const factoryLand={plots:4,extra:2,extensions:(limits.factory-4)/2};
export const machines={
  sugarPlant:{name:'Сахарный завод',cost:1350,day:6,turnover:1500,info:'Сахар из свёклы. Жом идёт на корм травоядным.'},
  cannery:{name:'Консервный цех',cost:1950,day:8,turnover:2400,info:'Варенье, джемы, тушёнка, кетчуп и майонез. Нужна соответствующая тара.'},
  dairyWorks:{name:'Молочный цех',cost:2400,day:9,turnover:3500,info:'Сыр из коровьего или козьего молока, йогурт и сливочное масло. Сыр передаётся в камеру созревания.'},
  cheeseRoom:{name:'Камера созревания',cost:1600,day:9,turnover:3500,info:'Автоматически принимает сыр из молочного цеха. 6 мест под партии с расширением до 48.'},
  oilPress:{name:'Маслобойня',cost:1900,day:8,turnover:2500,info:'Подсолнечное масло и семечки. Жмых поступает в зерновой корм кур.'},
  ciderWorks:{name:'Соковыжималка',cost:2300,day:10,turnover:3500,info:'Соки из яблок, слив и апельсинов. Добавьте сахар для газировки. Фруктовый жмых идёт на корм свиньям.'},
  bakery:{name:'Пекарня',cost:2400,day:8,turnover:2400,info:'Хлеб, безе, бисквиты, кексы и шарлотка. Для хлеба нужна мельница, для безе — курятник и производство сахара.'},
  pastaWorks:{name:'Макаронный цех',cost:1650,day:7,turnover:1800,info:'Макароны и яичная лапша. Расширяемые линии для массовой переработки муки.'},
  mealsWorks:{name:'Цех полуфабрикатов',cost:2500,day:11,turnover:4200,info:'Котлеты и пельмени из свинины, яиц и муки.'},
  crusher:{name:'Зернодробилка',cost:680,info:'Зерновой корм и отруби из пшеницы.'},
  mill:{name:'Мельница',cost:980,info:'Мука на продажу и отруби для травоядных.'},
  mixer:{name:'Кормосмеситель',cost:750,info:'Излишки овощей, ягод и фруктов в корм свиньям.'},
  butcher:{name:'Мясной цех',cost:1950,day:10,turnover:4000,info:'Переработка зрелых свиней. Для выкладки нужно охлаждение.'},
  packer:{name:'Фасовочная станция',cost:880,info:'Упаковка продукции без обновления срока годности.'},
};
// Each multiplier scales raw inputs, output and the operating charge together.
const standardLines=[2,4,8,12,16];
const grainLoads=[1,2,3,4,6];
function levels(lines,loads,prices) {
  return lines.map((slots,i)=>({slots,load:loads[i],price:prices[i]??0}));
}
machines.sugarPlant.levels=levels(standardLines,grainLoads,[0,1450,2850,4000,5650]);
machines.cannery.levels=levels(standardLines,grainLoads,[0,2100,3900,5400,7200]);
machines.mill.levels=levels(standardLines,grainLoads,[0,1080,2250,3200,4750]);
machines.crusher.levels=levels(standardLines,grainLoads,[0,770,1590,2300,3360]);
machines.mixer.levels=levels(standardLines,[12,18,24,36,48],[0,830,1720,2480,3640]);
machines.butcher.levels=levels([2,3,4,6,8],[1,1,1,1,1],[0,1050,1240,2160,2480]);
for(const id of ['dairyWorks','oilPress','ciderWorks','pastaWorks','mealsWorks'])
  machines[id].levels=levels(standardLines,grainLoads,[0,1600,2900,4300,6100]);
machines.bakery.levels=levels([4,6,8,12,16],[1,1,2,2,3],[0,1600,2900,4300,6100]);
machines.cheeseRoom.levels=levels([6,12,24,48],[1,1,1,1],[0,1850,3500,6800]);
machines.packer.levels=levels([3,6,12,18,24],[1,1,1,1,1],[0,780,1420,1580,1740]);
export const machineLevel=m=>machines[m.type].levels[m.level];
export const lineCount=m=>machineLevel(m).slots;
export const nextLevel=m=>machines[m.type].levels[m.level+1];

const development={category:'factory',investment:'factory',max:1};
// Each path is sufficient on its own. All nodes within a path are required.
export const paths={
  mill:[['wheat']],crusher:[['wheat']],sugarPlant:[['sugarBeet']],oilPress:[['sunflower']],
  pastaWorks:[['mill']],bakery:[['mill','wheat'],['sugarPlant','sugarBeet','coop']],
  cannery:[['sugarPlant'],['butcher'],['oilPress','coop']],
  dairyWorks:[['barn']],cheeseRoom:[['dairyWorks']],ciderWorks:[['orchard']],
  butcher:[['pigsty']],mealsWorks:[['butcher','mill','coop']]
};
export const factoryUpgrades={
  factory:{...development,paths:[['orchard']],name:'Производство',icon:'factory',day:5,turnover:900,cost:820,
    info:'Участок на четыре станка. Купите оборудование и установите его на площадке.'},
  factoryLand:{...development,name:'Расширение производства',icon:'factory',requires:'factory',cost:560,
    step:18,max:factoryLand.extensions,info:'Ещё две площадки для станков.'},
  ...Object.fromEntries(Object.entries(machines).map(([id,m])=>[id,
    {...development,...m,paths:paths[id],requires:'factory',icon:id,max:limits.machines}])),
};
export const materials={
  starter:{name:'Молочная закваска',cost:12,requires:'dairyWorks',info:'Одна порция на рецепт сыра или йогурта.'},
  rennet:{name:'Сычужный фермент',cost:12,requires:'dairyWorks',info:'Одна порция на сырную партию.'},
  blueMold:{name:'Культура голубой плесени',cost:24,requires:'dairyWorks',info:'Для горгонзолы.'},
  whiteMold:{name:'Культура белой плесени',cost:18,requires:'dairyWorks',info:'Для валансе.'},
  bottle:{name:'Бутылка с крышкой',cost:6,info:'Для растительного масла, напитков и кетчупа.',requires:'factory'},
  tin:{name:'Жестяная банка',cost:8,requires:'cannery',info:'Для тушёнки.'},
  jar:{name:'Банка с крышкой',cost:8,requires:'cannery'}, jarBox:{name:'Коробка для банок',cost:12},
  sack:{name:'Мешок',cost:4}, crateBox:{name:'Ящик',cost:7}, carton:{name:'Коробка для яиц',cost:5},
  milkBox:{name:'Тара для молока',cost:6}, tray:{name:'Лоток для мяса',cost:8},
};
export const formats={
  bakery:'crateBox',oil:'jarBox',drink:'jarBox',pasta:'sack',sugar:'sack',preserve:'jarBox',root:'sack',greens:'crateBox',berry:'crateBox',fruit:'crateBox',egg:'carton',dairy:'milkBox',meat:'tray',flour:'sack',
};
export const packSizes={carton:[6,10,30],default:[5,10,20]};
export const packagePrice=(price,n)=>Math.max(1,Math.round(price*n*.85));
export const pigGrowth={days:8,initial:18,gain:10,gainFloor:.5,resale:510,conditionFloor:.8,referenceWeight:98};
export const recipes={
  refine:{id:'refine',machine:'sugarPlant',name:'Сахар и жом',days:1,expense:14,requires:'sugarPlant',
    inputs:{sugarBeet:10},outputs:{sugar:4},byproducts:{hay:2},weights:{sugar:9,hay:1}},
  compost:{id:'compost',machine:'composter',name:'Компост',days:2,expense:0,requires:'composter',
    inputs:{manure:3},outputs:{fertilizer:1},byproducts:{},weights:{fertilizer:1}},
  crush:{id:'crush',machine:'crusher',name:'Дробление',days:1,expense:7,requires:'crusher',
    inputs:{wheat:10},outputs:{grain:8},byproducts:{hay:2},weights:{grain:8,hay:2}},
  grind:{id:'grind',machine:'mill',name:'Помол',days:1,expense:12,requires:'mill',
    inputs:{wheat:10},outputs:{flour:7},byproducts:{hay:3},weights:{flour:8,hay:2}},
  mix:{id:'mix',machine:'mixer',name:'Смешивание',days:1,expense:2,requires:'mixer',
    inputs:{plants:3},outputs:{pigFeed:1},byproducts:{},weights:{pigFeed:1}},
  meat:{id:'meat',machine:'butcher',name:'Переработка',days:1,expense:60,requires:'butcher',
    inputs:{pig:1},outputs:{pork:12},byproducts:{fat:5,offal:3},weights:{pork:70,fat:20,offal:10}},
  pack:{id:'pack',machine:'packer',name:'Фасовка',days:0,expense:2,requires:'packer',
    inputs:{contents:1,material:1},outputs:{package:1},byproducts:{},weights:{package:1}},
};

// Primary glass is consumed during cooking. Outer cartons belong to pack().
export const preserves=[
  ['strawberryJam','Клубничное варенье','berry',234],
  ['raspberryJam','Малиновое варенье','raspberry',133],
  ['currantJam','Смородиновое варенье','currant',131],
  ['blueberryJam','Черничное варенье','blueberry',168],
  ['appleJam','Яблочный джем','apple',96],
  ['pearJam','Грушевый джем','pear',117],
  ['plumJam','Сливовый джем','plum',120],
  ['cherryJam','Вишнёвый джем','cherry',123],
  ['peachJam','Персиковый джем','peach',181],
  ['apricotJam','Абрикосовый джем','apricot',149],
  ['pumpkinJam','Тыквенный джем','pumpkin',452],
];
for(const [id,name,fruit] of preserves) {
  recipes[id]={id,name,machine:'cannery',requires:'cannery',days:1,expense:15,
    inputs:{[fruit]:fruit==='pumpkin'?4:6,sugar:2},materials:{jar:3},
    outputs:{[id]:3},byproducts:{},weights:{[id]:1}};
}

// Food Industry — prices in roubles, days include the initial processing day.
// Technical ingredients remain in the stock ledger but have no retail offers.
const sweet=['coop','sugarBeet','sugarPlant'];
export const foodGoods=[
  ['gouda','Гауда','dairy',115,18,.95,'dairyWorks',['barn','cheeseRoom']],
  ['parmesan','Пармезан','dairy',215,26,.76,'dairyWorks',['barn','cheeseRoom']],
  ['gorgonzola','Горгонзола','dairy',410,18,.62,'dairyWorks',['barn','cheeseRoom']],
  ['chevre','Шевр','dairy',130,12,.87,'dairyWorks',['barn','cheeseRoom']],
  ['valencay','Валансе','dairy',245,18,.72,'dairyWorks',['barn','cheeseRoom']],
  ['yogurt','Йогурт','dairy',34,7,1.08,'dairyWorks',['barn']],
  ['butter','Сливочное масло','dairy',89,17,1.08,'dairyWorks',['barn']],
  ['sunflowerOil','Подсолнечное масло','oil',62,60,1.12,'oilPress',['sunflower']],
  ['roastedSeeds','Семечки','pasta',24,35,.95,'oilPress',['sunflower']],
  ['stew','Тушёнка','preserve',108,60,1.1,'cannery',['butcher']],
  ['ketchup','Кетчуп','preserve',147,45,1.18,'cannery',['tomato','sugarBeet','sugarPlant']],
  ['mayonnaise','Майонез','preserve',120,20,1.2,'cannery',['coop','sunflower','oilPress']],
  // Keep the original machine and apple IDs for existing lines, stock and orders.
  ['cider','Яблочный сок','drink',70,40,.85,'ciderWorks',['orchard']],
  ['plumJuice','Сливовый сок','drink',94,40,1.05,'ciderWorks',['tree-plum']],
  ['orangeJuice','Апельсиновый сок','drink',148,40,1.15,'ciderWorks',['tree-orange']],
  ['appleSoda','Яблочная газировка','drink',82,60,1.2,'ciderWorks',['orchard','sugarBeet','sugarPlant']],
  ['plumSoda','Сливовая газировка','drink',102,60,1.1,'ciderWorks',['tree-plum','sugarBeet','sugarPlant']],
  ['orangeSoda','Апельсиновая газировка','drink',159,60,1.25,'ciderWorks',['tree-orange','sugarBeet','sugarPlant']],
  ['cutlets','Котлеты','meat',72,5,1.08,'mealsWorks',['butcher','mill','coop']],
  ['dumplings','Пельмени','meat',58,7,1.22,'mealsWorks',['butcher','mill','coop']],
  ['pasta','Макароны','pasta',25,60,1.65,'pastaWorks',['mill']],
  ['eggNoodles','Яичная лапша','pasta',33,45,1.35,'pastaWorks',['mill','coop']],
  ['meringue','Безе','bakery',110,21,1.55,'bakery',sweet],
  ['loaf','Пшеничный хлеб','bakery',36,4,1.85,'bakery',['mill','wheat']],
  ['spongeCake','Бисквит','bakery',95,6,1.45,'bakery',[...sweet,'mill','wheat']],
  ['milkMuffin','Молочный кекс','bakery',70,6,1.5,'bakery',[...sweet,'mill','wheat','barn']],
  ['applePie','Шарлотка','bakery',125,5,1.35,'bakery',[...sweet,'mill','wheat','orchard']],
];
const food=(id,machine,days,expense,inputs,outputs,materials={},byproducts={},weights={},extra={})=>{
  const [,name]=foodGoods.find(x=>x[0]===id);
  recipes[id]={id,name,machine,requires:machine,days,expense,inputs,outputs,materials,byproducts,
    weights:Object.keys(weights).length?weights:Object.fromEntries(Object.keys({...outputs,...byproducts}).map(k=>[k,k===id?10:1])),...extra};
};
for(const [id,milk,n,days,mold] of [
  ['gouda','cowMilk',10,2],['parmesan','cowMilk',12,5],['gorgonzola','cowMilk',14,7,'blueMold'],
  ['chevre','goatMilk',8,2],['valencay','goatMilk',10,5,'whiteMold']
]) food(id,'dairyWorks',days,days*4,{[milk]:n},{[id]:id==='gorgonzola'?2:3},
  {starter:1,rennet:1,...(mold?{[mold]:1}:{})},{hay:2},{[id]:9,hay:1},{aging:true});
food('yogurt','dairyWorks',1,5,{goatMilk:4},{yogurt:6},{starter:1});
food('butter','dairyWorks',1,7,{cowMilk:8},{butter:3},{},{hay:2});
food('sunflowerOil','oilPress',1,12,{sunflower:12},{sunflowerOil:5},{bottle:5},{grain:4});
food('roastedSeeds','oilPress',1,8,{sunflower:10},{roastedSeeds:8});
food('stew','cannery',1,12,{pork:6},{stew:6},{tin:6});
food('ketchup','cannery',1,15,{tomato:6,sugar:1},{ketchup:3},{bottle:3});
food('mayonnaise','cannery',1,12,{eggs:2,sunflowerOil:3},{mayonnaise:3},{jar:3});
food('cider','ciderWorks',3,10,{apple:10},{cider:6},{bottle:6},{pigFeed:2});
for(const fruit of ['apple','plum','orange']) {
  const juice=fruit+'Juice',soda=fruit+'Soda';
  if(fruit!=='apple') food(juice,'ciderWorks',2,10,{[fruit]:12},{[juice]:6},{bottle:6},{pigFeed:2});
  food(soda,'ciderWorks',3,18,{[fruit]:12,sugar:3},{[soda]:6},{bottle:6},{pigFeed:2});
}
food('cutlets','mealsWorks',1,12,{pork:6,eggs:2,flour:2},{cutlets:10});
food('dumplings','mealsWorks',1,14,{pork:4,flour:6,eggs:2},{dumplings:12});
food('pasta','pastaWorks',1,10,{flour:10},{pasta:10});
food('eggNoodles','pastaWorks',1,10,{flour:8,eggs:2},{eggNoodles:8});
food('meringue','bakery',1,14,{eggs:14,sugar:3},{meringue:5});
food('loaf','bakery',1,10,{flour:10},{loaf:8});
food('spongeCake','bakery',1,12,{eggs:10,flour:5,sugar:2},{spongeCake:5});
food('milkMuffin','bakery',1,12,{eggs:6,flour:6,cowMilk:4,sugar:2},{milkMuffin:8});
food('applePie','bakery',1,16,{eggs:8,flour:5,apple:6,sugar:2},{applePie:5});
