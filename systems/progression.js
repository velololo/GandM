import { factoryUpgrade } from './factory.js';
import { buildings } from '../data/ranch.js';
import { ranchUpgrade } from './ranch.js';
import { emptySite, siteLimit } from './orchard.js';
import { registerGoods } from './market.js';
import { upgrades } from '../data/upgrades.js';
import { equipment, fixtures } from '../data/equipment.js';
import { spend } from './economy.js';
import { emptyBed } from './farming.js';
import { hall, start } from '../data/balance.js';
import { expandHall, fixture } from './shop.js';
import { check } from './utils.js';

export const hallUpgrade=id=>id==='widen'||id==='room';
export function priceOf(s,id) {
  if(upgrades[id].step) return upgrades[id].cost+upgrades[id].step*s.levels[id];
  const size=(start.rows+s.levels.room)*(start.columns+s.levels.widen);
  const factor=hallUpgrade(id)?hall.priceStep**(size-start.rows*start.columns):(upgrades[id].factor??1)**s.levels[id];
  return Math.round(upgrades[id].cost*factor);
}
export function condition(s, spec) {
  if(spec.previous && !s.gear[spec.previous]) return 'Сначала получите «'+equipment[spec.previous].name+'»';
  if (spec.requires && !s.levels[spec.requires]) return 'Сначала откройте «' + upgrades[spec.requires].name + '»';
  if (s.day < spec.day) return 'С ' + spec.day + '-го дня';
  if (s.turnover < spec.turnover) return 'Оборот от ' + spec.turnover + ' ₽';
  return '';
}
export function upgradeLimit(s,id) {
  const left=upgrades[id].max-s.levels[id];
  if(buildings[id]) return Math.min(left,s.ranch.plots.length-s.ranch.buildings.length);
  if(hallUpgrade(id)) {
    const [length,side]=id==='room'?[s.rows,s.columns]:[s.columns,s.rows];
    return Math.min(left,Math.floor(hall.maxArea/side)-length);
  }
  return id==='orchardSlot'?Math.min(left,siteLimit(s)-s.orchard.length):left;
}
export function upgrade(s,{id}) {
  const spec = upgrades[id];
  check(spec && upgradeLimit(s,id)>0, 'Максимальный уровень');
  check(!condition(s,spec),condition(s,spec));
  if (hallUpgrade(id)) check(s.phase !== 'open' && !s.customers.length, 'Сначала закройте магазин');
  spend(s,priceOf(s,id),spec.investment??true);
  s.levels[id]++;
  if(spec.investment==='factory') {factoryUpgrade(s,id);registerGoods(s);}
  if(id==='wheat') registerGoods(s);
  if(spec.investment==='ranch') {ranchUpgrade(s,id);registerGoods(s);}
  if(spec.investment==='orchard') {
    const n=id==='orchardSlot'?1:spec.amount??0;
    s.orchard.push(...Array.from({length:n},emptySite));
    registerGoods(s);
  }
  if (id === 'beds') s.beds.push(...Array.from({length:spec.amount},()=>emptyBed()));
  if (hallUpgrade(id)) expandHall(s,id);
  return spec.name + ' · улучшение куплено';
}
export function install(s,id,quantity) {
  check(!equipment[id].previous || s.gear[equipment[id].previous]);
  check(s.gear[id] + quantity <= equipment[id].max);
  s.gear[id] += quantity;
  if (fixtures[id]) for (let i=0;i<quantity;i++) s.fixtures.push(fixture(s,id));
}
