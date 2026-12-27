import { materials } from './factory.js';
import { feeds, species } from './ranch.js';
import { trees } from './trees.js';
import { crops } from './crops.js';
import { equipment } from './equipment.js';
import { market } from './balance.js';

export const categories = {
  factory:'Производство',packaging:'Упаковка',fodder:'Корма', livestock:'Животноводство', seed:'Семена и компост', sapling:'Саженцы', feed:'Удобрения', garden:'Садовые инструменты',
  trade:'Торговое оборудование', storage:'Складское оборудование', clean:'Уборочный инвентарь',
  farm:'Расширения хозяйства', unlock:'Разблокировка культур',
};
export const suppliers = {
  factory:{name:'Снабжение «Мастер»',categories:['factory','packaging']},
  rancher:{name:'Ферма «Луговая»',categories:['fodder','livestock']},
  nursery:{name:'Питомник «Зелёный лист»', categories:['seed','sapling','feed','garden']},
  hardware:{name:'Торговый дом «Лавка»', categories:['trade','storage']},
  cleaning:{name:'Мастерская «Чистый пол»', categories:['clean']},
};
export const supplierFor = category => Object.values(suppliers).find(p=>p.categories.includes(category));
export const catalogue = {
  ...Object.fromEntries(Object.entries(materials).map(([id,f])=>[id,{...f,icon:id,category:'packaging',requires:f.requires??'packer',info:f.info??(id==='jar'?'Одна банка на единицу варенья, джема или майонеза.':'Одна единица на упаковку.')}])),
  ...Object.fromEntries(Object.entries(feeds).map(([id,f])=>[id,{...f,icon:id,category:'fodder',requires:'ranch'}])),
  ...Object.fromEntries(Object.entries(species).map(([id,a])=>[id,{name:a.name,cost:a.cost,requires:a.requires,info:a.info,icon:id,category:'livestock',investment:id==='pig'?false:'ranch'}])),
  ...Object.fromEntries(Object.values(crops).map(c => [c.id,
    {name:c.name, icon:c.id, category:'seed', cost:c.seed, info:`Рост · ${c.days} дн.   Урожай · ${c.yieldCount} шт.`} ])),
  fertilizer:{name:'Компост', icon:'feed', category:'feed', cost:market.fertilizer, info:'+50% к урожайности грядки или дерева с округлением. Один раз за цикл до созревания. После сбора эффект сбрасывается.'},
  ...equipment,
  ...Object.fromEntries(Object.values(trees).map(t=>[t.stock,{
    name:t.name,icon:t.stock,category:'sapling',investment:'orchard',cost:t.cost,requires:t.requires,
    short:`Сбор через ${t.days} дн. · ${t.yieldCount} шт. раз в ${t.repeat} дн.`,
    info:`Первый сбор · ${t.days} дн. Далее · ${t.yieldCount} шт. каждые ${t.repeat} дн. На ветках · ${t.hang} дн., хранение · ${t.life} дн.`,
  }])),
};
