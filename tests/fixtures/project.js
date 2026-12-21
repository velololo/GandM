import { directions } from '../../systems/economy.js';
import { factoryUpgrades, materials } from '../../data/factory.js';
import { ranchUpgrades, feeds, species } from '../../data/ranch.js';

// Strip exactly the fields introduced in schemas 6 and 7 for legacy snapshot comparisons.
export function projectV5(s) {
  delete s.factory;
  delete s.contracts;
  for(const id of [...Object.keys(factoryUpgrades),'wheat']) delete s.levels[id];
  for(const id of ['bulkRack','bulkCooler']) delete s.gear[id];
  for(const key of ['bulkRack','bulkCooler','wheat',...Object.keys(materials)]) delete s.market.supplies[key];
  delete s.columns;
  delete s.levels.widen;
  delete s.ranch;
  for(const key of Object.keys(ranchUpgrades)) delete s.levels[key];
  for(const key of Object.keys({...feeds,...species})) delete s.market.supplies[key];
  for(const e of [...s.history,s.stats]) {
    for(const key of Object.keys(directions())) delete e[key];
    delete e.ranchInvestments;
    delete e.resale;
    delete e.consumedFeed;
  }
  s.version=5;
  return s;
}
