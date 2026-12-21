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
const raw=s=>['bag','store'].flatMap(from=>s[from].map(l=>({...l,from}))).sort(oldest);
const recipeFor=m=>Object.values(recipes).find(r=>r.machine===m.type);
export function workshops(s) {
  return '<div class="board">'+s.factory.plots.map((id,i)=>{
    const m=machine(s,id),jobs=s.factory.batches.filter(b=>b.house===id);
    const ready=jobs.filter(b=>!daysLeft(s,b)).length;
    const title=m?machines[m.type].name+' · '+jobs.length+'/'+machines[m.type].slots:'Площадка '+(i+1);
    return btn('workshop:'+i,art('pad')+(m?art(m.type):icon('plus'))+
      (ready?'<b class="ready-jobs">'+icon('check')+ready+'</b>':'')+'<span>'+title+'</span>','yard-plot');
  }).join('')+'</div>';
}
export function equipmentMenu(s,plot) {
  return modal('Площадка '+(plot+1),s.factory.machines.map(({type,id})=>{
    const old=s.factory.plots.indexOf(id);
    return btn('install:'+id+':'+plot,icon(type)+machines[type].name+(old<0?' · поставить':' · с №'+(old+1)),'soft');
  }).join('')+btn('category:factory','Купить оборудование','primary'));
}

export function productionFloor(s,ui) {
  const m=machine(s,ui.houseId),r=recipeFor(m);
  const input={mix:'carrot',meat:'pig',pack:'crateBox'}[r.id]??'wheat';
  return '<div class="board">'+Array.from({length:machines[m.type].slots},(_,i)=>{
    const b=s.factory.batches.find(j=>j.house===m.id && j.slot===i);
    const left=b?daysLeft(s,b):0;
    const status=!b?'Загрузить':left?'Ещё '+left+' дн.':'Забрать';
    const out=b?b.outputs.map(l=>outputIcon(l.item)).join(''):icon('plus');
    const contents=b?.inputs.length?[...new Set(b.inputs.map(l=>l.product))].slice(0,2):[input];
    return btn('station:'+i,`<span class="hopper">${contents.map(id=>icon(id)).join('')}<small>${b?'Сырьё':'Добавить'}</small></span>
      <span class="device">${art(m.type)}<b>№${i+1} · ${status}</b></span>
      <span class="outlet">${out}<small>${b?left?'В работе':'Готово':'Выход'}</small></span>`,
      'machine-bay '+(b?left?'running':'finished':'idle'));
  }).join('')+'</div>';
}
export function openStation(s,ui,slot) {
  const m=machine(s,ui.houseId),spec=recipeFor(m);
  const b=s.factory.batches.find(j=>j.house===m.id && j.slot===slot);
  if(b) {
    const left=daysLeft(s,b);
    return modal(icon(m.type)+spec.name+' · №'+(slot+1),outputList(b.outputs,s,b)+row('Себестоимость партии',money(b.cost))+
      (left?row('До готовности',left+' дн.'):'<div class="actions">'+
        btn('output:'+b.id+':bag','В рюкзак','primary')+btn('output:'+b.id+':store','На склад','soft')+'</div>'));
  }
  ui.job={house:m.id,slot,recipe:spec.id};
  return loader(s,ui);
}
export function loader(s,ui) {
  const j=ui.job,r=recipes[j.recipe],all=raw(s);
  let options='',body='';
  if(r.id==='meat') {
    const pigs=s.ranch.animals.filter(mature);
    body=pigs.length?'<label>Зрелая свинья <select id="pig">'+pigs.map(p=>
      `<option value="${p.id}">${escape(p.name||'Свинья')} №${p.id} · ${p.weight} кг</option>`).join('')+'</select></label>':
      '<p>Зрелых свиней нет. Ухаживайте за животными в свинарнике.</p>';
  } else {
    let count=r.inputs.wheat;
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
    options+=mix?'<small>Смешайте от 3 до 36 шт. овощей, фруктов или ягод. Каждые 3 шт. дают одну порцию.</small>':
      row('Загрузите сырьё',count+' шт.');
    body=all.filter(l=>eligible(r,l.product,j.format)).map(l=>{
      const n=mix?0:Math.min(count,l.quantity);
      if(!mix) count-=n;
      return `<label class="ingredient">${icon(l.product)}<span>${label(l.product)} × ${l.quantity}
        <small>${l.from==='bag'?'Рюкзак':'Склад'} · ещё ${Math.ceil(products[l.product].life-l.age)} дн.</small></span>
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
