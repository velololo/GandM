import { ranchUpgrades, feeds, species } from '../../data/ranch.js';

// Strip exactly the fields introduced in schema 6 for legacy snapshot comparisons.
export function projectV5(s) {
  delete s.ranch;
  for(const key of Object.keys(ranchUpgrades)) delete s.levels[key];
  for(const key of Object.keys({...feeds,...species})) delete s.market.supplies[key];
  for(const e of [...s.history,s.stats]) {
    delete e.ranchInvestments;
    delete e.resale;
    delete e.consumedFeed;
  }
  s.version=5;
  return s;
}
