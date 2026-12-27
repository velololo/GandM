import { weather } from './weather.js';
import { eventAt, category } from './calendar.js';
import { offer } from './promotions.js';
import { baseId, units } from '../data/products.js';
import { visitors as cfg, time, start, profiles, profileMix } from '../data/balance.js';
import { available } from './storage.js';
import { clamp } from './utils.js';

export const offerings=s=>s.fixtures.filter(f=>f.cell!==null).flatMap(f=>f.sections).filter(p=>p.lots.some(available));
export const assortment=s=>[...new Set(offerings(s).map(p=>baseId(p.product)))];
export function intensity(elapsed,duration=time.shiftSeconds) {
  const hour=time.openHour+(time.closeHour-time.openHour)*elapsed/duration;
  return hour<10?1.18:hour<12 ? .74:hour<14?1.23:hour<16 ? .72:1.13;
}
export function traffic(s,day=s.day) {
  const shelves=[];
  let width=0,height=0;
  for(const f of s.fixtures) {
    if(f.cell===null) continue;
    const occupied=f.sections.filter(p=>p.lots.some(available));
    if(!occupied.length) continue;
    width=Math.max(width,f.cell%s.columns+1);
    height=Math.max(height,Math.floor(f.cell/s.columns)+1);
    shelves.push(...occupied);
  }
  const event=eventAt(s,day);
  const ids=new Set();
  let loose=0,packed=0,promoted=0,popularity=0;
  for(const p of shelves) {
    const id=baseId(p.product);
    ids.add(id);
    const sale=p.promo?.until>=day?offer(s,p).percent:0;
    for(const l of p.lots) {
      const n=available(l)*units(l.product);
      if(units(l.product)>1) packed+=n;
      else loose+=n;
      promoted+=n*sale/100;
      popularity+=n*Math.sqrt(s.market.goods[id].demand);
    }
  }
  const total=loose+packed;
  if(!total) return .8*weather(day).flow;
  const depth=Math.log1p(total/35);
  // Only the part of the floor supported by stocked bays contributes.
  const area=Math.min(width*height,shelves.length*4);
  const floor=Math.max(0,Math.sqrt(area)-Math.sqrt(start.rows*start.columns));
  const strength=Math.min(1,depth/2);
  const pull=1+depth*.84+Math.log1p(packed/45)*.8+
    strength*(cfg.variety*(ids.size-1)+floor*cfg.expansion);
  const reputation=1+(s.rating-4)*(s.rating<4 ? .22 : .13);
  const crowd=1-.08*Math.min(1,Math.max(0,s.customers.filter(c=>c.ticket).length-2)/10);
  const campaign=day===s.day && s.stats.advertising?1.25:1;
  const festival=1+((event?.flow??1)-1)*(.25+.75*strength);
  const weekday=[1,1.04,.97,1,.96,1.08,1.12][(day-1)%7];
  return weather(day).flow*pull*reputation*crowd*festival*weekday*campaign*
    (1+Math.min(.36,promoted/total*1.1))*clamp(.65+.35*popularity/total,.65,1.25);
}
export function estimate(s,day) {
  return Math.round(time.shiftSeconds*traffic(s,day)*2/(time.arrivals[0]+time.arrivals[1]));
}
export function popularity(s,id) {
  return s.market.goods[id].demand*(eventAt(s)?.categories[category(id)]??1);
}
export function budgets(s,flow=traffic(s)) {
  return cfg.budget.map(n=>Math.round(n*(1+cfg.budgetGrowth*Math.log1p(Math.max(0,flow-1))*2)));
}
export function loosePrice(s,id) {
  const base=baseId(id);
  const local=offerings(s).filter(p=>p.product===base).map(p=>offer(s,p).price);
  return local.length?Math.min(...local):s.prices[base];
}
export function acceptance(s,id,price,sensitivity,budget,loose=units(id)>1?loosePrice(s,id):0) {
  if(budget<price || (units(id)>1 && price>=loose*units(id))) return 0;
  const reference=units(id)>1?Math.min(s.market.goods[id].price,loose*units(id)*.9):s.market.goods[id].price;
  return clamp(cfg.baseChance+(1-price/reference)*cfg.priceImpact*sensitivity+
    (s.rating-4)*cfg.ratingBonus,0,1);
}
export function buyerProfiles(s) {
  const local=offerings(s).some(p=>units(p.product)>1);
  return [...(local?profileMix:['regular','regular','regular']),...(eventAt(s)?.profiles??[])];
}
// First unit for a customer who wants this item, before other purchases.
export function forecast(s,id,price) {
  const [a,b]=cfg.sensitivity;
  const mix=buyerProfiles(s);
  const range=budgets(s),loose=loosePrice(s,id);
  let chance=0;
  for(const key of mix) {
    const profile=profiles[key];
    const [lo,hi]=range.map(n=>Math.round(n*profile.budget));
    const affordable=clamp((hi-Math.max(lo,price)+1)/(hi-lo+1),0,1);
    const max=Math.min(cfg.capacity[1]+cfg.maxExtra,Math.ceil(popularity(s,id)*cfg.units))*profile.units*(eventAt(s)?.volume??1);
    const wantsPack=units(id)>1?profile.preference*Math.max(0,1-(units(id)-1)/max):1;
    for(let i=0;i<32;i++) chance+=affordable*wantsPack*
      acceptance(s,id,price,(a+(i+.5)*(b-a)/32)*profile.sensitivity,hi,loose);
  }
  return chance/(32*mix.length);
}
export const reasons={price:'Высокая цена',missing:'Нет товара',short:'Мало товара',budget:'Не хватило денег',wait:'Долгое ожидание'};
export function missed(s,id,reason,n) {
  n*=units(id);
  id=baseId(id);
  const entry=s.stats.missed[id]??={};
  entry[reason]=(entry[reason]??0)+n;
}
