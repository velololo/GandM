const produce = ['root','greens','fruit','berry'];
const doubleWidth={size:[2,1],turns:[0,90],points:[[0,1],[1,1],[0,-1],[1,-1],[-1,0],[2,0]]};
function fixture(id,name,cost,day,capacities,allowed,options={}) {
  const {size=[1,1], turns=[0], preservation=1, points=[[0,1],[1,0],[-1,0],[0,-1]],layout='levels'}=options;
  // Per-section rules are immutable catalogue data, never trusted from an import.
  const sections=capacities.map((capacity,i)=>({capacity,allowed:options.rules?.[i]??allowed}));
  return {id,name,cost,day,category:'trade',max:10,sections,allowed,size,turns,preservation,points,layout,
    sprite:'assets/shop/'+(options.art??id)+'.svg', open:'assets/shop/'+(options.art??id)+'-open.svg',
    info:capacities.length+' секц. по '+capacities[0]+' шт.'+(preservation<1?' · хранение ×'+1/preservation:'')};
}
export const fixtures = {
  bin:fixture('bin','Торговая корзина',145,1,[10],produce),
  counter:fixture('counter','Овощной прилавок',540,1,[12,12,12],['root','fruit'],{
    ...doubleWidth,layout:'bins'}),
  shelf:fixture('shelf','Торговый стеллаж',390,1,[8,8,8],[...produce,'egg','cereal','flour']),
  cooler:fixture('cooler','Холодильная витрина',950,3,[10,10,10],['greens','berry','fruit','egg','meat','dairy'],{
    size:[2,1],preservation:0.5,layout:'bins',points:[[0,1],[1,1]]}),
  large_bin:fixture('large_bin','Большая торговая корзина',750,1,[48],produce,{...doubleWidth,layout:'woven'}),
  bulkRack:fixture('bulkRack','Оптовый стеллаж',950,5,[30,30,30],[...produce,'egg','flour'],{art:'shelf'}),
  bulkCooler:fixture('bulkCooler','Вместительный холодильник',2450,7,[30,30,30,30],['meat','dairy','egg'],{art:'fridge',preservation:.25,points:[[0,1]]}),
  fridge:fixture('fridge','Закрытый холодильник',1750,5,[8,8,8,8],[...produce,'egg','meat','dairy','drink'],{
    preservation:0.25,points:[[0,1]]}),
};
export const equipment = {
  ...fixtures,
  rack:{name:'Стеллаж', icon:'crate', category:'storage', cost:640, capacity:48, max:4, info:'Ещё 48 мест на складе.'},
  sprinkler:{name:'Широкая лейка', icon:'water', category:'garden', cost:850, day:3, max:1, info:'Полив всей строки грядок одним касанием.'},
  kit:{name:'Набор для уборки', icon:'mop', category:'clean', cost:730, day:3, max:1, info:'Шире захват и быстрее уборка.'},
  till:{name:'Умная касса', icon:'register', category:'trade', cost:1850, day:5, max:1, info:'Подсветка подходящего номинала сдачи.'},
};
