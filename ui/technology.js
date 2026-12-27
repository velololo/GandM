import { offers, quote, pending, cartTotal } from '../systems/suppliers.js';
import { machines, nextLevel } from '../data/factory.js';
import { btn, icon, rub, modal, row, escape } from './common.js';

// A shared coordinate system keeps branches stable as the farm grows.
// Solid lines show a prerequisite. Dotted lines group independent purchases.
const nodes=[];
const keyOf=id=>offers['up-'+id]?'up-'+id:id;
function column(parent,x,y,ids) {
  ids.split(' ').forEach((id,i)=>nodes.push({key:keyOf(id),parent:keyOf(parent),x,y:y+i}));
}
column('start',1,7,'tomato potato');
column('tomato',2,7,'berry');
column('potato',2,8,'orchard pumpkin');
column('orchard',3,0,'tree-pear tree-plum tree-cherry tree-apricot tree-peach tree-raspberry tree-currant tree-blueberry factory tree-orange');
column('factory',4,5,'packer mixer ciderWorks wheat sugarBeet sunflower');
column('wheat',5,7,'crusher mill');
column('mill',6,7,'pastaWorks bakery');
column('sugarBeet',5,9,'sugarPlant');
column('sugarPlant',6,9,'cannery');
column('sunflower',5,10,'oilPress');
column('start',1,1,'sprinkler seeder harvester spreader kit');
column('sprinkler',2,1,'irrigation');
column('seeder',2,2,'cultivator');
column('kit',2,5,'robot');
column('start',1,13,'ranch');
column('ranch',2,10,'composter coop barn pigsty stableKit pipe dispenser');
column('coop',3,11,'eggCollector');
column('barn',3,12,'milker dairyWorks');
column('pigsty',3,14,'butcher');
column('dairyWorks',4,13,'cheeseRoom');
column('butcher',4,14,'mealsWorks');
column('stableKit',3,15,'autoClean');
column('pipe',3,16,'autoDrink');
column('dispenser',3,17,'autoFeed');
column('start',1,18,'till bulkStock');
column('till',2,18,'autoTill');
column('bulkStock',2,19,'autoStock');
const places=new Map(nodes.map(n=>[n.key,n]));
places.set('start',{key:'start',x:0,y:8});
const anchors=[['potato','Огород'],['sprinkler','Инструменты'],['orchard','Сад'],['tree-cherry','Деревья'],['ranch','Ферма'],['factory','Цеха'],['mill','Переработка'],['till','Магазин'],['autoDrink','Уход']];
const W=134,H=110,px=n=>n.x*W+70,py=n=>n.y*H+64;
function position(n) {return 'style="left:'+(px(n)-56)+'px;top:'+(py(n)-47)+'px"';}
export function technology(s) {
  let links='',cards='',owned=0;
  for(const n of nodes) {
    const {key}=n,{spec,count,reason,cost}=quote(s,key);
    const parent=places.get(n.parent),cart=s.cart.items[key],delivery=key.startsWith('up-')?0:pending(s,key);
    const state=count?'owned':delivery?'waiting':reason?'locked':'ready';
    const repeat=spec.max!==1;
    const status=repeat?(count?'Построено':reason?'Закрыто':'В каталоге'):cart?'В корзине × '+cart:delivery?'В пути × '+delivery:count?(spec.max===1?'Открыто':'Есть × '+count):reason?(spec.day>s.day?'День '+spec.day:'Закрыто'):rub(cost);
    if(count) owned++;
    const solid=[spec.previous,spec.requires,...(spec.paths??[]).flat()].some(id=>id && keyOf(id)===n.parent);
    const turn=px(parent)+W/2+(n.y<parent.y?-8:n.y>parent.y?8:0);
    links+='<path d="M'+px(parent)+' '+py(parent)+' H'+turn+' V'+py(n)+' H'+px(n)+'" class="'+state+(solid?'':' group-link')+'"/>';
    const label=spec.name;
    const art=spec.sprite?'<img alt="" src="'+spec.sprite+'">':icon(spec.icon);
    const hint=count?'✓':delivery?'…':reason?icon('lock'):repeat?'↗':'+';
    cards+=btn((repeat?'milestone:':'buy:')+key,'<i class="map-medal">'+art+'<em>'+hint+'</em></i><b>'+label+'</b><small>'+status+'</small>',
      'map-node '+state,position(n)+' data-node="'+key+'" title="'+escape(label+' · '+(reason||status))+'"');
  }
  const shortcuts=anchors.map(([id,label])=>'<option value="'+keyOf(id)+'">'+label+'</option>').join('');
  return '<div class="tech"><div class="map-controls"><select aria-label="Перейти к ветке" id="mapJump"><option value="">К ветке…</option>'+shortcuts+'</select>'+
    '<small>'+owned+' / '+nodes.length+'</small>'+btn('mapZoom:out','−','soft','aria-label="Отдалить"')+btn('mapZoom:in','+','soft','aria-label="Приблизить"')+
    btn('mapFull',icon('pan'),'soft','aria-label="Развернуть или свернуть карту"')+'</div>'+
    '<div class="map-window" tabindex="0" aria-label="Карта развития"><div class="map-plane">'+
    '<svg width="950" height="2220" aria-hidden="true">'+links+'</svg>'+
    '<div class="map-node owned" data-node="start" '+position(places.get('start'))+'><i class="map-medal">'+icon('garden')+'</i><b>Грядки</b><small>Старт</small></div>'+cards+
    '</div></div>'+(cartTotal(s)?btn('mapReview',icon('basket')+'Корзина · '+rub(cartTotal(s)),'primary map-pay'):'')+'<small class="map-key">✓ Куплено　 + Доступно　 ··· Направление　 ━ Условие</small></div>';
}
// A building can be a prerequisite, but quantities belong to the catalogue.
export function milestone(s,key) {
  const {spec,reason,count}=quote(s,key);
  const label=spec.category==='factory'?'Цеха':'Животноводство';
  return modal(icon(spec.icon)+spec.name,'<p>'+spec.info+'</p>'+row('Построено',count)+
    (reason?'<p>'+escape(reason)+'</p>':'')+linksFor(s,key)+
    btn('catalogueItem:'+spec.category+':'+key,'В каталог · '+label,'primary'));
}
export function linksFor(s,key) {
  const spec=offers[key];
  if(!places.has(key)) return '';
  const link=id=>{
    const ref=keyOf(id);
    return btn('mapFind:'+ref,(quote(s,ref).count?'✓ ':'')+offers[ref].name,'soft');
  };
  const required=[spec.previous,spec.requires].filter(Boolean);
  const routes=spec.paths?.map(path=>'<div>'+path.map(link).join(' + ')+'</div>').join(' или ');
  const info=required.map(link).join(' + ')+(routes?(required.length?'<small>Дополнительно</small>':'')+routes:'');
  const levels=machines[spec.id] && s.levels[spec.id]?btn('machineLevels:'+spec.id,'Уровни цехов','primary'):'';
  return '<div class="map-links">'+(info?'<small>Что нужно открыть</small>'+info:'')+levels+'</div>';
}

