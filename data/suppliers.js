import { crops } from './crops.js';
import { equipment } from './equipment.js';
import { market } from './balance.js';

export const categories = {
  seed:'Семена', feed:'Удобрения', garden:'Садовые инструменты',
  trade:'Торговое оборудование', storage:'Складское оборудование', clean:'Уборочный инвентарь',
  farm:'Расширения хозяйства', unlock:'Разблокировка культур',
};
export const suppliers = {
  nursery:{name:'Питомник «Зелёный лист»', categories:['seed','feed','garden']},
  hardware:{name:'Торговый дом «Лавка»', categories:['trade','storage']},
  cleaning:{name:'Мастерская «Чистый пол»', categories:['clean']},
};
export const supplierFor = category => Object.values(suppliers).find(p=>p.categories.includes(category));
export const catalogue = {
  ...Object.fromEntries(Object.values(crops).map(c => [c.id,
    {name:c.name, icon:c.id, category:'seed', cost:c.seed, info:`Рост · ${c.days} дн.   Урожай · ${c.yieldCount} шт.`} ])),
  fertilizer:{name:'Компост', icon:'feed', category:'feed', cost:market.fertilizer, info:'Одна порция на грядку. Увеличивает урожай.'},
  ...equipment,
};
