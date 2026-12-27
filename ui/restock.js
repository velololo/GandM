import { supplyPlan, restockQuote } from '../systems/restock.js';
import { categories } from '../data/suppliers.js';
import { limits } from '../data/scale.js';
import { btn, disabled, icon, modal, row, rub } from './common.js';

function quantity(r,n,kind,max) {
  return '<div class="order-size">'+[[-10,'−10'],[10,'+10'],[100,'+100']].map(([q,label])=>
    btn('adjustStock:'+r.item+':'+q,label,'soft')).join('')+
    '<input type="number" inputmode="numeric" min="0" max="'+max+'" value="'+n+'" data-'+kind+'="'+r.item+
    '" aria-label="'+r.spec.name+'">'+btn('adjustStock:'+r.item+':0','×','soft','aria-label="Обнулить"')+'</div>';
}
export function stockPlan(s,category='seed') {
  const plan=supplyPlan(s),m=s.management;
  const tabs=['seed','fodder','packaging'].map(k=>btn('plan:'+k,categories[k],category===k?'primary':'soft')).join('');
  const header='<div class="actions quick">'+tabs+'</div><label><input type="checkbox" data-group="'+category+
    '" '+(m.paused[category]?'':'checked')+'> Учитывать всю категорию</label>';
  const list=plan.filter(r=>(r.item==='fertilizer'?'seed':r.spec.category)===category).map(r=>
    '<div class="plan-row"><label><input type="checkbox" data-enabled="'+r.item+'" '+(m.disabled[r.item] || (r.item==='fertilizer' && m.paused.feed)?'':'checked')+'>'+
    icon(r.spec.icon)+r.spec.name+' · '+rub(r.price)+'</label>'+
    '<small>Есть '+r.available+' · в пути '+r.incoming+' · не хватает <b data-missing="'+r.item+'">'+r.missing+'</b>'+
    (!r.limit?' · заказ пока недоступен':'')+'</small>'+
    quantity(r,r.target,'target',limits.order)+'</div>').join('');
  return modal('План закупок',header+'<small>Задайте целевой запас. Снятая галочка приостанавливает пополнение без сброса цели.</small>'+
    list+'<div class="plan-footer">'+btn('replenish','Пополнить запасы','primary')+'</div>');
}
export function replenish(s) {
  const plan=supplyPlan(s);
  const rows=plan.filter(r=>r.quantity);
  const skipped=plan.filter(r=>r.missing && !r.limit && !s.management.disabled[r.item] && !s.management.paused[r.spec.category] && !(r.item==='fertilizer' && s.management.paused.seed));
  return modal('Пополнение запасов',btn('plan','К целям','soft')+
    (skipped.length?'<small>Пока недоступны · '+skipped.map(r=>r.spec.name).join(', ')+'</small>':'')+
    (!rows.length?'<p>Нет доступных позиций для пополнения.</p>':
    '<small>Отдельный заказ по всем включённым категориям. Доставка завтра. Уменьшите количество или уберите позицию кнопкой ×.</small>'+
    rows.map(r=>'<div class="plan-row"><label>'+icon(r.spec.icon)+r.spec.name+' · '+rub(r.price)+'</label>'+
      quantity(r,r.quantity,'draft',r.quantity)+'</div>').join('')+
    '<div class="plan-footer" id="planTotal"></div>'));
}
export function updateDraft(s) {
  const items={};
  let total=0,invalid=false;
  for(const field of document.querySelectorAll('[data-draft]')) {
    if(!field.value || !field.validity.valid) invalid=true;
    const n=field.valueAsNumber,id=field.dataset.draft;
    if(n>0) {
      items[id]=n;
      total+=n*s.market.supplies[id].price;
    }
  }
  document.querySelector('#planTotal').innerHTML=row('Баланс',rub(s.cash))+
    (invalid?'<small class="warn">Укажите целое количество в пределах дефицита.</small>':
      total>s.cash?'<small class="warn">Не хватает '+rub(total-s.cash)+'</small>':'')+
    btn('payPlan','Подтвердить за '+rub(total),'primary',disabled(invalid || !total || total>s.cash));
  return {items,total,day:s.day,expected:restockQuote(s,items)};
}
