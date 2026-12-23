import { zoneItems } from '../systems/zones.js';
import { pigGrowth } from '../data/factory.js';
import { buildings, species, husbandry, recipes, feeds } from '../data/ranch.js';
import { mature, houseById, places, residents, readyCount, hygiene, manualCare, feedReport, installed, fed, watered, resale } from '../systems/ranch.js';
import { btn, icon, modal, row, escape, rub, money, art } from './common.js';

const label=a=>escape(a.name||(mature(a)?'Свинья':species[a.type].name)+' '+(a.slot+1));
const supplyLink=()=>btn('category:livestock',icon('truck')+'Закупки','primary');
export function paddock(s) {
  return '<div class="board">'+zoneItems(s,'ranch',(h,i)=>{
    const type=houseById(s,h)?.type;
    const occupied=h?residents(s,h):[];
    const n=type==='composter'?s.ranch.batches.filter(b=>b.house===h).length:occupied.length;
    const alert=occupied.some(a=>!fed(a) || manualCare(s,a));
    const number=h && s.levels[type]>1?' №'+(i+1):'';
    const ready=type==='composter'?s.ranch.batches.filter(b=>b.house===h && s.day>=b.day+recipes.compost.days).length:
      occupied.filter(readyCount).length;
    const title=h?buildings[type].name+number+' · '+n+'/'+places(s,h):'Площадка '+(i+1);
    return btn('yard:'+i,art('pasture')+(h?art(type):icon('plus'))+
      (ready?'<b class="ready-jobs">'+icon('check')+ready+'</b>':'')+'<span>'+title+(alert?' <b>!</b>':'')+'</span>','yard-plot');
  }).join('')+'</div>';
}
export function construction(s,plot) {
  const available=s.ranch.buildings;
  return modal('Площадка '+(plot+1),available.map(({id,type})=>{
    const multi=s.levels[type]>1,old=s.ranch.plots.indexOf(id);
    return btn('build:'+(multi?id:type)+':'+plot,icon(type)+
      (old<0?'Поставить':'Перенести с №'+(old+1))+' · '+buildings[type].name+(multi?' #'+id:''),'soft');
  }).join('')+
    (available.length?'':'<p>Купите постройку, затем коснитесь площадки для установки.</p>')+supplyLink());
}

