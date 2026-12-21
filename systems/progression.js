import { emptySite, siteLimit } from './orchard.js';
import { registerGoods } from './market.js';
import { upgrades } from '../data/upgrades.js';
import { equipment, fixtures } from '../data/equipment.js';
import { spend } from './economy.js';
import { emptyBed } from './farming.js';
import { fixture } from './shop.js';
import { check } from './utils.js';

export const priceOf = (s,id) => Math.round(upgrades[id].cost * (upgrades[id].factor ?? 1) ** s.levels[id]);
export function condition(s, spec) {
  if (spec.requires && !s.levels[spec.requires]) return 'Сначала откройте «' + upgrades[spec.requires].name + '»';
  if (s.day < spec.day) return 'С ' + spec.day + '-го дня';
  if (s.turnover < spec.turnover) return 'Оборот от ' + spec.turnover + ' ₽';
  return '';
}
export function upgradeLimit(s,id) {
  const left=upgrades[id].max-s.levels[id];
  return id==='orchardSlot'?Math.min(left,siteLimit(s)-s.orchard.length):left;
}
export function upgrade(s,{id}) {
  const spec = upgrades[id];
  check(spec && upgradeLimit(s,id)>0, 'Максимальный уровень');
  check(!condition(s,spec),condition(s,spec));
  if (id === 'room') check(s.phase !== 'open' && !s.customers.length, 'Сначала закройте магазин');
  spend(s,priceOf(s,id),spec.investment??true);
  s.levels[id]++;
  if(spec.investment==='ranch') registerGoods(s);
  if(spec.investment==='orchard') {
    const n=id==='orchardSlot'?1:spec.amount??0;
    s.orchard.push(...Array.from({length:n},emptySite));
    registerGoods(s);
  }
  if (id === 'beds') s.beds.push(...Array.from({length:spec.amount},()=>emptyBed()));
  if (id === 'room') s.rows += spec.amount;
  return spec.name + ' · улучшение куплено';
}
export function install(s,id,quantity) {
  check(s.gear[id] + quantity <= equipment[id].max);
  s.gear[id] += quantity;
  if (fixtures[id]) for (let i=0;i<quantity;i++) s.fixtures.push(fixture(s,id));
}
