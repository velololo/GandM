import {check, positive} from './utils.js';

// Cash is paid in whole roubles. Batch and P&L values are integer kopecks.
export function ledger(day) {
  return {day, revenue:0, purchases:0, investments:0, orchardInvestments:0, fruitRevenue:0, cogs:0, waste:0, discarded:0,
    visitors:0, served:0, lost:0, sold:{}, demand:{}, missed:{}, changeError:0};
}
export function spend(s, amount, investment = false) {
  check(positive(amount) && s.cash >= amount, 'Недостаточно денег');
  s.cash -= amount;
  if(investment==='orchard') s.stats.orchardInvestments+=amount*100;
  s.stats[investment ? 'investments' : 'purchases'] += amount * 100;
}
export function writeOff(s, cost, count = 0) {
  s.stats.waste += cost;
  s.stats.discarded += count;
}
export function revenue(s, amount, cost, difference) {
  s.cash += amount;
  s.stats.revenue += amount * 100;
  s.stats.changeError += difference * 100;
  s.stats.cogs += cost;
  s.stats.served++;
  s.turnover += amount;
}
export function profit(entry) {
  // Seed/compost purchases enter expenses exactly once, when sold or discarded.
  return entry.revenue - entry.cogs - entry.waste - entry.investments;
}
export const gross=e=>e.revenue-e.cogs;
export const cashFlow=e=>e.revenue-e.purchases-e.investments;
