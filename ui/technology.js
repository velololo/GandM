import { offers, quote } from '../systems/suppliers.js';
import { machines, nextLevel } from '../data/factory.js';
import { btn, icon, rub, modal, row } from './common.js';

const branches=[
  ['Оснащение',['factoryLand','packer','mixer']],
  ['Зерно и выпечка',[['wheat',['crusher',['mill',['pastaWorks','bakery']]]]]],
  ['Сахар и консервы',[['sugarBeet',[['sugarPlant',['cannery']]]]]],
  ['Масло и напитки',[['sunflower',['oilPress']],['orchard',['ciderWorks']]]],
  ['Животноводство',[['ranch',['coop',['barn',[['dairyWorks',['cheeseRoom']]]],['pigsty',[['butcher',['mealsWorks']]]]]]]]
];
export function technology(s) {
  function node(entry) {
    const [id,children]=typeof entry==='string'?[entry]:entry;
    const key='up-'+id,{spec,count,reason,cost}=quote(s,key);
    const complete=count>=spec.max;
    const state=count?'owned':reason?'locked':'ready';
    const status=complete?'✓ Открыто':reason||rub(cost);
    const cart=s.cart.items[key];
    const hint=spec.paths?.map(path=>path.map(k=>offers['up-'+k].name).join(' + ')).join(' или ');
    return '<li>'+btn('buy:'+key,icon(spec.icon)+'<span><b>'+spec.name+'</b>'+
      (hint && !count && !reason.startsWith('Нужно')?'<small>'+hint+'</small>':'')+
      '<small>'+status+(count&&!complete?' · есть '+count:'')+(cart?' · в корзине '+cart:'')+'</small></span>','tech-node '+state)+
      (machines[id] && count?btn('machineLevels:'+id,'Уровни цехов · '+count,'soft levels-link'):'')+
      (children?'<ul>'+children.map(node).join('')+'</ul>':'')+'</li>';
  }
  return '<div class="tech"><ul>'+node('factory')+'</ul><small>Нажми на узел для покупки. После оплаты откроются следующие ступени.</small>'+
    branches.map(([name,items])=>'<section><h3>'+name+'</h3><ul>'+items.map(node).join('')+'</ul></section>').join('')+'</div>';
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
