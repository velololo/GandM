import { fixtures } from '../data/equipment.js';
import { dimensions, entrance, footprint, occupant, placement, xy } from '../systems/shop.js';
import { removalPlan } from '../systems/removal.js';
import { btn, disabled, icon, modal } from './common.js';

export const register='<img alt="Касса" draggable="false" src="assets/shop/register.svg">';
export function coords(s,cell,[w,h]=[1,1]) {
  const [x,y]=xy(s,cell);
  return `left:${100*x/s.columns}%;top:${100*y/s.rows}%;width:${100*w/s.columns}%;height:${100*h/s.rows}%`;
}
const item=(s,id)=>s.fixtures.find(f=>f.id===id);
export function selection(s,id) {
  const f=item(s,id);
  return f?{id,cell:f.cell,turn:f.turn}:null;
}

// The anchor stays at the upper left even when the second cell is grabbed.
export function grab(s,move,cell) {
  const f=item(s,move?.id);
  const hits=move && move.cell>=0 && move.cell!==null &&
    (f?footprint(s,{...f,...move}).includes(cell):move.cell===cell);
  const selected=hits?move:selection(s,occupant(s,cell));
  if(!selected) return null;
  const [x,y]=xy(s,cell),[a,b]=xy(s,selected.cell);
  return {selected,dx:x-a,dy:y-b};
}

export function rebuildBar(s,m) {
  const f=item(s,m?.id);
  const actions=m?
    btn('cancelPlace','Отмена','soft')+
    (f && fixtures[f.type].turns.length>1?btn('turn',icon('rotate')+'<span>Поворот</span>','soft rotate','aria-label="Повернуть" title="Повернуть"'):'')+
    (f && f.cell!==null?btn('removeFixture','Убрать ▾','soft remove-fixture','title="Убрать, продать или утилизировать"'):'')+
    btn('confirmPlace','Поставить','primary','disabled'):
    btn('tool:shelf',icon('shelf')+'Витрины','soft');
  return `<div class="move-bar">
    <strong class="placement-status" role="status"></strong>
    <div>${actions}${btn('endRebuild','Выйти','soft','title="Выйти из перестройки"')}</div>
  </div>`;
}

const spot=(s,cell)=>`ряд ${xy(s,cell)[1]+1}, место ${xy(s,cell)[0]+1}`;
function grid(layer,s,m,display) {
  const f=item(s,m?.id);
  // For large floors validate access paths on the selected cell only.
  const lazy=s.columns*s.rows>128 || s.fixtures.length>128;
  const cellsById=new Map();
  for(const entry of s.fixtures) for(const n of footprint(s,entry)) cellsById.set(n,entry.id);
  const cells=Array.from({length:s.columns*s.rows},(_,cell)=>{
    const result=m && !lazy?placement(s,{...m,cell}):null;
    const id=cellsById.get(cell);
    const label=id?fixtures[item(s,id).type].name:cell===entrance(s)?'Вход':'';
    const mark=result?(result.ok?icon('plus'):icon('close')):(id?icon('pan'):'');
    const info=[label,spot(s,cell),result?.reason].filter(Boolean).join(' · ');
    const style=result?(result.ok?'valid':'invalid'):(id?'pickable':'empty-cell');
    return {result,html:btn('position:'+cell,mark,'position '+style,
      `style="${coords(s,cell)}" aria-label="${info}"`)};
  });
  const ghost=m?`<div class="furniture preview${m.turn?' sideways':''}" aria-hidden="true">${display(f,s)}</div>`:'';
  layer.innerHTML=cells.map(c=>c.html).join('')+ghost;
  layer.plan={state:s,id:m?.id,turn:m?.turn,results:cells.map(c=>c.result)};
}

// During a drag only the ghost, status and two highlighted squares are patched.
export function paintBlueprint(s,ui,display) {
  const layer=document.querySelector('.blueprint');
  const furniture=document.querySelector('.fittings');
  const editing=ui.areas.shop.tool==='rebuild';
  if(!editing && !layer.plan) return;
  furniture.inert=editing;
  const m=ui.moving;
  if(!editing || layer.plan?.state!==s || layer.plan.id!==m?.id || layer.plan.turn!==m?.turn) {
    for(const node of furniture.children) node.classList.toggle('origin',editing && node.dataset.object===String(m?.id));
    if(!editing) {
      layer.replaceChildren();
      layer.plan=null;
      return;
    }
    grid(layer,s,m,display);
  }
  const status=document.querySelector('.placement-status');
  const pan=ui.areas.shop.pan;
  if(!m) {
    status.textContent=pan?'Камера · отключите для выбора':'Перестройка · выберите витрину';
    return;
  }
  const f=item(s,m.id);
  const result=layer.plan.results[m.cell]??placement(s,m);
  const ghost=layer.querySelector('.preview');
  const visible=m.cell!==null && m.cell>=0;
  ghost.hidden=!visible;
  if(visible) {
    ghost.style.cssText=coords(s,m.cell,f?dimensions({...f,turn:m.turn}):[1,1]);
    ghost.classList.toggle('valid',result.ok);
    ghost.classList.toggle('invalid',!result.ok);
  }
  layer.querySelector('.obstacle')?.classList.remove('obstacle');
  layer.querySelector('.target')?.classList.remove('target');
  layer.children[result.obstacle]?.classList.add('obstacle');
  if(visible) layer.children[m.cell].classList.add('target');
  const name=fixtures[f.type].name;
  status.classList.toggle('warn',!result.ok && m.cell!==null);
  status.textContent=result.ok?name+' · '+spot(s,m.cell):
    m.cell===null?name+' · Выберите место':result.reason;
  document.querySelector('[data-action="confirmPlace"]').disabled=!result.ok;
}

export function removalDialog(s,id) {
  const {f,count,space}=removalPlan(s,id);
  const title='Убрать оборудование?';
  const options=[['store','На склад'],['bag','В рюкзак'],...(s.gear.coldRoom?[['cold','В холод']]:[])].map(([to,label])=>{
    const short=count-space[to];
    return `<div class="removal-choice">${btn('dismantle:'+id+':'+to,label,'primary',disabled(short>0))}
      <span>Свободно ${space[to]}${short>0?' · не хватает '+short:''}</span></div>`;
  }).join('');
  const permanent='<div class="actions">'+btn('disposal:sell:'+id,'Продать','soft')+btn('disposal:discard:'+id,'Утилизировать','soft')+'</div>';
  return modal(title,`<p><b>${fixtures[f.type].name} · ${count} мест</b></p>
    <p>Оборудование останется в «Витринах». Повторная установка бесплатна.</p>`+
    (count?'<p>Куда перенести все товары?</p>'+options+
      (Math.max(...Object.values(space))<count?'<p class="warn">Недостаточно места. Освободите склад или рюкзак либо снимите часть товара вручную.</p>':''):
      btn('dismantle:'+id,'Убрать','primary'))+permanent+btn('back','Отмена','soft'));
}