function animal(a) {
  const sprite=a.type==='pig'?mature(a)?'pigAdult':a.growth>=pigGrowth.days*50?'pigGrowing':'pig':species[a.type].sprite;
  return '<span class="critter '+(fed(a)?'eating':'')+'" style="--delay:-'+a.slot*.69+'s">'+
    art(sprite)+art(sprite+'Head','head')+'</span>';
}
function bedding(a) {
  const clean=hygiene(a);
  const state=clean===100?'Чистое сено':clean>=65?'Загрязнённое сено':'Грязная подстилка';
  return '<span class="hay-bed '+(clean===100?'fresh':clean>=65?'used':'dirty')+'" title="'+state+'">'+
    (a.litter.some(Boolean)?art('litter'):'')+(a.dirt.some(Boolean)?art('mud'):'')+
    (a.manure?art('manure')+'<b>'+a.manure+'</b>':'')+'</span>';
}
export function stall(a,i,h) {
  const base=art('stall','planks');
  if(!a) return '<div class="stall">'+base+btn('category:livestock',icon('plus')+'Место '+(i+1),'empty-stall')+'</div>';
  const hen=h==='coop',t=species[a.type],n=readyCount(a);
  const target=(key,contents,title)=>btn('touch:'+a.id+':'+key,contents,'target '+key,
    'aria-label="'+title+' · '+label(a)+'" title="'+title+'"');
  const bowl=(key,type,value,max,title)=>target(key,art(type)+
    (value?'<i style="--fill:'+value/max+'"></i>':'')+'<b>'+value+'/'+max+'</b>',title);
  return '<div class="stall" data-animal="'+a.id+'">'+base+
    target('animal',animal(a)+'<span>'+label(a)+'</span>'+
      (a.type==='pig'?'<b>'+Math.floor(a.growth/pigGrowth.days)+'%</b>':'')+
      (!hen&&n?'<b>'+icon(t.product)+n+'</b>':''),'Осмотр')+
    (hen?target('gather',art('nest')+'<i>'+art('eggs').repeat(n)+'</i><b>'+n+'/'+husbandry.nest+'</b>','Гнездо'):'')+
    target('clean',bedding(a),'Уборка · чистота '+hygiene(a)+'%')+
    bowl('ration','trough',a.food,t.ration,feeds[t.feed].name)+
    bowl('drink','waterTub',a.water,t.water,'Вода')+'</div>';
}
function bin(s,i,house) {
  const batch=s.ranch.batches.find(b=>b.house===house && b.slot===i),spec=recipes[batch?.recipe??'compost'];
  const left=batch?Math.max(0,batch.day+spec.days-s.day):null;
  return btn('process:'+i,art('composter')+
    '<span>'+(batch?left?left+' дн.':icon('check'):icon('plus')+spec.inputs.manure+icon('manure'))+'</span>','yard-plot',
    'aria-label="Отсек '+(i+1)+' · '+(batch?left?'Осталось дней '+left:'Забрать компост':'Добавить навоз')+'"');
}
export function interior(s,ui) {
  const h=ui.house,list=residents(s,ui.houseId);
  return '<div class="board">'+Array.from({length:places(s,ui.houseId)},(_,i)=>
    h==='composter'?bin(s,i,ui.houseId):stall(list.find(a=>a.slot===i),i,h)).join('')+'</div>';
}
export function animalInfo(s,a) {
  const t=species[a.type];
  return modal(icon(a.type)+label(a),
    '<label>Имя <input id="petName" maxlength="24" placeholder="'+t.name+'" value="'+escape(a.name)+'"></label>'+
    btn('rename:'+a.id,'Сохранить имя','soft')+
    row(feeds[t.feed].name,a.food+'/'+t.ration)+row('Вода',a.water+'/'+t.water)+
    row('Чистота',hygiene(a)+'%')+row('Удовлетворённость за прошлый цикл',a.mood+'%')+
    (a.type==='pig'?row('Откорм',mature(a)?'Зрелая свинья':(a.growth>=pigGrowth.days*50?'Подросток':'Поросёнок')+' · '+Math.floor(a.growth/pigGrowth.days)+'%')+
      row('Вес',a.weight+' кг'):row('Готово',icon(t.product)+readyCount(a)))+row('Корм за всё время',money(a.expenses))+
    '<small>'+t.info+' Без воды или корма продукция не появится.</small>'+
    installed(s,t.requires).filter(b=>b.id!==a.house && places(s,b.id)>residents(s,b.id).length).map(b=>
      btn('relocate:'+a.id+':'+b.id,'Переселить · '+buildings[b.type].name+' №'+(s.ranch.plots.indexOf(b.id)+1),'soft')).join('')+
    btn('resell:'+a.id,'Продать за '+rub(resale(a)),'danger'));
}
export function milking(a) {
  const n=readyCount(a),m=husbandry.milkSteps;
  return modal('Доение · '+label(a),'<div class="milking">'+animal(a)+
    '<div class="pail"><i style="height:'+100*a.steps/m+'%"></i></div></div>'+
    row('Осталось надоить',(n-Math.floor(n*a.steps/m))+' из '+n)+
    btn('squeeze:'+a.id,'Доить · '+(a.steps+1)+' / '+m,'primary pump')+
    '<small>Нажимайте «Доить». После последнего нажатия вся партия попадёт в рюкзак. Завершите до конца дня.</small>');
}

export function houseSettings(s,id) {
  const b=houseById(s,id),spec=buildings[b.type],price=spec.prices[b.level];
  return modal(spec.name+' №'+(s.ranch.plots.indexOf(id)+1),
    row('Уровень '+['I','II','III','IV'][b.level],residents(s,id).length+' / '+places(s,id))+
    (price?btn('upgradeHouse','Расширить до '+spec.sizes[b.level+1]+' мест · '+rub(price),'primary'):'')+
    (s.gear.autoFeed?btn('toggleFeed',(b.feedEnabled?'Отключить':'Включить')+' автокормление здесь','soft'):'')+
    '<h3>Корм на всю ферму</h3>'+feedReport(s).filter(r=>r.daily).map(r=>
      '<div class="'+(r.short?'warn':'')+'">'+row(icon(r.item)+r.name,r.stock+' шт.')+
      '<small>Норма '+r.daily+' в день · осталось раздать '+r.need+(r.short?' · не хватает '+r.short:'')+'</small></div>').join('')+
    '<small>Корм раздаётся в порядке покупки построек, внутри каждой — по номеру стойла. Если целой порции не хватает, очередь переходит дальше.</small>'+
    btn('category:fodder','Купить корм','soft')+btn('category:livestock','Улучшения ухода','soft'));
}
