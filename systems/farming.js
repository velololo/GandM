import { automation } from '../data/balance.js';
import { crops } from '../data/crops.js';
import { check } from './utils.js';
import { useSupply } from './inventory.js';
import { writeOff } from './economy.js';
import { water, compost, collect, yieldOf } from './production.js';

export const emptyBed = (tilled = false) => ({tilled, crop:null, growth:0, water:0, fed:false, cost:0, cycles:0});
export const unlocked = (s, crop) => !crop.unlock || s.levels[crop.unlock] > 0;
export const ripe = b => !!b.crop && b.growth >= crops[b.crop].days;
export const thirsty = b => !!b.crop && !ripe(b) && b.water < crops[b.crop].water;
export const harvestSize = b => yieldOf(crops[b.crop],b);
export function irrigateBed(s,bed) {
  if(s.gear.irrigation && thirsty(bed)) bed.water=crops[bed.crop].water;
}
export function stage(b) {
  if (!b.crop) return b.tilled ? 'Подготовлена' : 'Пустая';
  if (ripe(b)) return 'Созрела';
  if (thirsty(b)) return b.growth ? 'Нужен полив' : 'Посеяно · нужен полив';
  return 'Растёт';
}
export function farm(s, {index, tool, seed, to}) {
  const bed = s.beds[index];
  check(bed);
  switch (tool) {
    case 'assign':
      check(seed===null || (Object.hasOwn(crops,seed) && unlocked(s,crops[seed])),'Культура ещё не открыта');
      if(seed) bed.assigned=seed;
      else delete bed.assigned;
      break;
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
      irrigateBed(s,bed);
      break;
    case 'water': return water(s,s.beds,index,automation.wateringSpan,thirsty);
    case 'feed': return compost(s,bed,bed.crop && !ripe(bed));
    case 'basket': {
      check(ripe(bed), 'Урожай ещё не созрел');
      const count = harvestSize(bed);
      const c = crops[bed.crop];
      collect(s,bed,bed.crop,count,to);
      const again = bed.cycles < c.repeat;
      s.beds[index] = again ? {...emptyBed(true),crop:c.id,cycles:bed.cycles+1} : emptyBed();
      if(bed.assigned) s.beds[index].assigned=bed.assigned;
      if(again) irrigateBed(s,s.beds[index]);
      return `+${count} · ${c.name}`;
    }
    case 'spade':
      check(bed.tilled, 'Грядка уже пустая');
      writeOff(s, bed.cost);
      s.beds[index] = emptyBed();
      if(bed.assigned) s.beds[index].assigned=bed.assigned;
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
