import { siteView } from './orchard.js';
import { trees } from '../data/trees.js';
import { currentArea } from './areas.js';
import { products } from '../data/products.js';
import { crops } from '../data/crops.js';
import { fixtures } from '../data/equipment.js';
import { used, available, capacity } from '../systems/storage.js';
import { supplyCount } from '../systems/inventory.js';
import { stage, ripe, thirsty } from '../systems/farming.js';
import { queue } from '../systems/customers.js';
import { cleanliness, stains, pattern } from '../systems/cleaning.js';
import { canPlace, dimensions, xy, width } from '../systems/shop.js';
import { clock } from '../systems/time.js';
import { screens, toolNames, btn, icon, control, rub, disabled } from './common.js';

export const mainPages=['garden','shop','crate','register','truck'];
export const hints={
  dig:'Выкопайте ямы на свободных местах',saplings:'Посадите саженцы в подготовленные ямы',
  uproot:'Выберите дерево для удаления',orchardPan:'Коснитесь дерева для подробностей',
  orchardWater:'Поливайте деревья с каплей. Рост происходит ночью',
  hoe:'Проведите мотыгой по грядкам',seeds:'Проведите семенами по подготовленной земле',
  water:'Полейте грядки с каплей. Затем завершите день',feed:'Внесите компост до созревания',
  spade:'Коснитесь грядки, чтобы очистить её',basket:'Соберите урожай и откройте рюкзак',
  cursor:'Нажмите на витрину, чтобы выложить товар',hand:'Коснитесь мусора или перетащите его на значок руки',
  broom:'Сметите пыль движением веника',mop:'Проведите по следам и пятнам',
  pan:'Двигайте сцену одним пальцем',gardenPan:'Двигайте поле. Коснитесь грядки для подробностей',
};
export function sidebar(s,ui) {
  const size=queue(s).length;
  return `<div class="brand">${icon('raptor')}<div>Raptor’s<small>Garden &amp; Market</small></div></div>
    <nav>${mainPages.map(id=>btn('go:'+id,icon(id)+`<span>${id==='garden'?'Хозяйство':screens[id]}</span>`+
      (id==='register' && size?`<b class="badge">${size}</b>`:'')+(id===ui.page?icon('arrow'):''),
      ui.page===id?'active':'')).join('')}</nav>
    <div class="side-base">${btn('menu',icon('more')+'Ещё','soft')}<div class="farmer"></div></div>`;
}
export function hud(s,ui) {
  const open=s.phase==='open',closing=s.phase==='closing',n=queue(s).length;
  const day=btn('end',icon('moon')+(closing?'Следующий день':'Завершить день'),'night',disabled(open||s.customers.length));
  return `<div class="numbers">
    <strong class="balance" title="Баланс">${icon('coin')}${rub(s.cash)}</strong>
    <span>${icon('sun')}День ${s.day}</span>
    <span>${icon('clock')}${clock(s)}</span>
    <span class="rep">${icon('star')}${s.rating.toFixed(1).replace('.',',')}</span>
    ${btn('go:register',icon('people')+n,'people '+(n?'waiting':''),'title="В очереди"')}
    ${control('fold','fold',ui.fold?'Показать смену':'Свернуть смену','fold')}
    ${control('menu','more','Ещё','more'+(s.unread?' unread':''))}
  </div><div class="shift">
    <span class="status ${open?'live':''}">${open?'Открыт':closing && s.customers.length?'Закрытие':'Закрыт'}</span>
    ${open?btn('close','Закрыть магазин','danger'):closing?
      (s.customers.length?btn('go:register','К кассе','primary'):''):btn('open',icon('play')+'Открыть магазин','primary')}
    ${open||s.customers.length?btn('pause',icon(s.paused?'play':'pause')+(s.paused?'Продолжить':'Пауза'),'soft'):day}
    ${control('news','bell','Уведомления',s.unread?'unread':'')}
    ${ui.embedded?control('exit','exit','Вернуться в SillyTavern'):''}
  </div>`;
}
export function bedView(b,i) {
  const c=crops[b.crop],ready=ripe(b);
  const label=`Грядка ${i+1} · ${c?c.name+' · ':''}${stage(b)}`;
  const phase=ready?'ripe':b.growth===0?'sown':b.growth<c.days/2?'new':'growing';
  const sprout=ready?icon(c.stages[2]):!b.growth?'<i class="grain"></i>':icon('sprout');
  return btn('bed:'+i,`<span class="soil"></span><span class="sign">${i+1}</span>
    ${c?`<span class="plants ${phase}">${sprout.repeat(6)}</span>
      <span class="crop-label">${icon(ready?'check':thirsty(b)?'drop':c.id)}<span class="crop-text">${c.name} ${b.growth}/${c.days}</span>${b.fed?icon('feed'):''}</span>`:
      !b.tilled?icon('plus','cross'):''}`,
    'bed'+(b.tilled?' tilled':'')+(b.water?' wet':'')+(ready?' ready':'')+(b.fed?' fed':'')+(thirsty(b)?' dry':''),
    `title="${label}" aria-label="${label}"`);
}
export function tools(s,ui) {
  const shop=ui.page==='shop';
  if(shop && ui.moving) {
    const f=s.fixtures.find(p=>p.id===ui.moving.id);
    return `<div class="move-bar">${btn('cancelPlace','Отмена','soft')}
      ${f && fixtures[f.type].turns.length>1?btn('turn','Повернуть','soft'):''}
      ${btn('confirmPlace','Поставить','primary',disabled(!canPlace(s,ui.moving)))}</div>`;
  }
  const stock=trees[ui.species]?.stock;
  const counts={saplings:stock?supplyCount(s,stock):null,feed:supplyCount(s,'fertilizer'),seeds:ui.seed?supplyCount(s,ui.seed):null,
    shelf:s.fixtures.some(f=>f.cell===null)?s.fixtures.filter(f=>f.cell===null).length:null};
  const area=currentArea(ui);
  const items=area.spec.tools.map((id,i)=>{
    const active=!area.pan && id===area.tool;
    return btn('tool:'+id,`<kbd>${i+1}</kbd>${icon(id==='seeds' && ui.seed?ui.seed:id==='saplings' && stock?stock:id)}
    <span>${toolNames[id]}</span>${counts[id]==null?'':`<b class="counter">${counts[id]}</b>`}`,
    'tool'+(active?' selected':''),`aria-pressed="${active}" title="${toolNames[id]}"`);
  });
  return `<div class="toolbar">${items.join('')}</div>
    ${btn('bag',icon('bag')+`<span>${used(s.bag)}/${capacity(s,'bag')}</span>`,'tool pack','title="Рюкзак"')}`;
}
export function display(f,s,open=false,selected=null) {
  const spec=fixtures[f.type];
  const parts=f.sections.map((p,i)=>{
    const qty=used(p.lots), n=p.lots.reduce((a,l)=>a+available(l),0);
    const markers=spec.layout==='bins'?6:open?8:4;
    const pile=p.product?icon(products[p.product].icon).repeat(Math.ceil(n/p.capacity*markers)):'';
    const item=p.product?products[p.product]?.name:'Пусто';
    if(!open) return '<span class="mini-pile">'+pile+'</span>';
    return `<div class="slot ${p.id===selected?'chosen':''}" data-slot="${p.id}">
      ${btn('part:'+p.id,`<span class="fruit-pile">${pile||icon(qty?'lock':'plus')}</span>
        <span class="qty">${n}/${p.capacity}${n<qty?' · '+icon('lock')+(qty-n):''}</span>`,
        'pick',`aria-label="Секция ${i+1} · ${item}"`)}
      ${p.product?btn('price:'+p.product,rub(s.prices[p.product]),'tag'):''}
    </div>`;
  }).join('');
  return `<span class="cabinet ${f.type} ${spec.layout} ${open?'large':''}"><img draggable="false" alt="" src="${open?spec.open:spec.sprite}">
    <span class="bays">${parts}</span></span>`;
}
function coords(s,cell,[w,h]=[1,1]) {
  const [x,y]=xy(cell);
  return `left:${100*x/width}%;top:${100*y/s.rows}%;width:${100*w/width}%;height:${100*h/s.rows}%`;
}
const register='<img alt="Касса" draggable="false" src="assets/shop/register.svg">';
export function furniture(s) {
  return btn('go:register',register,'furniture till',`style="${coords(s,s.register)}"`)+
    s.fixtures.filter(f=>f.cell!==null).map(f=>btn('fixture:'+f.id,display(f,s),
      'furniture'+(f.turn?' sideways':''),`aria-label="${fixtures[f.type].name}" style="${coords(s,f.cell,dimensions(f))}"`)).join('');
}
export function preview(s,ui) {
  const m=ui.moving;
  if(!m) return '';
  const f=s.fixtures.find(p=>p.id===m.id);
  const dims=f?dimensions({...f,turn:m.turn}):[1,1];
  return Array.from({length:width*s.rows},(_,i)=>btn('position:'+i,icon('plus'),
    'position '+(canPlace(s,{...m,cell:i})?'valid':'invalid'),`style="${coords(s,i)}" aria-label="Место ${i+1}"`)).join('')+
    (m.cell===null?'':`<div class="furniture preview ${canPlace(s,m)?'valid':'invalid'} ${m.turn?'sideways':''}" style="${coords(s,m.cell,dims)}">${f?display(f,s):register}</div>`);
}
export function updatePeople(s) {
  const layer=document.querySelector('.people-layer');
  if(!layer) return;
  for(const old of [...layer.children]) if(!s.customers.some(c=>old.id==='guest'+c.id)) old.remove();
  for(const c of s.customers) {
    let sprite=document.getElementById('guest'+c.id);
    if(!sprite) {
      sprite=document.createElement('span');
      sprite.id='guest'+c.id;
      sprite.className='guest';
      sprite.innerHTML='<i></i><b></b>';
      sprite.firstChild.style.backgroundPosition=(c.id%2)*100+'% '+(Math.floor(c.id/2)%2)*100+'%';
      layer.append(sprite);
    }
    const [x,y]=xy(c.cell);
    sprite.style.transform=`translate(${x*100}%,${y*100}%)`;
    sprite.style.transitionDuration=0.8/s.settings.speed+'s';
    sprite.style.zIndex=String(2+y);
    const badge=c.stage==='queue'?String(queue(s).indexOf(c)+1):c.request?icon(c.request.product):'';
    patch(sprite.lastChild,badge);
  }
}
export function patch(el,html) {
  if(el && el.lastMarkup!==html) {el.innerHTML=html;el.lastMarkup=html;}
}
export function updateDirt(s) {
  const layer=document.querySelector('.debris-layer');
  if(!layer) return;
  for(const old of [...layer.children]) if(!s.dirt.some(d=>old.id==='dirt'+d.id)) old.remove();
  for(const d of s.dirt) {
    let el=document.getElementById('dirt'+d.id);
    if(!el) {
      el=document.createElement('span');
      el.id='dirt'+d.id;
      el.className='debris '+d.type;
      el.title=stains[d.type].name;
      el.style.left=100*d.x/width+'%';
      el.style.top=100*d.y/s.rows+'%';
      el.innerHTML=pattern(d.type).map(([x,y])=>
        `<span style="left:${x*100}%;top:${y*100}%">${icon(d.type)}</span>`).join('');
      layer.append(el);
    }
    d.parts.forEach((value,i)=>{
      const part=el.children[i];
      if(part.level!==value) {
        part.style.opacity=value;
        part.level=value;
      }
    });
  }
}
// Keep area-specific markup separate from the shared camera, effects and controls.
function territories(s,ui) {
  const tabs=Object.values(ui.areas).filter(a=>a.spec.label).map(({id,spec})=>{
    const locked=spec.requires && !s.levels[spec.requires];
    return btn('area:'+id,icon(locked?'lock':id)+spec.label,'territory',
      `aria-label="${screens[id]}${locked?' · открыть в закупках':''}" aria-pressed="${ui.farmArea===id}"`);
  });
  return '<div class="territories" role="group" aria-label="Хозяйство">'+tabs.join('')+'</div>';
}
const boards={
  orchard:s=>`<div class="board">${s.orchard.map(siteView).join('')}</div>`,
  garden:s=>`<div class="board">${s.beds.map(bedView).join('')}</div>`,
  shop:s=>`<div class="board" data-rows="${s.rows}" style="--rows:${s.rows};--cols:${width}">
    <div class="threshold"></div><div class="fittings"></div><div class="debris-layer"></div>
    <div class="people-layer"></div><div class="blueprint"></div></div>`,
};
export function scene(s,ui) {
  const {id,spec}=currentArea(ui);
  return `<section class="scene ${id}">
    <div class="viewport"><div class="world">
      <div class="scenery" aria-hidden="true" style="--cut:${spec.edge};--rim-cut:${spec.foot}">
        <div class="surface"></div><div class="horizon"></div><div class="edge"></div>
      </div>
      ${boards[id](s,ui)}
    </div></div>
    <div class="scene-hud">
      ${spec.label?territories(s,ui):`<div class="place">${icon('pin')}${screens[id]}<small id="purity">Чистота ${cleanliness(s)}%</small></div>`}
      <div class="view-controls">
        ${btn('pan',icon('pan')+'Камера','pan','aria-pressed="false"')}
        <div class="zoom">${control('zoom:-1','minus','Уменьшить')}${btn('zoom:0','100%','','title="Исходный масштаб"')}${control('zoom:1','plus','Увеличить')}</div>
        ${control('hint','help','Подсказка')}
      </div>
    </div>
    <div class="dock"></div>
  </section>`;
}
