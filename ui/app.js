import { Game, createGame } from '../systems/engine.js';
import { decode, SaveManager } from '../systems/save.js';
import { start } from '../data/balance.js';
import { upgrades } from '../data/upgrades.js';
import { crops } from '../data/crops.js';
import { queueHead, total } from '../systems/customers.js';
import { changeGiven, due } from '../systems/checkout.js';
import { clamp, check } from '../systems/utils.js';
import { ticking } from '../systems/time.js';
import { available } from '../systems/storage.js';
import { thirsty } from '../systems/farming.js';
import { stains } from '../systems/cleaning.js';
import { priceOf } from '../systems/progression.js';
import { modal, btn, icon, escape, rub, toolNames } from './common.js';
import { setBackground, loadBackground } from './background.js';
import { hud, sidebar, scene } from './scene.js';
import { warehouse, bag, shelfView, shelves, transfer, seeds, prices, priceView } from './stock.js';
import { checkout, purchase, procurement, improvements, summary, statistics, settings, help } from './pages.js';

const $=selector=>document.querySelector(selector);
const dialog=$('#modal'), screen=$('#screen');
const game=new Game();
const embedded=window.parent!==window && new URLSearchParams(location.search).has('embedded');
const initialUI=()=>({page:'garden',tool:'hoe',seed:null,cleaner:'cursor',moving:null,
  zoom:{garden:1,shop:1},category:'seed',embedded});
let ui=initialUI(), save, broken=false, stopped=false, importState, sound, toastTimer;
let drag=null, fraction=0, lastTick=performance.now();
const views={garden:scene,shop:scene,crate:warehouse,register:checkout,truck:procurement,
  upgrade:improvements,stats:statistics,settings};
const keyOf = value => ['store','bag','register'].includes(value)?value:Number(value);

