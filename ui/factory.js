import { zoneItems } from '../systems/zones.js';
import { machineLevel, nextLevel, lineCount } from '../data/factory.js';
import { machineRecipes, planLines } from '../systems/factory.js';
import { storeKeys, storeNames, free } from '../systems/storage.js';
import { recipes, machines, materials, formats } from '../data/factory.js';
import { products, packId, formatsFor } from '../data/products.js';
import { catalogue } from '../data/suppliers.js';
import { machine, eligible, planJob, outputAge } from '../systems/factory.js';
import { distribute, daysLeft } from '../systems/processing.js';
import { supplyCount } from '../systems/inventory.js';
import { mature } from '../systems/ranch.js';
import { oldest } from '../systems/storage.js';
import { modal, btn, row, icon, rub, art, escape, money } from './common.js';

const label=id=>products[id]?.name??catalogue[id]?.name;
const outputIcon=id=>icon(id==='hay'?'bran':id);
function outputList(outputs,s,batch) {
  return outputs.map(l=>{
    const name=l.item==='hay'?'Отруби · корм для травоядных':label(l.item);
    const fresh=batch && !daysLeft(s,batch) && products[l.item]?
      ' · ещё '+Math.ceil(products[l.item].life-outputAge(s,batch,l))+' дн.':'';
    const details=batch?'<small>'+money(l.cost)+fresh+'</small>':'';
    return row(outputIcon(l.item)+name,'× '+l.quantity+details);
  }).join('');
}
const raw=s=>storeKeys(s).flatMap(from=>s[from].map(l=>({...l,from}))).sort(oldest);
const recipeFor=(m,id)=>machineRecipes(m).find(r=>!id || r.id===id);
const recipeMenu=(m,command)=>modal('Выберите рецепт',machineRecipes(m).map(r=>
  btn(command+':'+r.id,r.name,'soft')).join(''));
export function workshops(s) {
  return '<div class="board">'+zoneItems(s,'factory',(id,i)=>{
    const m=machine(s,id),jobs=s.factory.batches.filter(b=>b.house===id);
    const ready=jobs.filter(b=>!daysLeft(s,b)).length;
    const title=m?'№'+(i+1)+' · '+jobs.length+'/'+lineCount(m):'№'+(i+1);
    return btn('workshop:'+i,art('pad')+(m?art(m.type):icon('plus'))+
      (ready?'<b class="ready-jobs">'+icon('check')+ready+'</b>':'')+'<span>'+title+'</span>','yard-plot','aria-label="'+(m?machines[m.type].name:'Площадка')+' '+title+'"');
  }).join('')+'</div>';
}
export function equipmentMenu(s,plot) {
  const list=s.factory.machines.map(m=>({...m,old:s.factory.plots.indexOf(m.id)})).sort((a,b)=>a.old-b.old);
  const entry=({type,id,old,level})=>btn('install:'+id+':'+plot,icon(type)+machines[type].name+
    ' · ур. '+(level+1)+(old<0?' · поставить':' · с №'+(old+1)),'soft');
  const contents=list.length<=24?list.map(entry).join(''):Object.entries(machines).map(([id,spec])=>{
    const group=list.filter(m=>m.type===id);
    const ready=group.filter(m=>m.old<0).length;
    return group.length?'<details><summary>'+spec.name+' · свободно '+ready+' из '+group.length+
      '</summary>'+group.map(entry).join('')+'</details>':'';
  }).join('');
  return modal('Площадка '+(plot+1),contents+btn('category:factory','Купить оборудование','primary'));
}

