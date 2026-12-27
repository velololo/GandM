import { start, market } from '../data/balance.js';
import { products } from '../data/products.js';
import { fixtures } from '../data/equipment.js';
import { check, nextID, positive } from './utils.js';

export function fixture(s,type,cell=null,paid=fixtures[type].cost) {
  return {id:nextID(s),paid,type,cell,turn:0,sections:fixtures[type].sections.map(({capacity})=>
    ({id:nextID(s),capacity,product:null,lots:[]}))};
}
export const sections = s => s.fixtures.flatMap(f=>f.sections);
export const owner = (s,key) => s.fixtures.find(f=>f.sections.some(p=>p.id===key));
export function section(s,key) {
  const part=owner(s,key)?.sections.find(p=>p.id===key);
  check(part,'Секция не найдена');
  return part;
}
export function fits(f,part,product) {
  const rule=fixtures[f.type].sections[f.sections.indexOf(part)];
  return !!products[product] && !products[product].technical && !!rule?.allowed.includes(products[product].category);
}
// The entrance stays in its original column along the southern boundary.
export const doorColumn=Math.floor(start.columns/2);
export const entrance=s=>(s.rows-1)*s.columns+doorColumn;
export const xy=(s,cell)=>[cell%s.columns,Math.floor(cell/s.columns)];
export const point=(s,cell)=>xy(s,cell).map(v=>v+.5);
export function expandHall(s,axis) {
  check(!rebuildIssue(s),rebuildIssue(s));
  if(axis==='room') s.rows++;
  else {
    const reindex=cell=>cell+Math.floor(cell/s.columns);
    for(const f of s.fixtures) if(f.cell!==null) f.cell=reindex(f.cell);
    s.columns++;
  }
  s.robot=null;
  check(validLayout(s),'Нет прохода к входу');
}
function index(s,x,y) {
  return x>=0 && x<s.columns && y>=0 && y<s.rows ? y*s.columns+x : -1;
}
function offset(s,cell,[dx,dy]) {
  const [x,y]=xy(s,cell);
  return index(s,x+dx,y+dy);
}
const directions=[[0,-1],[-1,0],[1,0],[0,1]];
export function neighbors(s,cell) {
  if(cell===serviceCell(s)) return [threshold(s)];
  if(cell===threshold(s)) return [entrance(s),serviceCell(s)];
  if(!inside(s,cell)) return [];
  const result=directions.map(d=>offset(s,cell,d)).filter(n=>n>=0);
  if(cell===entrance(s)) result.push(threshold(s));
  return result;
}
export function dimensions(f) {
  const [w,h]=fixtures[f.type].size;
  return f.turn===90?[h,w]:[w,h];
}
export function footprint(s,f) {
  if(f.cell===null) return [];
  const [w,h]=dimensions(f);
  return Array.from({length:w*h},(_,i)=>offset(s,f.cell,[i%w,Math.floor(i/w)]));
}
export function access(s,f,part) {
  const spec=fixtures[f.type];
  const i=f.sections.indexOf(part);
  if(spec.layout==='island') {
    // Each outer bin can be reached from its two adjoining sides. The
    // central strip can be served from either end of the aisle.
    const corners=[[[0,-1],[1,-1],[-1,0],[-1,1]],[[2,-1],[3,-1],[4,0],[4,1]],
      [[-1,1],[-1,2],[4,1],[4,2],[1,4],[2,4],[1,-1],[2,-1]],
      [[0,4],[1,4],[-1,2],[-1,3]],[[2,4],[3,4],[4,2],[4,3]]];
    return corners[i].map(d=>offset(s,f.cell,d)).filter(n=>n>=0);
  }
  const position=(i+.5)*spec.size[0]/f.sections.length;
  // Prefer the side of the counter nearest this particular compartment.
  return spec.points.slice().sort(([a],[b])=>Math.abs(a+.5-position)-Math.abs(b+.5-position))
    .map(([x,y])=>offset(s,f.cell,f.turn===90?[spec.size[1]-1-y,x]:[x,y])).filter(n=>n>=0);
}
export const blocked=s=>new Set(s.fixtures.flatMap(f=>footprint(s,f)));

function flood(s,from,walls) {
  if((!inside(s,from) && from!==serviceCell(s) && from!==threshold(s)) || walls.has(from)) return new Map();
  const parent=new Map([[from,null]]);
  for(const p of parent.keys()) {
    for(const n of neighbors(s,p)) if(!walls.has(n) && !parent.has(n)) parent.set(n,p);
  }
  return parent;
}
export function route(s,from,goals) {
  const tree=flood(s,from,blocked(s));
  const goal=[...tree.keys()].find(cell=>goals.includes(cell));
  const path=[];
  for(let n=goal;n!=null;n=tree.get(n)) path.push(n);
  return path.reverse();
}
const inside=(s,n)=>Number.isInteger(n) && n>=0 && n<s.columns*s.rows;
export function reachable(s,walls=blocked(s)) {
  const floor=flood(s,entrance(s),walls);
  floor.delete(serviceCell(s));
  floor.delete(threshold(s));
  return floor;
}
export const dirtCell=(s,d)=>Math.floor(d.y)*s.columns+Math.floor(d.x);
export const occupant=(s,cell)=>s.fixtures.find(f=>footprint(s,f).includes(cell))?.id;
export const rebuildIssue=s=>s.phase==='open'?'Сначала закройте магазин':
  s.customers.length?'Дождитесь выхода всех покупателей':'';

