// Days count watered nights. The clock stops at ripeness until picked or dropped.
function tree(id,name,fruit,cost,days,repeat,yieldCount,price,life,demand,hang,unlock) {
  const sprite='assets/orchard/'+id+'.svg';
  const stages=Object.fromEntries(['young','growing','adult','bloom','forming','ripe'].map(stage=>
    [stage,sprite+'#'+stage]));
  return [id,{id,name,fruit,cost,days,repeat,yieldCount,price,life,demand,hang,
    water:1,bonus:.5,stock:'sapling-'+id,requires:unlock?'tree-'+id:'orchard',unlock,stages}];
}

export const trees=Object.fromEntries([
  tree('apple','Яблоня','Яблоко',130,5,2,8,22,6,1.05,3),
  tree('pear','Груша','Груша',175,6,3,10,30,5,.96,3,{cost:320,day:5,turnover:750}),
  tree('plum','Слива','Слива',220,7,3,12,31,4,.9,2,{cost:650,day:7,turnover:1800}),
  tree('cherry','Вишня','Вишня',285,8,3,14,32,3,.87,2,{cost:1100,day:10,turnover:3500}),
  tree('peach','Персик','Персик',360,10,4,10,54,4,.8,2,{cost:1900,day:14,turnover:6000}),
  tree('raspberry','Малина','Малина',205,4,2,8,36,3,.98,2,{cost:420,day:5,turnover:950}),
  tree('currant','Чёрная смородина','Чёрная смородина',235,5,3,12,35,4,.9,2,{cost:580,day:6,turnover:1500}),
  tree('blueberry','Черника','Черника',290,6,3,10,49,3,.85,2,{cost:950,day:9,turnover:2900}),
  tree('apricot','Абрикос','Абрикос',310,8,3,12,42,5,.95,3,{cost:1150,day:10,turnover:3500}),
  tree('orange','Апельсиновое дерево','Апельсин',390,10,4,12,52,7,.98,3,{cost:2100,day:15,turnover:7000}),
]);
for(const id of ['raspberry','currant','blueberry']) trees[id].bush=true;