export function productionFloor(s,ui) {
  const m=machine(s,ui.houseId),r=recipeFor(m);
  const input={mix:'carrot',meat:'pig',pack:'crateBox'}[r.id]??'wheat';
  return '<div class="board">'+Array.from({length:lineCount(m)},(_,i)=>{
    const b=s.factory.batches.find(j=>j.house===m.id && j.slot===i);
    const left=b?daysLeft(s,b):0;
    const status=!b?'+':left?left+' дн.':'✓';
    const out=b?b.outputs.map(l=>outputIcon(l.item)).join(''):icon('plus');
    const contents=b?.inputs.length?[...new Set(b.inputs.map(l=>l.product))].slice(0,2):[input];
    return btn('station:'+i,`<span class="hopper">${contents.map(id=>icon(id)).join('')}<small>${b?'Сырьё':'Добавить'}</small></span>
      <span class="device">${art(m.type)}<b>№${i+1} · ${status}</b></span>
      <span class="outlet">${out}<small>${b?left?'В работе':'Готово':'Выход'}</small></span>`,
      'machine-bay '+(b?left?'running':'finished':'idle'));
  }).join('')+'</div>';
}
export function openStation(s,ui,slot,recipe) {
  const m=machine(s,ui.houseId);
  const b=s.factory.batches.find(j=>j.house===m.id && j.slot===slot);
  if(!b && !recipe && machineRecipes(m).length>1) return recipeMenu(m,'station:'+slot);
  const spec=recipeFor(m,b?.recipe??recipe);
  if(b) {
    const left=daysLeft(s,b);
    return modal(icon(m.type)+spec.name+' · №'+(slot+1),outputList(b.outputs,s,b)+row('Себестоимость партии',money(b.cost))+
      (left?row('До готовности',left+' дн.'):'<div class="actions">'+
        btn('output:'+b.id+':bag','В рюкзак','primary')+btn('output:'+b.id+':store','На склад','soft')+(s.gear.coldRoom?btn('output:'+b.id+':cold','В холод','soft'):'')+'</div>'));
  }
  ui.job={house:m.id,slot,recipe:spec.id};
  return loader(s,ui);
}
export function loader(s,ui) {
  const j=ui.job,r=recipes[j.recipe],all=raw(s),limit=machineLevel(machine(s,j.house)).load;
  let options='',body='';
  if(r.id==='meat') {
    const pigs=s.ranch.animals.filter(mature);
    body=pigs.length?'<label>Зрелая свинья <select id="pig">'+pigs.map(p=>
      `<option value="${p.id}">${escape(p.name||'Свинья')} №${p.id} · ${p.weight} кг</option>`).join('')+'</select></label>':
      '<p>Зрелых свиней нет. Ухаживайте за животными в свинарнике.</p>';
  } else {
    let count=Object.values(r.inputs).reduce((a,b)=>a+b,0);
    if(r.id==='pack') {
      const ids=[...new Set(all.map(l=>l.product).filter(id=>!products[id].base && formats[products[id].category]))];
      if(!ids.length) return modal(r.name,'Нужна продукция на складе или в рюкзаке.');
      const base=products[j.format]?.base??ids[0],sizes=formatsFor(base);
      count=products[j.format]?.units??sizes[0];
      j.format=packId(base,count);
      const material=formats[products[base].category];
      options='<label>Продукт <select id="packBase">'+ids.map(id=>
        `<option value="${id}" ${base===id?'selected':''}>${label(id)}</option>`).join('')+'</select></label>'+
        '<div class="actions">'+sizes.map(n=>btn('format:'+packId(base,n),icon(material)+'×'+n,n===count?'primary':'soft')).join('')+'</div>'+
        row(materials[material].name+' · нужно 1','Есть '+supplyCount(s,material))+
        (supplyCount(s,material)?'':btn('category:packaging','Заказать тару','soft'));
    }
    const mix=r.id==='mix';
    options+=mix?'<small>Смешайте от 3 до '+limit*3+' шт. овощей, фруктов или ягод. Каждые 3 шт. дают одну порцию.</small>':
      row('Загрузите сырьё',count+' шт.'+(limit>1?' × 1–'+limit:''));
    const needed=r.id==='pack'?{[products[j.format].base]:count}:{...r.inputs};
    body=all.filter(l=>eligible(r,l.product,j.format)).map(l=>{
      const n=mix?0:Math.min(needed[l.product],l.quantity);
      if(!mix) needed[l.product]-=n;
      return `<label class="ingredient">${icon(l.product)}<span>${label(l.product)} × ${l.quantity}
        <small>${storeNames[l.from]} · ещё ${Math.ceil(products[l.product].life-l.age)} дн.</small></span>
        <input aria-label="${label(l.product)}" type="number" inputmode="numeric" min="0" max="${l.quantity}" value="${n}" data-from="${l.from}" data-lot="${l.id}"></label>`;
    }).join('')||'<p>Подходящего сырья в рюкзаке и на складе нет.</p>';
  }
  return modal(icon(r.machine)+r.name,options+body+
    '<div class="job-preview"></div>'+btn('reviewJob','Проверить загрузку','primary'));
}
export function readJob(ui) {
  const pig=document.querySelector('#pig');
  return {...ui.job,animal:pig?Number(pig.value):undefined,
    inputs:[...document.querySelectorAll('.ingredient input')].map(el=>
      ({id:Number(el.dataset.lot),from:el.dataset.from,quantity:el.valueAsNumber})).filter(l=>l.quantity!==0)};
}
export function jobSummary(s,job) {
  const {spec,lots,expense,factor,pig}=planJob(s,job);
  const outputs=job.format?[{item:job.format,quantity:1}]:distribute(spec,0,factor);
  return (pig?'<p class="warn">Свинья №'+pig.id+' · '+pig.weight+' кг. Передача в цех необратима.</p>':'')+
    row('Сырьё',money(pig?pig.price*100+pig.cost+pig.expenses:lots.reduce((n,l)=>n+l.cost,0)))+
    (job.format?row('Материал',rub(s.supplies.find(b=>b.item===products[job.format].format).unit)):'')+
    outputList(outputs)+row('Обработка',rub(expense)+' · '+(spec.days?spec.days+' дн.':'сразу'));
}
export function previewJob(s,ui) {
  const el=document.querySelector('.job-preview');
  if(!el) return;
  const job=readJob(ui);
  try { el.innerHTML=jobSummary(s,job); }
  catch(e) { el.textContent=e.message; }
}

