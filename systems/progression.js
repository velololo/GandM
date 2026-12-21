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
export function upgrade(s,{id}) {
  const spec = upgrades[id];
  check(spec && s.levels[id] < spec.max, 'Максимальный уровень');
  check(!condition(s,spec),condition(s,spec));
  if (id === 'room') check(s.phase !== 'open' && !s.customers.length, 'Сначала закройте магазин');
  spend(s,priceOf(s,id),true);
  s.levels[id]++;
  if (id === 'beds') s.beds.push(...Array.from({length:spec.amount},()=>emptyBed()));
  if (id === 'room') s.rows += spec.amount;
  return spec.name + ' · улучшение куплено';
}
export function install(s,id,quantity) {
  check(s.gear[id] + quantity <= equipment[id].max);
  s.gear[id] += quantity;
  if (fixtures[id]) for (let i=0;i<quantity;i++) s.fixtures.push(fixture(s,id));
}