export function focusNode(key) {
  const win=document.querySelector('.map-window'),node=win?.querySelector('[data-node="'+key+'"]');
  if(!node) return;
  const r=node.getBoundingClientRect(),v=win.getBoundingClientRect();
  win.scrollBy(r.left+r.width/2-v.left-v.width/2,r.top+r.height/2-v.top-v.height/2);
  win.querySelector('.map-focus')?.classList.remove('map-focus');
  node.classList.add('map-focus');
}
export function mountMap(ui,old) {
  const win=document.querySelector('.map-window');
  if(!win) return;
  const plane=win.firstElementChild;
  ui.mapScale??=win.clientWidth<380 ? 0.82 : 1;
  plane.style.zoom=ui.mapScale;
  win.parentElement.classList.toggle('map-full',!!old?.full);
  if(old) {win.scrollLeft=old.x;win.scrollTop=old.y;}
  else focusNode(ui.mapFocus||'up-potato');
  let drag;
  win.onpointerdown=e=>{
    if(e.pointerType!=='mouse'||e.button!==0) return;
    drag={x:e.clientX,y:e.clientY,left:win.scrollLeft,top:win.scrollTop};
  };
  win.onpointermove=e=>{
    if(!drag||!(e.buttons&1)) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved && Math.hypot(dx,dy)<5) return;
    win.setPointerCapture(e.pointerId);
    drag.moved=true;
    win.scrollTo(drag.left-dx,drag.top-dy);
  };
  win.onpointerup=win.onpointercancel=()=>{drag=null;};
}
export function machineLevels(s,type) {
  const spec=machines[type];
  return modal(spec.name,s.factory.machines.filter(m=>m.type===type).map(m=>{
    const i=s.factory.plots.indexOf(m.id),next=nextLevel(m);
    return '<section class="tech-levels"><b>'+(i<0?'Не установлен':'Площадка №'+(i+1))+'</b>'+
      spec.levels.map((level,j)=>row((j<m.level?'✓ ':j===m.level?'● ':'')+'Ур. '+(j+1),
        level.slots+(type==='cheeseRoom'?' мест':' линий × '+level.load)+(j>m.level?' · '+rub(level.price):''))).join('')+
      (next && i>=0?btn('raiseLevel:'+m.id,'Улучшить · '+rub(next.price),'primary'):next?'Установите станок':'Максимальный уровень')+'</section>';
  }).join(''));
}
