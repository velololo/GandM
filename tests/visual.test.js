import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../systems/engine.js';
import { arrive } from '../systems/customers.js';
import { updatePeople } from '../ui/scene.js';

test('shopper walk follows actual position, speed, direction and animation setting', () => {
  const s=createGame(22);
  arrive(s);
  const c=s.customers[0];
  const layer={classList:{toggle(){}},children:[],append(el){this.children.push(el)}};
  const document={
    hidden:false,
    querySelector(selector){return selector==='.people-layer'?layer:null},
    getElementById(id){return layer.children.find(el=>el.id===id)},
    createElement(){
      const classes=new Set(),props={};
      const el={style:{setProperty(k,v){props[k]=v}},props,dataset:{},lastChild:{},
        classList:{toggle(k,v){if(v)classes.add(k);else classes.delete(k)},contains(k){return classes.has(k)}},
        remove(){layer.children.splice(layer.children.indexOf(el),1)}};
      return el;
    }
  };
  const old=globalThis.document;globalThis.document=document;
  try {
    c.cell=1;updatePeople(s);
    const el=layer.children[0];
    assert.equal(el.dataset.walk,undefined);
    assert.equal(el.props['--shopper-row'],c.id%4*100/3+'%');
    updatePeople(s);assert.equal(el.dataset.walk,undefined);
    c.cell=2;updatePeople(s);assert.equal(el.dataset.walk,'a');
    assert.equal(el.classList.contains('face-left'),false);
    updatePeople(s);assert.equal(el.dataset.walk,'a');
    c.cell=1;s.settings.speed=2;updatePeople(s);
    assert.equal(el.dataset.walk,'b');assert.equal(el.props['--travel'],'0.4s');
    assert.equal(el.classList.contains('face-left'),true);
    s.settings.animations=false;c.cell=2;updatePeople(s);
    assert.equal(el.dataset.walk,undefined);
    s.settings.animations=true;s.paused=true;c.cell=1;updatePeople(s);
    assert.equal(el.dataset.walk,undefined);
    s.paused=false;
    for(let i=1;i<20;i++) arrive(s);
    c.cell=2;updatePeople(s);assert.equal(el.dataset.walk,'loop');
    c.cell=3;updatePeople(s);assert.equal(el.dataset.walk,'loop');
    updatePeople(s);assert.equal(el.dataset.walk,undefined);
    s.customers=[];updatePeople(s);assert.equal(layer.children.length,0);
  } finally {globalThis.document=old}
});

test('new orchard assets retain all game stage IDs and distinct crop and jam art',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  for(const id of ['raspberry','currant','blueberry','apricot','orange']){
    const tree=read('assets/orchard/'+id+'.svg');
    for(const stage of ['young','growing','adult','bloom','forming','ripe','bough','fruit'])
      assert.match(tree,new RegExp('id="'+stage+'"'));
    assert.match(tree,/<use href="#bough"/);
  }
  const sweet=read('assets/sweet.svg');
  for(const id of ['strawberry','raspberry','currant','blueberry','apple','pear','plum','cherry','peach','apricot','pumpkin']){
    assert.match(sweet,new RegExp('id="'+id+'Jam"'));
    assert.match(sweet,new RegExp('href="#jamFruit-'+id+'"'));
  }
  assert.match(sweet,/id="sugarBeet"/);
  assert.match(read('ui/scene.css'),/people-walk\.webp/);
});

test('floor display cache follows stock, reservations, labels and pricing',async()=>{
  const {display}=await import('../ui/scene.js');
  const {fixture}=await import('../systems/shop.js');
  const s=createGame(22);
  for(const type of ['deepBin','shelf']) {
    const f=fixture(s,type,0),p=f.sections[0];
    const verify=()=>assert.equal(display(f,s),display(structuredClone(f),s));
    verify();
    s.retail.labels=true;
    s.retail.plans[p.id]={product:'radish',auto:true};
    verify();
    p.product='radish';
    p.lots.push({quantity:10,reserved:0,product:'radish'});
    verify();
    p.lots[0].reserved=9;
    verify();
    p.lots[0].quantity=9;
    verify();
    s.prices.radish=100;
    verify();
    p.promo={product:'radish',percent:20,until:s.day};
    verify();
    s.retail.enabled=true;
    verify();
    s.retail.labels=false;
    verify();
    assert.match(display(f,s,true,p.id),/slot chosen/);
  }
});
