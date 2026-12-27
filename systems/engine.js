import { sellSurplus } from './surplus.js';
import { distributeStock, includeRecipe } from './distribution.js';
import { configureLine, setReserve, factoryMode, runFactory } from './autopilot.js';
import { management, assignZone, showAssignments, route, cultivate, collectBulk, storeBuilding, movePlot } from './management.js';
import { planStock, payPlan } from './restock.js';
import { selectZone } from './zones.js';
import { transferStock } from './inventory.js';
import { contract } from './contracts.js';
import { emptyFactory, expandMachine, startLines, collectLines, installMachine, startJob, collectJob, unpack } from './factory.js';
import { emptyRanch, expandHouse, build, toggleFeed, care, processBatch } from './ranch.js';
import { start, market, time, automation, orchard } from '../data/balance.js';
import { crops } from '../data/crops.js';
import { upgrades } from '../data/upgrades.js';
import { equipment } from '../data/equipment.js';
import { check } from './utils.js';
import { emptyBed, farm } from './farming.js';
import { giveSupply, move, stock } from './inventory.js';
import { fixture, place, assign, setPrice } from './shop.js';
import { updateMarket } from './market.js';
import { ledger, won } from './economy.js';
import { upgrade } from './progression.js';
import { order, aid, editCart, purchaseCart } from './suppliers.js';
import { setShift, open, close, tick, nextDay } from './time.js';
import { change, scan, pay } from './checkout.js';
import { scrub } from './cleaning.js';

import { dismantle } from './removal.js';
import { tend } from './orchard.js';

import { calendar } from './calendar.js';
import { advertise, promote } from './promotions.js';

import { retailState, refill, configureRetail, fillAssigned } from './retail.js';
import { toggleTerminal } from './terminals.js';
import { dispose } from './removal.js';

export const VERSION = 16;
export const defaults = {scale:1, speed:1, volume:0.35, animations:true, theme:'light', background:'farm'};
const zeroes = registry => Object.fromEntries(Object.keys(registry).map(id=>[id,0]));

export function createGame(seed = Math.floor(Math.random()*2**32)) {
  const s = {
    version:VERSION, retail:retailState(), terminals:[], management:management(), calendar:calendar(), rng:seed, sequence:0, settings:{...defaults},
    day:start.day, shiftSeconds:time.shiftSeconds, phase:'prep', elapsed:0, nextArrival:time.firstArrival, paused:false,
    cash:start.cash, rating:start.rating, turnover:0, aidDay:0,
    contracts:[], factory:emptyFactory(), ranch:emptyRanch(), orchard:[], beds:Array.from({length:start.beds},()=>emptyBed()), supplies:[],
    bag:[], store:[], cold:[], zones:{}, orders:[], levels:zeroes(upgrades), gear:zeroes(equipment),
    columns:start.columns, rows:start.rows, robot:null, customers:[], dirt:[], prices:{},
    history:[], stats:ledger(start.day), news:[], unread:false, cart:{revision:0,items:{}},
  };
  s.fixtures = start.shelfCells.map(cell=>fixture(s,'shelf',cell,0));
  s.gear.shelf = s.fixtures.length;
  for (const [id,n] of Object.entries(start.seeds)) giveSupply(s,id,n,crops[id].seed);
  giveSupply(s,'fertilizer',start.fertilizer,market.fertilizer);
  updateMarket(s,true);
  return s;
}

// The first run (including saves from before prestige) has no counter yet.
export function prestige(s,confirmed) {
  check(confirmed===true && won(s),'Сначала достигните миллиона оборота и подтвердите перезапуск');
  const next=createGame();
  next.prestige=(s.prestige??0)+1;
  check(Number.isSafeInteger(next.prestige),'Достигнут предел счётчика');
  next.settings={...s.settings};
  return next;
}

export const commands = {sellSurplus, distributeStock, includeRecipe, configureLine, setReserve, factoryMode, runFactory, refill, configureRetail, toggleTerminal, dispose, setShift, advertise, promote, selectZone, assignZone, showAssignments, route, cultivate, collectBulk, storeBuilding, movePlot, planStock, payPlan, expandMachine, startLines, collectLines, transferStock, contract, installMachine, startJob, collectJob, unpack, expandHouse, build, toggleFeed, care, processBatch, farm, tend, move, stock, assign, place, dismantle, setPrice, upgrade, order, aid, editCart, purchaseCart,
  open, close, nextDay, scan, change, pay, scrub,
  pause(s) { s.paused = !s.paused; },
  configure(s,options) { Object.assign(s.settings, options); },
  read(s) { s.unread=false; },
};
// A drag may visit dozens of plots. Isolate only the records the tool can
// change, keeping failed commands atomic without copying the entire farm.
function workingCopy(s,action,{index,tool,to='bag'}) {
  // Scans and denomination changes touch only the customer, even on a large farm.
  if(action==='scan'||action==='change') return {...s,customers:structuredClone(s.customers)};
  if(!['farm','tend'].includes(action)) return structuredClone(s);
  const key=action==='farm'?'beds':'orchard';
  check(Number.isInteger(index) && index>=0 && index<s[key].length);
  const plots=s[key].slice();
  const span=tool==='water' && s.gear.sprinkler?(key==='beds'?automation:orchard).wateringSpan:1;
  const first=Math.floor(index/span)*span;
  for(let i=first;i<first+span && i<plots.length;i++) plots[i]={...plots[i]};
  const copy={...s,[key]:plots,stats:{...s.stats}};
  if(['seeds','saplings','feed'].includes(tool)) copy.supplies=s.supplies.map(l=>({...l}));
  if(tool==='basket' && ['bag','store','cold'].includes(to)) copy[to]=s[to].map(l=>({...l}));
  return copy;
}

export class Game {
  constructor(state = createGame()) { this.state = state; }
  dispatch(action, params = {}) {
    check(Object.hasOwn(commands,action));
    check(!this.state.paused || ['pause','configure','read'].includes(action), 'Сначала снимите паузу');
    // Commit a command only after all of its changes have succeeded.
    const copy = workingCopy(this.state,action,params);
    const message = commands[action](copy,params);
    const basket=(action==='farm'||action==='tend') && params.tool==='basket';
    const collected=basket || ['collectBulk','collectJob','collectLines'].includes(action) ||
      (action==='care' && ['milk','gather'].includes(params.tool) && message);
    if(collected && copy.gear.autoStock && copy.retail.enabled && copy.retail.afterHarvest!==false) {
      // The fast single-plot transaction normally shares untouched inventories.
      if(basket) {
        for(const k of ['bag','cold','store','fixtures','retail']) if(copy[k]===this.state[k]) copy[k]=structuredClone(copy[k]);
      }
      fillAssigned(copy);
    }
    this.state = copy;
    return message;
  }
  tick() { tick(this.state); }
}
