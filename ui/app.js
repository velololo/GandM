import { products } from '../data/products.js';
import { weather } from '../systems/weather.js';
import { recipeFilter, dashboard, lineList, editLine } from './autopilot.js';
import { machineLevels, focusNode, mountMap, milestone } from './technology.js';
import { distribution, distributionList, sectionPlan, rules, lanes, laneList, unused, disposal, selectionRows } from './logistics.js';
import { retailRows } from '../systems/retail.js';
import { assignments, routes, workPreview, collectionReport } from './management.js';
import { collection } from '../systems/management.js';
import { stockPlan, replenish, updateDraft } from './restock.js';
import { supplyPlan } from '../systems/restock.js';
import { calendarView, promoView, previewPromo } from './retail.js';
import { unpackSpace } from '../systems/factory.js';
import { market } from '../data/balance.js';
import { zones } from './zones.js';
import { territory } from '../systems/zones.js';
import { saveZoneCamera, loadCameras } from './areas.js';
import { bulkLoad, previewLines, bulkTake, machineInfo } from './factory.js';
import { quantityPicker, quantityCosts } from './pages.js';
import { achievements } from '../systems/achievements.js';
import { surplus } from '../systems/surplus.js';
import { board, dispatchArea, surplusBoard } from './contracts.js';
import { findContract, missing, amount } from '../systems/contracts.js';
import { machine } from '../systems/factory.js';
import { adjustLines } from './factory.js';
import { equipmentMenu, openStation, readJob, jobSummary, previewJob } from './factory.js';
import { houseById, careWarning, readyCount, resale, shortages } from '../systems/ranch.js';
import { houseSettings, construction, milking, animalInfo, stall } from './ranch.js';
import { Game, createGame, prestige } from '../systems/engine.js';
import { decode, SaveManager } from '../systems/save.js';
import { createAreas, visibleTools, currentArea, rememberCamera, layout, magnify } from './areas.js';
import { scrub, cleanliness } from '../systems/cleaning.js';
import { used, capacity } from '../systems/storage.js';
import { section, occupant, rebuildIssue, owner } from '../systems/shop.js';
import { selection, paintBlueprint, removalDialog } from './rebuild.js';
import { offerings } from '../systems/demand.js';
import { checkout, updateCheckout, resizeBelts } from './till.js';
import { gestures } from './gestures.js';
import { trees } from '../data/trees.js';
import { fruitReady, needsWater, fruitCount } from '../systems/orchard.js';
import { siteView, siteInfo, saplings } from './orchard.js';
import { crops } from '../data/crops.js';
import { queue, queueHead, total } from '../systems/customers.js';
import { changeGiven, due } from '../systems/checkout.js';
import { clamp, check } from '../systems/utils.js';
import { clock, ticking, prepareFarm } from '../systems/time.js';
import { stage, thirsty, harvestSize } from '../systems/farming.js';
import { modal, btn, icon, escape, rub, row, toolNames } from './common.js';
import { setBackground, loadBackground } from './background.js';
import { hud, sidebar, scene, patch, bedView, tools, hints, updatePeople, updateFurniture, display, updateDirt } from './scene.js';
import { warehouse, bag, fixtureView, shelves, transfer, seeds, prices, priceInfo, priceView } from './stock.js';
import { won } from '../systems/economy.js';
import { prestigePanel, purchase, procurement, reviewCart, summary, statistics, settings, help, breakdown } from './pages.js';

const $=selector=>document.querySelector(selector);
const dialog=$('#modal'), screen=$('#screen');
const game=new Game();
const embedded=window.parent!==window && new URLSearchParams(location.search).has('embedded');
const initialUI=()=>({page:'garden',farmArea:'garden',areas:createAreas(),rooms:{},stockPages:{},harvestTo:'bag',seed:null,species:null,moving:null,
  category:'seed',fold:false,embedded});
let ui=initialUI(), save, broken=false, stopped=false, importState, sound, toastTimer;
let fraction=0, lastTick=performance.now(), timer;
const views={garden:scene,shop:scene,crate:warehouse,truck:procurement,
  stats:statistics,settings};
const keyOf = value => ['store','cold','bag','register'].includes(value)?value:Number(value);

