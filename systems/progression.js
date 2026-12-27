import { limits, bagPrices, landPrices } from '../data/scale.js';
import { machines } from '../data/factory.js';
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
import { check, nextID } from './utils.js';

export const hallUpgrade=id=>id==='widen'||id==='room';
export const bedCount=s=>Object.entries(upgrades).reduce((n,[id,u])=>
  u.group==='garden'?n+u.amount*s.levels[id]:n,start.beds);
export function priceOf(s,id) {
  const u=upgrades[id];
  if(id==='bag') return bagPrices[s.levels.bag]??0;
  if(u.group==='garden') return Math.round(u.amount*(landPrices[id]+landPrices.bedStep*(bedCount(s)-start.beds)));
  if(u.group==='orchard' && id!=='orchardLand')
    return Math.round(u.amount*(landPrices[id]+landPrices.treeStep*siteLimit(s)));
  if(hallUpgrade(id)) {
    const rows=start.rows+s.levels.room,columns=start.columns+s.levels.widen;
    const added=id==='room'?columns:rows;
    return Math.round(added*(landPrices[id]+landPrices.hallStep*(rows*columns-start.rows*start.columns)));
  }
  return u.cost+(u.step??0)*s.levels[id];
}
export function condition(s, spec) {
  if(spec.previous && !s.gear[spec.previous]) return 'Сначала получите «'+equipment[spec.previous].name+'»';
  if (spec.requires && !s.levels[spec.requires]) return 'Сначала откройте «' + upgrades[spec.requires].name + '»';
  if(spec.paths && !s.levels[spec.icon]) {
    const missing=spec.paths.map(path=>path.filter(k=>!s.levels[k]));
    if(missing.every(path=>path.length)) return 'Нужно: '+missing.map(path=>path.map(k=>upgrades[k].name).join(' + ')).join(' или ');
  }
  if (s.day < spec.day) return 'С ' + spec.day + '-го дня';
  if (s.turnover < spec.turnover) return 'Оборот от ' + spec.turnover + ' ₽';
  return '';
}
export function upgradeLimit(s,id,reserved=0) {
  const left=upgrades[id].max-s.levels[id];
  const spec=upgrades[id];
  if(spec.group==='garden') return Math.min(left,Math.floor((limits.garden-bedCount(s)-reserved)/spec.amount));
  if(spec.group==='orchard') return Math.min(left,Math.floor((limits.orchard-siteLimit(s)-reserved)/spec.capacity));
  if(machines[id]) return Math.min(left,limits.machines-s.factory.machines.length);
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
  if(!spec.investment) registerGoods(s);
  if(spec.investment==='ranch') {ranchUpgrade(s,id);registerGoods(s);}
  if(spec.investment==='orchard') {
    const n=id==='orchardSlot'?1:spec.amount??0;
    s.orchard.push(...Array.from({length:n},emptySite));
    registerGoods(s);
  }
  if (spec.group==='garden') s.beds.push(...Array.from({length:spec.amount},()=>emptyBed()));
  if (hallUpgrade(id)) expandHall(s,id);
  return spec.name + ' · улучшение куплено';
}
export function install(s,id,quantity,unit=equipment[id].cost) {
  check(!equipment[id].previous || s.gear[equipment[id].previous]);
  check(s.gear[id] + quantity <= equipment[id].max);
  s.gear[id] += quantity;
  if (fixtures[id]) for (let i=0;i<quantity;i++) s.fixtures.push(fixture(s,id,null,unit));
  if(id==='autoStock') {
    s.retail.enabled=true;
    for(const a of Object.values(s.retail.plans)) a.auto=true;
  }
  if(id==='kiosk') for(let i=0;i<quantity;i++)
    s.terminals.push({id:nextID(s),paid:unit,enabled:true,line:[],elapsed:0,served:0,revenue:0});
}
