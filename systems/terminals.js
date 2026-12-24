import { retail } from '../data/balance.js';
import { check } from './utils.js';

const cfg=retail.terminal;
export const laneCapacity=1+cfg.waiting;
export const duration=c=>cfg.start+c.basket.length*cfg.scan+cfg[c.method];
export const laneOf=(s,c)=>s.terminals.find(t=>t.line.includes(c.id));
export const guests=(s,t)=>t.line.map(id=>s.customers.find(c=>c.id===id));
export function progress(s,t) {
  const c=guests(s,t)[0];
  const phase=!c?t.enabled?'Свободна':'Отключена':!t.elapsed?'Подход':
    t.elapsed<=cfg.start?'Начало':t.elapsed<=cfg.start+c.basket.length*cfg.scan?'Сканирование':
    c.method==='card'?'Оплата картой':'Наличные';
  return {phase,total:c?duration(c):1,active:!!t.elapsed};
}
export function enqueue(s,c) {
  let best,delay=Infinity;
  for(const t of s.terminals) {
    if(!t.enabled || t.line.length>=laneCapacity) continue;
    const time=guests(s,t).reduce((n,g)=>n+duration(g),-t.elapsed);
    if(time<delay) {best=t;delay=time;}
  }
  if(best) best.line.push(c.id);
  return !!best;
}
// Terminal lines hold references only. The original ticket, basket and
// remaining patience stay on the customer, including after a shutdown.
export function rebalance(s) {
  if(!s.terminals.some(t=>t.enabled && t.line.length<laneCapacity)) return;
  const waiting=s.customers.filter(c=>c.ticket && !c.scanned && !laneOf(s,c))
    .sort((a,b)=>a.left-b.left || a.ticket-b.ticket);
  for(const c of waiting) {
    if(!enqueue(s,c)) break;
    s.stats.transfers++;
  }
}
export function toggleTerminal(s,{id}) {
  const t=s.terminals.find(x=>x.id===id);
  check(t);
  t.enabled=!t.enabled;
  if(!t.enabled) {
    s.stats.transfers+=t.line.splice(t.elapsed?1:0).length;
  }
  rebalance(s);
}
