// Fixed starting stock and market. Player scans one object or pays per tick.
import assert from 'node:assert/strict';
import { store } from './fixtures/retail.js';
import { open, tick, ticking } from '../systems/time.js';
import { queueHead } from '../systems/customers.js';
import { scan, pay } from '../systems/checkout.js';
import { decode, validate } from '../systems/save.js';
import { laneCapacity } from '../systems/terminals.js';
import { contents } from '../systems/storage.js';
import { sections } from '../systems/shop.js';

const quantity=s=>contents([...s.store,...s.cold,...sections(s).flatMap(p=>p.lots)]);
function shift(start,seed) {
  let s=structuredClone(start);
  s.rng=seed;
  const cash=s.cash,n=quantity(s);
  open(s);
  let peak=0,steps=0;
  while(ticking(s)) {
    assert.ok(++steps<1000);
    tick(s);
    peak=Math.max(peak,s.customers.filter(c=>c.ticket).length);
    assert.ok(s.terminals.every(t=>t.line.length<=laneCapacity));
    const c=queueHead(s);
    if(c) {
      if(c.scanned<c.basket.length) scan(s,{id:c.id,index:c.scanned});
      else pay(s,{id:c.id});
    }
    if(steps%60===0) s=decode(JSON.stringify(s));
  }
  validate(s);
  const e=s.stats;
  assert.equal(e.visitors,e.served+e.lost);
  assert.equal(s.cash-cash,e.revenue/100);
  assert.equal(n-quantity(s),e.retailUnits);
  return {visitors:e.visitors,peak,served:e.served,self:e.selfServed,queueLost:e.queueLost,
    units:e.retailUnits,packs:e.retailPacks,rubles:e.revenue/100};
}
for(const fair of [false,true]) {
  const result=[];
  for(const [count,small] of [[6,true],[0,false],[1,false],[3,false],[6,false]]) {
    const base=store(count,fair,small);
    const runs=[19,36,53,70,87].map(seed=>shift(base,seed));
    const avg=Object.fromEntries(Object.keys(runs[0]).map(k=>[k,runs.reduce((n,r)=>n+r[k],0)/runs.length]));
    result.push({fixtures:base.fixtures.length,count,...avg});
  }
  console.log(fair?'Fair':'Normal');
  console.table(result);
  assert.ok(result[4].rubles>result[0].rubles && result[4].rubles>result[2].rubles && result[2].rubles>result[1].rubles);
  if(fair) assert.ok(result[1].peak>=30);
}