// The apron is linked ONLY through the doorway. The till stands to its
// right and has no walkable node or footprint of its own.
export const threshold=s=>entrance(s)+s.columns;
export const serviceCell=s=>threshold(s)+1;
export const registerCell=s=>serviceCell(s)+1;
export const queueCells=s=>[serviceCell(s),threshold(s),...reachable(s).keys()];

const error=(code,reason,obstacle)=>({ok:false,code,reason,obstacle});
const outside=()=>error('bounds','За границами зала');
function inspect(s) {
  const walls=new Set();
  for(const f of s.fixtures) {
    if(!Object.hasOwn(fixtures,f.type) || !fixtures[f.type].turns.includes(f.turn))
      return error('turn','Недопустимый поворот');
    if(f.cell===null) continue;
    if(!inside(s,f.cell)) return outside();
    for(const n of footprint(s,f)) {
      if(!inside(s,n)) return outside();
      if(walls.has(n)) return error('overlap','Пересечение с оборудованием',n);
      walls.add(n);
    }
  }
  if(walls.has(entrance(s))) return error('door','Перекрыт вход',entrance(s));

  // Links are bidirectional. Only customers' destinations must share the door's component.
  const floor=reachable(s,walls);

  for(const f of s.fixtures) {
    if(f.cell===null) continue;
    for(const [i,p] of f.sections.entries()) {
      if(!access(s,f,p).some(n=>floor.has(n))) {
        const [x,y]=xy(s,f.cell);
        return error('section',`Нет доступа к секции ${i+1} · ряд ${y+1}, место ${x+1}`,f.cell);
      }
    }
  }
  return {ok:true,reason:''};
}
export const validLayout=s=>inspect(s).ok;

// This is the single placement decision used by the board, preview and commit.
export function placement(s,{id,cell,turn=0}) {
  const issue=rebuildIssue(s);
  if(issue) return error('busy',issue);
  if(cell===null) return error('pick','Выберите место');
  if(!inside(s,cell)) return outside();
  if(id==='register') return error('fixed','Касса закреплена у выхода');
  const f=s.fixtures.find(p=>p.id===id);
  if(!f) return error('missing','Оборудование не найдено');
  return inspect({...s,fixtures:s.fixtures.map(p=>p===f?{...f,cell,turn}:p)});
}
export const canPlace=(s,options)=>placement(s,options).ok;
export function place(s, options) {
  const {id,cell,turn=0}=options;
  const result=placement(s,options);
  check(result.ok,result.reason);
  s.robot=null;
  Object.assign(s.fixtures.find(p=>p.id===id),{cell,turn});
}
export const defaultPlan=product=>({product,target:100,auto:false,priority:1,source:'default'});
export function assign(s,{id,product,all=false,defer=false,target=100,auto=!!s.gear.autoStock,priority=1,source='default'}) {
  const p=section(s,id);
  const f=owner(s,id);
  const plan={product,target,auto,priority,source};
  check(product===null || validPlan(s,f,p,plan),'Проверьте настройки и совместимость товара');
  const parts=all?f.sections.filter(q=>!product || validPlan(s,f,q,plan)):[p];
  check(defer || parts.every(q=>!q.lots.length || !product || q.product===product),
    'Сначала освободите секцию или выберите смену после продажи');
  for(const q of parts) {
    if(product) s.retail.plans[q.id]={...plan};
    else delete s.retail.plans[q.id];
  }
}
export function validPlan(s,f,p,a) {
  return a && Object.hasOwn(s.market.goods,a.product) && fits(f,p,a.product) &&
    positive(a.target) && a.target<=100 && [0,1,2].includes(a.priority) &&
    typeof a.auto==='boolean' && (!a.auto || !!s.gear.autoStock) &&
    ['default','store','cold','bag'].includes(a.source) &&
    (a.source!=='cold' || !!s.gear.coldRoom);
}
export function setPrice(s,{product,price}) {
  check(Object.hasOwn(s.market.goods,product) && !products[product].technical && positive(price) && price<=market.priceLimit,`Цена от 1 до ${market.priceLimit} ₽`);
  check(product!=='wheat' || price===1,'Закупщики пшеницы платят не более 1 ₽ за единицу');
  s.prices[product]=price;
}

// Cache reverse shortest-path trees by destination. Stock, payments and
// customer positions do not affect a route. Never serialize the cache.
let cached;
export function navigation(s) {
  const key=s.rows+'x'+s.columns+'|'+s.fixtures.filter(f=>f.cell!==null)
    .map(f=>f.type+':'+f.cell+':'+f.turn).join(',');
  if(cached?.key===key) return cached;
  const walls=blocked(s),floor=reachable(s,walls),trees=new Map();
  const size={rows:s.rows,columns:s.columns};
  const targets=new WeakMap();
  cached={key,floor,queue:[serviceCell(s),threshold(s),...floor.keys()],
    // A section has the same approach cell until the floor plan changes.
    target(state,section) {
      if(!targets.has(section)) {
        const f=owner(state,section.id);
        targets.set(section,access(size,f,section).find(cell=>floor.has(cell)));
      }
      return targets.get(section);
    },
    towards(from,to) {
      if(!trees.has(to)) {
        if(trees.size>=32) trees.delete(trees.keys().next().value);
        trees.set(to,flood(size,to,walls));
      }
      return trees.get(to).get(from);
    }};
  return cached;
}
