import { goal } from './economy.js';
import { weather } from './weather.js';

// Only use monotone counters or finished shifts, so earned medals never disappear.
export function achievements(s) {
  const days=[...s.history,s.stats];
  const total=k=>days.reduce((n,e)=>n+(e[k]??0),0);
  const peak=days.reduce((best,e)=>Math.max(best,e.served),0);
  const storm=s.history.some(e=>weather(e.day).flow<1 && e.served>=20 && e.complaints===0);
  return [
    ['Первый чек','Обслужить первого покупателя',total('served'),1],
    ['Сарафанное радио','Обслужить 1000 покупателей',total('served'),1000],
    ['Аншлаг','Обслужить 100 покупателей за смену',peak,100],
    ['Сами справятся','Провести 500 покупок через самокассы',total('selfServed'),500],
    ['Садовод','Продать фруктов на 100 000 ₽',Math.floor(total('fruitSales')/100),100000],
    ['Надёжный поставщик','Выполнить 10 оптовых заказов',total('shipped'),10],
    ['Разгрузочный день','Сбыть 500 единиц излишков',total('surplus'),500],
    ['Чисто вопреки прогнозу','В дождь или грозу закончить день с 20 покупателями или больше и без жалоб на грязь',Number(storm),1],
    ['Первый миллион','Достичь оборота 1 000 000 ₽',s.turnover,goal]
  ].map(([name,description,value,target])=>({name,description,value,target,done:value>=target}));
}
