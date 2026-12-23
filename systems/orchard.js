import { upgrades } from '../data/upgrades.js';
import { orchard } from '../data/balance.js';
import { trees } from '../data/trees.js';
import { check, log } from './utils.js';
import { useSupply } from './inventory.js';
import { writeOff } from './economy.js';
import { water, compost, collect, yieldOf } from './production.js';

export const emptySite=()=>({tilled:false,tree:null,age:0,cycles:0,progress:0,water:0,fed:false,cost:0,ripeDays:0});
const gardenSpace=(s,key)=>Object.entries(upgrades).reduce((n,[id,u])=>
  n+(u.investment==='orchard' && u[key]?s.levels[id]*u[key]:0),0);
export const siteLimit=s=>gardenSpace(s,'capacity');
export const siteCount=s=>gardenSpace(s,'amount')+s.levels.orchardSlot;
export const cycleDays=p=>p.cycles?trees[p.tree].repeat:trees[p.tree].days;
export const fruitReady=p=>!!p.tree && p.progress===cycleDays(p);
export const needsWater=p=>!!p.tree && !fruitReady(p) && p.water<trees[p.tree].water;
export const fruitCount=p=>yieldOf(trees[p.tree],p);

export function irrigateSite(s,p) {
  if(s.gear.irrigation && needsWater(p)) p.water=trees[p.tree].water;
}

export function treeStage(p) {
  if(!p.tree) return p.tilled?'pit':'empty';
  const left=cycleDays(p)-p.progress;
  if(!left) return 'ripe';
  if(!p.cycles && left>2) {
    if(!p.progress) return 'young';
    return left===3?'adult':'growing';
  }
  return (p.cycles ? p.progress===0 : left===2) ? 'bloom' : 'forming';
}

function nextCycle(p) {
  p.cycles++;
  Object.assign(p,{progress:0,water:0,fed:false,cost:0,ripeDays:0});
}

export function tend(s,{index,tool,species,confirm=false,to}) {
  const p=s.orchard[index];
  check(s.levels.orchard && Number.isInteger(index) && p,'Место для посадки недоступно');
  switch(tool) {
    case 'dig':
      check(!p.tilled,'Яма уже выкопана');
      p.tilled=true;
      break;
    case 'saplings': {
      check(p.tilled && !p.tree,'Сначала выкопайте свободную яму');
      check(Object.hasOwn(trees,species) && s.levels[trees[species].requires],'Откройте вид дерева');
      // The sapling was expensed as an investment at purchase time.
      useSupply(s,trees[species].stock);
      p.tree=species;
      irrigateSite(s,p);
      break;
    }
    case 'water': return water(s,s.orchard,index,orchard.wateringSpan,needsWater);
    case 'feed': return compost(s,p,p.tree && !fruitReady(p));
    case 'basket': {
      check(fruitReady(p),'Плоды ещё не созрели');
      const count=fruitCount(p);
      collect(s,p,p.tree,count,to);
      nextCycle(p);
      irrigateSite(s,p);
      return '+'+count+' · '+trees[p.tree].fruit;
    }
    case 'uproot':
      check(p.tilled,'Место уже свободно');
      check(!p.tree || confirm===true,'Подтвердите удаление дерева');
      writeOff(s,p.cost,fruitReady(p)?fruitCount(p):0);
      s.orchard[index]=emptySite();
      break;
    default: check(false);
  }
}

export function growTrees(s) {
  let dropped=0;
  for(const p of s.orchard) {
    if(!p.tree) continue;
    p.age++;
    if(fruitReady(p)) {
      if(++p.ripeDays>=trees[p.tree].hang) {
        const count=fruitCount(p);
        dropped+=count;
        writeOff(s,p.cost,count);
        nextCycle(p);
      }
    } else {
      if(!needsWater(p)) p.progress++;
      p.water=0;
    }
  }
  if(dropped) log(s,`Осыпались плоды · ${dropped} шт. Начался новый цикл.`);
}
