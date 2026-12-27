import { events, monthDays } from '../data/events.js';
import { products, baseId } from '../data/products.js';

export const calendar=()=>structuredClone(events);
export const dateOf=day=>({month:Math.ceil(day/monthDays),date:1+(day-1)%monthDays});
export function eventAt(s,day=s.day) {
  const {date}=dateOf(day);
  return s.calendar.find(e=>e.day<=date && date<e.day+e.days);
}
export function category(id) {
  const p=products[baseId(id)];
  if(p.category==='pasta' || p.category==='bakery') return 'flour';
  if(p.category==='oil' || p.category==='drink') return 'preserve';
  return p.source==='garden' && p.category!=='berry' && p.category!=='cereal'?'vegetable':p.category;
}
