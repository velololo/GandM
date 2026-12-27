import { btn, modal, escape, icon } from './common.js';
import { machine, machineRecipes } from '../systems/factory.js';
import { machines, recipes, machineLevel, lineCount } from '../data/factory.js';
import { plant, products, productAvailable } from '../data/products.js';
import { forecastLine } from '../systems/autopilot.js';

const option=(id,label,current)=>'<option value="'+id+'" '+(current===id?'selected':'')+'>'+label+'</option>';
const number=(id,label,value,min=0,max=999999)=>'<label>'+label+'<input type="number" inputmode="numeric" id="'+id+'" min="'+min+'" max="'+max+'" value="'+value+'"></label>';
const title=(s,m)=>machines[m.type].name+' №'+(s.factory.plots.indexOf(m.id)+1);
const choices=s=>Object.values(products).filter(p=>productAvailable(s,p)).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
const reserved=(s,id)=>s.factory.reserves?.[id]??0;
export function dashboard(s) {
  const byButton=s.factory.mode==='button';
  const stock=choices(s).filter(p=>!p.base);
  const reserves=Object.entries(s.factory.reserves??{}).map(([id,n])=>products[id].name+' × '+n);
  const rows=s.factory.plots.filter(Boolean).map(id=>{
    const m=machine(s,id),rules=Object.values(m.rules??{}).filter(r=>!r.paused);
    const active=s.factory.batches.filter(b=>b.house===id).length;
    const manual=['butcher','cheeseRoom'].includes(m.type);
    const info=manual?m.type==='butcher'?'Ручной забой':'Автоприём сыра':'Правила · '+rules.length;
    const label=icon(m.type)+'<span>'+title(s,m)+'<small>'+info+' · занято '+active+'/'+lineCount(m)+'</small></span>';
    return manual?'<div class="auto-static">'+label+'</div>':btn('autoMachine:'+id,label,'soft');
  }).join('');
  return modal('Управление цехами','<div class="auto-plan">'+
    '<div class="actions">'+btn('factoryMode:auto','Авто',byButton?'soft':'primary','aria-pressed="'+!byButton+'"')+
    btn('factoryMode:button','По кнопке',byButton?'primary':'soft','aria-pressed="'+byButton+'"')+'</div>'+
    (byButton?'<small>Утром только выгрузка. «Распределить» пополнит витрины по правилам магазина, затем разделит сырьё между свободными линиями. Расходы спишутся сразу.</small>'+
      btn('recipeFilter','Выбор рецептов · исключено '+Object.keys(s.factory.excluded??{}).length,'soft')+
      btn('distributeStock','Распределить остатки','primary'):
      '<small>Утром выгружаются готовые партии и запускаются закреплённые рецепты. Для равномерной загрузки выберите «По кнопке».</small>'+
      btn('runAuto','Запустить настроенные линии','primary'))+
    '<details><summary>Резерв сырья · '+reserves.length+'</summary><p>Автозагрузка оставит это количество для ручных рецептов. Заказы с резервом защищены отдельно.</p>'+
    '<label>Сырьё<select id="autoStock">'+stock.map(p=>option(p.id,p.name)).join('')+'</select></label>'+
    number('autoMinimum','Оставлять',reserved(s,stock[0]?.id))+btn('saveMinimum','Сохранить резерв','soft')+'</details>'+
    (reserves.length?'<small>'+reserves.join(' · ')+'</small>':'')+(rows||'Установите первый станок.')+'</div>');
}
export function lineList(s,id) {
  const m=machine(s,id);
  const lines=Array.from({length:lineCount(m)},(_,slot)=>{
    const r=m.rules?.[slot];
    const label=r?recipes[r.recipe].name+(r.item?' · '+products[r.item].name:'')+' × '+r.load:s.factory.mode==='button' && m.type!=='packer'?'Свободный выбор':'Ручная';
    const status=r && s.factory.mode==='button' && s.factory.excluded?.[r.recipe]?'Исключено из распределения':r?escape(forecastLine(s,m,slot,r).status)+(r.target?' · до '+r.target:''):'Выбрать рецепт';
    return btn('editAuto:'+id+':'+slot,'<b>'+(slot+1)+'</b><span>'+label+'<small>'+status+'</small></span>','soft');
  }).join('');
  return modal(title(s,m),'<div class="auto-plan">'+btn('autoBoard','Все цеха и резервы','soft')+lines+'</div>');
}
export function editLine(s,id,slot) {
  const m=machine(s,id),r=m.rules?.[slot];
  const options=machineRecipes(m).filter(spec=>spec.id!=='meat' && Object.keys(spec.outputs).every(k=>!products[k]||productAvailable(s,products[k])));
  const items=choices(s).filter(p=>m.type==='packer'?p.base && s.market.goods[p.id]:plant(p));
  const select=['packer','mixer'].includes(m.type);
  if(!options.length || (select && !items.length)) return modal('Нет рецептов','Откройте сырьё и оборудование в дереве производства.');
  const load=machineLevel(m).load;
  return modal('Линия '+(slot+1)+' · '+title(s,m),'<div class="auto-plan">'+
    '<label>Рецепт<select id="autoRecipe">'+options.map(spec=>option(spec.id,spec.name+' · '+spec.expense+' ₽',r?.recipe)).join('')+'</select></label>'+
    (select?'<label>Продукт<select id="autoItem">'+items.map(p=>option(p.id,p.name,r?.item)).join('')+'</select></label>':'')+
    number('autoLoad','Порций за запуск · до '+load,r?.load??1,1,load)+
    number('autoTarget','Запас готового товара',r?.target??0)+
    '<small>0 — без ограничения. Учитываются свободные остатки в рюкзаке, на складе, в холоде и партии в работе. Последняя порция целая.</small>'+
    '<label>Выгрузка<select id="autoTo">'+option('store','Склад',r?.to)+(s.gear.coldRoom?option('cold','Холод',r?.to):'')+'</select></label>'+
    '<label><input id="autoAll" type="checkbox"> Заменить настройки всех линий этого цеха</label>'+
    btn('saveAuto:'+id+':'+slot,s.factory.mode==='button'?'Закрепить рецепт':'Включить со следующего утра','primary')+
    (r?btn('pauseAuto:'+id+':'+slot,r.paused?'Возобновить':'Приостановить','soft')+btn('clearAuto:'+id+':'+slot,s.factory.mode==='button'?'Снять закрепление':'Вернуть ручное управление','soft'):'')+
    btn('autoMachine:'+id,'Назад','soft')+'</div>');
}

export function recipeFilter(s) {
  const groups=[...new Set(s.factory.machines.map(m=>m.type))].filter(type=>!['butcher','cheeseRoom'].includes(type));
  return modal('Рецепты распределения','<div class="auto-plan">'+
    btn('autoBoard','К настройкам','soft')+
    '<small>Галочка разрешает рецепт на всех станках этого типа. Выбор сохраняется сразу. На ручную загрузку и утренний режим не влияет.</small>'+
    '<small>Забой только вручную. Для фасовки закрепите формат. Кормосмеситель получает остатки после остальных цехов.</small>'+
    groups.map(type=>'<section><b>'+icon(type)+machines[type].name+'</b>'+
      machineRecipes({type}).map(r=>'<label><input type="checkbox" data-include="'+r.id+'" '+(s.factory.excluded?.[r.id]?'':'checked')+'>'+r.name+' · '+r.expense+' ₽</label>').join('')+'</section>').join('')+
    btn('autoBoard','Готово','primary')+'</div>');
}
