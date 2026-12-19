import { crops } from './crops.js';
export const products = Object.fromEntries(Object.values(crops).map(c =>
  [c.id, {id:c.id, name:c.name, icon:c.stages.at(-1), life:c.life, price:c.price, demand:c.demand}]
));
