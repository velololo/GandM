import { visitors } from '../data/balance.js';
import { check, sum, rand, pick } from './utils.js';
import { entrance } from './shop.js';
import { start } from '../data/balance.js';

export const stains = {
  trash: {name:'Мусор', tool:'hand'},
  dust: {name:'Пыль', tool:'broom'},
  prints: {name:'Следы обуви', tool:'mop'},
  spot: {name:'Пятно', tool:'mop'},
};
export const cleanliness = s => Math.max(0, Math.round(100 - 100 * sum(s.dirt,d=>d.left / visitors.scrubSteps) / visitors.dirtLimit));
export function soil(s) {
  if (s.dirt.length >= visitors.dirtLimit || (s.dirt.length && rand(s) > visitors.dirtChance)) return;
  const occupied = [entrance(s), s.register, ...s.shelves.map(p=>p.cell), ...s.dirt.map(d=>d.cell)];
  const cells = Array.from({length:s.rows*start.columns}, (_,i)=>i).filter(i=>!occupied.includes(i));
  if (cells.length) s.dirt.push({cell:pick(s,cells), type:pick(s,Object.keys(stains)), left:visitors.scrubSteps});
}
export function scrub(s, {cell,tool}) {
  const d = s.dirt.find(d=>d.cell===cell);
  check(d && stains[d.type].tool===tool, 'Выберите подходящий инструмент');
  d.left -= tool === 'hand' ? visitors.scrubSteps : s.gear.kit ? Math.ceil(visitors.scrubSteps/2) : 1;
  if (d.left<=0) s.dirt.splice(s.dirt.indexOf(d),1);
}
