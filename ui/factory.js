import { machineLevel, nextLevel, lineCount } from '../data/factory.js';
import { machineRecipes, planLines } from '../systems/factory.js';
import { storeKeys, storeNames, free } from '../systems/storage.js';
import { recipes, machines, materials, formats } from '../data/factory.js';
import { products, units, packId, formatsFor } from '../data/products.js';
import { catalogue } from '../data/suppliers.js';
import { machine, eligible, planJob, outputAge } from '../systems/factory.js';
import { distribute, daysLeft, waitingForAging } from '../systems/processing.js';
import { supplyCount } from '../systems/inventory.js';
import { mature } from '../systems/ranch.js';
import { oldest } from '../systems/storage.js';
import { modal, btn, row, icon, rub, art, escape, money } from './common.js';

const label=id=>products[id]?.name??catalogue[id]?.name;
const outputIcon=id=>icon(id==='hay'?'bran':id);
function outputList(outputs,s,batch) {
  return outputs.map(l=>{
    const name=l.item==='hay'?batch?.recipe==='refine'?'Жом · корм для травоядных':
      recipes[batch?.recipe]?.machine==='dairyWorks'?'Молочный остаток · корм для травоядных':'Отруби · корм для травоядных':
      l.item==='grain' && batch?.recipe==='sunflowerOil'?'Жмых · зерновой корм для кур':
      l.item==='pigFeed' && recipes[batch?.recipe]?.machine==='ciderWorks'?'Фруктовый жмых · корм для свиней':label(l.item);
    const fresh=batch && !daysLeft(s,batch) && products[l.item]?
      ' · ещё '+Math.ceil(products[l.item].life-outputAge(s,batch,l))+' дн.':'';
    const details=batch?'<small>'+money(l.cost)+fresh+'</small>':'';
    return row(outputIcon(l.item)+name,'× '+l.quantity+details);
  }).join('');
}
const raw=s=>storeKeys(s).flatMap(from=>s[from].map(l=>({...l,from}))).sort(oldest);
const recipeFor=(m,id)=>machineRecipes(m).find(r=>!id || r.id===id);
function recipeMenu(s,m,command) {
  const available=machineRecipes(m).filter(r=>Object.keys(r.outputs).every(id=>!products[id] || s.market.goods[id]));
  const stock=raw(s),counts={},finished={};
  for(const l of stock) {
    if(l.age>=products[l.product].life) continue;
    if(!products[l.product].base) counts[l.product]=(counts[l.product]??0)+l.quantity-l.reserved;
    const base=products[l.product].base??l.product;
    finished[base]=(finished[base]??0)+l.quantity*units(l.product);
  }
  const options=available.map(r=>{
    const checks=[
      ...Object.entries(r.inputs).map(([id,q])=>({id,q,n:counts[id]??0})),
      ...Object.entries(r.materials??{}).map(([id,q])=>({id,q,n:supplyCount(s,id)})),
    ];
    const portions=Math.max(0,Math.min(...checks.map(({q,n})=>Math.floor(n/q)), r.expense?Math.floor(s.cash/r.expense):Infinity));
    const chamber=r.aging && !s.factory.machines.some(a=>a.type==='cheeseRoom' && s.factory.plots.includes(a.id));
    const ready=portions>0 && !chamber;
    const label=chamber?'Нужна камера':ready?'Порций: '+portions:'Не хватает ресурсов';
    const supplies=checks.map(({id,q,n})=>'<span class="recipe-ingredient '+(n<q?'short':'')+'">'+
      icon(id)+escape(products[id]?.name??materials[id]?.name??id)+' <b>'+n+'/'+q+'</b></span>').join('');
    const output=Object.keys(r.outputs).filter(id=>products[id]).map(id=>
      escape(products[id].name)+': '+(finished[id]??0)).join(' · ');
    const title='<span class="recipe-heading">'+icon(r.id)+'<strong>'+escape(r.name)+'</strong><b class="recipe-status '+(ready?'ready':'short')+'">'+label+'</b></span>';
    return {ready,html:btn(command+':'+r.id,title+'<span class="recipe-ingredients">'+supplies+'</span>'+
      (output?'<small class="recipe-stock">В запасах: '+output+'</small>':''),'soft recipe-option')};
  }).sort((a,b)=>Number(b.ready)-Number(a.ready));
  return modal('Выберите рецепт','<div class="recipe-menu">'+options.map(r=>r.html).join('')+'</div>'+
    (available.length?'':'Откройте необходимое сырьё и оборудование в закупках.'));
}
export function workshops(s) {
  return '<div class="board">'+s.factory.plots.map((id,i)=>{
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
  const m=machine(s,ui.houseId),r=machineRecipes(m).find(r=>s.market.goods[r.id])??recipeFor(m);
  const input=r?({mix:'carrot',meat:'pig',pack:'crateBox'}[r.id]??Object.keys(r.inputs)[0]):'gouda';
  return '<div class="board">'+Array.from({length:lineCount(m)},(_,i)=>{
    const b=s.factory.batches.find(j=>j.house===m.id && j.slot===i);
    const left=b?daysLeft(s,b):0;
    const waiting=b && waitingForAging(s,b);
    const processing=b && recipes[b.recipe].aging && b.agingStart===undefined && !waiting;
    const status=!b?m.type==='cheeseRoom'?'Свободно':'+':waiting?'Ожидает':processing?'1 дн.':left?left+' дн.':'✓';
    const out=b?b.outputs.map(l=>outputIcon(l.item)).join(''):icon('plus');
    const contents=b?.inputs.length?[...new Set(b.inputs.map(l=>l.product))].slice(0,2):[input];
    return btn('station:'+i,`<span class="hopper">${contents.map(id=>icon(id)).join('')}<small>${b?'Сырьё':m.type==='cheeseRoom'?'Приём':'Добавить'}</small></span>
      <span class="device">${art(m.type)}<b>№${i+1} · ${status}</b></span>
      <span class="outlet">${out}<small>${b?waiting?'Нет места в камере':left?m.type==='cheeseRoom'?'Созревает':'В работе':'Готово':'Выход'}</small></span>`,
      'machine-bay '+(b?left?'running':'finished':'idle'));
  }).join('')+'</div>';
}
export function openStation(s,ui,slot,recipe) {
  const m=machine(s,ui.houseId);
  const b=s.factory.batches.find(j=>j.house===m.id && j.slot===slot);
  if(!b && m.type==='cheeseRoom') return modal('Камера созревания','Свободное место. Сыр автоматически поступит из молочного цеха.');
  if(!b && !recipe && machineRecipes(m).length>1) return recipeMenu(s,m,'station:'+slot);
  const spec=b?recipes[b.recipe]:recipeFor(m,recipe);
  if(b) {
    const left=daysLeft(s,b);
    return modal(icon(m.type)+spec.name+' · №'+(slot+1),outputList(b.outputs,s,b)+row('Себестоимость партии',money(b.cost))+
      (left?waitingForAging(s,b)?'<p>Партия ждёт свободное место в камере созревания.</p>':spec.aging && b.agingStart===undefined?row('Передача в камеру','Завтра')+row('До готовности при свободном месте',left+' дн.'):row('До готовности',left+' дн.'):'<div class="actions">'+
        btn('output:'+b.id+':bag','В рюкзак','primary')+btn('output:'+b.id+':store','На склад','soft')+(s.gear.coldRoom?btn('output:'+b.id+':cold','В холод','soft'):'')+'</div>'));
  }
  if(!spec) return modal('Нет рецептов','Откройте необходимые технологии.');
  if(spec.id!=='meat') return bulkLoad(s,ui,spec.id,slot);
  ui.job={house:m.id,slot,recipe:spec.id};
  const pigs=s.ranch.animals.filter(mature);
  const body=pigs.length?'<label>Зрелая свинья <select id="pig">'+pigs.map(p=>
    `<option value="${p.id}">${escape(p.name||'Свинья')} №${p.id} · ${p.weight} кг</option>`).join('')+'</select></label>':
    '<p>Зрелых свиней нет. Ухаживайте за животными в свинарнике.</p>';
  return modal(icon(m.type)+spec.name,body+
    '<div class="job-preview"></div>'+btn('reviewJob','Проверить загрузку','primary'));
}
export function readJob(ui) {
  return {...ui.job,animal:Number(document.querySelector('#pig')?.value)};
}
export function jobSummary(s,job) {
  const {spec,expense,factor,pig}=planJob(s,job);
  const outputs=distribute(spec,0,factor);
  return '<p class="warn">Свинья №'+pig.id+' · '+pig.weight+' кг. Передача в цех необратима.</p>'+
    row('Сырьё',money(pig.price*100+pig.cost+pig.expenses))+
    outputList(outputs)+row('Обработка',rub(expense)+' · '+(spec.days?spec.days+' дн.':'сразу'));
}
export function previewJob(s,ui) {
  const el=document.querySelector('.job-preview');
  if(!el || el.id==='batchPreview') return;
  const job=readJob(ui);
  try { el.innerHTML=jobSummary(s,job); }
  catch(e) { el.textContent=e.message; }
}

export function machineBar(s,ui) {
  const m=machine(s,ui.houseId);
  return '<div class="yard-dock">'+
    btn('develop','Уровень '+(m.level+1),'soft')+
    (['butcher','cheeseRoom'].includes(m.type)?'':btn('autoMachine:'+m.id,'Авто','soft'))+
    (m.type==='cheeseRoom'?'':btn('bulkLoad','Загрузить','soft'))+btn('bulkTake','Забрать','soft')+
    btn('bag',icon('bag'),'soft','aria-label="Рюкзак"')+'</div>';
}
export function machineInfo(s,ui) {
  const m=machine(s,ui.houseId),next=nextLevel(m),now=machineLevel(m);
  const spec=recipeFor(m);
  if(m.type==='cheeseRoom') return modal(machines[m.type].name,row('Вместимость',now.slots+' партий')+
    row('Занято',s.factory.batches.filter(b=>b.house===m.id).length)+
    (next?row('Следующий уровень',next.slots+' партий')+btn('upgradeMachine','Расширить · '+rub(next.price),'primary'):'<p>Максимальная вместимость.</p>')+
    '<small>Сыр переходит автоматически. Следующая партия ждёт освобождения места.</small>');
  const capacity=v=>m.type==='bakery'?v.slots+' × '+v.load+' порц.':
    v.slots+' линий · '+(spec.id==='pack'?'1 упаковка':spec.id==='meat'?'1 животное':
    v.load*Object.values(spec.inputs).reduce((a,b)=>a+b,0)+' шт.')+' на линию';
  return modal(machines[m.type].name+' · №'+(s.factory.plots.indexOf(m.id)+1),
    row('Уровень '+(m.level+1),capacity(now))+row('Обработка',machineRecipes(m).length>1?'По выбранному рецепту':spec.days?spec.days+' дн.':'Сразу')+
    (next?row('Уровень '+(m.level+2),capacity(next))+btn('upgradeMachine','Расширить · '+rub(next.price),'primary'):
      '<p>Все линии открыты.</p>')+
    '<small>Меняется только это здание. Текущие партии сохраняются.</small>');
}
const storageOptions=(s,destination=false)=>storeKeys(s).map(k=>'<option value="'+k+'">'+storeNames[k]+(destination?' · свободно '+free(s,k):'')+'</option>').join('');
function stepper(id,title,n,value) {
  return '<div class="line-count portion-count"><span>'+title+'</span>'+btn('step:'+id+':-1','−','soft')+
    '<input type="number" inputmode="numeric" id="'+id+'" min="1" max="'+n+'" value="'+value+'" aria-label="'+title+'">'+
    btn('step:'+id+':1','+','soft')+btn('step:'+id+':max','Макс.','soft')+'</div>';
}
export function bulkLoad(s,ui,recipe,slot) {
  const m=machine(s,ui.houseId);
  if(m.type==='cheeseRoom') return modal('Камера созревания','Партии перемещаются сюда автоматически.');
  if(!recipe && machineRecipes(m).length>1) return recipeMenu(s,m,'bulkLoad');
  const spec=recipeFor(m,recipe),load=machineLevel(m).load;
  const n=lineCount(m)-s.factory.batches.filter(b=>b.house===m.id).length;
  ui.lineRecipe=spec.id;
  ui.loading={selection:{},slot};
  if(!n) return modal(spec.name,'Все линии заняты. Заберите готовые партии.');
  const mix=spec.id==='mix',pack=spec.id==='pack';
  return modal(icon(m.type)+spec.name+' · свободно '+n,
    '<div class="bulk-fields">'+
    (spec.id==='meat'?'':'<label>Сырьё<select id="rawFrom"><option value="any">Все запасы</option>'+storageOptions(s)+'</select></label>')+
    '<div id="ingredients"></div>'+
    (load>1&&!mix?stepper('lineLoad','Порций на линию',load,1):'')+
    stepper('lineQty',pack?'Упаковок':'Линий',n,slot===undefined?n:1)+
    btn('allLines','Максимальная загрузка','soft')+
    '</div><div class="job-preview" id="batchPreview"></div>'+btn('startLines','Подтвердить запуск','primary'));
}
const field=id=>document.getElementById(id);
function resources(s,from,r) {
  const counts={};
  for(const l of raw(s)) {
    if(from!=='any' && from!==l.from) continue;
    const p=products[l.product];
    if(r.id==='pack'?!p.base && formats[p.category]:eligible(r,l.product))
      counts[p.id]=(counts[p.id]??0)+l.quantity-l.reserved;
  }
  return counts;
}
function ingredients(r,counts,j,capacity) {
  const entries=Object.entries(counts);
  const items=Object.entries(r.inputs);
  if(r.id==='meat') return '';
  if(r.id==='pack') {
    const base=products[j.format]?.base;
    return '<div class="ingredient-grid">'+entries.map(([id,n])=>btn('selectBase:'+id,
      icon(id)+label(id)+' ×'+n,base===id?'primary':'soft')).join('')+'</div>'+
      (base?'<div class="actions">'+formatsFor(base).map(n=>btn('format:'+packId(base,n),
        icon(packId(base,n))+'×'+n,units(j.format)===n?'primary':'soft')).join('')+'</div>':
        '<small>Выберите продукт для фасовки</small>');
  }
  if(r.id!=='mix') return items.map(([id,q])=>row(icon(id)+label(id)+' · '+q+' на порцию','Есть '+(counts[id]??0))).join('');
  const total=Object.values(j.selection).reduce((a,b)=>a+b,0);
  return '<div class="mix-tray">'+Object.entries(j.selection).map(([id,q])=>btn('mix:'+id+':-1',
    icon(id)+q+' −','soft')).join('')+'</div>'+row('Выбрано',total+' шт.')+row('Вместимость линий',capacity+' шт.')+
    '<small>3 шт. → 1 корм. Нажмите на продукт в загрузке, чтобы убрать единицу. Неполные тройки останутся в запасах.</small>'+
    entries.map(([id,n])=>'<div class="line-count">'+btn('mix:'+id+':1',icon(id)+label(id)+' ×'+n,'soft')+
      btn('mix:'+id+':3','+3','soft')+btn('mix:'+id+':max','Все','soft')+btn('mix:'+id+':0','×','soft')+'</div>').join('')+
    btn('mixClear','Очистить','soft');
}
export function adjustLines(s,ui,name,a,b) {
  const j=ui.loading,r=recipes[ui.lineRecipe],m=machine(s,ui.houseId);
  const qty=field('lineQty'),load=machineLevel(m).load;
  const counts=resources(s,field('rawFrom')?.value??'any',r);
  if(name==='step') {
    const el=field(a);
    el.value=b==='max'?el.max:Math.max(1,Math.min(+el.max,+el.value+Number(b)));
  }
  if(name==='mixClear'||name==='rawFrom') j.selection={};
  if(name==='rawFrom') delete j.format;
  if(name==='selectBase') j.format=packId(a,formatsFor(a)[0]);
  if(name==='format') j.format=a;
  if(name==='allLines') {
    qty.value=qty.max;
    if(r.id==='mix') j.selection={...counts};
    if(field('lineLoad')) {
      // Maximise full portions across free lines, including a partial final line.
      field('lineLoad').value=load;
      j.maximize=true;
    }
  } else j.maximize=false;
  if(name==='mix') {
    const n=j.selection[a]??0;
    const next=b==='max'?counts[a]:b==='0'?0:Math.min(counts[a],n+Number(b));
    if(next>0) j.selection[a]=next;
    else delete j.selection[a];
  }
  previewLines(s,ui);
}
export function previewLines(s,ui) {
  const preview=field('batchPreview');
  if(!preview) return;
  const j=ui.loading,m=machine(s,ui.houseId),r=recipeFor(m,ui.lineRecipe),submit=document.querySelector('[data-action="startLines"]');
  const options={house:m.id,quantity:field('lineQty').valueAsNumber,firstSlot:j.slot,
    from:field('rawFrom')?.value??'any',load:field('lineLoad')?.valueAsNumber??machineLevel(m).load,
    recipe:r.id,format:j.format,selection:r.id==='mix'?j.selection:undefined,maximize:j.maximize};
  const counts=resources(s,options.from,r);
  const items=map=>Object.entries(map).map(([id,q])=>row(icon(id)+label(id),q+' шт.')).join('');
  field('ingredients').innerHTML=ingredients(r,counts,j,options.quantity*options.load*3);
  submit.disabled=true;
  ui.linePlan=null;
  try {
    const plan=planLines(s,options);
    const pigs=plan.jobs.filter(job=>job.animal).map(job=>job.animal);
    const required=r.id==='pack'?{[products[j.format].base]:units(j.format),[products[j.format].format]:1}:
      {...r.inputs,...r.materials};
    const needed=Object.entries(required).filter(([id])=>materials[id] || r.id==='pack').map(([id,n])=>{
      const have=materials[id]?supplyCount(s,id):counts[id]??0;
      return row(icon(id)+label(id)+' · есть '+have,'Нужно '+n*options.load*options.quantity);
    }).join('');
    preview.innerHTML=needed+row('Будет запущено',plan.jobs.length+' из '+options.quantity)+
      (plan.reason?'<small class="warn">'+plan.reason+'</small>':'')+
      (pigs.length?'<strong class="warn">Передача необратима. Свиньи №'+pigs.join(', №')+'</strong>':'')+
      '<strong>Потребуется</strong>'+items(plan.inputs)+row('Обработка',rub(plan.expense))+
      '<strong>Результат · '+(r.days?r.days+' дн.':'сразу')+(r.aging?' (с учётом выдержки, если камера свободна)':'')+'</strong>'+items(plan.outputs);
    if(plan.jobs.length) {
      ui.linePlan={options,expected:JSON.stringify(plan)};
      submit.disabled=false;
    }
  } catch(e) {preview.textContent=e.message;}
}
export function bulkTake(s,ui) {
  const jobs=s.factory.batches.filter(b=>b.house===ui.houseId && !daysLeft(s,b)).sort((a,b)=>a.slot-b.slot);
  return modal('Готовые партии',jobs.length?'<label>Куда забрать <select id="bulkTo"><option value="">По настройкам</option>'+storageOptions(s,true)+'</select></label>'+
    '<small>Собираются только целые партии. Готовый корм попадёт в припасы.</small>'+
    '<div class="batch-options">'+jobs.map(b=>'<label class="batch-choice"><input type="checkbox" value="'+b.id+'"> №'+(b.slot+1)+' '+
      b.outputs.map(l=>outputIcon(l.item)+' × '+l.quantity).join(' ')+'</label>').join('')+'</div>'+
    '<div class="actions">'+btn('collectLines:selected','Выбранные','soft')+btn('collectLines:all','Забрать всё','primary')+'</div>':'Готовых партий пока нет.');
}