function toast(text, error=false) {
  const box=$('#alerts');
  box.innerHTML=`<div class="toast ${error?'error':''}">${icon(error?'info':'check')}${escape(text)}</div>`;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>box.replaceChildren(),3000);
}
function report(error) {
  if(dialog.open) {
    dialog.querySelector('.error')?.remove();
    const p=document.createElement('p');
    p.className='error';
    p.textContent=error.message;
    dialog.querySelector('.dialog-body').append(p);
    p.scrollIntoView({block:'nearest'});
  } else toast(error.message,true);
}
function beep(hz=480) {
  if (!game.state.settings.volume || !window.AudioContext) return;
  try {
    sound??=new AudioContext();
    const osc=sound.createOscillator(), gain=sound.createGain();
    osc.type='sine';
    osc.frequency.value=hz;
    gain.gain.setValueAtTime(game.state.settings.volume*0.12,sound.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001,sound.currentTime+0.13);
    osc.connect(gain).connect(sound.destination);
    osc.start();
    osc.stop(sound.currentTime+0.14);
  } catch { /* The game also works when audio is unavailable. */ }
}
function persist() {
  if (broken || !save || stopped) return;
  try { save.save(game.state); }
  catch (error) {
    broken=true;
    toast('Автосохранение недоступно. '+error.message,true);
  }
}
function apply(action,params={},tone=490) {
  const msg=game.dispatch(action,params);
  if (msg) toast(msg);
  if (tone) beep(tone);
  persist();
}
function show(html) {
  dialog.innerHTML=html;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
}
function back() { dialog.close(); dialog.innerHTML=''; }
function confirmBox(title,body,action,label='Подтвердить',cls='primary') {
  show(modal(title,body+`<div class="actions">${btn('back','Отмена','soft')}${btn(action,label,cls)}</div>`));
}
function header() {
  const s=game.state;
  const html=hud(s,ui);
  if ($('#hud').dataset.html!==html) {
    $('#hud').innerHTML=html;
    $('#hud').dataset.html=html;
  }
  const side=sidebar(s,ui);
  if ($('#sidebar').dataset.html!==side) {
    $('#sidebar').innerHTML=side;
    $('#sidebar').dataset.html=side;
  }
}
function render(reset=false) {
  const s=game.state;
  document.documentElement.style.setProperty('--scale',s.settings.scale);
  document.body.dataset.theme=s.settings.theme;
  document.body.dataset.bg=s.settings.background;
  document.body.classList.toggle('still',!s.settings.animations||s.paused);
  document.body.classList.toggle('failed',broken);
  header();
  const old=$('.viewport');
  const top=screen.scrollTop;
  const x=old?(old.scrollLeft+old.clientWidth/2)/old.scrollWidth:0.5;
  const y=old?(old.scrollTop+old.clientHeight/2)/old.scrollHeight:0.5;
  screen.innerHTML=views[ui.page](s,ui);
  screen.scrollTop=reset?0:top;
  const area=$('.viewport');
  if (area) {
    area.scrollLeft=area.scrollWidth*(reset?0.5:x)-area.clientWidth/2;
    area.scrollTop=reset?0:area.scrollHeight*y-area.clientHeight/2;
  }
}
function go(name) {
  back();
  ui.page=name;
  ui.moving=null;
  ui.cleaner='cursor';
  render(true);
}
function resumePrompt() {
  show(modal(icon('pause')+'Игра на паузе',`<p>Время и очередь остановлены.</p>
    <div class="actions">${btn('pause','Продолжить','primary')}${btn('go:settings','Настройки','soft')}${embedded?btn('exit','Закрыть игру','soft'):''}</div>`));
}
function replace(state) {
  game.state=state;
  ui=initialUI();
  fraction=0;
  importState=null;
  broken=!save;
  back();
  persist();
  render(true);
  if (state.paused) resumePrompt();
}
function selectTool(name) {
  if (name==='seeds') return show(seeds(game.state));
  if (name==='shelf') return show(shelves(game.state));
  if (name==='stats') return show(prices(game.state));
  if (ui.page==='garden') ui.tool=name;
  else {ui.cleaner=name; ui.moving=null;}
  render();
}
function garden(index) {
  const s=game.state, b=s.beds[index];
  if (ui.tool==='spade' && b.crop) {
    confirmBox('Убрать растение?',`<p>${crops[b.crop].name} · грядка ${index+1}. Урожай и вложенные ресурсы будут потеряны.</p>`,'remove:'+index,'Убрать','danger');
    return;
  }
  const seed=ui.seed;
  apply('farm',{index,tool:ui.tool,seed},ui.tool==='basket'?900:390+index*25);
  render();
  const el=$(`[data-action="bed:${index}"]`);
  if(el) el.classList.add('worked');
}
function shopCell(cell) {
  const s=game.state;
  if (ui.moving) {
    apply('place',{id:ui.moving,cell});
    ui.moving=null;
    return render();
  }
  const d=s.dirt.find(d=>d.cell===cell);
  if (d) {
    const stain=stains[d.type];
    check(ui.cleaner===stain.tool,stain.name+' · '+toolNames[stain.tool]);
    apply('scrub',{tool:ui.cleaner,cell},280);
    return render();
  }
  if (s.register===cell) return go('register');
  const p=s.shelves.find(p=>p.cell===cell);
  if (p) show(shelfView(s,p.id));
}
function exportGame() {
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([JSON.stringify(game.state,null,2)],{type:'application/json'}));
  a.href=url;
  a.download='GandM-day-'+game.state.day+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function action(key) {
  const [name,a,b,c]=key.split(':'), s=game.state, id=Number(a);
  const commit=(command,params={},tone)=>{
    apply(command,params,tone);
    back();
    render();
  };
  switch (name) {
    case 'back': return back();
    case 'go': return go(a);
    case 'help': return show(help());
    case 'news':
      apply('read');
      header();
      return show(modal(icon('bell')+'Уведомления',s.news.map(n=>
        `<p><b>День ${n.day}</b> · ${escape(n.text)}</p>`).join('') || '<p>Здесь появятся итоги дня, новости рынка и сообщения о доставках.</p>'));
    case 'exit':
      persist();
      if (embedded) window.parent.postMessage('gandm:close',location.origin);
      return;
    case 'background': return $('#background').click();
    case 'expand':
      if(document.fullscreenElement) return document.exitFullscreen();
      if(document.fullscreenEnabled) return document.documentElement.requestFullscreen();
      document.body.classList.toggle('expanded');
      return;
    case 'zoom':
      ui.zoom[ui.page]=id?clamp(Math.round(ui.zoom[ui.page]*100+id*15)/100,0.7,2.2):1;
      return render();
    case 'pause':
      commit('pause');
      if(game.state.paused) resumePrompt();
      return;
    case 'open':
      if (!a && !s.shelves.some(p=>p.lots.some(available))) {
        return confirmBox('Полки пусты','<p>Покупатели уйдут без покупок. Можно завершить день без открытия магазина и дождаться урожая.</p>','open:force','Всё равно открыть');
      }
      commit('open');
      return toast('Магазин открыт');
    case 'close': return commit('close');
    case 'end':
      return confirmBox('Завершить день '+s.day+'?',(s.beds.some(thirsty)?
        '<p class="warn">Неполитые растения сегодня не вырастут.</p>':'')+summary(s.stats)+
        '<p>Наступит утро. Придут заказы и обновятся цены.</p>','next','Начать день '+(s.day+1));
    case 'next':
      apply('nextDay',{},780);
      fraction=0;
      ui.tool=game.state.beds.some(b=>b.crop && b.growth>=crops[b.crop].days)?'basket':'hoe';
      go('garden');
      return toast(game.state.news[0].text);
    case 'tool': return selectTool(a);
    case 'seed':
      ui.seed=a;
      ui.tool='seeds';
      back();
      return render();
    case 'bed': return garden(id);
    case 'remove': return commit('farm',{tool:'spade',index:id});
    case 'bag': return show(bag(s));
    case 'cell': return shopCell(id);
    case 'place':
      check(s.phase!=='open' && !s.customers.length,'Оборудование можно двигать только до или после смены');
      go('shop');
      ui.moving=keyOf(a);
      return render();
    case 'shelf': return show(shelfView(s,id));
    case 'prices': return show(prices(s));
    case 'price': return show(priceView(s,a));
    case 'set': return commit('setPrice',{product:a,price:$('#price').valueAsNumber});
    case 'move': return show(transfer(s,keyOf(a),Number(b),Number(c)));
    case 'all': $('#quantity').value=$('#quantity').max; return;
    case 'send':
      return commit('move',{from:keyOf(a),id:Number(b),to:keyOf($('#to').value),quantity:$('#quantity').valueAsNumber});
    case 'scan': return commit('scan',{id,index:Number(b)},820);
    case 'note': return commit('change',{id,note:Number(b)});
    case 'pay': {
      const first=queueHead(s);
      check(first?.id===id,'Покупатель уже ушёл');
      if (first.method==='cash' && !b && changeGiven(first)!==due(first)) {
        return confirmBox('Сдача не совпадает',`<p>Вместо ${rub(total(first))} вы получите ${rub(first.tender-changeGiven(first))}. Покупатель останется недоволен.</p>`,
          'pay:'+id+':yes','Завершить с ошибкой','danger');
      }
      return commit('pay',{id},1050);
    }
    case 'category': ui.category=a; return render(true);
    case 'buy': return show(purchase(s,a));
    case 'order': return commit('order',{item:a,quantity:$('#quantity').valueAsNumber});
    case 'upgrade':
      if (b) return commit('upgrade',{id:a});
      return confirmBox(upgrades[a].name,'<p>'+upgrades[a].info+'</p>','upgrade:'+a+':yes','Купить за '+rub(priceOf(s,a)));
    case 'aid': return commit('aid');
    case 'reset':
      if (a) return replace(createGame());
      return confirmBox('Начать заново?','<p>Текущий прогресс будет удалён. Сохраните копию через экспорт, если хотите вернуться к этой игре.</p>','reset:yes','Удалить и начать','danger');
    case 'export': return exportGame();
    case 'import':
      if (a && importState) return replace(importState);
      $('#import').click();
      return;
  }
}
function run(key) { action(key).catch(report); }
document.addEventListener('click',e=>{
  if (e.target===dialog && !dialog.querySelector(':hover')) return back();
  const button=e.target.closest('button');
  if (!button?.dataset.action) return;
  if (e.detail && /^(bed|cell|scan):/.test(button.dataset.action)) return;
  run(button.dataset.action);
});
document.addEventListener('keydown',e=>{
  if (dialog.open || e.target.matches('input,select,button') || e.ctrlKey || e.metaKey || e.altKey) return;
  if(e.code==='Space'){e.preventDefault();run('pause');}
  const keys=ui.page==='garden'?start.tools:ui.page==='shop'?['cursor','shelf','stats',...start.cleaning]:[];
  if(keys[Number(e.key)-1]) selectTool(keys[Number(e.key)-1]);
});
document.addEventListener('input',e=>{
  const order=$('#order');
  if(e.target.id==='quantity' && order) order.textContent='Заказать за '+rub(Number(order.dataset.price)*Number(e.target.value));
});
document.addEventListener('change',async e=>{
  const el=e.target;
  try {
    if(el.id==='to') {
      const field=$('#quantity');
      field.max=Math.min(Number(el.dataset.available),Number(el.selectedOptions[0].dataset.space));
      field.value=Math.min(Number(field.value),Number(field.max));
      $('#limit').textContent='Вместится до '+field.max+' шт.';
    } else if (el.id==='assignment') {
      const id=Number(el.dataset.shelf);
      apply('assign',{id,product:el.value||null});
      render();
      show(shelfView(game.state,id));
    } else if (el.id==='background' && el.files.length) {
      const file=el.files[0];
      el.value='';
      await setBackground(file);
      apply('configure',{background:'custom'});
      render();
      toast('Новый фон появится в огороде');
    } else if (el.dataset.option) {
      const name=el.dataset.option;
      const value=el.type==='checkbox'?el.checked:['scale','speed','volume'].includes(name)?Number(el.value):el.value;
      apply('configure',{[name]:value});
      render();
      if (value==='custom' && !document.body.style.getPropertyValue('--custom')) $('#background').click();
    } else if (el.id==='import' && el.files.length) {
      const file=el.files[0];
      el.value='';
      importState=decode(await file.text());
      confirmBox('Загрузить сохранение?',`<p>День ${importState.day} · ${rub(importState.cash)}. Текущая игра будет заменена.</p>`,'import:yes','Загрузить');
    }
  } catch(error) {report(error);}
});
// Keep tracking the gesture on the stable screen element as individual tiles change.
function under(x,y) {
  return document.elementFromPoint(x,y)?.closest('[data-action]')?.dataset.action;
}
screen.addEventListener('pointerdown',e=>{
  if (e.button!==0 || !e.isPrimary || dialog.open || drag) return;
  const key=under(e.clientX,e.clientY);
  if (!key && e.pointerType==='mouse' && e.target.closest('.viewport')) {
    screen.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,key:'pan'};
    return;
  }
  if (!key || !/^(bed|cell|scan):/.test(key)) return;
  e.preventDefault();
  screen.setPointerCapture(e.pointerId);
  const clean=key.startsWith('cell:') && start.cleaning.includes(ui.cleaner);
  drag={id:e.pointerId,key,x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,
    seen:new Set([key]),clean};
  if (key.startsWith('bed:') || clean && e.target.closest('.dirty')) run(key);
});
screen.addEventListener('pointermove',e=>{
  if (!drag || drag.id!==e.pointerId || dialog.open) return;
  const {x,y,key}=drag;
  const distance=Math.hypot(e.clientX-x,e.clientY-y);
  if (key==='pan') {
    $('.viewport')?.scrollBy(x-e.clientX,y-e.clientY);
    drag.x=e.clientX;
    drag.y=e.clientY;
    return;
  }
  if (distance<9) return;
  drag.x=e.clientX;
  drag.y=e.clientY;
  if (key.startsWith('scan:')) {
    if (!drag.ghost) {
      const item=screen.querySelector(`[data-action="${key}"]`);
      if (!item) return;
      drag.ghost=item.cloneNode(true);
      drag.ghost.classList.add('ghost');
      document.body.append(drag.ghost);
    }
    drag.ghost.style.left=e.clientX+'px';
    drag.ghost.style.top=e.clientY+'px';
  } else {
    const steps=Math.ceil(distance/20);
    for(let i=1;i<=steps;i++) {
      const target=under(x+(drag.x-x)*i/steps,y+(drag.y-y)*i/steps);
      if (key.startsWith('bed:') && target?.startsWith('bed:') && !drag.seen.has(target)) {
        drag.seen.add(target);
        run(target);
      }
      if (drag.clean && target?.startsWith('cell:') && game.state.dirt.some(d=>d.cell===Number(target.split(':')[1]))) run(target);
    }
  }
});
function finishGesture(e) {
  if (!drag || e.pointerId!==drag.id) return;
  const {key,clean,startX,startY,ghost}=drag;
  ghost?.remove();
  drag=null;
  if (e.type!=='pointerup' || dialog.open) return;
  const short=Math.hypot(e.clientX-startX,e.clientY-startY)<12;
  if (key.startsWith('scan:') && (short || document.elementFromPoint(e.clientX,e.clientY)?.closest('#scanner'))) run(key);
  if (short && !clean && key.startsWith('cell:')) run(key);
}
for (const name of ['pointerup','pointercancel','lostpointercapture']) screen.addEventListener(name,finishGesture);

