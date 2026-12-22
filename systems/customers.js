import { visitors as cfg, profiles, profileMix, time } from '../data/balance.js';
import { products, productAvailable, baseId, units } from '../data/products.js';
import { soil, cleanliness } from './cleaning.js';
import { available } from './storage.js';
import { settleUnit } from './inventory.js';
import { access, navigation, owner, entrance, threshold, serviceCell } from './shop.js';
import { offerings, assortment, acceptance, budgets, traffic, missed } from './demand.js';
import { nextID, rand, roll, between, pick, sum, clamp, log } from './utils.js';

const line=s=>s.customers.filter(c=>c.ticket).sort((a,b)=>a.ticket-b.ticket);
export const queue=s=>line(s).filter(c=>c.stage==='queue');
export const total=c=>sum(c.basket,l=>l.price);
export function queueHead(s) {
  const c=line(s)[0];
  return c?.stage==='queue' && c.cell===serviceCell(s)?c:undefined;
}
function wish(s,items) {
  const weight=id=>s.market.goods[id].demand;
  let r=rand(s)*sum(items,weight);
  return items.find(id=>(r-=weight(id))<0)??items[0];
}
export function arrive(s) {
  const stocked=assortment(s).filter(id=>productAvailable(s,products[id]));
  const known=Object.keys(s.market.goods).filter(id=>!products[id].base && productAvailable(s,products[id]));
  const favorite=wish(s,stocked.length && rand(s)<cfg.preference?stocked:known);
  const wants=[favorite];
  if(known.length>1 && rand(s)<cfg.secondChoice) wants.push(wish(s,known.filter(id=>id!==favorite)));
  const profile=s.levels.packer?pick(s,profileMix):'regular';
  const patience=roll(s,cfg.patience);
  s.stats.visitors++;
  s.customers.push({
    id:nextID(s),profile,wants,patience,left:patience,budget:Math.round(roll(s,budgets(s))*profiles[profile].budget),
    capacity:roll(s,cfg.capacity)+Math.min(cfg.maxExtra,Math.floor((traffic(s)-1)*2+.5)),
    sensitivity:between(s,cfg.sensitivity),satisfaction:1,
    stage:'entry',browse:0,method:rand(s)<cfg.cardChance?'card':'cash',
    basket:[],scanned:0,change:[],tender:0,
    cell:threshold(s),ticket:0,target:null,cursor:0,request:null,tracked:false,
  });
}
function request(s,c,product,substitute=false) {
  const profile=profiles[c.profile??'regular'],space=c.capacity-c.basket.length;
  const want=roll(s,[1,Math.min(space,Math.ceil(s.market.goods[product].demand*cfg.units))*profile.units]);
  const budget=c.budget-total(c);
  const packs=offerings(s).map(p=>p.product).filter(id=>products[id].base===product &&
    units(id)<=want && s.prices[id]<=budget && s.prices[id]/units(id)<s.prices[product]);
  packs.sort((a,b)=>s.prices[a]/units(a)-s.prices[b]/units(b)||units(b)-units(a));
  const choice=packs.length && rand(s)<profile.preference?packs[0]:product;
  const count=Math.min(space,Math.floor(want/units(choice)));
  const demand=s.stats.demand;
  demand[product]=(demand[product]??0)+count*units(choice);
  c.request={product:choice,remaining:count,original:count,substitute};
  c.target=null;
}
function refuse(s,c,reason) {
  const r=c.request;
  missed(s,r.product,reason,r.remaining);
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
  const price=s.prices[product],budget=c.budget-total(c);
  if(budget<price) return refuse(s,c,'budget');
  if(rand(s)>=acceptance(s,product,price,c.sensitivity*profiles[c.profile??'regular'].sensitivity,budget)) return refuse(s,c,'price');
  for(const lot of p.lots) {
    while(available(lot)>0 && c.request.remaining && total(c)+price<=c.budget) {
      lot.reserved++;
      c.basket.push({unit:nextID(s),section:p.id,lot:lot.id,product,price});
      c.request.remaining--;
    }
  }
  c.target=null;
  if(!c.request.remaining) c.request=null;
  else if(total(c)+price>c.budget) refuse(s,c,'budget');
}
export function depart(s,c,paid) {
  if(!paid) {
    for(const l of c.basket) {
      settleUnit(s,l,false);
      missed(s,l.product,'wait',1);
    }
    s.stats.lost++;
    c.satisfaction=0;
    if(c.basket.length) log(s,'Покупатель ушёл. Товары возвращены на полку');
  }
  const score=c.satisfaction-cfg.wait*(1-c.left/c.patience)-cfg.dirt*(1-cleanliness(s)/100);
  s.rating=clamp(s.rating+(score-cfg.neutral)*cfg.reputationStep,1,5);
  Object.assign(c,{stage:'exit',ticket:0,basket:[],scanned:0,change:[],tender:0,request:null,target:null});
}
function step(s,c,goal,nav) {
  const next=nav.towards(c.cell,goal);
  if(next!=null) {
    c.cell=next;
    if(c.cell<s.rows*s.columns && !c.tracked && (rand(s)<cfg.trackChance || c.stage==='exit')) {
      soil(s,c.cell);
      c.tracked=true;
    }
  }
  return c.cell===goal;
}
function search(s,c,nav) {
  if(!c.request) {
    if(c.cursor>=c.wants.length || c.basket.length===c.capacity) {
      if(!c.basket.length) return depart(s,c,false);
      if(c.method==='cash') {
        const bill=pick(s,cfg.notes);
        c.tender=Math.ceil(total(c)/bill)*bill;
      }
      c.stage='walk';
      c.ticket=nextID(s);
      return;
    }
    request(s,c,c.wants[c.cursor++]);
  }
  const r=c.request;
  const choices=offerings(s).filter(p=>p.product===r.product);
  const p=choices.find(p=>p.id===c.target)??choices[0];
  if(!p) return refuse(s,c,r.remaining===r.original?'missing':'short');
  if(c.target!==p.id) {
    c.target=p.id;
    c.browse=time.browse;
  }
  const f=owner(s,p.id);
  const floor=nav.floor;
  const target=access(s,f,p).find(cell=>floor.has(cell));
  if(step(s,c,target,nav) && --c.browse<=0) choose(s,c,p);
}
export function visit(s) {
  const nav=navigation(s), positions=nav.queue, waiting=line(s);
  for(const c of [...s.customers]) {
    switch(c.stage) {
      case 'entry': c.cell=entrance(s);c.stage='search';break;
      case 'search': search(s,c,nav);break;
      case 'walk':
      case 'queue': {
        const index=waiting.indexOf(c);
        if(step(s,c,positions[Math.min(index,positions.length-1)],nav)) c.stage='queue';
        if(c.stage==='queue' && --c.left<=0) depart(s,c,false);
        break;
      }
      case 'exit':
        if(c.cell===threshold(s)) s.customers.splice(s.customers.indexOf(c),1);
        else if(c.cell===entrance(s)) c.cell+=s.columns;
        else step(s,c,threshold(s),nav);
    }
  }
}