export function machineBar(s,ui) {
  const m=machine(s,ui.houseId);
  return '<div class="yard-dock">'+
    btn('develop','Уровень '+(m.level+1),'soft')+
    btn('bulkLoad','Загрузить','soft')+btn('bulkTake','Забрать','soft')+
    btn('bag',icon('bag'),'soft','aria-label="Рюкзак"')+'</div>';
}
export function machineInfo(s,ui) {
  const m=machine(s,ui.houseId),next=nextLevel(m),now=machineLevel(m);
  const spec=recipeFor(m);
  const capacity=v=>v.slots+' линий · '+(spec.id==='pack'?'1 упаковка':spec.id==='meat'?'1 животное':
    v.load*Object.values(spec.inputs).reduce((a,b)=>a+b,0)+' шт.')+' на линию';
  return modal(machines[m.type].name+' · №'+(s.factory.plots.indexOf(m.id)+1),
    row('Уровень '+(m.level+1),capacity(now))+row('Обработка',spec.days?spec.days+' дн.':'Сразу')+
    (next?row('Уровень '+(m.level+2),capacity(next))+btn('upgradeMachine','Расширить · '+rub(next.price),'primary'):
      '<p>Все линии открыты.</p>')+
    '<small>Меняется только это здание. Текущие партии сохраняются.</small>');
}
const storageOptions=(s,destination=false)=>storeKeys(s).map(k=>'<option value="'+k+'">'+storeNames[k]+(destination?' · свободно '+free(s,k):'')+'</option>').join('');
export function bulkLoad(s,ui,recipe) {
  const m=machine(s,ui.houseId);
  if(!recipe && machineRecipes(m).length>1) return recipeMenu(m,'bulkLoad');
  const spec=recipeFor(m,recipe),load=machineLevel(m).load;
  ui.lineRecipe=spec.id;
  const n=lineCount(m)-s.factory.batches.filter(b=>b.house===m.id).length;
  if(!n) return modal(spec.name,'Все линии заняты. Заберите готовые партии.');
  const formats=Object.values(products).filter(p=>p.base && s.market.goods[p.id]);
  return modal(spec.name+' · загрузка',
    '<div class="bulk-fields"><label>Линий из '+n+'<input id="lineQty" type="number" inputmode="numeric" min="1" max="'+n+'" value="'+n+'"></label>'+
    btn('allLines','Все линии','soft')+
    (spec.id==='meat'?'':'<label>Сырьё<select id="rawFrom"><option value="any">Все запасы</option>'+storageOptions(s)+'</select></label>')+
    (load>1?'<label>Порций на линию<input type="number" id="lineLoad" inputmode="numeric" min="1" max="'+load+'" value="1"></label>'+
      '<small>До '+load+' порций по '+Object.values(spec.inputs).reduce((a,b)=>a+b,0)+' шт.</small>':'')+
    (spec.id==='pack'?'<label>Фасовка<select id="bulkFormat">'+formats.map(p=>'<option value="'+p.id+'">'+p.name+'</option>').join('')+'</select></label>':'')+
    '</div><div class="job-preview" id="batchPreview"></div>'+btn('startLines','Подтвердить запуск','primary'));
}
export function previewLines(s,ui) {
  const field=document.querySelector('#batchPreview');
  if(!field) return;
  const m=machine(s,ui.houseId),r=recipeFor(m,ui.lineRecipe),submit=document.querySelector('[data-action="startLines"]');
  const options={house:m.id,quantity:document.querySelector('#lineQty').valueAsNumber,
    from:document.querySelector('#rawFrom')?.value??'any',load:document.querySelector('#lineLoad')?.valueAsNumber??1,
    recipe:r.id,format:document.querySelector('#bulkFormat')?.value};
  const items=map=>Object.entries(map).map(([id,q])=>row(icon(id)+label(id),q+' шт.')).join('');
  submit.disabled=true;
  ui.linePlan=null;
  try {
    const plan=planLines(s,options);
    const pigs=plan.jobs.filter(j=>j.animal).map(j=>j.animal);
    field.innerHTML=row('Будет запущено',plan.jobs.length+' из '+options.quantity)+
      (plan.reason?'<small class="warn">'+plan.reason+'</small>':'')+
      (pigs.length?'<strong class="warn">Передача необратима. Свиньи №'+pigs.join(', №')+'</strong>':'')+
      '<strong>Потребуется</strong>'+items(plan.inputs)+row('Обработка',rub(plan.expense))+
      '<strong>Результат · '+(r.days?r.days+' дн.':'сразу')+'</strong>'+items(plan.outputs);
    if(plan.jobs.length) {
      ui.linePlan={options,expected:JSON.stringify(plan)};
      submit.disabled=false;
    }
  } catch(e) {field.textContent=e.message;}
}
export function bulkTake(s,ui) {
  const jobs=s.factory.batches.filter(b=>b.house===ui.houseId && !daysLeft(s,b)).sort((a,b)=>a.slot-b.slot);
  return modal('Готовые партии',jobs.length?'<label>Куда забрать <select id="bulkTo">'+storageOptions(s,true)+'</select></label>'+
    '<small>Собираются только целые партии. Готовый корм попадёт в припасы.</small>'+
    '<div class="batch-options">'+jobs.map(b=>'<label class="batch-choice"><input type="checkbox" value="'+b.id+'"> №'+(b.slot+1)+' '+
      b.outputs.map(l=>outputIcon(l.item)+' × '+l.quantity).join(' ')+'</label>').join('')+'</div>'+
    '<div class="actions">'+btn('collectLines:selected','Выбранные','soft')+btn('collectLines:all','Забрать всё','primary')+'</div>':'Готовых партий пока нет.');
}
