import { crops } from '../data/crops.js';
import { catalogue } from '../data/suppliers.js';
import { products, productAvailable } from '../data/products.js';
import { unlocked } from '../systems/farming.js';
import { ranchTools, collection, cultivation, routeProducts } from '../systems/management.js';
import { free, storeKeys, storeNames } from '../systems/storage.js';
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
    btn('assignments',ui.paint?icon(ui.paint)+crops[ui.paint].name:'Снять','soft')+btn('assignZone','Весь огород','soft'):
    '<strong>'+(ui.origin==null?'Перестройка':'Из №'+(ui.origin+1))+'</strong>'+btn('deselect','Отмена','soft',disabled(ui.origin==null)))+
    (!paint && ui.origin!=null && ['factory','ranch'].includes(ui.farmArea)?btn('storeBuilding','Убрать','soft'):'')+
    btn('finishMode','Готово','primary')+'</div>';
}
export function managementPanel(s,ui) {
  const area=ui.farmArea,garden=area==='garden',farm=garden || area==='orchard';
  if(ui.mode) return btn('finishMode','Завершить режим','primary');
  const options={area,all:true},p=collection(s,options);
  const canCollect=farm?s.gear.harvester:area==='ranch'?Object.values(ranchTools).some(k=>s.gear[k]):true;
  const stats=[row(farm?'Созрело':area==='ranch'?'Продукция':'Готово',p.total+' шт.')];
  const actions=[];
  if(canCollect) actions.push(btn('bulk',icon('basket')+'Собрать всё','primary',disabled(!p.count)));
  if(farm) {
    const feed=cultivation(s,{...options,tool:'feed'});
    stats.push(row('Свободно',feed.vacant));
    if(garden && s.gear.seeder) {
      const seeds=cultivation(s,{...options,tool:'seeds'});
      actions.push(btn('cultivate:seeds','Посадить · '+(seeds.total+seeds.untilled),'soft',disabled(!seeds.total && !seeds.untilled)));
    }
    if(s.gear.spreader) actions.push(btn('cultivate:feed','Удобрить · '+feed.total,'soft',disabled(!feed.total)));
    if(garden) actions.push(btn('assignments',icon('seeds')+'Назначения','soft'));
  }
  if(area==='ranch') {
    for(const [item,gear] of Object.entries(ranchTools)) if(s.gear[gear] && p.goods[item])
      stats.push(row(icon(item)+products[item].name,btn('bulk:'+item,'Собрать · '+p.goods[item].total,'soft')));
  }
  return '<div class="field-stats">'+stats.join('')+'</div><div class="field-actions">'+actions.join('')+'</div>'+
    '<div class="field-actions">'+btn('routes','Куда собирать','soft')+btn('layoutMode',icon('rebuild')+'Перестройка','soft')+'</div>';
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
