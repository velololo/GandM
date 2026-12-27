import { products, baseId, units } from '../data/products.js';
import {check, positive, log} from './utils.js';

// Cash is paid in whole roubles. Batch and P&L values are integer kopecks.
export const directions=()=>({gardenSales:0,animalSales:0,factorySales:0,fruitSales:0,wholesale:0,wholesaleCost:0,
  operations:0,factoryInvestments:0,packed:0,shipped:0,pigCost:0});
export const serviceStats=()=>({selfServed:0,selfRevenue:0,queueLost:0,waitTicks:0,transfers:0,
  retailUnits:0,retailPacks:0,autoUnits:0,stockMiss:0,fixtureResale:0});
export const retailStats=()=>({...serviceStats(),turnedAway:0,advertising:0,promoObjects:0,promoUnits:0,promoRevenue:0,promoCost:0,discount:0});
export function ledger(day) {
  return {...directions(),...retailStats(),day, ranchInvestments:0, resale:0, consumedFeed:0, revenue:0, purchases:0, investments:0, orchardInvestments:0, fruitRevenue:0, cogs:0, waste:0, discarded:0,
    visitors:0, served:0, lost:0, sold:{}, demand:{}, missed:{}, changeError:0};
}
export function spend(s, amount, investment = false) {
  check(positive(amount) && s.cash >= amount, 'Недостаточно денег');
  s.cash -= amount;
  if(investment==='factory') s.stats.factoryInvestments+=amount*100;
  if(investment==='ranch') s.stats.ranchInvestments+=amount*100;
  if(investment==='orchard') s.stats.orchardInvestments+=amount*100;
  s.stats[investment ? 'investments' : 'purchases'] += amount * 100;
}
export function writeOff(s, cost, count = 0) {
  s.stats.waste += cost;
  s.stats.discarded += count;
}
export const goal=1_000_000;
export const won=s=>s.turnover>=goal;
export function addTurnover(s,amount) {
  const reached=won(s);
  s.turnover+=amount;
  if(!reached && won(s)) log(s,'🏆 Первый миллион! Игра пройдена. В меню «Ещё → Престиж» можно начать заново.');
}
export function revenue(s, amount, cost, difference) {
  s.cash += amount;
  s.stats.revenue += amount * 100;
  s.stats.changeError += difference * 100;
  s.stats.cogs += cost;
  s.stats.served++;
  addTurnover(s,amount);
}
export function profit(entry) {
  // Seed/compost purchases enter expenses exactly once, when sold or discarded.
  return entry.revenue - entry.advertising + entry.resale - entry.pigCost - entry.cogs - entry.waste - entry.investments;
}
export const gross=e=>e.revenue-e.cogs;
export const cashFlow=e=>e.revenue+e.resale-e.purchases-e.investments;

// Attribute external sales once by source. Channel subtotals are analytical.
export function recordSale(s,id,count,amount) {
  const product=baseId(id),sold=s.stats.sold;
  sold[product]=(sold[product]??0)+count*units(id);
  const field={garden:'gardenSales',orchard:'fruitSales',ranch:'animalSales',factory:'factorySales'};
  s.stats[field[products[product].source]]+=amount;
}
