import { crops } from './crops.js';
const categories={radish:'root',carrot:'root',potato:'root',lettuce:'greens',berry:'berry',tomato:'fruit',pumpkin:'fruit'};
export const products = Object.fromEntries(Object.values(crops).map(c =>
  [c.id, {id:c.id, category:categories[c.id]??'fruit', name:c.name, icon:c.stages.at(-1), life:c.life, price:c.price, demand:c.demand}]
));
