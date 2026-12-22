import { limits } from './scale.js';
export const factoryLand={plots:4,extra:2,extensions:(limits.factory-4)/2};
export const machines={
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
machines.mill.levels=levels(standardLines,grainLoads,[0,1080,2250,3200,4750]);
machines.crusher.levels=levels(standardLines,grainLoads,[0,770,1590,2300,3360]);
machines.mixer.levels=levels(standardLines,[12,18,24,36,48],[0,830,1720,2480,3640]);
machines.butcher.levels=levels([2,3,4,6,8],[1,1,1,1,1],[0,1050,1240,2160,2480]);
machines.packer.levels=levels([3,6,12,18,24],[1,1,1,1,1],[0,780,1420,1580,1740]);
export const machineLevel=m=>machines[m.type].levels[m.level];
export const lineCount=m=>machineLevel(m).slots;
export const nextLevel=m=>machines[m.type].levels[m.level+1];

const development={category:'factory',investment:'factory',max:1};
export const factoryUpgrades={
  factory:{...development,name:'Производство',icon:'factory',day:5,turnover:900,cost:820,
    info:'Участок на четыре станка. Купите оборудование и установите его на площадке.'},
  factoryLand:{...development,name:'Расширение производства',icon:'factory',requires:'factory',cost:560,
    step:18,max:factoryLand.extensions,info:'Ещё две площадки для станков.'},
  ...Object.fromEntries(Object.entries(machines).map(([id,m])=>[id,
    {...development,...m,requires:'factory',icon:id,max:limits.machines}])),
};
export const materials={
  sack:{name:'Мешок',cost:4}, crateBox:{name:'Ящик',cost:7}, carton:{name:'Коробка для яиц',cost:5},
  milkBox:{name:'Тара для молока',cost:6}, tray:{name:'Лоток для мяса',cost:8},
};
export const formats={
  root:'sack',greens:'crateBox',berry:'crateBox',fruit:'crateBox',egg:'carton',dairy:'milkBox',meat:'tray',flour:'sack',
};
export const packSizes={carton:[6,10,30],default:[5,10,20]};
export const packagePrice=(price,n)=>Math.max(1,Math.round(price*n*.85));
export const pigGrowth={days:8,initial:18,gain:10,gainFloor:.5,resale:510,conditionFloor:.8,referenceWeight:98};
export const recipes={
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
