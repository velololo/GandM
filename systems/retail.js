import { retail as cfg } from '../data/balance.js';
import { products, units, volume } from '../data/products.js';
import { move } from './inventory.js';
import { available, objects, rate, storeKeys, oldest } from './storage.js';
import { check } from './utils.js';

export const retailState=()=>({
  plans:{},minimum:{},labels:true,enabled:false,afterClose:false,bag:false,order:'fefo',
  interval:cfg.interval,countdown:0,cursors:{},last:0,
});
export const intervals=[3,6,12,24];
export const orders=['fefo','store','cold'];
export function configureRetail(s,{key,value,product,ids}) {
  const r=s.retail;
  if(key==='minimum') {
    check(Object.hasOwn(s.market.goods,product) && !products[product].technical && Number.isSafeInteger(value) && value>=0);
    if(value) r.minimum[product]=value;
    else delete r.minimum[product];
    return;
  }
  if(key==='auto') {
    check(s.gear.autoStock && typeof value==='boolean' && ids.every(id=>Object.hasOwn(r.plans,id)));
    for(const id of ids) r.plans[id].auto=value;
    return;
  }
  check(key==='order'?orders.includes(value):key==='interval'?intervals.includes(value):
    ['labels','enabled','afterClose','afterHarvest','bag'].includes(key) && typeof value==='boolean');
  if(key==='enabled') check(s.gear.autoStock);
  r[key]=value;
  if(key==='interval') r.countdown=Math.min(r.countdown,value);
}

// Dispatch lots, factory inputs and work in progress are separate inventories.
// Index only accessible, unreserved stock. A minimum applies to the exact SKU
// across both warehouses, never to the optional backpack.
export function stockIndex(s) {
  const r=s.retail,index=new Map();
  for(const key of storeKeys(s)) {
    if(key==='bag' && !r.bag) continue;
    for(const l of s[key]) {
      const n=available(l),life=(products[l.product].life-l.age)/rate(s,key);
      if(!n || life<=0) continue;
      if(!index.has(l.product)) index.set(l.product,{store:0,cold:0,bag:0,lots:[]});
      const pool=index.get(l.product);
      pool[key]+=n;
      pool.lots.push({key,l,life,left:n});
    }
  }
  for(const [id,pool] of index) {
    pool.limit=Math.max(0,pool.store+pool.cold-(r.minimum[id]??0));
    const rank=k=>k==='bag'?2:r.order==='fefo'||r.order===k?0:1;
    pool.lots.sort((a,b)=>rank(a.key)-rank(b.key)||a.life-b.life||oldest(a.l,b.l));
  }
  return index;
}
export function supply(pool,source='default') {
  if(!pool) return 0;
  if(source==='default') return pool.limit+pool.bag;
  return source==='bag'?pool.bag:Math.min(pool.limit,pool[source]);
}
export function retailRows(s,index=stockIndex(s)) {
  const rows=[];
  for(const f of s.fixtures) {
    if(f.cell===null) continue;
    for(const [i,p] of f.sections.entries()) {
      const a=s.retail.plans[p.id],count=objects(p.lots),pool=index.get(a?.product);
      const target=a?Math.floor(p.capacity*a.target/(100*volume(a.product))):0;
      const pending=!!(a && count && a.product!==p.product);
      rows.push({f,p,i,a,count,pending,target,pool,stock:supply(pool,a?.source),
        need:pending?0:Math.max(0,target-count)});
    }
  }
  return rows;
}

// Plan in rounds, execute once per lot/section pair through the normal move
// primitive. Save the last recipient even when a delivery contains just one unit.
function allocate(s,rows,budget) {
  const r=s.retail;
  let count=0;
  for(const priority of [2,1,0]) {
    const groups=new Map();
    for(const row of rows) {
      if(row.a.priority!==priority) continue;
      const key=priority+'-'+row.a.product;
      if(!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(row);
    }
    const turn=(list,key)=>{
      list.sort((a,b)=>a.p.id-b.p.id);
      const at=list.findIndex(x=>x.p.id>(r.cursors[key]??0));
      return at>0?[...list.slice(at),...list.slice(0,at)]:list;
    };
    const keys=[...groups.keys()];
    const start=keys.indexOf(r.cursors[priority])+1;
    const queue=[...keys.slice(start),...keys.slice(0,start)].flatMap(k=>turn(groups.get(k),k));
    for(let i=0;i<queue.length && budget;i++) {
      const row=queue[i],{pool,a,p}=row;
      if(!supply(pool,a.source)) continue;
      const piece=pool.lots.find(x=>x.left && (x.key==='bag'||pool.limit) &&
        (a.source==='default'||a.source===x.key));
      if(!piece) continue;
      piece.left--;
      pool[piece.key]--;
      if(piece.key!=='bag') pool.limit--;
      row.moves??=new Map();
      row.moves.set(piece,(row.moves.get(piece)??0)+1);
      const key=priority+'-'+a.product;
      r.cursors[key]=p.id;
      r.cursors[priority]=key;
      count+=units(a.product);
      budget--;
      if(--row.need) queue.push(row);
    }
    if(!budget) break;
  }
  for(const {p,moves} of rows) if(moves) {
    for(const [{key,l},quantity] of moves) move(s,{from:key,to:p.id,id:l.id,quantity});
    r.last=p.id;
  }
  return count;
}
export function refill(s,{fixture,group}={}) {
  check(s.gear.bulkStock,'Сначала приобретите массовую выкладку');
  const rows=retailRows(s).filter(x=>x.need && x.stock && (!fixture || x.f.id===fixture) &&
    (!group || products[x.a.product].category===group));
  return 'Выложено · '+allocate(s,rows,Infinity)+' шт.';
}
export function autoRefill(s,prepare=false) {
  const r=s.retail;
  if(!s.gear.autoStock || !r.enabled || (s.phase==='closing' && !r.afterClose)) return;
  if(!prepare && --r.countdown>0) return;
  r.countdown=r.interval;
  fillAssigned(s,prepare?Infinity:cfg.throughput);
}

// Explicit harvest and distribution passes do not reset the shop's shift timer.
export function fillAssigned(s,budget=Infinity) {
  if(!s.gear.autoStock || !s.retail.enabled) return;
  const rows=retailRows(s).filter(x=>x.a?.auto && x.need && x.stock);
  s.stats.autoUnits+=allocate(s,rows,budget);
}
