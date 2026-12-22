import { check } from './utils.js';
import { useSupply, put } from './inventory.js';
import { free, inventories } from './storage.js';

export const yieldOf=(spec,plot)=>Math.round(spec.yieldCount*(plot.fed?1+spec.bonus:1));

export function water(s,plots,index,span,thirsty) {
  const start=Math.floor(index/span)*span;
  const targets=(s.gear.sprinkler?plots.slice(start,start+span):[plots[index]]).filter(thirsty);
  check(targets.length,'Здесь полив не нужен');
  for(const plot of targets) plot.water++;
}

export function compost(s,plot,growing) {
  check(growing && !plot.fed,'Компост вносят один раз до созревания');
  plot.cost+=useSupply(s,'fertilizer');
  plot.fed=true;
}

export function collect(s,plot,product,count,to='bag') {
  check(inventories.includes(to) && free(s,to)>=count,`Освободите ${to==='bag'?'рюкзак':'место на складе'}. Нужно ${count} мест`);
  put(s,to,product,s.day,count,plot.cost);
}
