// Feed IDs are ordinary supply batch keys. Other producers can supply them too.
export const feeds={
  grain:{name:'Зерновой корм',cost:9,info:'Одна дневная порция для курицы.'},
  pigFeed:{name:'Свиной корм',cost:27,info:'Одна порция на день откорма.'},
  hay:{name:'Корм для травоядных',cost:14,info:'Козе нужна одна порция в день, корове две.'},
};
export const compostLevels=[3,6,12,24];
export const buildings={
  coop:{name:'Курятник',cost:390,capacity:4,extra:4,extension:610,info:'4 места с гнёздами. Яйца можно продавать на стеллаже.'},
  barn:{name:'Хлев',cost:1050,day:7,turnover:1800,capacity:2,extra:2,extension:1350,
    info:'2 стойла. Для продажи молока нужна холодильная витрина или закрытый холодильник.'},
  pigsty:{name:'Свинарник',cost:1100,day:8,turnover:2600,max:4,capacity:4,sizes:[4,6,8],prices:[750,1200],info:'4 места. Откорм свиней занимает от 8 дней.'},
  composter:{name:'Компостная яма',cost:280,max:6,capacity:compostLevels[0],sizes:compostLevels,prices:[350,720,1500],info:'3 партии одновременно. Из 3 ед. навоза за 2 дня получится 1 компост.'},
};
export const species={
  pig:{id:'pig',name:'Поросёнок',cost:190,requires:'pigsty',feed:'pigFeed',ration:1,water:1,
    yield:0,dirt:2,manure:2,sprite:'pig',info:'После откорма можно продать или отправить в мясной цех.'},
  hen:{id:'hen',name:'Курица',cost:125,requires:'coop',feed:'grain',ration:1,water:1,
    product:'eggs',yield:2,dirt:1,manure:1,sprite:'hen',info:'2 яйца в день · 1 зерновой корм.'},
  cow:{id:'cow',name:'Корова',cost:720,requires:'barn',feed:'hay',ration:2,water:2,
    product:'cowMilk',yield:5,dirt:2,manure:2,sprite:'cow',info:'5 порций молока · 2 порции корма. Нужен холодильник для продажи.'},
  goat:{id:'goat',name:'Коза',cost:480,requires:'barn',feed:'hay',ration:1,water:1,
    product:'goatMilk',yield:3,dirt:1,manure:1,sprite:'goat',info:'3 порции молока · 1 порция корма. Нужен холодильник для продажи.'},
};
export const husbandry={plots:4,nest:4,resale:.55,dirtLimit:6,milkSteps:3};
export { recipes } from './factory.js';
const development={category:'livestock',investment:'ranch',max:1};
export const ranchUpgrades={
  ranchLand:{...development,name:'Расширение фермы',requires:'ranch',icon:'ranch',max:4,amount:2,cost:530,factor:1.55,info:'Две дополнительные площадки для построек.'},
  ranch:{...development,name:'Животноводство',icon:'ranch',cost:580,day:4,turnover:500,
    info:'Луг на четыре площадки. Купите постройку и установите её на свободном месте.'},
};
for(const [id,b] of Object.entries(buildings)) {
  ranchUpgrades[id]={...development,...b,icon:id,requires:'ranch'};
  if(b.extra) ranchUpgrades[id+'Plus']={...development,name:b.name+' · расширение',icon:id,
    cost:b.extension,requires:id,info:'Дополнительно мест: '+b.extra+'. Всего: '+(b.capacity+b.extra)+'.'};
}
