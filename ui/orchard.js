import { trees } from '../data/trees.js';
import { fruitReady, cycleDays, needsWater, fruitCount, treeStage } from '../systems/orchard.js';
import { supplyCount } from '../systems/inventory.js';
import { btn, icon, modal, row, disabled } from './common.js';

const stages={empty:'Свободное место',pit:'Посадочная яма',young:'Саженец',growing:'Растёт',
  adult:'Взрослое дерево',bloom:'Цветёт',forming:'Завязались плоды',ripe:'Плоды созрели'};
const layer=src=>`<svg class="tree-layer" aria-hidden="true" viewBox="0 0 180 185"><use href="${src}"/></svg>`;

export function siteView(p,i) {
  const phase=treeStage(p), t=trees[p.tree];
  const ground=t?p.water?'wet':'dry':phase;
  const left=t?t.hang-p.ripeDays:0;
  const label=`Место ${i+1} · ${t?t.name+' · ':''}${stages[phase]}${needsWater(p)?' · Нужен полив':''}`;
  const status=fruitReady(p)?icon('check')+' '+left+' д.':needsWater(p)?icon('drop'):icon('water');
  return btn('site:'+i,layer('assets/orchard/places.svg#'+ground)+(t?layer(t.stages[phase]):'')+
    `<span class="plot-number">${i+1}</span>`+
    (t?`<span class="tree-state">${p.fed?icon('feed'):''}${status}</span>`:''),
    'site '+phase+(needsWater(p)?' thirsty':'')+(fruitReady(p)&&left===1?' last-day':'')+(p.water?' watered':''),
    `title="${label}" aria-label="${label}"`);
}
export function siteInfo(p,i) {
  const t=trees[p.tree];
  if(!t) return modal('Место '+(i+1),p.tilled?'Выберите саженец и посадите его в яму.':'Подготовьте место инструментом «Яма».');
  return modal(icon(t.id)+t.name+' · '+(i+1),
    row('Возраст',p.age+' дн.')+row('Состояние',stages[treeStage(p)])+
    row('Цикл',p.cycles+1)+row('Ожидаемый урожай',(p.fed?t.yieldCount+' → ':'')+fruitCount(p)+' шт.')+
    (fruitReady(p)?row('До осыпания',t.hang-p.ripeDays+' дн.'):
      row('До сбора',cycleDays(p)-p.progress+' дн. с поливом')+row('Полив',needsWater(p)?'Нужен':'Готово'))+
    row('Компост',p.fed?'Внесён':'Нет')+row('Хранение после сбора',t.life+' дн.')+
    '<small>После сбора дерево остаётся. Компост даёт +50% с округлением, вносится один раз за цикл и сбрасывается после сбора.</small>');
}
export function saplings(s) {
  const options=Object.values(trees).filter(t=>s.levels[t.requires]).map(t=>{
    const n=supplyCount(s,t.stock);
    return btn('sapling:'+t.id,icon(t.stock)+
      `<div><b>${t.name} × ${n}</b><small>Первый сбор через ${t.days} дн. · ${t.yieldCount} шт. каждые ${t.repeat} дн.</small></div>`+icon('arrow'),'entry',disabled(!n));
  });
  return modal(icon('orchard')+'Выбор саженца',options.join('')+btn('category:sapling','Заказать саженцы','primary'));
}
