import { start, market } from '../data/balance.js';
import { products } from '../data/products.js';
import { fixtures } from '../data/equipment.js';
import { check, nextID, positive } from './utils.js';

export function fixture(s,type,cell=null) {
  return {id:nextID(s),type,cell,turn:0,sections:fixtures[type].sections.map(({capacity})=>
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
  return !!products[product] && !!rule?.allowed.includes(products[product].category);
}
export const width=start.columns;
export const entrance=s=>(s.rows-1)*width+Math.floor(width/2);
export const xy=cell=>[cell%width,Math.floor(cell/width)];
export const point=cell=>xy(cell).map(v=>v+.5);
function index(s,x,y) {
  return x>=0 && x<width && y>=0 && y<s.rows ? y*width+x : -1;
}
function offset(s,cell,[dx,dy]) {
  const [x,y]=xy(cell);
  return index(s,x+dx,y+dy);
}
const directions=[[0,-1],[-1,0],[1,0],[0,1]];
export const neighbors=(s,cell)=>directions.map(d=>offset(s,cell,d)).filter(n=>n>=0);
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
  const position=(i+.5)*spec.size[0]/f.sections.length;
  // Prefer the side of the counter nearest this particular compartment.
  return spec.points.slice().sort(([a],[b])=>Math.abs(a+.5-position)-Math.abs(b+.5-position))
    .map(([x,y])=>offset(s,f.cell,f.turn===90?[-y,x]:[x,y])).filter(n=>n>=0);
}
export const blocked=s=>new Set([s.register,...s.fixtures.flatMap(f=>footprint(s,f))]);

function flood(s,from,walls) {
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
export function queueCells(s) {
  const walls=blocked(s);
  const head=neighbors(s,s.register).find(p=>!walls.has(p));
  if(head===undefined) return [];
  const path=route(s,head,[entrance(s)]);
  return [...new Set([...path,...flood(s,head,walls).keys()])];
}
export function validLayout(s) {
  const cells=[s.register,...s.fixtures.flatMap(f=>footprint(s,f))];
  const walls=new Set(cells);
  if(walls.size!==cells.length || walls.has(entrance(s)) ||
    cells.some(n=>!Number.isInteger(n)||n<0||n>=width*s.rows)) return false;
  const floor=flood(s,entrance(s),walls);
  return floor.size+walls.size===s.rows*width && neighbors(s,s.register).some(n=>floor.has(n)) &&
    s.fixtures.every(f=>fixtures[f.type]?.turns.includes(f.turn) && (f.cell===null ||
      f.sections.every(p=>access(s,f,p).some(n=>floor.has(n)))));
}
export function canPlace(s,{id,cell,turn=0}) {
  if(s.phase==='open'||s.customers.length||!Number.isInteger(cell)||cell<0||cell>=width*s.rows) return false;
  const f=s.fixtures.find(f=>f.id===id);
  if(id!=='register' && !f) return false;
  const moved={...f,cell,turn};
  const cells=f?footprint(s,moved):[cell];
  if(s.dirt.some(d=>cells.includes(Math.floor(d.y)*width+Math.floor(d.x)))) return false;
  return validLayout({...s,register:f?s.register:cell,fixtures:s.fixtures.map(p=>p===f?moved:p)});
}
export function place(s, options) {
  const {id,cell,turn=0}=options;
  check(canPlace(s,options),'Выберите свободное чистое место с проходом к кассе и товару');
  if(id==='register') s.register=cell;
  else Object.assign(s.fixtures.find(p=>p.id===id),{cell,turn});
}
export function assign(s,{id,product}) {
  const p=section(s,id);
  check(!p.lots.length && (product===null || s.market.goods[product] && fits(owner(s,id),p,product)),'Проверьте совместимость и освободите секцию');
  p.product=product;
}
export function setPrice(s,{product,price}) {
  check(Object.hasOwn(s.market.goods,product) && positive(price) && price<=market.priceLimit,`Цена от 1 до ${market.priceLimit} ₽`);
  s.prices[product]=price;
}
