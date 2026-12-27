import { equipment, bulkTools } from '../../data/equipment.js';
import { directions, retailStats } from '../../systems/economy.js';
import { factoryUpgrades, materials } from '../../data/factory.js';
import { ranchUpgrades, feeds, species } from '../../data/ranch.js';

// Strip exactly the fields introduced in schemas 6 through 12 for legacy snapshot comparisons.
export function projectV5(s,old) {
  delete s.management;
  delete s.retail;
  delete s.terminals;
  for(const id of ["bulkStock","autoStock","kiosk","deepBin","industrialFridge","marketIsland","coldIsland"]) {
    delete s.gear[id];
    delete s.market.supplies[id];
  }
  for(const id of Object.keys(bulkTools)) {
    delete s.gear[id];
    delete s.market.supplies[id];
  }
  delete s.calendar;
  delete s.shiftSeconds;
  delete s.gear.autoTill;
  delete s.levels.sugarBeet;
  delete s.levels.sunflower;
  delete s.market.supplies.sunflower;
  for(const id of ['raspberry','currant','blueberry','apricot','orange']) {
    delete s.levels['tree-'+id];
    delete s.market.supplies['sapling-'+id];
  }
  for(const id of ['sugarBeet','autoTill']) delete s.market.supplies[id];
  delete s.zones;
  delete s.cold;
  for(const id of ['bedField','bedEstate','treeField','treeEstate']) delete s.levels[id];
  for(const id of ['pallet','coldRoom']) {
    delete s.gear[id];
    delete s.market.supplies[id];
  }
  delete s.robot;
  s.register=old.register;
  for(const c of s.customers) if(c.stage==='queue') c.cell=old.customers.find(x=>x.id===c.id).cell;
  for(const [id,item] of Object.entries(equipment)) if(item.path && item.fixed) {
    delete s.gear[id];
    delete s.market.supplies[id];
  }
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
    for(const key of Object.keys({...directions(),...retailStats()})) delete e[key];
    delete e.ranchInvestments;
    delete e.resale;
    delete e.consumedFeed;
  }
  s.version=5;
  return s;
}
