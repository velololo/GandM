import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../systems/engine.js';
import { install, upgrade } from '../systems/progression.js';
import { put, move } from '../systems/inventory.js';
import { nextDay } from '../systems/time.js';
import { fresh, sources, contract, complete } from '../systems/contracts.js';
import { warehouse } from '../ui/stock.js';
import { dispatchArea } from '../ui/contracts.js';

test('15 chilled plums with 1.75 days left are explained, exactly 2 days passes',()=>{
  const s=createGame(48);
  while(s.day<8) nextDay(s);
  s.cash=s.turnover=50000;
  for(const id of ['potato','orchard','tree-plum']) upgrade(s,{id});
  install(s,'coldRoom',1);
  put(s,'cold','plum',s.day,15,150);
  nextDay(s);
  const view=()=>warehouse(s,{stockPages:{}});
  assert.match(view(),/В камере 15 дн. · Без охлаждения 3,75 дн./);
  move(s,{from:'cold',to:'bag',id:s.cold[0].id,quantity:15});
  nextDay(s);
  nextDay(s);
  const line={product:'plum',quantity:219,minLife:2,payment:4993};
  const order={id:++s.sequence,status:'active',client:'Колос',due:s.day,lines:[line],
    lots:[{id:++s.sequence,product:'plum',quantity:216,age:0,cost:21600,day:s.day,reserved:0}]};
  s.contracts.push(order);
  assert.match(view(),/Осталось 1,75 дн./);
  assert.equal(sources(s,line).length,0);
  assert.match(dispatchArea(s,order),/Не проходит по свежести.*15 шт.*Не хватает.*3 шт/);
  put(s,'store','plum',s.day-2,3,300);
  assert.ok(fresh(s.store[0],line));
  contract(s,{id:order.id,action:'prepare'});
  assert.ok(complete(order));
  assert.equal(s.bag[0].quantity,15);
});
