import { start } from '../data/balance.js';
import { crops } from '../data/crops.js';
import { products } from '../data/products.js';
import { used, available, capacity } from '../systems/storage.js';
import { supplyCount } from '../systems/inventory.js';
import { stage, ripe, thirsty } from '../systems/farming.js';
import { queue } from '../systems/customers.js';
import { cleanliness, stains } from '../systems/cleaning.js';
import { entrance } from '../systems/shop.js';
import { clock } from '../systems/time.js';
import { screens, toolNames, btn, icon, control, rub, disabled } from './common.js';

export function sidebar(s,ui) {
  const size=queue(s).length;
  return `<div class="brand">${icon('raptor')}<div>Raptor’s<small>Garden &amp; Market</small></div></div>
    <nav>${Object.entries(screens).map(([id,name])=>btn('go:'+id,icon(id)+
      `<span>${name}</span>`+(id==='register' && size ? `<b class="badge">${size}</b>` : '')+
      (ui.page===id ? icon('arrow') : ''),ui.page===id?'active':'',`title="${name}"`)).join('')}</nav>
    <div class="side-base">
      ${btn('end',icon('moon')+'Завершить день','night',disabled(s.phase==='open'||s.customers.length))}
      <div class="farmer"></div>
    </div>`;
}
export function hud(s,ui) {
  const isOpen=s.phase==='open', closing=s.phase==='closing';
  const size=queue(s).length;
  return `<div class="numbers">
    <strong class="balance" title="Баланс">${icon('coin')}${rub(s.cash)}</strong>
    <span title="Игровой день">${icon('sun')}День ${s.day}</span>
    <span title="Игровое время">${icon('clock')}${clock(s)}</span>
    <span title="Репутация из 5">${icon('star')}${s.rating.toFixed(1).replace('.',',')}</span>
    ${btn('go:register',icon('people')+size,'people '+(size?'waiting':''),'title="В очереди"')}
  </div>
  <div class="shift">
    <span class="status ${isOpen?'live':''}">${isOpen?'Открыт':closing && s.customers.length?'Закрытие':'Закрыт'}</span>
    ${closing ? btn(s.customers.length?'go:register':'end',s.customers.length?'К кассе':'Новый день','primary') :
      btn(isOpen?'close':'open',icon(isOpen?'close':'play')+(isOpen?'Закрыть':'Открыть')+' магазин',isOpen?'danger':'primary')}
    ${btn('end',icon('moon')+'<span>День</span>','night mobile-day',disabled(isOpen||s.customers.length)+' title="Завершить день"')}
    ${control('pause',s.paused?'play':'pause',s.paused?'Продолжить':'Пауза',s.paused?'paused':'')}
    ${control('news','bell','Уведомления',s.unread?'unread':'')}
    ${ui.embedded ? control('exit','exit','Вернуться в SillyTavern') : ''}
  </div>`;
}
function toolButton(name,current,i,n,custom) {
  return btn('tool:'+name,`<kbd>${i+1}</kbd>${icon(custom||name)}<span>${toolNames[name]}</span>${n==null?'':`<b class="counter">${n}</b>`}`,
    'tool'+(name===current?' selected':''),`aria-pressed="${name===current}" title="${toolNames[name]}"`);
}
export function bedView(b,i) {
  const c=crops[b.crop];
  let plants='',marker='';
  if (c) {
    const ready=ripe(b);
    const sprite=ready?c.stages[2]:b.growth?c.stages[1]:c.stages[0];
    const leaf=sprite==='leaves';
    plants=`<span class="plants ${ready?'ripe':b.growth?'growing':'new'}">${icon(leaf?'sprout':sprite).repeat(6)}</span>`;
    marker=`<span class="crop-label">${icon(ready?'check':thirsty(b)?'drop':c.id)} ${c.name} <small>${b.growth}/${c.days}</small>${b.fed?icon('feed'):''}</span>`;
  }
  const label=`Грядка ${i+1} · ${c?c.name+' · ':''}${stage(b)}`;
  return btn('bed:'+i,`<span class="soil"></span><span class="sign">${i+1}</span>${plants||(!b.tilled?icon('plus','cross'):'')}${marker}`,
    'bed'+(b.tilled?' tilled':'')+(b.water?' wet':'')+(ripe(b)?' ready':''),`title="${label}" aria-label="${label}"`);
}
function gardenTools(s,ui) {
  const counts={feed:supplyCount(s,'fertilizer'),seeds:ui.seed?supplyCount(s,ui.seed):null};
  const tips={
    hoe:s.beds.every(b=>b.tilled)?'Выберите семена для посадки':'Проведите мотыгой по грядкам, чтобы подготовить почву',
    seeds:`${crops[ui.seed]?.name} · Нажмите на подготовленную грядку`,
    water:s.beds.some(thirsty)?'Полейте грядки со значком капли':'Для роста растений завершите день',
    feed:'Внесите удобрение до созревания урожая',
    basket:'Соберите созревшие растения в рюкзак',
    spade:'Выберите грядку, чтобы очистить её',
  };
  return `<div class="tool-group">
      <div class="hint">${icon('info')}${tips[ui.tool]}</div>
      <div class="toolbar">${start.tools.map((id,i)=>toolButton(id,ui.tool,i,counts[id],id==='seeds' && ui.seed)).join('')}</div>
    </div>
    ${btn('bag',icon('bag')+`<span>${used(s.bag)}/${capacity(s,'bag')}</span>`,'tool pack','title="Рюкзак"')}`;
}
function shopTools(s,ui) {
  const hints={cursor:'Выберите полку для выкладки или кассу для оплаты', hand:'Соберите мусор рукой',
    broom:'Проведите веником по пыли несколько раз',mop:'Потрите шваброй пятна и следы обуви'};
  return `<div class="tool-group">
    <div class="hint">${icon('info')}${ui.moving?'Выберите свободное место в зале':hints[ui.cleaner]}</div>
    <div class="toolbar">${['cursor','shelf','stats',...start.cleaning].map((id,i)=>toolButton(id,ui.cleaner,i)).join('')}</div></div>
    ${btn('bag',icon('bag')+`<span>${used(s.bag)}/${capacity(s,'bag')}</span>`,'tool pack','title="Рюкзак"')}`;
}
export function shopGrid(s,ui) {
  const atDoor=entrance(s);
  const visitors=new Map();
  for (const c of s.customers) {
    const goal=s.shelves.find(p=>c.wants.includes(p.product) && p.cell!==null);
    const cell = c.stage==='entry' ? atDoor : c.stage==='search' ? goal?.cell ?? atDoor : s.register;
    visitors.set(cell,(visitors.get(cell)||0)+1);
  }
  return Array.from({length:s.rows*start.columns},(_,i)=>{
    const shelf=s.shelves.find(p=>p.cell===i);
    const dirt=s.dirt.find(d=>d.cell===i);
    let visual='', desc='Свободно';
    if (shelf) {
      const n=shelf.lots.reduce((a,l)=>a+available(l),0);
      desc='Полка '+(s.shelves.indexOf(shelf)+1);
      const item=products[shelf.product];
      visual=icon('shelf','fixture')+`<span class="cell-tag">${item?icon(item.icon)+item.name+' · '+n:desc}</span>`;
    } else if (i===s.register) {
      desc='Касса';
      visual=icon('register','fixture')+'<span class="cell-tag">Касса</span>';
    } else if (i===atDoor) {
      desc='Вход';
      visual='<span class="door">Вход</span>';
    } else if (dirt) {
      const stain=stains[dirt.type];
      desc=stain.name+' · '+toolNames[stain.tool];
      visual=`<span class="stain" style="opacity:${0.35+0.65*dirt.left/5}">${icon(dirt.type)}</span>`;
    } else if (ui.moving) visual=icon('plus');
    if (visitors.has(i)) visual+=`<span class="shopper">${icon('people')}${visitors.get(i)}</span>`;
    return btn('cell:'+i,visual,'tile'+(dirt?' dirty':'')+(ui.moving?' placing':''),`title="${desc}" aria-label="${desc}"`);
  }).join('');
}
export function scene(s,ui) {
  const shop=ui.page==='shop', z=ui.zoom[ui.page];
  const cells=shop?shopGrid(s,ui):s.beds.map(bedView).join('');
  return `<section class="scene ${ui.page}" style="--zoom:${z};--rows:${shop?s.rows:s.beds.length/3}">
    <div class="viewport"><div class="world">
      <div class="terrain"></div>
      <div class="board">${cells}</div>
    </div></div>
    <div class="scene-hud">
      <div class="place">${icon('pin')}${screens[ui.page]} ${shop?`<small>Чистота · ${cleanliness(s)}%</small>`:''}</div>
      <div class="view-controls">
        <div class="zoom">${control('zoom:-1','minus','Уменьшить')}${btn('zoom:0',Math.round(z*100)+'%','','title="Исходный масштаб"')}${control('zoom:1','plus','Увеличить')}</div>
        ${control('expand','expand','На весь экран')}${control('help','help','Как играть')}
      </div>
    </div>
    <div class="dock">${shop?shopTools(s,ui):gardenTools(s,ui)}</div>
  </section>`;
}
