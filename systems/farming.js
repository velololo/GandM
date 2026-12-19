import { crops } from '../data/crops.js';
import { check } from './utils.js';
import { put, useSupply } from './inventory.js';
import { writeOff } from './economy.js';
import { free } from './storage.js';

export const emptyBed = (tilled = false) => ({tilled, crop:null, growth:0, water:0, fed:false, cost:0, cycles:0});
export const unlocked = (s, crop) => !crop.unlock || s.levels[crop.unlock] > 0;
export const ripe = b => !!b.crop && b.growth >= crops[b.crop].days;
export const thirsty = b => !!b.crop && !ripe(b) && b.water < crops[b.crop].water;
export const harvestSize = b => Math.round(crops[b.crop].yieldCount * (b.fed ? 1 + crops[b.crop].bonus : 1));
export function stage(b) {
  if (!b.crop) return b.tilled ? 'Подготовлена' : 'Пустая';
  if (ripe(b)) return 'Созрела';
  if (thirsty(b)) return b.growth ? 'Нужен полив' : 'Посеяно · нужен полив';
  return 'Растёт';
}
export function farm(s, {index, tool, seed}) {
  const bed = s.beds[index];
  check(bed);
  switch (tool) {
    case 'hoe':
      check(!bed.tilled, 'Грядка уже подготовлена');
      bed.tilled = true;
      break;
    case 'seeds':
      check(bed.tilled, 'Сначала подготовьте почву мотыгой');
      check(!bed.crop, 'Здесь уже что-то растёт');
      check(crops[seed] && unlocked(s,crops[seed]), 'Культура ещё не открыта');
      bed.cost = useSupply(s,seed);
      bed.crop = seed;
      break;
    case 'water': {
      const row = Math.floor(index / 3) * 3;
      const targets = (s.gear.sprinkler ? s.beds.slice(row,row+3) : [bed]).filter(thirsty);
      check(targets.length, 'Этой грядке полив не нужен');
      for (const b of targets) b.water++;
      break;
    }
    case 'feed':
      check(bed.crop && !bed.fed && !ripe(bed), 'Удобряют растущие растения один раз');
      bed.cost += useSupply(s,'fertilizer');
      bed.fed = true;
      break;
    case 'basket': {
      check(ripe(bed), 'Урожай ещё не созрел');
      const count = harvestSize(bed);
      const c = crops[bed.crop];
      check(free(s,'bag') >= count, `Освободите рюкзак. Нужно ${count} мест`);
      put(s,'bag',bed.crop,s.day,count,bed.cost);
      const again = bed.cycles < c.repeat;
      s.beds[index] = again ? {...emptyBed(true),crop:c.id,cycles:bed.cycles+1} : emptyBed();
      return `+${count} · ${c.name}`;
    }
    case 'spade':
      check(bed.tilled, 'Грядка уже пустая');
      writeOff(s, bed.cost);
      s.beds[index] = emptyBed();
      break;
    default: check(false);
  }
}
export function grow(s) {
  for (const bed of s.beds) {
    if (!bed.crop || ripe(bed)) continue;
    if (!thirsty(bed)) bed.growth++;
    bed.water = 0;
  }
}
