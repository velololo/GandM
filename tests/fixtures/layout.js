// Appended to the served app module by browser tests only. Do not write
// oversized test gardens or baskets to localStorage or change game limits.
import { upgrade as testUpgrade } from '../systems/progression.js';
import { nextDay as testNext } from '../systems/time.js';
import { trees as testTrees } from '../data/trees.js';
import { validate as testValidate } from '../systems/save.js';
import { arrive } from '../systems/customers.js';
import { fixture, queueCells, sections } from '../systems/shop.js';
import { put } from '../systems/inventory.js';
import { nextID } from '../systems/utils.js';
import { emptyBed } from '../systems/farming.js';

function mountTestState(state,page) {
  clearInterval(timer);
  clearTimeout(toastTimer);
  $('#notice').replaceChildren();
  save=null;
  broken=false;
  screen.replaceChildren();
  game.state=state;
  game.state.settings.volume=0;
  ui=initialUI();
  go(page);
}

function tillFixture(n,animations,keys=Object.keys(crops).filter(key=>!['sugarBeet','wheat'].includes(key))) {
  const state=createGame(22);
  state.phase='closing';
  state.settings.animations=animations;
  state.fixtures.push(fixture(state,'shelf',0),fixture(state,'shelf',4));
  state.gear.shelf=state.fixtures.length;
  const slots=sections(state);
  if(keys.includes('apple')) {
    state.turnover=500;
    testNext(state);
    testNext(state);
    testUpgrade(state,{id:'potato'});
    testUpgrade(state,{id:'orchard'});
    state.phase='closing';
  }
  const baskets=[Array.from({length:n},(_,i)=>keys[i%keys.length]),[keys[0]]];
  keys.forEach((product,i)=>{
    const qty=baskets.flat().filter(id=>id===product).length;
    if(qty) put(state,slots[i].id,product,state.day,qty,qty*100);
  });
  baskets.forEach((products,i)=>{
    arrive(state);
    const c=state.customers.at(-1);
    Object.assign(c,{capacity:products.length,budget:100000,cell:queueCells(state)[i],
      ticket:nextID(state),stage:'queue',method:i?'card':'cash'});
    c.basket=products.map(product=>{
      const part=slots[keys.indexOf(product)];
      const lot=part.lots[0];
      lot.reserved++;
      return {unit:nextID(state),section:part.id,lot:lot.id,product,price:state.prices[product]};
    });
    if(!i) c.tender=total(c)+5;
  });
  mountTestState(state,'register');
}

const rectangles=nodes=>nodes.map(el=>{
  const {x,y,width,height}=el.getBoundingClientRect();
  return [x,y,width,height];
});
let original;
window.layoutTest={
  till:tillFixture,
  orchard(full=false) {
    const s=createGame(22);
    s.cash=200000;
    s.turnover=12000;
    while(s.day<18) testNext(s);
    testUpgrade(s,{id:'potato'});
    if(full) {
      for(const id of ['orchard','tree-pear','tree-plum','tree-cherry','tree-peach','tree-raspberry','tree-currant','tree-blueberry','tree-apricot',
        ...Array(4).fill('orchardLand'),...Array(14).fill('orchardSlot')]) testUpgrade(s,{id});
      const types=Object.values(testTrees);
      s.orchard.forEach((p,i)=>{
        if(i>22) return;
        const t=types[i%types.length];
        const progress=i<5?t.days:[1,0,t.days-3,t.days-2,t.days-1,t.days][(i-5)%6];
        Object.assign(p,{tilled:true,tree:t.id,progress,age:progress});
      });
      s.orchard[23].tilled=true;
    }
    testValidate(s);
    mountTestState(s,'garden');
  },
  validate:()=>testValidate(game.state),
  garden(n) {
    const s=createGame(44);
    s.beds=Array.from({length:n},()=>emptyBed());
    mountTestState(s,'garden');
  },
  shop(rows) {
    const s=createGame(44);
    s.rows=rows;
    mountTestState(s,'shop');
  },
  put,
  state:()=>game.state,
  head:()=>queueHead(game.state),
  action,
  notify:()=>toast('Повторное сообщение'),
  saveError() {
    save={save(){throw Error('Сохранение недоступно');}};
    persist();
  },
  tick(n=1) {
    for(let i=0;i<n;i++) game.tick();
    render();
  },
  measure(selector) {
    const nodes=[...document.querySelectorAll(selector)];
    if(!nodes.length) throw Error('Missing '+selector);
    return rectangles(nodes);
  },
  remember(selector) {
    original=[...document.querySelectorAll(selector)];
    return rectangles(original);
  },
  read() {
    if(original.some(el=>!el.isConnected)) throw Error('Replaced a fixed element');
    return rectangles(original);
  },
  checkWidth() {
    for(const el of document.querySelectorAll('html,body,#game,#hud,#screen,.scene,.page,.card,nav,.monitor,.account,.receipt,.bill-lines,.drawer,.worktop,.groups,.subgroups,.groups button')) {
      if(el.scrollWidth>el.clientWidth+1) throw Error('Overflow '+(el.id || el.className || el.tagName)+' '+el.scrollWidth+' / '+el.clientWidth);
    }
  }
};
