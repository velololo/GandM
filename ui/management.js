import { crops } from '../data/crops.js';
import { catalogue } from '../data/suppliers.js';
import { products, productAvailable } from '../data/products.js';
import { unlocked } from '../systems/farming.js';
import { ranchTools, collection, cultivation, routeProducts } from '../systems/management.js';
import { free, storeKeys, storeNames } from '../systems/storage.js';
import { zoneCount } from '../systems/zones.js';
import { btn, disabled, icon, modal, row, screens } from './common.js';

export function routes(s,area) {
  const r=s.management.routes[area];
  const select=(key,label,value,empty)=>'<label class="destination">'+label+'<select data-route="'+key+'">'+
    (empty?'<option value="">'+empty+'</option>':'')+storeKeys(s).map(k=>
      '<option value="'+k+'" '+(value===k?'selected':'')+'>'+storeNames[k]+'</option>').join('')+'</select></label>';
  return modal('Куда собирать · '+screens[area],btn('zones','К управлению','soft')+
    select('to','По умолчанию',r.to)+select('fallback','При нехватке места',r.fallback,'Оставить на месте')+
    '<small>Индивидуальный выбор заменяет общее направление. Настройки цехов действуют и для упаковок. Корма поступают в припасы.</small>'+
    routeProducts(area).filter(p=>productAvailable(s,p) || r.goods[p.id]).map(p=>
      select(p.id,icon(p.id)+p.name,r.goods[p.id],'По умолчанию')).join(''));
}
export function assignments(s) {
  return modal('Следующая посадка','<small>Выберите культуру и проведите по грядкам или коснитесь отдельных грядок. Текущие посадки сохранятся.</small>'+
    '<div class="actions quick">'+Object.values(crops).filter(c=>unlocked(s,c)).map(c=>
      btn('paint:'+c.id,icon(c.id)+c.name,'soft')).join('')+btn('paint','Снять назначение','soft')+'</div>'+
    '<label><input id="showAssignments" type="checkbox" '+(s.management.showAssignments?'checked':'')+'> Показывать на пустых грядках</label>');
}
export function modeBar(ui) {
  const paint=ui.mode==='assign';
  return '<div class="field-mode">'+(paint?
    btn('assignments',ui.paint?icon(ui.paint)+crops[ui.paint].name:'Снять','soft')+btn('assignZone','Весь участок','soft'):
    '<strong>'+(ui.origin==null?'Перестройка':'Из №'+(ui.origin+1))+'</strong>'+btn('deselect','Отмена','soft',disabled(ui.origin==null)))+
    btn('finishMode','Готово','primary')+'</div>';
}
const labels={eggs:'Собрать все яйца',cowMilk:'Подоить всех коров',goatMilk:'Подоить всех коз'};
export function managementPanel(s,ui) {
  const area=ui.farmArea,garden=area==='garden',farm=garden || area==='orchard';
  if(ui.mode) return '<small>Выберите участок для продолжения работы.</small>'+btn('finishMode','Завершить режим','primary');
  const scope=farm && zoneCount(s,area)>1?'<div class="actions quick">'+
    btn('scope:page','Этот участок',ui.all?'soft':'primary')+btn('scope:all','Все участки',ui.all?'primary':'soft')+'</div>':'';
  const options={area,all:ui.all},p=collection(s,options);
  let stats=row(area==='ranch'?'Животных с продукцией':farm?'Созрело':'Готовых партий',p.count+' · '+p.total+' шт.');
  let actions='';
  if(farm) {
    const feed=cultivation(s,{...options,tool:'feed'});
    const seeds=garden && cultivation(s,{...options,tool:'seeds'});
    stats+=row('Свободно',feed.vacant)+row('Нужно для обработки',(garden?'Семена '+(seeds.total+seeds.untilled)+' · ':'')+'Компост '+feed.total);
    if(garden) actions+=btn('assignments',icon('seeds')+'Назначения','soft');
    if(s.gear.harvester) actions+=btn('bulk',icon('basket')+'Собрать','primary',disabled(!p.count));
    if(garden && s.gear.seeder) actions+=btn('cultivate:seeds','Посадить','soft');
    if(s.gear.spreader) actions+=btn('cultivate:feed','Удобрить','soft');
    actions+=btn('category:garden','Купить инструменты','soft');
  } else if(area==='ranch') {
    for(const [item,gear] of Object.entries(ranchTools)) if(s.gear[gear])
      actions+=btn('bulk:'+item,icon(item)+labels[item]+' · '+(p.goods[item]?.total||0),'soft',disabled(!p.goods[item]));
    if(actions) actions+=btn('bulk','Собрать всю доступную продукцию','primary',disabled(!p.count));
    actions+=btn('category:livestock','Купить инструменты','soft');
  } else actions+=btn('bulk','Забрать готовые партии','primary',disabled(!p.count));
  return scope+'<div class="field-stats">'+stats+'</div><div class="actions quick">'+actions+
    btn('routes','Куда собирать','soft')+btn('layoutMode',icon('rebuild')+'Перестройка','soft')+'</div>';
}
export function workPreview(s,options) {
  const p=cultivation(s,options);
  return modal(options.tool==='feed'?'Внесение компоста':'Посадка по назначениям',
    Object.entries(p.needs).map(([item,r])=>row(icon(catalogue[item].icon)+catalogue[item].name,'Нужно '+r.count+' · есть '+r.stock)).join('')+
    (p.untilled?'<small>Сначала подготовьте грядки мотыгой или купите культиватор. Пропущено · '+p.untilled+'</small>':'')+
    '<small>В порядке номеров, пока хватает запасов.</small>'+
    btn('doWork','Обработать '+p.steps.length+' из '+p.total,'primary',disabled(!p.steps.length)));
}
export function collectionReport(s,p,done=false) {
  const list=Object.entries(p.goods).map(([id,r])=>row(icon(id)+(products[id]??catalogue[id]).name,r.taken+' из '+r.total)).join('');
  const space=storeKeys(s).filter(k=>p.used[k]).map(k=>row(storeNames[k],p.used[k]+' мест из '+free(s,k)+' свободных')).join('');
  return modal(done?'Результат сбора':'Массовый сбор',list+(done?'':space)+
    (p.locked?'<small>Без улучшения пропущено животных · '+p.locked+'</small>':'')+
    (p.blocked?'<small class="warn">Не хватает места. Урожай растения, продукция животного и партия линии собираются целиком.</small>':'')+
    row(done?'Собрано':'К сбору',p.taken)+row(done?'Осталось':'Останется',p.total-p.taken)+
    (done?btn('back','Готово','primary'):btn('doBulk','Собрать','primary',disabled(!p.steps.length))));
}
