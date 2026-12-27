import { weather } from './weather.js';
import { laneOf, enqueue, rebalance } from './terminals.js';
import { stockIndex, supply } from './retail.js';
import { offer } from './promotions.js';
import { eventAt } from './calendar.js';
import { visitors as cfg, profiles, time } from '../data/balance.js';
import { products, productAvailable, baseId, units } from '../data/products.js';
import { soil, cleanliness } from './cleaning.js';
import { available } from './storage.js';
import { settleUnit } from './inventory.js';
import { navigation, entrance, threshold, serviceCell } from './shop.js';
import { offerings, assortment, acceptance, budgets, traffic, buyerProfiles, popularity, missed } from './demand.js';
import { nextID, rand, roll, between, pick, sum, clamp, log } from './utils.js';

const line=s=>s.customers.filter(c=>c.ticket && !laneOf(s,c))
  .sort((a,b)=>Number(!!b.scanned)-Number(!!a.scanned)||a.ticket-b.ticket);
export const queue=s=>line(s).filter(c=>c.stage==='queue');
export const total=c=>sum(c.basket,l=>l.price);
export function queueHead(s) {
  const c=line(s)[0];
  return c?.stage==='queue' && c.cell===serviceCell(s)?c:undefined;
}
function wish(s,items) {
  const boost=new Map();
  for(const p of offerings(s)) if(p.promo) {
    const id=baseId(p.product);
    boost.set(id,Math.max(boost.get(id)??0,offer(s,p).percent/50));
  }
  const weight=id=>popularity(s,id)*(1+(boost.get(id)??0));
  let r=rand(s)*sum(items,weight);
  return items.find(id=>(r-=weight(id))<0)??items[0];
}
export function arrive(s) {
  const stocked=assortment(s).filter(id=>productAvailable(s,products[id]));
  const known=Object.keys(s.market.goods).filter(id=>!products[id].base && !products[id].technical && productAvailable(s,products[id]));
  const flow=traffic(s);
  const local=stocked.length && rand(s)<Math.min(.94,cfg.preference+.12*(stocked.length-1)+.07*(flow-1));
  const favorite=wish(s,local?stocked:known);
  const wants=[favorite];
  const extra=stocked.length>=3?Math.min(3,1+Math.floor(flow/4)):1;
  for(let i=0;i<extra && wants.length<known.length;i++) {
    if(rand(s)>cfg.secondChoice+(stocked.length>=3 ? .22:0)) break;
    const pool=stocked.length>wants.length?stocked:known;
    wants.push(wish(s,pool.filter(id=>!wants.includes(id))));
  }
  const profile=s.levels.packer || eventAt(s)?pick(s,buyerProfiles(s)):'regular';
  const patience=roll(s,cfg.patience);
  s.stats.visitors++;
  s.customers.push({
    id:nextID(s),profile,wants,patience,left:patience,budget:Math.round(roll(s,budgets(s,flow))*profiles[profile].budget),
    capacity:roll(s,cfg.capacity)+Math.min(cfg.maxExtra,Math.floor((flow-1)*2+.5)),
    sensitivity:between(s,cfg.sensitivity),satisfaction:1,
    stage:'entry',browse:0,method:rand(s)<cfg.cardChance?'card':'cash',
    basket:[],scanned:0,change:[],tender:0,
    cell:threshold(s),ticket:0,target:null,cursor:0,request:null,tracked:false,
  });
}
function request(s,c,product,substitute=false) {
  const profile=profiles[c.profile??'regular'],space=c.capacity-c.basket.length;
  const multiplier=eventAt(s)?.volume??1;
  const want=roll(s,[1,Math.ceil(Math.min(space,Math.ceil(popularity(s,product)*cfg.units))*profile.units*multiplier)]);
  const budget=c.budget-total(c);
  const options=offerings(s).filter(p=>baseId(p.product)===product);
  const unitPrice=p=>offer(s,p).price/units(p.product);
  const loose=options.filter(p=>p.product===product);
  const reference=loose.length?Math.min(...loose.map(unitPrice)):s.prices[product];
  const packs=options.filter(p=>units(p.product)>1 && units(p.product)<=want &&
    offer(s,p).price<=budget && unitPrice(p)<reference);
  packs.sort((a,b)=>unitPrice(a)-unitPrice(b)||units(b.product)-units(a.product));
  const choice=packs.length && (!loose.length || rand(s)<profile.preference)?packs[0].product:product;
  const count=Math.min(space,Math.floor(want/units(choice)));
  const demand=s.stats.demand;
  demand[product]=(demand[product]??0)+count*units(choice);
  c.request={product:choice,remaining:count,original:count,substitute};
  c.target=null;
}
function refuse(s,c,reason) {
  const r=c.request;
  missed(s,r.product,reason,r.remaining);
  if(reason==='short'||reason==='missing') {
    const stock=supply(stockIndex(s).get(r.product));
    s.stats.stockMiss+=Math.max(0,r.remaining-stock)*units(r.product);
  }
  c.satisfaction-=cfg.missed;
  c.request=null;
  c.target=null;
  const alternatives=assortment(s).filter(id=>productAvailable(s,products[id]) && !c.wants.includes(id) && id!==baseId(r.product) &&
    acceptance(s,id,s.prices[id],c.sensitivity,c.budget-total(c))>0);
  if(!r.substitute && alternatives.length && rand(s)<cfg.substitution)
    request(s,c,wish(s,alternatives),true);
}
function choose(s,c,p) {
  const {product}=c.request;
  const {price,regular}=offer(s,p),budget=c.budget-total(c);
  if(budget<price) return refuse(s,c,'budget');
  if(rand(s)>=acceptance(s,product,price,c.sensitivity*profiles[c.profile??'regular'].sensitivity,budget)) return refuse(s,c,'price');
  for(const lot of p.lots) {
    while(available(lot)>0 && c.request.remaining && total(c)+price<=c.budget) {
      lot.reserved++;
      c.basket.push({unit:nextID(s),section:p.id,lot:lot.id,product,price,regular});
      c.request.remaining--;
    }
  }
  c.target=null;
  if(!c.request.remaining) c.request=null;
  else if(total(c)+price>c.budget) refuse(s,c,'budget');
}
export function depart(s,c,paid) {
  const lane=laneOf(s,c);
  if(lane) lane.line.splice(lane.line.indexOf(c.id),1);
  if(!paid) {
    if(c.ticket) s.stats.queueLost++;
    for(const l of c.basket) {
      settleUnit(s,l,false);
      missed(s,l.product,'wait',1);
    }
    s.stats.lost++;
    c.satisfaction=0;
    if(c.basket.length) log(s,'Покупатель ушёл. Товары возвращены на полку');
  }
  const clean=cleanliness(s), complaint=clean<65;
  s.stats.complaints=(s.stats.complaints??0)+Number(complaint);
  if(complaint && s.stats.complaints===1) log(s,'Покупатели жалуются на грязь. Уберите зал, чтобы сохранить репутацию');
  const score=c.satisfaction-cfg.wait*(1-c.left/c.patience)-cfg.dirt*(1-clean/100)-(complaint ? .3 : 0);
  s.rating=clamp(s.rating+(score-cfg.neutral)*cfg.reputationStep,1,5);
  Object.assign(c,{stage:'exit',ticket:0,basket:[],scanned:0,change:[],tender:0,request:null,target:null});
  if(lane && !paid) rebalance(s);
}
function step(s,c,goal,nav) {
  let next=nav.towards(c.cell,goal);
  // Limit travel overhead on large maps while following accessible cells.
  for(let i=1;next!=null && next!==goal && i<Math.ceil(Math.max(s.rows,s.columns)/10);i++)
    next=nav.towards(next,goal);
  if(next!=null) {
    c.cell=next;
    if(c.cell<s.rows*s.columns && !c.tracked && (rand(s)<cfg.trackChance*weather(s.day).mud || c.stage==='exit')) {
      soil(s,c.cell);
      c.tracked=true;
    }
  }
  return c.cell===goal;
}
function search(s,c,nav,displays) {
  if(!c.request) {
    if(c.cursor>=c.wants.length || c.basket.length===c.capacity) {
      if(!c.basket.length) return depart(s,c,false);
      if(c.method==='cash') {
        const bill=pick(s,cfg.notes);
        c.tender=Math.ceil(total(c)/bill)*bill;
      }
      c.stage='walk';
      c.ticket=nextID(s);
      enqueue(s,c);
      return;
    }
    request(s,c,c.wants[c.cursor++]);
  }
  const r=c.request;
  const sections=displays.get(r.product)??[];
  const current=c.target==null?null:sections.find(p=>p.id===c.target && p.lots.some(available));
  const score=p=>{
    const {price,percent}=offer(s,p);
    const enough=Math.min(1,sum(p.lots,available)/r.remaining);
    return price*(1-.05*enough-percent*.001*c.sensitivity);
  };
  const p=current??sections.filter(p=>p.lots.some(available)).sort((a,b)=>score(a)-score(b))[0];
  if(!p) return refuse(s,c,r.remaining===r.original?'missing':'short');
  if(c.target!==p.id) {
    c.target=p.id;
    c.browse=time.browse;
  }
  const target=nav.target(s,p);
  if(step(s,c,target,nav) && --c.browse<=0) choose(s,c,p);
}
export function visit(s) {
  rebalance(s);
  const displays=new Map();
  for(const p of offerings(s)) {
    if(!displays.has(p.product)) displays.set(p.product,[]);
    displays.get(p.product).push(p);
  }
  const nav=navigation(s), positions=nav.queue, waiting=line(s);
  for(const c of [...s.customers]) {
    switch(c.stage) {
      case 'entry': c.cell=entrance(s);c.stage='search';break;
      case 'search': search(s,c,nav,displays);break;
      case 'walk':
      case 'queue': {
        const lane=laneOf(s,c);
        const first=lane?.line[0]===c.id;
        const goal=lane?threshold(s):positions[Math.min(waiting.indexOf(c),positions.length-1)];
        if(step(s,c,goal,nav)) c.stage='queue';
        if(c.stage==='queue' && !first && --c.left<=0) depart(s,c,false);
        break;
      }
      case 'exit':
        if(c.cell===threshold(s)) s.customers.splice(s.customers.indexOf(c),1);
        else if(c.cell===entrance(s)) c.cell+=s.columns;
        else step(s,c,threshold(s),nav);
    }
  }
}
