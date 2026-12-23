import { refreshContracts } from './contracts.js';
import { expireOutputs } from './factory.js';
import { runRobot } from './cleaning.js';
import { trees } from '../data/trees.js';
import { crops } from '../data/crops.js';
import { automateRanch, finishRanchDay } from './ranch.js';
import { expirePromos } from './promotions.js';
import { visitors } from '../data/balance.js';
import { traffic, intensity } from './demand.js';
import { time } from '../data/balance.js';
import { check, roll, log } from './utils.js';
import { arrive, visit } from './customers.js';
import { expire } from './storage.js';
import { growTrees, fruitReady, needsWater } from './orchard.js';
import { grow, ripe, thirsty } from './farming.js';
import { updateMarket } from './market.js';
import { deliver } from './suppliers.js';
import { ledger } from './economy.js';

export function setShift(s,{seconds}) {
  check(s.phase==='prep' && time.lengths.includes(seconds));
  s.shiftSeconds=seconds;
}
export function clock(s) {
  const minutes = 60*time.openHour + Math.floor(s.elapsed / s.shiftSeconds * (time.closeHour-time.openHour)*60);
  return [Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
}
export function open(s) {
  check(s.phase==='prep','Сегодня магазин уже открывался');
  s.phase='open';
  s.nextArrival=time.firstArrival;
}
export function close(s) {
  check(s.phase==='open');
  s.phase='closing';
  expirePromos(s);
  runRobot(s,true);
  log(s, s.customers.length ? 'Магазин закрыт. Обслужите оставшихся покупателей' : 'Смена завершена');
}
export const ticking = s => !s.paused && (s.phase==='open' || s.customers.length>0);
export function tick(s) {
  if (!ticking(s)) return;
  visit(s);
  runRobot(s,s.phase==='closing');
  if (s.phase!=='open') return;
  s.elapsed++;
  if (s.elapsed>=s.shiftSeconds) return close(s);
  while(s.elapsed>=s.nextArrival) {
    if(s.customers.length<visitors.concurrent) arrive(s);
    else s.stats.turnedAway++;
    s.nextArrival+=roll(s,time.arrivals)*s.shiftSeconds/time.shiftSeconds/(traffic(s)*intensity(s.elapsed,s.shiftSeconds));
  }
}
export function nextDay(s) {
  check(s.phase!=='open' && !s.customers.length, 'Закройте магазин и обслужите всех покупателей');
  runRobot(s,true);
  automateRanch(s);
  if(s.gear.irrigation) {
    for(const bed of s.beds) if(thirsty(bed)) bed.water=crops[bed.crop].water;
    for(const site of s.orchard) if(needsWater(site)) site.water=trees[site.tree].water;
  }
  finishRanchDay(s);
  s.history.push(s.stats);
  s.day++;
  s.phase='prep';
  s.elapsed=0;
  s.nextArrival=time.firstArrival;
  s.stats=ledger(s.day);
  grow(s);
  growTrees(s);
  expire(s);
  expirePromos(s);
  expireOutputs(s);
  deliver(s);
  updateMarket(s);
  refreshContracts(s);
  const ready = s.beds.filter(ripe).length;
  const fruit=s.orchard.filter(fruitReady).length;
  const news=[ready?'Грядок для сбора · '+ready:'',fruit?'Деревьев с плодами · '+fruit:''].filter(Boolean);
  log(s,news.join(' / ') || 'Начался новый день');
}
