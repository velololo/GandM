import { limits, bagPrices, landPrices } from './scale.js';
import { factoryUpgrades } from './factory.js';
import { ranchUpgrades } from './ranch.js';
import { start, orchard } from './balance.js';
import { trees } from './trees.js';

const {land,expansion,place}=orchard;
const maxPlaces=land.capacity-land.amount+expansion.max*(expansion.capacity-expansion.amount);
export const upgrades = {
  ...factoryUpgrades,
  ...ranchUpgrades,
  sugarBeet:{requires:'factory',name:'Сахарная свёкла',icon:'sugarBeet',cost:360,day:5,max:1,info:'Для сахара и жома. За 3 дня даёт 16 шт., с компостом 24.'},
  sunflower:{requires:'factory',name:'Подсолнечник',icon:'sunflower',cost:420,day:6,max:1,info:'Техническая культура. Семена идут на переработку в масло и семечки; в розницу не продаются.'},
  wheat:{requires:'factory',name:'Пшеница',icon:'wheat',cost:280,day:5,max:1,info:'Сырьё для муки и корма. Урожай 20 шт., с компостом 30. Розница не окупит семена.'},
  ...Object.fromEntries([['beds',3],['bedField',12],['bedEstate',24]].map(([id,amount])=>[id,{
    name:'Новые грядки · +'+amount,icon:'garden',cost:landPrices[id]*amount,amount,
    max:Math.floor((limits.garden-start.beds)/amount),group:'garden',info:'Дополнительные грядки для любых культур.'}])),
  ...Object.fromEntries([['treeField',12],['treeEstate',24]].map(([id,amount])=>[id,{
    name:'Места в саду · +'+amount,icon:'orchard',cost:landPrices[id]*amount,amount,capacity:amount,
    max:Math.floor(limits.orchard/amount),requires:'orchard',investment:'orchard',group:'orchard',day:5,
    info:'Земля с готовыми посадочными местами. Саженцы покупаются отдельно.'}])),
  bag: {name:'Вместительный рюкзак', icon:'bag', cost:320, max:bagPrices.length, info:'Расширение транспортного инвентаря до следующей ступени.'},
  widen:{name:'Магазин в ширину',icon:'shop',cost:1400,max:limits.hallSide-start.columns,amount:1,day:4,info:'Добавляет столбец справа. Цена зависит от площади зала.'},
  room: {name:'Магазин в длину', icon:'shop', cost:1600, max:limits.hallSide-start.rows, amount:1, day:4, info:'Дополнительный ряд для оборудования.'},
  potato: {name:'Картофель', icon:'potato', cost:350, day:2, max:1, info:'Открывает семенной картофель у поставщика.'},
  tomato: {name:'Томаты', icon:'tomato', cost:1200, day:5, turnover:1400, max:1, info:'Плодоносят трижды с одной посадки.'},
  berry: {name:'Клубника', icon:'berry', cost:2600, day:9, turnover:4200, requires:'tomato', max:1, info:'Дорогие ягоды с повторным плодоношением.'},
  pumpkin: {name:'Тыква', icon:'pumpkin', cost:6200, day:16, turnover:12500, requires:'potato', max:1, info:'Сочные плоды с долгим сроком хранения.'},
  orchard:{...land,paths:[['potato']],name:'Фруктовый сад',icon:'orchard',max:1,investment:'orchard',
    info:`Участок на ${land.amount} дерева, доступна яблоня. Саженцы покупаются отдельно.`},
  orchardLand:{...expansion,group:'orchard',name:'Расширение сада',icon:'orchard',requires:'orchard',investment:'orchard',
    info:`Ещё ${expansion.amount} места для посадки. Предел участка вырастет на ${expansion.capacity} мест.`},
  orchardSlot:{...place,name:'Место под дерево',icon:'pit',max:maxPlaces,requires:'orchard',investment:'orchard',
    info:'Одно дополнительное место в границах участка.'},
  ...Object.fromEntries(Object.values(trees).filter(t=>t.unlock).map(t=>[t.requires,{
    ...t.unlock,name:t.name,icon:t.id,requires:'orchard',investment:'orchard',max:1,category:'unlock',
    info:`Открывает саженцы. Сбор через ${t.days} дн., затем каждые ${t.repeat} дн. по ${t.yieldCount} шт.`,
  }])),
};
