// One scenario shared by the headless simulator and the touch tests.
// Setup capital, unlock turnover, tools and opening raw stock are seeded.
import { createGame } from '../../systems/engine.js';
import { nextDay } from '../../systems/time.js';
import { upgrade, install } from '../../systems/progression.js';
import { order } from '../../systems/suppliers.js';
import { build, expandHouse } from '../../systems/ranch.js';
import { installMachine, expandMachine, planLines, startLines } from '../../systems/factory.js';
import { machineRecipes } from '../../systems/factory.js';
import { toolPaths } from '../../data/balance.js';
import { lineCount } from '../../data/factory.js';
import { place } from '../../systems/shop.js';
import { put } from '../../systems/inventory.js';
import { farm } from '../../systems/farming.js';
import { tend } from '../../systems/orchard.js';
import { validate } from '../../systems/save.js';

export function industrial(seed=52,goats=0) {
  const s=createGame(seed);
  s.settings.volume=0;
  while(s.day<16) nextDay(s);
  s.cash=2000000;
  s.turnover=50000;
  const buy=(id,q=1)=>{for(let i=0;i<q;i++)upgrade(s,{id});};
  buy('beds',2);buy('bedEstate',12);
  buy('potato');buy('orchard');buy('treeEstate',6);buy('orchardSlot',2);
  buy('ranch');buy('ranchLand',7);
  buy('factory');buy('factoryLand',13);buy('wheat');buy('bag',8);
  buy('room',10);buy('widen',11);
  const spendLand=2000000-s.cash;
  for(const [type,n] of Object.entries({coop:10,barn:4,pigsty:1,composter:1})) {
    for(let i=0;i<n;i++) {
      buy(type);
      const b=s.ranch.buildings.at(-1);
      build(s,{house:b.id,plot:s.ranch.buildings.length-1});
      for(let j=0;j<(type==='pigsty'?2:3);j++) expandHouse(s,{id:b.id});
    }
  }
  for(const [type,n] of Object.entries({mill:12,crusher:8,mixer:4,packer:4,butcher:2})) {
    for(let i=0;i<n;i++) {
      buy(type);
      const m=s.factory.machines.at(-1);
      installMachine(s,{id:m.id,plot:s.factory.machines.length-1});
      for(let j=0;j<4;j++) expandMachine(s,{id:m.id});
    }
  }
  const construction=2000000-s.cash-spendLand;
  for(const path of Object.values(toolPaths)) for(const item of path) install(s,item,1);
  for(const [item,quantity] of Object.entries({hen:160,cow:32-goats,goat:goats,pig:8,grain:2400,hay:960,pigFeed:120,
    pallet:80,coldRoom:32,bulkRack:20,bulkCooler:8,wheat:300,'sapling-apple':150,sack:1000}))
    if(quantity) order(s,{item,quantity});
  nextDay(s);
  const delivered=2000000-s.cash-spendLand-construction;
  for(const [i,f] of s.fixtures.slice(1).entries()) place(s,{id:f.id,cell:64+Math.floor(i/14)*32+i%14});
  for(let i=0;i<s.beds.length;i++) {
    farm(s,{index:i,tool:'hoe'});
    farm(s,{index:i,tool:'seeds',seed:'wheat'});
  }
  for(let i=0;i<s.orchard.length;i++) {
    tend(s,{index:i,tool:'dig'});
    tend(s,{index:i,tool:'saplings',species:'apple'});
  }
  put(s,'store','wheat',s.day,8000,2000000);
  put(s,'cold','carrot',s.day,3000,900000);
  for(const m of s.factory.machines.slice(0,20)) {
    const options={house:m.id,recipe:machineRecipes(m)[0].id,quantity:lineCount(m),from:'store',load:1};
    const plan=planLines(s,options);
    startLines(s,{options,expected:JSON.stringify(plan),confirm:true});
  }
  validate(s);
  return {s,spendLand,construction,delivered};
}