function advance() {
  const now=performance.now(), elapsed=Math.min(1,(now-lastTick)/1000);
  lastTick=now;
  const s=game.state;
  if (stopped || document.hidden || !ticking(s)) return;
  fraction+=elapsed*s.settings.speed;
  if (fraction<1) return;
  const oldHead=queueHead(s)?.id;
  const oldPhase=s.phase;
  const before=s.customers.map(c=>c.id+c.stage).join();
  while (fraction>=1) {game.tick(); fraction--;}
  const changed=before!==s.customers.map(c=>c.id+c.stage).join();
  persist();
  header();
  if (oldPhase!==s.phase) toast(s.news[0].text);
  if(queueHead(s)?.id!==oldHead) {
    if(queueHead(s) && ui.page!=='register') {toast('Покупатель ждёт на кассе');beep(740);}
    if (dialog.querySelector('[data-action^="pay:"]')) back();
  }
  if (changed && ['shop','register','stats','crate'].includes(ui.page)) render();
  if ($('#patience') && queueHead(s)) $('#patience').value=queueHead(s).left;
}
document.addEventListener('visibilitychange',()=>{lastTick=performance.now();persist();});
window.addEventListener('pagehide',()=>{persist();stopped=true;});
window.addEventListener('pageshow',()=>{lastTick=performance.now();stopped=false;});
window.addEventListener('message',e=>{
  if (embedded && e.source===parent && e.origin===location.origin && e.data==='gandm:stop') {
    persist();
    stopped=true;
  }
});
try {
  save=new SaveManager(localStorage);
  game.state=save.load()??game.state;
  persist();
} catch(error) {
  broken=true;
  show(modal('Не удалось загрузить игру',`<p>${escape(error.message)}. Автосохранение отключено. Импортируйте копию или подтвердите начало новой игры.</p>
    <div class="actions">${btn('import','Импорт','primary')}${btn('reset','Новая игра','danger')}</div>`));
}
loadBackground();
render(true);
if (game.state.paused) resumePrompt();
setInterval(advance,100);
