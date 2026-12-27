import { weather } from '../systems/weather.js';
import { modeBar } from './management.js';
import { escape } from './common.js';
import { workshops, productionFloor, machineBar } from './factory.js';
import { machine } from '../systems/factory.js';
import { machines } from '../data/factory.js';
import { dateOf } from '../systems/calendar.js';
import { offer } from '../systems/promotions.js';
import { laneCapacity } from '../systems/terminals.js';
import { units, volume } from '../data/products.js';
import { houseById } from '../systems/ranch.js';
import { paddock, interior } from './ranch.js';
import { buildings } from '../data/ranch.js';
import { siteView } from './orchard.js';
import { trees } from '../data/trees.js';
import { currentArea, visibleTools } from './areas.js';
import { products } from '../data/products.js';
import { crops } from '../data/crops.js';
import { fixtures } from '../data/equipment.js';
import { used, available, capacity } from '../systems/storage.js';
import { supplyCount } from '../systems/inventory.js';
import { stage, ripe, thirsty } from '../systems/farming.js';
import { queue } from '../systems/customers.js';
import { cleanliness, stains, pattern } from '../systems/cleaning.js';
import { dimensions, xy, registerCell, entrance, threshold, blocked, dirtCell, footprint } from '../systems/shop.js';
import { coords, register, rebuildBar } from './rebuild.js';
import { clock } from '../systems/time.js';
import { screens, toolNames, btn, icon, control, rub, disabled } from './common.js';

