import { buildings, species, husbandry, recipes, feeds } from '../data/ranch.js';
import { places, residents, readyCount, hygiene, needsCare, fed, watered, resale } from '../systems/ranch.js';
import { btn, icon, modal, row, escape, rub, money, art } from './common.js';

const label=a=>escape(a.name||species[a.type].name+' '+(a.slot+1));
const supplyLink=()=>btn('category:livestock',icon('truck')+'Закупки','primary');
export function paddock(s) {
  return '<div class="board">'+s.ranch.plots.map((h,i)=>{
    const occupied=h?residents(s,h):[];
    const n=h==='composter'?s.ranch.batches.length:occupied.length;
    const alert=occupied.some(needsCare);
    const title=h?buildings[h].name+' · '+n+'/'+places(s,h):'Площадка '+(i+1);
    return btn('yard:'+i,art('pasture')+(h?art(h):icon('plus'))+
      '<span>'+title+(alert?' <b>!</b>':'')+'</span>','yard-plot');
  }).join('')+'</div>';
}
export function construction(s,plot) {
  const available=Object.keys(buildings).filter(h=>s.levels[h]);
  return modal('Площадка '+(plot+1),available.map(h=>btn('build:'+h+':'+plot,icon(h)+
    (s.ranch.plots.includes(h)?'Перенести':'Поставить')+' · '+buildings[h].name,'soft')).join('')+
    (available.length?'':'<p>Купите постройку, затем коснитесь площадки для установки.</p>')+supplyLink());
}

function animal(a) {
  const sprite=species[a.type].sprite;
  return '<span class="critter '+(fed(a)?'eating':'')+'" style="--delay:-'+a.slot*.69+'s">'+
    art(sprite)+art(sprite+'Head','head')+'</span>';
}
function stain(parts,sprite) {
  return parts.map((value,i)=>value?
    '<i data-segment="'+i+'" style="left:'+100*i/3+'%;">'+art(sprite)+'</i>':'').join('');
}
export function stall(a,i,h) {
  const base=art('stall','planks');
  if(!a) return '<div class="stall">'+base+btn('category:livestock',icon('plus')+'Место '+(i+1),'empty-stall')+'</div>';
  const hen=h==='coop',t=species[a.type],n=readyCount(a);
  const target=(key,contents,title)=>btn('touch:'+a.id+':'+key,contents,'target '+key,
    'aria-label="'+title+' · '+label(a)+'" title="'+title+'"');
  const bowl=(key,type,value,max,title)=>target(key,art(type)+
    (value?'<i style="--fill:'+value/max+'"></i>':'')+'<b>'+value+'/'+max+'</b>',title);
  return '<div class="stall">'+base+
    target('animal',animal(a)+'<span>'+label(a)+'</span>'+
      (!hen&&n?'<b>'+icon(t.product)+n+'</b>':''),'Осмотр')+
    (hen?target('gather',art('nest')+'<i>'+art('eggs').repeat(n)+'</i><b>'+n+'/'+husbandry.nest+'</b>','Гнездо'):'')+
    (a.dirt.some(Boolean)?target('sweep',stain(a.dirt,'mud'),'Грязь · веник'):'')+
    (a.litter.some(Boolean)?target('rake',stain(a.litter,'litter'),'Подстилка · грабли'):'')+
    (a.manure?target('fork',art('manure')+'<b>'+a.manure+'</b>','Навоз · вилы'):'')+
    bowl('ration','trough',a.food,t.ration,feeds[t.feed].name)+
    bowl('drink','waterTub',a.water,t.water,'Вода')+'</div>';
}
function bin(s,i) {
  const batch=s.ranch.batches.find(b=>b.slot===i),spec=recipes[batch?.recipe??'compost'];
  const left=batch?Math.max(0,batch.day+spec.days-s.day):null;
  return btn('process:'+i,art('composter')+
    '<span>'+(batch?left?'Ещё '+left+' дн.':'Забрать '+icon('feed'):'Внести '+spec.amount+' '+icon('manure'))+'</span>','yard-plot');
}
export function interior(s,ui) {
  const h=ui.house,list=residents(s,h);
  return '<div class="board">'+Array.from({length:places(s,h)},(_,i)=>
    h==='composter'?bin(s,i):stall(list.find(a=>a.slot===i),i,h)).join('')+'</div>';
}
export function animalInfo(a) {
  const t=species[a.type];
  return modal(icon(a.type)+label(a),
    '<label>Имя <input id="petName" maxlength="24" placeholder="'+t.name+'" value="'+escape(a.name)+'"></label>'+
    btn('rename:'+a.id,'Сохранить имя','soft')+
    row(feeds[t.feed].name,a.food+'/'+t.ration)+row('Вода',a.water+'/'+t.water)+
    row('Чистота',hygiene(a)+'%')+row('Удовлетворённость за прошлый цикл',a.mood+'%')+
    row('Готово',icon(t.product)+readyCount(a))+row('Корм за всё время',money(a.expenses))+
    '<small>'+t.info+' Без воды или корма продукция не появится.</small>'+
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
