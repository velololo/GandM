import { visitors as cfg, time } from '../data/balance.js';
import { crops } from '../data/crops.js';
import { unlocked } from './farming.js';
import { soil, cleanliness } from './cleaning.js';
import { available } from './storage.js';
import { settleUnit } from './inventory.js';
import { nextID, rand, roll, between, pick, sum, clamp, log } from './utils.js';

export const queue = s => s.customers.filter(c=>c.stage === 'queue');
export const total = c => sum(c.basket, line => line.price);
export const queueHead = s => queue(s)[0];

function wish(s, items) {
  const weight = id => s.market.goods[id].demand;
  let r = rand(s) * sum(items,weight);
  return items.find(id=>(r -= weight(id)) < 0) ?? items[0];
}
export function arrive(s) {
  const stocked = [...new Set(s.shelves.filter(p=>p.lots.some(available)).map(p=>p.product))];
  const known = Object.keys(s.market.goods).filter(id=>!crops[id] || unlocked(s,crops[id]));
  const favorite = wish(s,stocked.length && rand(s)<cfg.preference ? stocked : known);
  const wants = [favorite];
  if (known.length>1 && rand(s) < cfg.secondChoice) wants.push(wish(s,known.filter(id=>id!==favorite)));
  const patience = roll(s,cfg.patience);
  s.customers.push({
    id:nextID(s), wants, patience, left:patience, budget:roll(s,cfg.budget),
    capacity:roll(s,cfg.capacity), sensitivity:between(s,cfg.sensitivity), satisfaction:1,
    stage:'entry', browse:time.browse, method:rand(s)<cfg.cardChance ? 'card':'cash',
    basket:[], scanned:0, change:[], tender:0,
  });
  soil(s);
}
function choose(s,c) {
  for (const product of c.wants) {
    if (c.capacity === c.basket.length) break;
    const demand = s.stats.demand;
    demand[product] = (demand[product] ?? 0) + 1;
    const price = s.prices[product];
    const ref = s.market.goods[product];
    const chance = cfg.baseChance + (1 - price / ref.price) * cfg.priceImpact * c.sensitivity;
    const count = roll(s,[1,Math.min(c.capacity-c.basket.length, Math.ceil(ref.demand*3))]);
    let taken = 0;
    if (rand(s)<chance) {
      for (const shelf of s.shelves.filter(p=>p.product === product)) {
        for (const lot of shelf.lots) {
          while (available(lot)>0 && taken<count && total(c)+price<=c.budget) {
            lot.reserved++;
            c.basket.push({shelf:shelf.id, lot:lot.id, product, price});
            taken++;
          }
        }
      }
    }
    if (taken<count) c.satisfaction -= cfg.missed;
  }
  if (c.method==='cash') {
    const bill = pick(s,cfg.notes);
    c.tender = Math.ceil(total(c)/bill)*bill;
  }
}
export function depart(s,c,paid) {
  if (!paid) {
    for (const line of c.basket) settleUnit(s,line,false);
    s.stats.lost++;
    c.satisfaction = 0;
    if (c.basket.length) log(s,'Покупатель ушёл. Товары возвращены на полку');
  }
  const score = c.satisfaction - cfg.wait*(1-c.left/c.patience) - cfg.dirt*(1-cleanliness(s)/100);
  s.rating = clamp(s.rating + (score-cfg.neutral)*cfg.reputationStep,1,5);
  s.customers.splice(s.customers.indexOf(c),1);
}
export function visit(s) {
  for (const c of [...s.customers]) {
    switch (c.stage) {
      case 'entry': c.stage='search'; break;
      case 'search':
        if (--c.browse > 0) break;
        choose(s,c);
        if (!c.basket.length) depart(s,c,false);
        else c.stage='walk';
        break;
      case 'walk': c.stage='queue'; break;
      case 'queue': if (--c.left<=0) depart(s,c,false); break;
    }
  }
}
