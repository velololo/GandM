import { weather } from '../systems/weather.js';
import { time } from '../data/balance.js';
import { categoryNames, monthDays } from '../data/events.js';
import { products, units, productAvailable } from '../data/products.js';
import { dateOf, eventAt, category } from '../systems/calendar.js';
import { estimate, forecast, loosePrice } from '../systems/demand.js';
import { salePrice, adCost } from '../systems/promotions.js';
import { owner, section } from '../systems/shop.js';
import { objects, available } from '../systems/storage.js';
import { sum } from '../systems/utils.js';
import { btn, icon, modal, escape, row, money, rub, disabled } from './common.js';

export function calendarView(s,day=s.day) {
  const {month,date}=dateOf(day),start=day-date+1,e=eventAt(s,day);
  const title=e?escape(e.name):'Обычный торговый день';
  const cells=Array.from({length:monthDays},(_,i)=>{
    const d=start+i,ev=eventAt(s,d);
    return btn('calendar:'+d,(ev?icon('festival'):'')+(i+1),
      [ev?'holiday':'',d===day?'chosen':'',d===s.day?'today':''].join(' '),
      'aria-label="'+(i+1)+' · '+escape(ev?.name??'Обычный день')+'"');
  });
  const upcoming=s.calendar.map(a=>{
    const d=s.day-dateOf(s.day).date+a.day;
    return {a,d:d+a.days>s.day?d:d+monthDays};
  }).sort((a,b)=>a.d-b.d);
  const active=new Set(Object.values(products).filter(p=>!p.base && !p.technical && productAvailable(s,p)).map(p=>category(p.id)));
  const categories=Object.entries(e?.categories??{}).filter(([id])=>active.has(id))
    .map(([id,f])=>categoryNames[id]+' ×'+f).join(' · ');
  return modal('Календарь · день '+s.day,
    '<div class="actions">'+btn('calendar:'+(start-1),'‹','soft',disabled(start===1))+
    'Месяц '+month+btn('calendar:'+(start+monthDays),'›','soft')+btn('calendar','Сегодня','soft')+'</div>'+
    '<div class="month">'+cells.join('')+'</div>'+
    '<h3>'+(e?.day??date)+' · '+title+'</h3>'+
    row('Погода',weather(day).name)+(weather(day).mud>1?'<p>Больше грязи в зале. Поток покупателей −'+Math.round(100*(1-weather(day).flow))+'%</p>':'')+row('Длительность',(e?.days??1)+' дн.')+row('Посетители при текущей выкладке','≈ '+estimate(s,day))+
    (e?'<p>'+escape(e.note)+'</p><strong>'+(categories||'Весь доступный ассортимент')+'</strong>':'')+
    '<h3>Ближайшие события</h3>'+upcoming.map(({a,d})=>btn('calendar:'+d,
      icon('festival')+escape(a.name)+' · '+(d<=s.day?'сегодня':'через '+(d-s.day)+' дн.'),'soft')).join('')+
    (s.phase==='prep'?'<h3>Длительность смены при ×1</h3><div class="actions">'+
      time.lengths.map(n=>btn('shiftTime:'+n,n/60+' мин',s.shiftSeconds===n?'primary':'soft')).join('')+
      '</div><small>Длинная смена распределяет поток и даёт больше времени на кассе.</small>'+
      btn('advertise',s.stats.advertising?'Реклама на сегодня оплачена':'Реклама на сегодня · +25% · '+rub(adCost),
      'primary',disabled(s.stats.advertising || s.cash<adCost)):''));
}

export function previewPromo(s,id,percent) {
  const p=section(s,id),k=p.product;
  if(!p.lots.length) return 'Секция опустела';
  const regular=s.prices[k],price=salePrice(regular,percent);
  const cost=sum(p.lots,l=>l.cost)/objects(p.lots);
  const chance=n=>Math.round(forecast(s,k,n)*100)+'%';
  return row('Цена · −'+percent+'%',rub(regular)+' → '+rub(price))+
    (units(k)>1?row('За единицу содержимого',rub(price/units(k))+' против '+rub(loosePrice(s,k))):'')+
    row('Средняя себестоимость',money(cost))+row('Маржа за продажу',money(price*100-cost))+
    row('Шанс покупки при интересе',chance(regular)+' → '+chance(price))+
    row('В наличии без резерва',sum(p.lots,available));
}
export function promoView(s,id) {
  const p=section(s,id),a=p.promo,percent=a?.percent??20;
  const multi=owner(s,id).sections.length>1;
  return modal('Акция · '+products[p.product].name,
    (a?'<strong>−'+a.percent+'% · '+(a.shift?'до закрытия':'по день '+a.until)+'</strong>':'')+
    '<div class="actions quick">'+[5,10,20,30,40,60].map(n=>btn('discount:'+n,n+'%','soft')).join('')+'</div>'+
    '<input aria-label="Скидка" type="range" min="5" max="60" id="salePercent" value="'+percent+'">'+
    '<div id="promoPreview">'+previewPromo(s,id,percent)+'</div>'+
    '<label>Срок <select id="promoDays"><option value="0">До закрытия</option>'+
      Array.from({length:28},(_,i)=>'<option value="'+(i+1)+'">'+(i+1)+' дн.</option>').join('')+'</select></label>'+
    (multi?'<label><input id="promoAll" type="checkbox"> Все занятые секции витрины</label>':'')+
    '<small>Расчёт для выбранной секции. У других товаров своя цена и маржа.</small>'+
    btn('promote:'+p.product,'Применить','primary')+
    (owner(s,id).sections.some(q=>q.promo)?btn('promote:'+p.product+':stop','Завершить акцию','soft'):''));
}