export const mainPages=['garden','shop','crate','register','truck'];
export const hints={
  composting:'Коснитесь отсека, чтобы внести 3 навоза. Через два дня коснитесь снова для сбора',
  factory:'Установите станок на площадке. Коснитесь станка и загрузите сырьё в свободный слот.',
  yard:'Нажмите на площадку для установки или переноса постройки. Коснитесь здания для входа',
  ranchPan:'Перемещайте сцену. Отключите камеру для ухода',
  ration:'Проведите по кормушкам. Коснитесь животного для осмотра',
  drink:'Проведите по поилкам, чтобы налить воду',gather:'Проведите по гнёздам с яйцами',
  milk:'Коснитесь коровы или козы и нажмите «Доить» трижды',
  clean:'Проведите по стойлам. Навоз поступит в запас для компоста',inspect:'Коснитесь животного для осмотра или переселения',
  dig:'Выкопайте ямы на свободных местах',saplings:'Посадите саженцы в подготовленные ямы',
  uproot:'Выберите дерево для удаления',orchardPan:'Коснитесь дерева для подробностей',
  orchardWater:'Поливайте деревья с каплей. Рост происходит ночью',
  hoe:'Проведите мотыгой по грядкам',seeds:'Проведите семенами по подготовленной земле',
  water:'Полейте грядки с каплей. Затем завершите день',feed:'Внесите компост до созревания',
  spade:'Коснитесь грядки, чтобы очистить её',basket:'Соберите урожай и откройте рюкзак',
  rebuild:'Выберите объект и место или перетащите его. Проверьте позицию и нажмите «Поставить»',
  cursor:'Нажмите на витрину, чтобы выложить товар',hand:'Коснитесь мусора или перетащите его на значок руки',
  broom:'Сметите пыль движением веника',mop:'Проведите по следам и пятнам',
  pan:'Листайте зал вертикально. Влево и вправо — ползунком под залом. Отключите камеру для работы инструментом',gardenPan:'Двигайте поле. Коснитесь грядки для подробностей',
};
export function sidebar(s,ui,size=queue(s).length) {
  return `<div class="brand">${icon('raptor')}<div>Raptor’s<small>Garden &amp; Market</small></div></div>
    <nav>${mainPages.map(id=>btn('go:'+id,icon(id)+`<span>${id==='garden'?'Хозяйство':screens[id]}</span>`+
      (id==='register' && size?`<b class="badge">${size}</b>`:'')+(id===ui.page?icon('arrow'):''),
      ui.page===id?'active':'')).join('')}</nav>
    <div class="side-base">${btn('menu',icon('more')+'Ещё','soft')}<div class="farmer"></div></div>`;
}
export function hud(s,ui,n=queue(s).length) {
  const open=s.phase==='open',closing=s.phase==='closing';
  const day=btn('end',icon('moon')+(closing?'Следующий день':'Завершить день'),'night',disabled(open||s.customers.length));
  return `<div class="numbers">
    <strong class="balance" title="Баланс">${icon('coin')}${rub(s.cash)}</strong>
    <span>${weather(s.day).mud===1?icon('sun'):weather(s.day).name.split(' ')[0]}День ${s.day}</span>
    <span class="game-clock">${icon('clock')}${clock(s)}</span>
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
  const label=`Грядка ${i+1} · ${c?c.name+' · ':''}${stage(b)}`+(b.assigned?' · далее '+crops[b.assigned].name:'');
  const phase=ready?'ripe':b.growth===0?'sown':b.growth<c.days/2?'new':'growing';
  const sprout=['sugarBeet','wheat','sunflower'].includes(c?.id)?icon(c.stages[ready?2:b.growth?1:0]):ready?icon(c.stages[2]):!b.growth?'<i class="grain"></i>':icon('sprout');
  return btn('bed:'+i,`<span class="soil"></span><span class="sign">${i+1}</span>
    ${b.assigned?icon(b.assigned,'assignment'+(c?' future':'')):''}
    ${c?`<span class="plants ${phase}">${sprout.repeat(6)}</span>
      <span class="crop-label">${icon(ready?'check':thirsty(b)?'drop':c.id)}<span class="crop-text">${c.name} ${b.growth}/${c.days}</span>${b.fed?icon('feed'):''}</span>`:
      !b.tilled?icon('plus','cross'):''}`,
    'bed'+(b.tilled?' tilled':'')+(b.water?' wet':'')+(ready?' ready':'')+(b.fed?' fed':'')+(thirsty(b)?' dry':''),
    `title="${label}" aria-label="${label}"`);
}
export function tools(s,ui) {
  if(ui.mode) return modeBar(ui);
  const shop=ui.page==='shop';
  if(shop && ui.areas.shop.tool==='rebuild') return rebuildBar(s,ui.moving);
  const stock=trees[ui.species]?.stock;
  const counts={saplings:stock?supplyCount(s,stock):null,feed:supplyCount(s,'fertilizer'),seeds:ui.seed?supplyCount(s,ui.seed):null,
    shelf:s.fixtures.some(f=>f.cell===null)?s.fixtures.filter(f=>f.cell===null).length:null};
  const area=currentArea(ui);
  if(area.id==='workroom') return machineBar(s,ui);
  if(area.id==='factory') return `<div class="yard-dock">
    ${btn('category:factory','Цеха','soft')}${btn('autoBoard',s.factory.mode==='button'?'Правила':'Авто','soft')}${s.factory.mode==='button'?btn('distributeStock','Распределить','primary'):''}${btn('category:packaging','Тара','soft')}
    ${btn('bag',icon('bag')+used(s.bag)+'/'+capacity(s,'bag'),'soft')}</div>`;
  const building=houseById(s,ui.houseId),price=buildings[area.id]?.prices?.[building?.level];
  if(area.id==='composter') return `<div class="yard-dock">
    <strong>${icon('manure')} ${s.ranch.manure} · ${icon('feed')} ${counts.feed}</strong>
    ${btn('process:load','Заполнить','soft')}${btn('process:collect','Забрать всё','soft')}
    ${price?btn('upgradeHouse','Расширить · '+rub(price),'soft'):''}</div>`;
  if(area.id==='ranch') return `<div class="yard-dock">
    <strong>${icon('manure')} ${s.ranch.manure} · ${icon('feed')} ${counts.feed}</strong>
    ${btn('category:livestock','Постройки и животные','soft')}
    ${btn('category:fodder',icon('hay')+'Корма','soft')}</div>`;
  if(['coop','barn','pigsty'].includes(area.id)) {
    counts.ration=supplyCount(s,area.id==='coop'?'grain':area.id==='pigsty'?'pigFeed':'hay');
    counts.clean=s.ranch.manure;
  }
  const items=visibleTools(s,ui).map((id,i)=>{
    const active=!area.pan && id===area.tool;
    return btn('tool:'+id,`<kbd>${i+1}</kbd>${icon(id==='ration' && area.id==='pigsty'?'pigFeed':id==='ration' && area.id==='barn'?'hay':id==='seeds' && ui.seed?ui.seed:id==='saplings' && stock?stock:id)}
    <span>${toolNames[id]}</span>${counts[id]==null?'':`<b class="counter">${counts[id]}</b>`}`,
    'tool'+(active?' selected':''),`aria-pressed="${active}" title="${toolNames[id]}"`);
  });
  return `<div class="toolbar" style="--tools:${items.length}">${items.join('')}</div>
    ${buildings[area.id]?btn('houseSettings',icon('settings')+'<span>Дом</span>','tool','title="Расширение, корм и настройки"'):''}
    ${shop?'':btn('bag',icon('bag')+`<span>${used(s.bag)}/${capacity(s,'bag')}</span>`,'tool pack','title="Рюкзак"')}`;
}
// Pack the visible fruit in staggered rows, from the front towards the back.
function hamper(product,n,capacity,open) {
  const max=open?18:12;
  const count=Math.ceil(n/units(product)/Math.floor(capacity/volume(product))*max);
  const order=[2,3,1,4,0,5];
  return Array.from({length:count},(_,i)=>{
    const row=Math.floor(i/6),col=order[i%6];
    const left=8+col*16.6+(row%2?2:-1);
    const bottom=row*(open?27:40)+(col%2)*3;
    return `<span style="left:${left}%;bottom:${bottom}%;z-index:${3-row}">${icon(products[product].icon)}</span>`;
  }).join('');
}
// During a shift the same section mutates in place. Compare visible values,
// including reservations, and let discarded save states be garbage-collected.
const shelfCache=new WeakMap();
export function display(f,s,open=false,selected=null) {
  const spec=fixtures[f.type];
  const parts=f.sections.map((p,i)=>{
    const qty=used(p.lots), n=p.lots.reduce((a,l)=>a+available(l)*units(l.product),0);
    const a=s.retail.plans[p.id],planned=products[a?.product];
    const pack=products[p.product]?.units;
    const {price,percent}=p.product?offer(s,p):{};
    const auto=a?.auto?(s.retail.enabled?'live':'off'):'';
    const key=open?null:[spec.layout,p.product,p.capacity,qty,n,price,planned?.id,auto,s.retail.labels,!!a].join('|');
    const cached=shelfCache.get(p);
    if(!open && cached?.key===key) return cached.html;
    const markers=spec.layout==='bins'?6:open?8:4;
    const pile=!p.product?'':spec.layout==='woven'?hamper(p.product,n,p.capacity,open):
      products[p.product].base?icon(p.product).repeat(Math.ceil(n/units(p.product)/Math.floor(p.capacity/volume(p.product))*markers)):
      icon(products[p.product].icon).repeat(Math.ceil(n/p.capacity*markers));
    const item=p.product?products[p.product]?.name:'Пусто';
    if(!open) {
      const remember=html=>{
        shelfCache.set(p,{key,html});
        return html;
      };
      const ghost=!qty && planned?icon(planned.icon,'vacant'):'';
      if(spec.layout!=='woven') {
        const hint=escape((p.product?item:planned?.name??item)+' · '+qty+'/'+p.capacity+(p.product?' · '+rub(price):''));
        const gauge=s.retail.labels && (a || p.product)
          ? `<i class="stock-level" style="--level:${100*qty/p.capacity}%"></i>`:'';
        return remember(`<span class="mini-pile shelf-stock" title="${hint}">${pile||(s.retail.labels?ghost:'')}${gauge}</span>`);
      }
      const tag=s.retail.labels
        ?`<b class="bin-count ${auto}${qty?'':' vacant'}" title="${escape(planned?.name??item)}">
          ${ghost}${qty}/${p.capacity}${p.product?'<span>'+rub(price)+'</span>':''}${auto?'<i class="auto-mark" aria-label="Автопополнение">↻</i>':''}</b>`:'';
      return remember('<span class="mini-pile">'+pile+tag+'</span>');
    }
    const reserved=p.lots.reduce((a,l)=>a+l.reserved,0);
    return `<div class="slot ${p.id===selected?'chosen':''}" data-slot="${p.id}">
      ${btn('part:'+p.id,`<span class="fruit-pile">${pile||(!qty && planned?icon(planned.icon,'vacant'):icon(qty?'lock':'plus'))}</span>
        <span class="qty">${pack?n/pack+' уп. · ':''}${qty}/${p.capacity}${reserved?' · '+icon('lock')+reserved:''}</span>`,
        'pick',`aria-label="Секция ${i+1} · ${item}"`)}
      ${p.product?btn('price:'+p.product,(percent?'−'+percent+'% ':'')+rub(price),percent?'tag sale':'tag'):''}
    </div>`;
  }).join('');
  return `<span class="cabinet ${f.type} ${spec.layout} ${open?'large':''}"><img draggable="false" alt="" src="${open?spec.open:spec.sprite}">
    <span class="bays">${parts}</span></span>`;
}
function saleTag(s,f) {
  const discount=Math.max(...f.sections.map(p=>p.promo?offer(s,p).percent:0));
  return discount?'<span class="sale-tag">'+icon('discount')+'−'+discount+'%</span>':'';
}
const across=s=>Math.floor(s.columns/1.5);
const kioskPoint=(s,i)=>[i%across(s)*1.5,s.rows+.88+Math.floor(i/across(s))*1.16];
function apron(s) {
  return s.terminals.map((t,i)=>{
    const [x,y]=kioskPoint(s,i);
    return btn('lanes',`<img alt="" src="assets/shop/terminal.svg"><b>№${i+1} · ${t.line.length}/${laneCapacity}</b>`,
      'self-station'+(t.enabled?'':' off'),`style="left:${100*x/s.columns}%;top:${100*y/s.rows}%"`);
  });
}
// Keep unchanged cabinets and SVG instances mounted during sales. Replace
// only the buttons whose content, coordinates or price tag actually changed.
export function updateFurniture(s,layer) {
  const hidden=new Set(s.dirt.map(d=>dirtCell(s,d)));
  const trace='<span class="covered" title="Под оборудованием осталась грязь">'+icon('broom')+'</span>';
  const markup=[...apron(s),btn('go:register',register,'furniture till',`data-object="register" style="${coords(s,registerCell(s),[1,.68])}"`),
    ...s.fixtures.filter(f=>f.cell!==null).map(f=>btn('fixture:'+f.id,display(f,s)+saleTag(s,f)+
      (footprint(s,f).some(n=>hidden.has(n))?trace:''),
      'furniture'+(f.turn?' sideways':''),`data-object="${f.id}" aria-label="${fixtures[f.type].name}" style="${coords(s,f.cell,dimensions(f))}"`))];
  const last=layer.entries??[];
  if(last.length!==markup.length) layer.innerHTML=markup.join('');
  else for(const [i,html] of markup.entries()) if(last[i]!==html) layer.children[i].outerHTML=html;
  layer.entries=markup;
}
export function updatePeople(s) {
  const bot=document.querySelector('.sweeper');
  if(bot) {
    const [x,y]=xy(s,s.robot??entrance(s));
    bot.style.transitionDuration=(s.robot===null?0:.75/s.settings.speed)+'s';
    bot.style.transform='translate('+100*x+'%,'+100*y+'%)';
  }
  const layer=document.querySelector('.people-layer');
  if(!layer) return;
  const cart=document.querySelector('.stock-cart');
  if(cart && cart.dataset.count!==String(s.stats.autoUnits)) {
    const f=s.fixtures.find(f=>f.sections.some(p=>p.id===s.retail.last));
    cart.dataset.count=s.stats.autoUnits;
    if(f?.cell!=null && s.stats.autoUnits) {
      cart.style.cssText=coords(s,f.cell,[.85,.85]);
      if(s.settings.animations && cart.animate) cart.animate([{opacity:0,translate:'-80% 0'},{opacity:1,offset:.3},{opacity:1,offset:.8},{opacity:0,translate:'40% 0'}],1800);
    }
  }
  const crowded=s.customers.length>=20;
  layer.classList.toggle('crowded',crowded);
  const manual=queue(s);
  const live=new Set(s.customers.map(c=>'guest'+c.id));
  for(const old of [...layer.children]) if(!live.has(old.id)) old.remove();
  const lanes=new Map();
  for(const [index,t] of s.terminals.entries())
    for(const [place,id] of t.line.entries()) lanes.set(id,{index,place});
  const duration=.8/s.settings.speed+'s';
  const animate=s.settings.animations && !s.paused && !document.hidden;
  for(const c of s.customers) {
    let sprite=document.getElementById('guest'+c.id);
    if(!sprite) {
      sprite=document.createElement('span');
      sprite.id='guest'+c.id;
      sprite.className='guest';
      sprite.innerHTML='<i></i><b></b>';
      // The animation sheet keeps one shopper per row, with the idle pose in column one.
      sprite.style.setProperty('--shopper-row', (c.id%4)*100/3+'%');
      layer.append(sprite);
    }
    let [x,y]=xy(s,c.cell);
    const lane=lanes.get(c.id);
    const atLane=lane && c.cell===threshold(s) && c.stage==='queue';
    if(atLane) {
      [x,y]=kioskPoint(s,lane.index);
      x+=.47+.13*lane.place;
    }
    sprite.classList.toggle('at-lane',!!atLane);
    const position=[x,y===s.rows?y-.25:y];
    const previous=sprite.guestPosition;
    if(sprite.style.transitionDuration!==duration) {
      sprite.style.setProperty('--travel',duration);
      sprite.style.transitionDuration=duration;
    }
    const moved=!previous || position[0]!==previous[0] || position[1]!==previous[1];
    if(previous && moved) {
      if(position[0]!==previous[0]) sprite.classList.toggle('face-left',position[0]<previous[0]);
      // A crowd keeps a walking cycle across consecutive steps instead of
      // restarting dozens of CSS animations every simulation tick.
      if(crowded) {
        if(sprite.dataset.walk!=='loop') sprite.dataset.walk='loop';
      } else sprite.dataset.walk=sprite.dataset.walk==='a'?'b':'a';
    }
    if(sprite.dataset.walk && (!animate || (sprite.dataset.walk==='loop' && !moved))) delete sprite.dataset.walk;
    if(moved) {
      sprite.guestPosition=position;
      sprite.style.transform=`translate(${position[0]*100}%,${position[1]*100}%)`;
      sprite.style.zIndex=String(2+Math.floor(y));
    }
    const badge=lane?'':c.stage==='queue'?String(manual.indexOf(c)+1):c.request?icon(c.request.product):'';
    patch(sprite.lastChild,badge);
  }
}
export function patch(el,html) {
  if(el && el.lastMarkup!==html) {el.innerHTML=html;el.lastMarkup=html;}
}
export function updateDirt(s) {
  const layer=document.querySelector('.debris-layer');
  if(!layer) return;
  const walls=blocked(s);
  for(const old of [...layer.children]) if(!s.dirt.some(d=>old.id==='dirt'+d.id)) old.remove();
  for(const d of s.dirt) {
    let el=document.getElementById('dirt'+d.id);
    if(!el) {
      el=document.createElement('span');
      el.id='dirt'+d.id;
      el.className='debris '+d.type;
      el.title=stains[d.type].name;
      el.style.left=100*d.x/s.columns+'%';
      el.style.top=100*d.y/s.rows+'%';
      el.innerHTML=pattern(d.type).map(([x,y])=>
        `<span style="left:${x*100}%;top:${y*100}%">${icon(d.type)}</span>`).join('');
      layer.append(el);
    }
    el.hidden=walls.has(dirtCell(s,d));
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
    return btn('area:'+id,icon(locked?'lock':id)+(id==='factory'?'<span class="long-label">Производство</span><span class="short-label">Цеха</span>':id==='ranch'?'<span class="long-label">Животноводство</span><span class="short-label">Ферма</span>':spec.label),'territory',
      `title="${ui.farmArea===id?'Управление':screens[id]}" aria-label="${screens[id]}${locked?' · открыть в закупках':ui.farmArea===id?' · управление':''}" aria-pressed="${ui.farmArea===id}"`);
  });
  return '<div class="territories" role="group" aria-label="Хозяйство">'+tabs.join('')+'</div>';
}
const boards={
  factory:workshops,workroom:productionFloor,pigsty:interior,ranch:paddock,coop:interior,barn:interior,composter:interior,
  orchard:s=>`<div class="board">${s.orchard.map(siteView).join('')}</div>`,
  garden:s=>`<div class="board">${s.beds.map(bedView).join('')}</div>`,
  shop:s=>`<div class="board" data-apron="${Math.ceil(s.terminals.length/across(s))*1.16}" data-rows="${s.rows}" data-columns="${s.columns}" style="--rows:${s.rows};--cols:${s.columns}">
    <div class="threshold" aria-hidden="true" style="${coords(s,threshold(s),[1,.76])}">
      <i class="doormat"></i><i class="door-wings"></i>
    </div><div class="fittings"></div><div class="debris-layer"></div>
    ${s.gear.robot?'<span class="sweeper" role="img" aria-label="Робот-уборщик"><i></i></span>':''}<div class="people-layer"></div><span class="stock-cart" aria-hidden="true"><i></i><img alt="" src="assets/shop/cart.svg"></span><div class="blueprint"></div></div>`,
};
export function scene(s,ui) {
  const {id,spec}=currentArea(ui);
  const roomName=id==='workroom'?machines[machine(s,ui.houseId).type].name:buildings[id]?.name;
  const flag=spec.label?btn('zones',icon(id)+'Управление ▾','zone-switch'):'';
  const boardButton=id==='shop'?'<div class="wall-tools">'+btn('calendar',icon('calendar')+'<b>'+dateOf(s.day).date+'</b>','calendar','aria-label="Календарь"')+btn('contracts','<i></i>Опт<b class="order-count"></b>','order-board','title="Оптовые заказы"')+'</div>':'';
  return `<section class="scene ${id} ${ui.mode||''}${s.management.showAssignments?'':' hide-assignments'}${s.gear.irrigation?' irrigated':''}">
    <div class="viewport"><div class="world">
      <div class="scenery" style="--cut:${spec.edge};--rim-cut:${spec.foot}">
        <div class="surface"></div><div class="horizon"></div><div class="edge"></div>
      </div>
      ${flag}${boards[id](s,ui)}
    </div></div>
    <div class="scene-hud">
      ${roomName?btn('leaveHouse',icon('arrow')+roomName,'place return-yard','aria-label="На участок"'):spec.label?territories(s,ui):`<div class="shop-header">${boardButton}<div class="place">Магазин<small id="purity">Чистота ${cleanliness(s)}%</small></div>${btn('bag',icon('bag')+'<span class="pack-stock"></span>','compact-pack','aria-label="Рюкзак" title="Рюкзак"')}</div>`}
      <div class="view-controls">
        ${btn('pan',icon('pan')+'Камера','pan','aria-pressed="false"')}
        <div class="zoom">${control('zoom:-1','minus','Уменьшить')}${btn('zoom:0','100%','','title="Исходный масштаб"')}${control('zoom:1','plus','Увеличить')}</div>
        ${control('hint','help','Подсказка')}
      </div>
    </div>
    ${id==='shop'?'<div><div class="shop-rail" hidden>'+btn('slide:-1','◀','soft','aria-label="Влево"')+
      '<input type="range" min="0" step="1" id="hallX" aria-label="Горизонтальная прокрутка">'+btn('slide:1','▶','soft','aria-label="Вправо"')+'</div></div>':''}
    <div class="dock"></div>
  </section>`;
}
