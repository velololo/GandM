import { trees } from './trees.js';
import { crops } from './crops.js';
import { equipment } from './equipment.js';
import { market } from './balance.js';

export const categories = {
  seed:'Семена', sapling:'Саженцы', feed:'Удобрения', garden:'Садовые инструменты',
  trade:'Торговое оборудование', storage:'Складское оборудование', clean:'Уборочный инвентарь',
  farm:'Расширения хозяйства', unlock:'Разблокировка культур',
};
export const suppliers = {
  nursery:{name:'Питомник «Зелёный лист»', categories:['seed','sapling','feed','garden']},
  hardware:{name:'Торговый дом «Лавка»', categories:['trade','storage']},
  cleaning:{name:'Мастерская «Чистый пол»', categories:['clean']},
};
export const supplierFor = category => Object.values(suppliers).find(p=>p.categories.includes(category));
export const catalogue = {
  ...Object.fromEntries(Object.values(crops).map(c => [c.id,
    {name:c.name, icon:c.id, category:'seed', cost:c.seed, info:`Рост · ${c.days} дн.   Урожай · ${c.yieldCount} шт.`} ])),
  fertilizer:{name:'Компост', icon:'feed', category:'feed', cost:market.fertilizer, info:'Одна порция на грядку или дерево. Увеличивает урожай.'},
  ...equipment,
  ...Object.fromEntries(Object.values(trees).map(t=>[t.stock,{
    name:t.name,icon:t.stock,category:'sapling',investment:'orchard',cost:t.cost,requires:t.requires,
    short:`Сбор через ${t.days} дн. · ${t.yieldCount} шт. раз в ${t.repeat} дн.`,
    info:`Первый сбор · ${t.days} дн. Далее · ${t.yieldCount} шт. каждые ${t.repeat} дн. На ветках · ${t.hang} дн., хранение · ${t.life} дн.`,
  }])),
};
