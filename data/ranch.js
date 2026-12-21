// Feed IDs are ordinary supply batch keys. Other producers can supply them too.
export const feeds={
  grain:{name:'Зерновой корм',cost:9,info:'Одна дневная порция для курицы.'},
  hay:{name:'Сено',cost:14,info:'Козе нужна одна порция в день, корове две.'},
};
export const buildings={
  coop:{name:'Курятник',cost:390,capacity:4,extra:4,extension:610,info:'4 места с гнёздами. Яйца можно продавать на стеллаже.'},
  barn:{name:'Хлев',cost:1050,day:7,turnover:1800,capacity:2,extra:2,extension:1350,
    info:'2 стойла. Для продажи молока нужна холодильная витрина или закрытый холодильник.'},
  composter:{name:'Компостная яма',cost:280,capacity:3,info:'3 партии одновременно. Из 3 ед. навоза за 2 дня получится 1 компост.'},
};
export const species={
  hen:{id:'hen',name:'Курица',cost:125,requires:'coop',feed:'grain',ration:1,water:1,
    product:'eggs',yield:2,dirt:1,manure:1,sprite:'hen',info:'2 яйца в день · 1 зерновой корм.'},
  cow:{id:'cow',name:'Корова',cost:720,requires:'barn',feed:'hay',ration:2,water:2,
    product:'cowMilk',yield:5,dirt:2,manure:2,sprite:'cow',info:'5 порций молока · 2 сена. Нужен холодильник для продажи.'},
  goat:{id:'goat',name:'Коза',cost:480,requires:'barn',feed:'hay',ration:1,water:1,
    product:'goatMilk',yield:3,dirt:1,manure:1,sprite:'goat',info:'3 порции молока · 1 сено. Нужен холодильник для продажи.'},
};
export const husbandry={plots:4,nest:4,resale:.55,dirtLimit:6,milkSteps:3};
export const recipes={
  compost:{input:'manure',amount:3,days:2,output:'fertilizer',quantity:1},
};
const development={category:'livestock',investment:'ranch',max:1};
export const ranchUpgrades={
  ranch:{...development,name:'Животноводство',icon:'ranch',cost:580,day:4,turnover:500,
    info:'Луг на четыре площадки. Купите постройку и установите её на свободном месте.'},
};
for(const [id,b] of Object.entries(buildings)) {
  ranchUpgrades[id]={...development,...b,icon:id,requires:'ranch'};
  if(b.extra) ranchUpgrades[id+'Plus']={...development,name:b.name+' · расширение',icon:id,
    cost:b.extension,requires:id,info:'Дополнительно мест: '+b.extra+'. Всего: '+(b.capacity+b.extra)+'.'};
}