function toast(text, error=false) {
  const box=$('#notice');
  const key=String(error)+text;
  if(box.firstChild && box.dataset.key===key) {
    const count=Number(box.dataset.count)+1;
    box.dataset.count=count;
    box.querySelector('.repeat').textContent='×'+count;
  } else {
    box.dataset.key=key;
    box.dataset.count=1;
    box.innerHTML=`<div class="toast ${error?'error':''}">${icon(error?'info':'check')}<span>${escape(text)}</span><b class="repeat"></b></div>`;
  }
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>box.replaceChildren(),3000);
}
function saveWarning() {
  $('#save-warning').hidden=!broken;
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
// Stop even a short checkout tone immediately, without replaying it on return.
const tones=new Set();
function silence() {
  for(const tone of tones) tone.disconnect();
  tones.clear();
}
window.addEventListener('blur',silence);
function beep(hz=480) {
  if(stopped || document.hidden || !document.hasFocus()) return;
  if (!game.state.settings.volume || !window.AudioContext) return;
  try {
    sound??=new AudioContext();
    const osc=sound.createOscillator(), gain=sound.createGain();
    osc.type='sine';
    osc.frequency.value=hz;
    gain.gain.setValueAtTime(game.state.settings.volume*0.12,sound.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001,sound.currentTime+0.13);
    osc.connect(gain).connect(sound.destination);
    tones.add(osc);
    osc.onended=()=>tones.delete(osc);
    osc.start();
    osc.stop(sound.currentTime+0.14);
  } catch { /* The game also works when audio is unavailable. */ }
}
let passiveTicks=0;
function persist() {
  passiveTicks=0;
  if (broken || !save || stopped) return;
  if(ui.page==='garden' && !ui.house && $('.viewport')) {
    rememberCamera(ui);
    saveZoneCamera(game.state,ui);
  }
  try { save.save(game.state); }
  catch (error) {
    broken=true;
    saveWarning();
    toast(error.message,true);
  }
}
function apply(action,params={},tone=490) {
  const msg=game.dispatch(action,params);
  if (msg && action!=='stock') toast(msg);
  if (tone) beep(tone);
  persist();
  return msg;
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
  document.body.classList.toggle('folded',ui.fold);
  const n=queue(s).length,bar=$('#hud');
  // Normal clock ticks must not detach the controls under the player's finger.
  const layout=[s.phase,!!s.customers.length,s.day,s.paused,s.unread,ui.fold,n].join('|');
  if(bar.layout!==layout) {
    bar.innerHTML=hud(s,ui,n);
    bar.layout=layout;
  } else {
    const update=(selector,value)=>{
      const text=bar.querySelector(selector).lastChild;
      if(text.data!==value) text.data=value;
    };
    update('.game-clock',clock(s));
    update('.balance',rub(s.cash));
    update('.rep',s.rating.toFixed(1).replace('.',','));
  }
  patch($('#sidebar'),sidebar(s,ui,n));
}
function redrawShop() {
  const s=game.state;
  updateFurniture(s,$('.fittings'));
  patch($('.order-count'),String(s.contracts.filter(o=>['offer','active'].includes(o.status)).length));
  patch($('.pack-stock'),used(s.bag)+'/'+capacity(s,'bag'));
  paintBlueprint(s,ui,display);
  updateDirt(s);
  patch($('#purity'),'Чистота '+cleanliness(s)+'%');
  updatePeople(s);
}
function render(reset=false) {
  const s=game.state;
  document.documentElement.style.setProperty('--scale',s.settings.scale);
  document.body.dataset.theme=s.settings.theme;
  document.body.dataset.bg=s.settings.background;
  document.body.classList.toggle('still',!s.settings.animations||s.paused||stopped||document.hidden);
  saveWarning();
  header();
  const top=screen.scrollTop;
  const win=!reset && $('.map-window');
  const mapView=win && {x:win.scrollLeft,y:win.scrollTop,full:win.parentElement.classList.contains('map-full')};
  if(!ui.part && ['garden','shop'].includes(ui.page)) {
    const area=currentArea(ui),visible=visibleTools(s,ui);
    if(!visible.includes(area.tool)) area.tool=visible[0];
    if(reset || !$('.scene.'+currentArea(ui).id)) {
      screen.innerHTML=scene(s,ui);
      patch($('.dock'),tools(s,ui));
      if(ui.mode) $('.dock').style.height=ui.modeHeight+'px';
      layout(ui,true);
      if(ui.mode==='layout') $('.board [data-action$=":'+ui.origin+'"]')?.classList.add('picked');
    }
    patch($('.dock'),tools(s,ui));
    if(ui.page==='shop') redrawShop();
    $('.pan').setAttribute('aria-pressed',String(currentArea(ui).pan));
    $('.viewport').classList.toggle('panning',currentArea(ui).pan);
  } else if(ui.page==='register') {
    if(!$('.checkout-scene')) screen.innerHTML=checkout();
    updateCheckout(screen,s,ui);
  } else {
    const html=ui.part?fixtureView(s,ui):views[ui.page](s,ui);
    if(ui.part && !reset && $('.display-page')) {
      const t=document.createElement('template');
      t.innerHTML=html;
      // Keep the cabinet artwork and unaffected shelves mounted during restocking.
      for(const next of t.content.querySelectorAll('.slot')) {
        const part=$('[data-slot="'+next.dataset.slot+'"]');
        part.classList.toggle('chosen',next.classList.contains('chosen'));
        if(part.innerHTML!==next.innerHTML) part.innerHTML=next.innerHTML;
      }
      for(const name of ['.part-actions','.supply-strip','.display-head'])
        patch($(name),t.content.querySelector(name).innerHTML);
    } else screen.innerHTML=html;
  }
  if(ui.page==='truck') mountMap(ui,mapView);
  screen.scrollTop=reset?0:top;
}
function exitRebuild() {
  ui.moving=null;
  if(ui.areas.shop.tool==='rebuild') Object.assign(ui.areas.shop,{tool:'cursor',pan:false});
}
function movePreview(m) {
  if(ui.page!=='shop'||ui.areas.shop.tool!=='rebuild'||ui.part) return;
  if(ui.moving?.id===m?.id && ui.moving?.turn===m?.turn && ui.moving?.cell===m?.cell) return;
  ui.moving=m;
  patch($('.dock'),tools(game.state,ui));
  paintBlueprint(game.state,ui,display);
}
function go(name) {
  if(ui.page==='garden' && !ui.house) persist();
  exitRebuild();
  back();
  rememberCamera(ui);
  ui.mode=ui.origin=null;
  ui.page=name;
  ui.part=ui.moving=ui.transferFrom=null;
  render(true);
}
function tip(name,force=false) {
  if(name==='yard' && ui.farmArea==='factory') name='factory';
  if(name==='yard' && currentArea(ui)?.id==='composter') name='composting';
  if(name==='pan' && ui.page==='garden') name=ui.farmArea+'Pan';
  if(name==='water' && ui.farmArea==='orchard') name='orchardWater';
  if(!hints[name]) return;
  const key='raptor.tip.'+name;
  try {
    if(!force && localStorage.getItem(key)) return;
    localStorage.setItem(key,'1');
  } catch { if(!force) return; }
  toast(hints[name]);
}

function resumePrompt() {
  show(modal(icon('pause')+'Игра на паузе',`<p>Время и очередь остановлены.</p>
    <div class="actions">${btn('pause','Продолжить','primary')}${btn('go:settings','Настройки','soft')}${embedded?btn('exit','Закрыть игру','soft'):''}</div>`));
}
function replace(state) {
  prepareFarm(state);
  game.state=state;
  ui=initialUI();
  loadCameras(state,ui);
  fraction=0;
  importState=null;
  broken=!save;
  back();
  render(true);
  persist();
  if (state.paused) resumePrompt();
}
function selectTool(name) {
  if(ui.mode) return;
  if(name==='rebuild') {
    const issue=rebuildIssue(game.state);
    if(issue) return toast(issue,true);
  }
  if(name==='saplings') return show(saplings(game.state));
  if(name==='seeds') return show(seeds(game.state));
  if(name==='shelf') return show(shelves(game.state));
  if(name==='stats') return show(prices(game.state));
  exitRebuild();
  Object.assign(currentArea(ui),{pan:false,tool:name});
  render();
  tip(name);
}
const plots={
  garden:{key:'bed',rows:'beds',command:'farm',view:bedView,count:harvestSize},
  orchard:{key:'site',rows:'orchard',command:'tend',view:siteView,count:fruitCount},
};
function updatePlot(index) {
  const spec=plots[ui.farmArea];
  const el=$('[data-action="'+spec.key+':'+index+'"]');
  if(!el) return;
  const tpl=document.createElement('template');
  tpl.innerHTML=spec.view(game.state[spec.rows][index],index);
  const updated=tpl.content.firstChild;
  el.className=updated.className;
  el.title=updated.title;
  el.setAttribute('aria-label',updated.title);
  el.replaceChildren(...updated.childNodes);
}
function workPlot(index,stroke={}) {
  const spec=plots[ui.farmArea];
  const s=game.state,b=s[spec.rows][index],{tool,pan}=currentArea(ui);
  if(ui.mode) {
    if(ui.mode==='assign' && !pan) {
      game.dispatch('farm',{index,tool:'assign',seed:ui.paint});
      updatePlot(index);
      stroke.changed=true;
    }
    return;
  }
  if(pan) {
    if(ui.farmArea==='orchard') return show(siteInfo(b,index));
    const crop=crops[b.crop];
    const info=crop?`<p>${icon(crop.id)} ${crop.name} · ${stage(b)}</p>
      <p>Рост ${b.growth} из ${crop.days} дн.</p><p>Ожидаемый урожай ${b.fed?crop.yieldCount+' → ':''}${harvestSize(b)} шт.</p>
      <p>Компост ${b.fed?'внесён':'не внесён'} · хранение ${crop.life} дн.</p><small>Компост даёт +50% с округлением. Один раз за цикл, после сбора эффект сбрасывается.</small>`:
      `<p>${stage(b)}</p>`;
    return show(modal('Грядка '+(index+1),info));
  }
  if((tool==='hoe'||tool==='dig') && b.tilled) return;
  if(tool==='uproot' && b.tree) {
    return confirmBox('Удалить дерево?',`<p>${trees[b.tree].name} · место ${index+1}. Дерево и плоды будут потеряны. Для новой посадки понадобится другой саженец.</p>`,'uproot:'+index,'Удалить','danger');
  }
  if(tool==='spade' && b.crop) {
    confirmBox('Убрать растение?',`<p>${crops[b.crop].name} · грядка ${index+1}. Урожай и вложенные ресурсы будут потеряны.</p>`,'remove:'+index,'Убрать','danger');
    return;
  }
  try {
    const msg=game.dispatch(spec.command,{index,tool,seed:ui.seed,species:ui.species,to:ui.harvestTo});
    const rows=game.state[spec.rows];
    for(let i=0;i<rows.length;i++) {
      if(i===index || rows[i].water!==s[spec.rows][i].water) updatePlot(i);
    }
    const el=$('[data-action="'+spec.key+':'+index+'"]');
    if(el && game.state.settings.animations) {
      const puff=document.createElement('span');
      puff.className='puff '+tool;
      const sprite=tool==='basket'?(b.crop||b.tree):tool==='saplings'?trees[ui.species].stock:tool==='seeds'?ui.seed:tool;
      puff.innerHTML=tool==='water'?icon('drop').repeat(3):icon(sprite);
      el.append(puff);
      puff.onanimationend=()=>puff.remove();
    }
    if(msg) stroke.harvest=(stroke.harvest||0)+spec.count(b);
    patch($('.dock'),tools(game.state,ui));
    beep(tool==='basket'?900:390+(index%48)*25);
    // finish() persists the whole stroke together, including its camera.
    stroke.changed=true;
  } catch(error) {
    stroke.warning=error.message;
  }
}
function finish(stroke) {
  if(ui.page==='garden' && !ui.house) persist();
  if(stroke.warning) toast(stroke.warning,true);
  else if(stroke.harvest) toast('Собрано · '+stroke.harvest+' шт.');
  if(stroke.mode==='clean') persist();
}
function clean(tool,points) {
  if(game.state.paused || !game.state.dirt.length) return;
  scrub(game.state,{tool,points});
  updateDirt(game.state);
  patch($('#purity'),'Чистота '+cleanliness(game.state)+'%');
}
function moveStock(from,to,product,max=false) {
  const quantity=max||ui.fill?'all':ui.units;
  apply('stock',{from,to,product,quantity});
  ui.transferFrom=null;
  ui.part=typeof to==='number'?to:from;
  render();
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
  if(ui.mode==='layout' && ['bed','site','yard','workshop','dragPlot'].includes(name)) {
    if(currentArea(ui).pan) return;
    const area=ui.farmArea,drag=name==='dragPlot';
    const from=drag?id:ui.origin,to=drag?Number(b):id;
    if(from==null) {
      check(territory(s,area)[to]!=null,'Выберите установленную постройку');
      ui.origin=to;
    } else {
      if(from!==to) apply('movePlot',{area,from,to});
      ui.origin=null;
    }
    rememberCamera(ui);
    return render(true);
  }
  switch (name) {
    case 'back': return back();
    case 'go': return go(a);
    case 'area': {
      const area=ui.areas[a];
      if(!area?.spec.label) return;
      if(ui.farmArea===a) return show(zones(s,ui));
      if(area.spec.requires && !s.levels[area.spec.requires]) {
        ui.mapFocus='up-'+area.spec.requires;
        ui.category='unlock';
        go('truck');
        return action('buy:up-'+area.spec.requires);
      }
      if(ui.page==='garden' && !ui.house) persist();
      rememberCamera(ui);
      ui.house=null;
      ui.mode=ui.origin=null;
      ui.farmArea=a;
      render(true);
      return tip(area.pan?'pan':area.tool);
    }
    case 'routes': return show(routes(s,ui.farmArea));
    case 'assignments': return show(assignments(s));
    case 'assignZone':
      return confirmBox('Весь огород',ui.paint?'Назначить культуру «'+crops[ui.paint].name+'» всем грядкам огорода?':'Снять все назначения огорода?','confirmZone');
    case 'confirmZone':
      apply('assignZone',{seed:ui.paint});
      back();
      return render(true);
    case 'layoutMode':
    case 'paint':
    case 'deselect':
    case 'finishMode': {
      rememberCamera(ui);
      if(!ui.mode) ui.modeHeight=$('.dock').getBoundingClientRect().height;
      ui.mode=name==='finishMode'?null:name==='paint'?'assign':'layout';
      ui.origin=null;
      ui.paint=a||null;
      currentArea(ui).pan=false;
      back();
      render(true);
      if(name==='layoutMode') toast('Перетащите объект или выберите его и место. Занятые места поменяются.');
      return;
    }
    case 'cultivate':
      ui.work={area:ui.farmArea,all:true,tool:a};
      return show(workPreview(s,ui.work));
    case 'doWork': {
      const result=apply('cultivate',ui.work);
      render(true);
      return show(zones(game.state,ui,result));
    }
    case 'bulk':
      ui.collection={area:ui.farmArea,all:true,item:a};
      return show(collectionReport(s,collection(s,ui.collection)));
    case 'doBulk': {
      const plan=collection(s,ui.collection);
      apply('collectBulk',ui.collection);
      render(true);
      return show(collectionReport(game.state,plan,true));
    }
    case 'zones': return show(zones(s,ui));
    case 'storeBuilding': {
      check(ui.mode==='layout' && ui.origin!=null);
      rememberCamera(ui);
      apply('storeBuilding',{area:ui.farmArea,index:ui.origin});
      ui.origin=null;
      return render(true);
    }
    case 'workshop': {
      const m=machine(s,s.factory.plots[id]);
      if(!m) return show(equipmentMenu(s,id));
      rememberCamera(ui);
      persist();
      ui.houseId=m.id;
      ui.house='workroom';
      return render(true);
    }
    case 'autoBoard': return show(dashboard(s));
    case 'autoMachine': return show(lineList(s,id));
    case 'editAuto': return show(editLine(s,id,Number(b)));
    case 'factoryMode':
      apply('factoryMode',{mode:a});
      render(true);
      return show(dashboard(game.state));
    case 'recipeFilter': return show(recipeFilter(s));
    case 'distributeStock':
      apply('distributeStock');
      back();
      return render(true);
    case 'runAuto':
      apply('runFactory');
      render(true);
      return show(dashboard(game.state));
    case 'saveMinimum':
      apply('setReserve',{item:$('#autoStock').value,count:$('#autoMinimum').valueAsNumber});
      return show(dashboard(game.state));
    case 'clearAuto':
    case 'pauseAuto':
    case 'saveAuto': {
      const slot=Number(b),old=machine(s,id).rules?.[slot];
      const rule=name==='clearAuto'?null:name==='pauseAuto'?{...old,paused:!old.paused}:{
        recipe:$('#autoRecipe').value,item:$('#autoItem')?.value??'',paused:false,
        target:$('#autoTarget').valueAsNumber,load:$('#autoLoad').valueAsNumber,to:$('#autoTo').value
      };
      apply('configureLine',{house:id,slot,rule,all:name!=='pauseAuto' && $('#autoAll').checked});
      return show(lineList(game.state,id));
    }
    case 'machineLevels': return show(machineLevels(s,a));
    case 'raiseLevel': {
      const type=machine(s,id).type;
      apply('expandMachine',{id});
      render(true);
      return show(machineLevels(game.state,type));
    }
    case 'develop': return show(machineInfo(s,ui));
    case 'bulkLoad':
      show(bulkLoad(s,ui,a));
      return previewLines(s,ui);
    case 'allLines':
    case 'step':
    case 'format':
    case 'selectBase':
    case 'mix':
    case 'mixClear': return adjustLines(s,ui,name,a,b);
    case 'bulkTake': return show(bulkTake(s,ui));
    case 'startLines':
    case 'collectLines':
    case 'upgradeMachine':
    case 'install':
    case 'startJob':
    case 'output': {
      if(name==='upgradeMachine') apply('expandMachine',{id:ui.houseId});
      if(name==='startLines') {
        check(ui.linePlan,'Проверьте загрузку');
        apply('startLines',{...ui.linePlan,confirm:true});
        ui.linePlan=null;
      }
      if(name==='collectLines') {
        const ids=a==='all'?undefined:[...dialog.querySelectorAll('.batch-choice input:checked')].map(e=>Number(e.value));
        apply('collectBulk',{area:'factory',ids,house:ui.houseId,to:$('#bulkTo').value});
      }
      if(name==='install') apply('installMachine',{id,plot:Number(b)});
      if(name==='startJob') {
        check(ui.pendingJob,'Проверьте загрузку');
        apply('startJob',{...ui.pendingJob,confirm:true});
        ui.pendingJob=null;
      }
      if(name==='output') apply('collectJob',{id,to:b});
      back();
      rememberCamera(ui);
      return render(true);
    }
    case 'station':
      show(openStation(s,ui,id,b));
      if($('#batchPreview')) return previewLines(s,ui);
      return previewJob(s,ui);
    case 'reviewJob': {
      const job=readJob(ui);
      const review=jobSummary(s,job);
      ui.pendingJob=job;
      return confirmBox('Запустить партию?',review,'startJob','Запустить');
    }
    case 'unpack': {
      const missing=unpackSpace(s,{from:a,id:Number(b)});
      check(!missing,'Освободите ещё мест · '+missing);
      return confirmBox('Распаковать товар?','Тара не возвращается. Возраст содержимого сохранится.','unseal:'+a+':'+b);
    }
    case 'unseal': return commit('unpack',{from:a,id:Number(b)});
    case 'calendar': return show(calendarView(s,id||s.day));
    case 'shiftTime':
      apply('setShift',{seconds:id});
      return show(calendarView(game.state));
    case 'advertise': return commit('advertise');
    case 'slide': return $('.viewport').scrollBy(id*120,0);
    case 'promo': return show(promoView(s,ui.part));
    case 'discount':
      $('#salePercent').value=id;
      return patch($('#promoPreview'),previewPromo(s,ui.part,id));
    case 'promote':
      return commit('promote',{id:ui.part,product:a,percent:b?0:$('#salePercent').valueAsNumber,
        days:Number($('#promoDays').value),all:!!$('#promoAll')?.checked});
    case 'surplus': return show(surplusBoard(s));
    case 'surplusItem': {
      const g=surplus(s).find(x=>x.id===a);
      if(!g) return show(surplusBoard(s));
      return show(modal(icon(a)+products[a].name,
        row('На складах',g.stock)+row('Оставить минимум',g.keep)+row('Цена за единицу',rub(g.price))+
        '<label>Сколько продать <input id="surplusQty" type="number" inputmode="numeric" min="1" max="'+g.max+'" value="'+g.max+'"></label>'+
        btn('surplusQuote:'+a+':'+g.price,'Рассчитать','primary')+btn('surplus','Назад','soft')));
    }
    case 'surplusQuote': {
      const n=Number($('#surplusQty').value),g=surplus(s).find(x=>x.id===a);
      if(!g || g.price!==Number(b)) return show(surplusBoard(s));
      if(!Number.isSafeInteger(n)||n<1||n>g.max) return toast('Введите количество от 1 до '+g.max);
      return confirmBox('Продать излишки?',row(products[a].name,n)+row('Останется',g.stock-n)+row('К получению',rub(n*g.price)),
        'sellSurplus:'+a+':'+b+':'+n,'Продать');
    }
    case 'sellSurplus':
      apply('sellSurplus',{product:a,price:Number(b),quantity:Number(c)});
      render();
      return show(surplusBoard(game.state));
    case 'contracts': return show(board(s));
    case 'archive': return show(board(s,id));
    case 'contract': return show(dispatchArea(s,findContract(s,id)));
    case 'ship':
      return confirmBox('Отгрузить заказ?',row('Оплата',rub(amount(findContract(s,id)))),'confirmShip:'+id,'Отгрузить');
    case 'confirmShip':
      apply('contract',{id,action:'ship',confirm:true});
      render();
      return show(board(game.state));
    case 'returnAll':
    case 'prepareShelves':
    case 'prepare':
    case 'cancel':
    case 'accept':
    case 'reserve':
    case 'restore': {
      const lot=Number(b);
      if(name==='reserve') {
        const order=findContract(s,id),from=keyOf(c);
        const part=(s[from]??section(s,from).lots).find(l=>l.id===lot);
        const line=order.lines.find(l=>l.product===part.product);
        apply('contract',{id,lot,from,action:name,quantity:Math.min(part.quantity-part.reserved,missing(order,line))});
      } else apply('contract',{id,action:name==='restore'?'return':name==='prepareShelves'?'prepare':name,includeDisplays:name==='prepareShelves',lot,to:c});
      render();
      const current=findContract(game.state,id);
      return show(current?dispatchArea(game.state,current):board(game.state));
    }
    case 'yard': {
      const house=s.ranch.plots[id];
      if(!house) return show(construction(s,id));
      rememberCamera(ui);
      ui.houseId=house;
      ui.house=houseById(s,house).type;
      render(true);
      return tip(currentArea(ui).tool);
    }
    case 'leaveHouse':
      rememberCamera(ui);
      ui.house=null;
      return render(true);
    case 'houseSettings': return show(houseSettings(s,ui.houseId));
    case 'toggleFeed':
      apply('toggleFeed',{house:ui.houseId});
      render();
      return show(houseSettings(game.state,ui.houseId));
    case 'relocate':
      apply('care',{id,house:Number(b),tool:'move'});
      back();
      rememberCamera(ui);
      return render(true);
    case 'build':
    case 'upgradeHouse':
    case 'process':
      if(name==='build') apply('build',{house:Number(a)||a,plot:Number(b)});
      else if(name==='upgradeHouse') apply('expandHouse',{id:ui.houseId});
      else apply('processBatch',{house:ui.houseId,slot:id,mode:isNaN(id)?a:null});
      if(dialog.open) back();
      rememberCamera(ui);
      return render(true);
    case 'touch':
    case 'rename':
    case 'resell':
    case 'sell':
    case 'squeeze': {
      const animal=s.ranch.animals.find(x=>x.id===id);
      check(animal,'Животное не найдено');
      if(name==='touch') {
        const tool=currentArea(ui).tool;
        if(b==='animal') {
          if(tool!=='milk') return show(animalInfo(s,animal));
          check(readyCount(animal),'Молока пока нет');
          return show(milking(animal));
        }
        if(tool==='inspect') return show(animalInfo(s,animal));
        if(!visibleTools(s,ui).includes(b)) return show(houseSettings(s,ui.houseId));
        check(tool===b,'Выберите инструмент «'+toolNames[b]+'»');
        apply('care',{id,tool,to:ui.harvestTo},c?0:460);
      }
      if(name==='rename') apply('care',{id,tool:'name',name:$('#petName').value});
      if(name==='resell') return confirmBox('Продать животное?',
        '<p>Поставщик заплатит '+rub(resale(animal))+'. Несобранная продукция, корм в кормушке и навоз будут потеряны.</p>',
        'sell:'+id,'Продать','danger');
      if(name==='sell') apply('care',{id,tool:'sell',confirm:true});
      if(name==='squeeze') {
        apply('care',{id,tool:'milk',to:ui.harvestTo},350+animal.steps*150);
        const updated=game.state.ranch.animals.find(x=>x.id===id);
        if(readyCount(updated)) return show(milking(updated));
      }
      if(dialog.open) back();
      for(const old of s.ranch.animals.filter(x=>x.house===ui.houseId)) {
        const updated=game.state.ranch.animals.find(x=>x.id===old.id);
        if(old.id!==id && old.food===updated.food && old.water===updated.water &&
          old.manure===updated.manure && String(old.dirt)===String(updated.dirt) && String(old.litter)===String(updated.litter)) continue;
        const tile=$('.stall[data-animal="'+old.id+'"]');
        tile.outerHTML=stall(updated,old.slot,ui.house);
      }
      return render();
    }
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
    case 'achievements': {
      const list=achievements(s);
      return show(modal('Достижения · '+list.filter(x=>x.done).length+' / '+list.length,
        '<p>За текущее прохождение. После престижа остаётся только счётчик прохождений.</p>'+
        list.map(x=>'<section>'+row((x.done?'🏅 ':'')+x.name,Math.min(x.value,x.target)+' / '+x.target)+
          '<small>'+x.description+'</small><progress style="width:100%" value="'+Math.min(x.value,x.target)+'" max="'+x.target+'"></progress></section>').join('')));
    }
    case 'prestigeInfo': return show(prestigePanel(s));
    case 'prestige': {
      check(won(s),'Сначала достигните миллиона оборота');
      if(a!=='yes') return confirmBox('Завершить прохождение?',
        '<p>Ферма, деньги, запасы и улучшения будут удалены. Сохранятся настройки и престиж.</p>'+
        row('Престиж',(s.prestige??0)+' → '+((s.prestige??0)+1))+
        '<p>Откатить перезапуск можно только с копией сохранения.</p>'+btn('export','Скачать копию','soft'),
        'prestige:yes','Сбросить ферму и начать','danger');
      check(save && !broken,'Автосохранение недоступно. Ферма не сброшена.');
      const next=prestige(s,true);
      // Do not discard the current game if storage is full or another tab saved.
      save.save(next);
      replace(next);
      return toast('Новая ферма · Престиж '+next.prestige);
    }
    case 'menu': return show(modal('Ещё',[
      broken?'<p class="warn">Автосохранение отключено. Скачайте копию через настройки.</p>':'',
      `<div class="pair"><span>${icon('star')}Репутация ${s.rating.toFixed(1)}</span><b>${s.phase==='open'?'Открыт':s.phase==='prep'?'Подготовка':'Закрытие'}</b></div>`,
      row(weather(s.day).name,'Чистота '+cleanliness(s)+'%')+'<small>При чистоте ниже 65% покупатели жалуются. Чем ниже репутация, тем меньше посетителей.</small>',
      btn('achievements','🏅 Достижения','soft'),
      btn('prestigeInfo',(won(s)?'🏆 ':'')+'Престиж · '+(s.prestige??0)+(won(s)?' · Игра пройдена':''),won(s)?'primary':'soft'),
      btn('distribution',icon('shelf')+'Выкладка','soft'),btn('lanes',icon('register')+'Кассы','soft'),
      btn('go:stats',icon('stats')+'Статистика','soft'),btn('go:settings',icon('settings')+'Настройки','soft'),
      btn('news',icon('bell')+'Уведомления','soft'),btn('help',icon('help')+'Как играть','soft'),
      btn('pause',s.paused?'Продолжить':'Пауза','soft'),embedded?btn('exit','Закрыть игру','soft'):''
    ].join('')));
    case 'fold': ui.fold=!ui.fold;header();return;
    case 'pan': {
      const area=currentArea(ui);
      area.pan=!area.pan;
      render();
      if(area.pan) tip('pan');
      return;
    }
    case 'hint':
      if(ui.mode) return toast(ui.mode==='assign'?'Проведите по грядкам или выберите весь огород.':'Выберите объект и место. Пустую постройку можно убрать и установить позже.');
      return tip(currentArea(ui).pan?'pan':currentArea(ui).tool,true);
    case 'zoom':
      magnify(ui,id?currentArea(ui).zoom+id*.2:1);
      if(ui.page==='garden' && !ui.house) persist();
      return;
    case 'pause':
      cancelGestures();
      commit('pause');
      if(game.state.paused) resumePrompt();
      return;
    case 'open':
      if (!a && !offerings(s).length && !(s.retail.enabled &&
        retailRows(s).some(x=>x.a?.auto && x.need && x.stock))) {
        return confirmBox('Витрины пусты','<p>Покупатели уйдут без покупок. Можно завершить день без открытия магазина и дождаться урожая.</p>','open:force','Всё равно открыть');
      }
      exitRebuild();
      commit('open');
      return toast('Магазин открыт');
    case 'close': return commit('close');
    case 'end':
      return confirmBox('Завершить день '+s.day+'?',(careWarning(s)?'<p class="warn">'+careWarning(s)+'</p>':'')+
        (!s.gear.irrigation && s.orchard.some(needsWater)?'<p class="warn">Неполитые деревья пропустят день роста.</p>':'')+
        (s.orchard.some(p=>fruitReady(p) && p.ripeDays+1>=trees[p.tree].hang)?'<p class="warn">Сегодня последний день сбора. Созревшие плоды осыплются.</p>':'')+
        (!s.gear.irrigation && s.beds.some(thirsty)?
        '<p class="warn">Неполитые растения сегодня не вырастут.</p>':'')+summary(s.stats)+
        '<details><summary>Спрос и отказы</summary>'+breakdown(s.stats)+'</details>'+
        '<p>Наступит утро. Придут заказы и обновятся цены.</p>','next','Начать день '+(s.day+1));
    case 'next':
      apply('nextDay',{},780);
      fraction=0;
      ui.sale=null;
      ui.areas.orchard.pan=false;
      ui.areas.orchard.tool=game.state.orchard.some(fruitReady)?'basket':game.state.orchard.some(needsWater)?'water':'dig';
      ui.areas.garden.pan=false;
      ui.areas.garden.tool=game.state.beds.some(b=>b.crop && b.growth>=crops[b.crop].days)?'basket':'hoe';
      go('garden');
      if(game.state.gear.autoFeed && shortages(game.state))
        return toast('Не хватает корма. Подробности в уведомлениях.',true);
      return toast(game.state.news[0].text);
    case 'tool': return selectTool(a);
    case 'seed':
      ui.seed=a;
      Object.assign(currentArea(ui),{tool:'seeds',pan:false});
      back();
      render();
      return tip('seeds');
    case 'sapling':
      ui.species=a;
      Object.assign(currentArea(ui),{tool:'saplings',pan:false});
      back();
      render();
      return tip('saplings');
    case 'site':
    case 'bed': {const gesture={};workPlot(id,gesture);return finish(gesture);}
    case 'uproot': commit('tend',{tool:'uproot',index:id,confirm:true});updatePlot(id);return;
    case 'remove': commit('farm',{tool:'spade',index:id});updatePlot(id);return;
    case 'bag': return show(bag(s,ui));
    case 'stockPage': ui.stockPages[a]=Number(b);return render();
    case 'shelfPage': return show(shelves(s,id));
    case 'transferStock': return commit('transferStock',{from:a,to:b});
    case 'collect': return commit('scrub',{tool:'hand',id});
    case 'place': {
      check(!rebuildIssue(s),rebuildIssue(s));
      const m=selection(s,keyOf(a));
      check(m,'Оборудование не найдено');
      go('shop');
      Object.assign(ui.areas.shop,{tool:'rebuild',pan:false});
      ui.moving=m;
      return render();
    }
    case 'position':
      if(ui.areas.shop.tool!=='rebuild' || ui.areas.shop.pan) return;
      return movePreview(ui.moving?{...ui.moving,cell:id}:selection(s,occupant(s,id)));
    case 'turn':
      if(ui.moving) movePreview({...ui.moving,turn:ui.moving.turn?0:90});
      return;
    case 'confirmPlace':
      if(!ui.moving) return;
      apply('place',ui.moving);
      ui.moving=null;
      ui.areas.shop.pan=false;
      return render();
    case 'cancelPlace':
      ui.moving=null;
      ui.areas.shop.pan=false;
      return render();
    case 'endRebuild':
      exitRebuild();
      return render();
    case 'distribution': return show(distribution(s,ui));
    case 'distPage': ui.distPage=id;return show(distribution(s,ui));
    case 'rules': return show(rules(s));
    case 'minimum':
      apply('configureRetail',{key:'minimum',product:$('#reserveSku').value,value:$('#minimum').valueAsNumber});
      return show(rules(game.state,$('#reserveSku').value));
    case 'sectionPlan': return show(sectionPlan(s,id));
    case 'savePlan': {
      const plan={id,product:$('#sku').value||null,all:!!$('#allSections')?.checked,auto:!!$('#automatic')?.checked,
        priority:+$('#priority').value,target:$('#goal').valueAsNumber,source:$('#origin').value};
      const targets=plan.all?owner(s,id).sections:[section(s,id)];
      if(plan.product && targets.some(p=>p.lots.length && p.product!==plan.product)) {
        ui.pendingPlan=plan;
        return confirmBox('Сменить после продажи?','<p>Остатки сохранятся. Чтобы сменить товар сразу, отмените действие и снимите остатки в витрине.</p>','deferPlan','После продажи');
      }
      apply('assign',plan);
      render();
      return ui.part?back():show(distribution(game.state,ui));
    }
    case 'deferPlan': return commit('assign',{...ui.pendingPlan,defer:true});
    case 'bulkAuto':
      apply('configureRetail',{key:'auto',ids:selectionRows(s,ui).filter(x=>x.a).map(x=>x.p.id),value:!!id});
      render();
      return show(distribution(game.state,ui));
    case 'refill':
      apply('refill',a?{fixture:id}:{group:ui.group});
      render();
      return ui.part && a?back():show(distribution(game.state,ui));
    case 'lanes': return show(lanes(s));
    case 'toggleTerminal':
      apply('toggleTerminal',{id});
      patch($('#lanes'),laneList(game.state));
      return render();
    case 'unused': return show(unused(s));
    case 'selectUnused':
      for(const field of dialog.querySelectorAll('[data-unused]')) field.checked=true;
      return;
    case 'disposal': {
      const ids=b?[Number(b)]:[...dialog.querySelectorAll('[data-unused]:checked')].map(el=>+el.dataset.unused);
      check(ids.length,'Выберите оборудование');
      ui.disposal={ids,mode:'sell'};
      return show(disposal(s,ids));
    }
    case 'dispose':
      apply('dispose',{...ui.disposal,to:a,confirm:true});
      ui.moving=ui.disposal=null;
      back();
      return render();
    case 'removeFixture':
      return show(removalDialog(s,ui.moving.id));
    case 'dismantle':
      check(ui.moving?.id===id,'Выберите оборудование');
      apply('dismantle',{id,to:b});
      ui.moving=null;
      ui.areas.shop.pan=false;
      back();
      return render();
    case 'fixture':
      exitRebuild();
      rememberCamera(ui);
      back();
      ui.part=s.fixtures.find(f=>f.id===id).sections[0].id;
      ui.fill=false;ui.units=1;ui.source='bag';
      return render(true);
    case 'leaveFixture': return go(ui.page);
    case 'source':
    case 'fill': {
      if(name==='source') ui.source=a;
      else ui.fill=!ui.fill;
      const t=document.createElement('template');
      t.innerHTML=fixtureView(s,ui);
      patch($('.tray-head'),t.content.querySelector('.tray-head').innerHTML);
      return render();
    }
    case 'part':
      if(ui.transferFrom && id!==ui.transferFrom)
        return moveStock(ui.transferFrom,id,section(s,ui.transferFrom).product);
      ui.part=id;ui.transferFrom=null;return render();
    case 'shiftPart': ui.transferFrom=ui.transferFrom?null:ui.part;return render();
    case 'load': return moveStock(ui.source,Number(b)||ui.part,a);
    case 'between': if(id!==Number(b)) moveStock(id,Number(b),section(s,id).product);return;
    case 'take': {
      const from=Number(b)||ui.part;
      return moveStock(from,ui.source,section(s,from).product,a==='all');
    }
    case 'prices': return show(prices(s));
    case 'price': ui.price=a;return show(priceView(s,a));
    case 'adjust': {
      const value=$('#price');
      value.value=id?clamp(Math.round(Number(value.value)*(1+id*Number($('#percent').value)/100)),1,market.priceLimit):s.market.goods[ui.price].price;
      value.dispatchEvent(new Event('input',{bubbles:true}));
      return;
    }
    case 'set': return commit('setPrice',{product:a,price:$('#price').valueAsNumber});
    case 'move': return show(transfer(s,keyOf(a),Number(b),Number(c)));
    case 'all': $('#quantity').value=$('#quantity').max; return;
    case 'send':
      return commit('move',{from:keyOf(a),id:Number(b),to:keyOf($('#to').value),quantity:$('#quantity').valueAsNumber});
    case 'scan':
      commit('scan',{id,unit:Number(b)},820);
      const laser=$('#scanner');
      if(laser) {
        laser.classList.remove('flash');
        void laser.offsetWidth;
        laser.classList.add('flash');
      }
      return;
    case 'return': return commit('change',{id,remove:Number(b)});
    case 'note': return commit('change',{id,note:Number(b)});
    case 'pay': {
      const first=queueHead(s);
      check(first?.id===id,'Покупатель уже ушёл');
      if(first.method==='cash' && !b && changeGiven(first)!==due(first)) {
        return confirmBox('Сдача не совпадает',`<p>Вместо ${rub(total(first))} вы получите ${rub(first.tender-changeGiven(first))}. Покупатель останется недоволен.</p>`,
          'pay:'+id+':yes','Завершить с ошибкой','danger');
      }
      ui.sale={amount:first.method==='cash'?first.tender-changeGiven(first):total(first)};
      return commit('pay',{id},1050);
    }
    case 'milestone': return show(milestone(s,a));
    case 'catalogueItem':
      ui.category=a;
      go('truck');
      screen.querySelector('[data-action="buy:'+b+'"]')?.scrollIntoView({block:'center'});
      return;
    case 'mapFind':
      back();
      if(!$('.map-window')) {ui.category='unlock';go('truck');}
      focusNode(a);
      return;
    case 'mapFull': {
      const win=$('.map-window'),x=win.scrollLeft+win.clientWidth/2,y=win.scrollTop+win.clientHeight/2;
      win.parentElement.classList.toggle('map-full');
      win.scrollTo(x-win.clientWidth/2,y-win.clientHeight/2);
      return;
    }
    case 'mapZoom': {
      const win=$('.map-window'),scale=ui.mapScale??1;
      ui.mapScale=clamp(scale+(a==='in' ? 0.15 : -0.15),.55,1.6);
      const ratio=ui.mapScale/scale;
      win.firstElementChild.style.zoom=ui.mapScale;
      win.scrollTo((win.scrollLeft+win.clientWidth/2)*ratio-win.clientWidth/2,
        (win.scrollTop+win.clientHeight/2)*ratio-win.clientHeight/2);
      return;
    }
    case 'category':
      ui.mapFocus=null;
      ui.category=a;
      return go('truck');
    case 'plan':
      if(a) ui.planGroup=a;
      return show(stockPlan(s,ui.planGroup));
    case 'adjustStock': {
      const field=dialog.querySelector('[data-draft="'+a+'"],[data-target="'+a+'"]');
      field.value=Number(b)?clamp((field.valueAsNumber||0)+Number(b),0,Number(field.max)):0;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      return;
    }
    case 'replenish':
      show(replenish(s));
      if($('#planTotal')) ui.draft=updateDraft(s);
      return;
    case 'payPlan': return commit('payPlan',ui.draft);
    case 'buy': ui.detail=a;return show(purchase(s,a));
    case 'mapReview':
    case 'review': ui.detail=null;return show(reviewCart(s));
    case 'quantity':
      ui.quantityKey=a;
      show(quantityPicker(s,a));
      return quantityCosts(s,a);
    case 'quick':
      $('#cartQty').value=id;
      return quantityCosts(s,ui.quantityKey);
    case 'setQuantity': return commit('editCart',{key:a,quantity:$('#cartQty').valueAsNumber});
    case 'cart': {
      const count=s.cart.items[a]||0;
      apply('editCart',{key:a,quantity:count+Number(b)});
      render();
      if(dialog.open) show(ui.detail?purchase(game.state,ui.detail):reviewCart(game.state));
      return;
    }
    case 'payCart': return commit('purchaseCart',{revision:id,day:Number(b),total:Number(c)});
    case 'aid': return commit('aid');

    case 'reset':
      if (a) return replace(createGame());
      return confirmBox('Начать заново?','<p>Весь прогресс и счётчик престижа будут удалены. Этот сброс не засчитывает прохождение. Сохраните копию через экспорт, если хотите вернуться к этой игре.</p>','reset:yes','Удалить и начать','danger');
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
  if (e.detail && button.closest('.viewport,.item,.belt-tap,.supply,.pick,.compartment')) return;
  run(button.dataset.action);
});
// All game drags use pointer events. Native image dragging interrupts them.
for(const type of ['contextmenu','dragstart']) {
  document.addEventListener(type,event=>event.preventDefault());
}
document.addEventListener('keydown',e=>{
  if(!dialog.open && e.key==='Escape' && $('.map-full')) return run('mapFull');
  if(!dialog.open && e.key==='Escape' && ui.mode) return run(ui.origin==null?'finishMode':'deselect');
  if(!dialog.open && e.key==='Escape' && ui.areas.shop.tool==='rebuild') return run(ui.moving?'cancelPlace':'endRebuild');
  if (dialog.open || ui.part || e.target.matches('input,select,button') || e.ctrlKey || e.metaKey || e.altKey) return;
  if(e.code==='Space'){e.preventDefault();run('pause');}
  const keys=currentArea(ui)?visibleTools(game.state,ui):[];
  if(keys[Number(e.key)-1]) selectTool(keys[Number(e.key)-1]);
});
document.addEventListener('input',e=>{
  if(e.target.dataset.draft) ui.draft=updateDraft(game.state);
  if(e.target.dataset.target && e.target.validity.valid && e.target.value) {
    const item=e.target.dataset.target;
    apply('planStock',{item,target:e.target.valueAsNumber},0);
    dialog.querySelector('[data-missing="'+item+'"]').textContent=supplyPlan(game.state).find(r=>r.item===item).missing;
  }
  if(e.target.id==='hallX') $('.viewport').scrollLeft=e.target.valueAsNumber;
  if(e.target.id==='salePercent') patch($('#promoPreview'),previewPromo(game.state,ui.part,e.target.valueAsNumber));
  if(e.target.id==='cartQty') quantityCosts(game.state,ui.quantityKey);
  if(e.target.closest('.bulk-fields')) adjustLines(game.state,ui,e.target.id);
  if(e.target.matches('.ingredient input,#pig')) previewJob(game.state,ui);
  if(e.target.id==='units') ui.units=e.target.valueAsNumber;
  if(e.target.id==='price') {
    const n=e.target.valueAsNumber;
    patch($('#predictions'),n>0?priceInfo(game.state,ui.price,n):'Укажите цену');
  }
});
document.addEventListener('change',async e=>{
  const el=e.target;
  try {
    if(['distGroup','distFilter'].includes(el.id)) {
      ui[el.id==='distGroup'?'group':'filter']=el.value;
      ui.distPage=0;
      return show(distribution(game.state,ui));
    }
    if(el.id==='mapJump' && el.value) {focusNode(el.value);el.value='';return;}
    if(el.dataset.include) {
      apply('includeRecipe',{recipe:el.dataset.include,enabled:el.checked},0);
      return;
    }
    if(el.id==='autoStock') {$('#autoMinimum').value=game.state.factory.reserves?.[el.value]??0;return;}
    if(el.id==='reserveSku') {$('#minimum').value=game.state.retail.minimum[el.value]??0;return;}
    if(el.dataset.retail) {
      const key=el.dataset.retail;
      apply('configureRetail',{key,value:el.type==='checkbox'?el.checked:key==='interval'?Number(el.value):el.value});
      render();
      if($('#distList')) patch($('#distList'),distributionList(game.state,ui));
      return;
    }
    if(el.dataset.target) el.value=game.state.management.targets[el.dataset.target]??0;
    if(el.dataset.group) return apply('planStock',{category:el.dataset.group,enabled:el.checked});
    if(el.dataset.enabled) return apply('planStock',{item:el.dataset.enabled,enabled:el.checked});
    if(el.dataset.route) return apply('route',{area:ui.farmArea,item:el.dataset.route,to:el.value});
    if(el.id==='showAssignments') {
      apply('showAssignments',{visible:el.checked});
      return render(true);
    }
    if(el.id==='harvestTo') {ui.harvestTo=el.value;return;}

    if(el.id==='showBought') {ui.showBought=el.checked;return render();}
    if(el.id==='to') {
      const field=$('#quantity');
      field.max=Math.min(Number(el.dataset.available),Number(el.selectedOptions[0].dataset.space));
      field.value=Math.min(Number(field.value),Number(field.max));
      $('#limit').textContent='Вместится до '+field.max+' шт.';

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
const cancelGestures=gestures(screen,{data:()=>({ui,state:game.state}),run,work:workPlot,clean,finish,report,movePreview});
new ResizeObserver(()=>{
  layout(ui);
  if(ui.page==='register') resizeBelts(screen,game.state);
}).observe(screen);
function freeze(hidden) {
  stopped=hidden;
  lastTick=performance.now();
  if(hidden) {
    silence();
    cancelGestures();
    clearInterval(timer);
    timer=undefined;
  } else timer??=setInterval(advance,100);
  document.body.classList.toggle('still',hidden||game.state.paused||!game.state.settings.animations);
}

function advance() {
  const now=performance.now(), elapsed=Math.min(1,(now-lastTick)/1000);
  lastTick=now;
  const s=game.state;
  if (stopped || document.hidden || !ticking(s)) return;
  fraction+=elapsed*s.settings.speed;
  if (fraction<1) return;
  const oldHead=queueHead(s)?.id;
  const oldPhase=s.phase,oldStock=s.stats.autoUnits;
  const watch=ui.part || ui.page==='stats' || ui.page==='crate';
  const status=()=>s.customers.map(c=>c.id+c.stage+c.basket.length).join();
  const before=watch && status();
  while (fraction>=1) {game.tick(); passiveTicks++; fraction--;}
  const changed=watch && before!==status();
  const head=queueHead(s);
  // Batch passive ticks at high speed. Commands, hiding the page and the last
  // tick still flush immediately, even when the shop closes with a queue.
  if(passiveTicks>=s.settings.speed || s.phase!==oldPhase || !ticking(s)) persist();
  header();
  if (oldPhase!==s.phase) toast(s.news[0].text);
  if(head?.id!==oldHead) {
    if(head && ui.page!=='register') {toast('Покупатель ждёт на кассе');beep(740);}
    if (dialog.querySelector('[data-action^="pay:"]')) back();
  }
  if(ui.page==='shop' && !ui.part) redrawShop();
  if($('#lanes')) patch($('#lanes'),laneList(s));
  if($('#distList')) patch($('#distList'),distributionList(s,ui));
  if(watch && (changed || oldStock!==s.stats.autoUnits)) render();
  if(ui.page==='register' && oldHead!==head?.id) {
    if(head) ui.sale=null;
    render();
  }
  if (head && $('#patience')) $('#patience').value=head.left;
}
document.addEventListener('visibilitychange',()=>{persist();freeze(document.hidden);});
window.addEventListener('pagehide',()=>{persist();freeze(true);});
window.addEventListener('pageshow',()=>freeze(document.hidden));
window.addEventListener('message',e=>{
  if(embedded && e.source===parent && e.origin===location.origin && e.data==='gandm:stop') {
    persist();
    freeze(true);
  }
});
try {
  save=new SaveManager(localStorage);
  game.state=save.load()??game.state;
  prepareFarm(game.state);
  loadCameras(game.state,ui);
  persist();
} catch(error) {
  broken=true;
  show(modal('Не удалось загрузить игру',`<p>${escape(error.message)}. Автосохранение отключено. Импортируйте копию или подтвердите начало новой игры.</p>
    <div class="actions">${btn('import','Импорт','primary')}${btn('reset','Новая игра','danger')}</div>`));
}
loadBackground();
render(true);
if (game.state.paused) resumePrompt();
else if(!broken) tip('hoe');
freeze(document.hidden);
