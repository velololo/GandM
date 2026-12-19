export const upgrades = {
  beds: {name:'Новые грядки', icon:'garden', cost:480, factor:2.2, max:4, amount:3, info:'Ещё три грядки в огороде.'},
  bag: {name:'Вместительный рюкзак', icon:'bag', cost:320, factor:2, max:4, amount:24, info:'Ещё 24 места под урожай.'},
  room: {name:'Расширение магазина', icon:'shop', cost:1600, factor:2.4, max:3, amount:1, day:4, info:'Дополнительный ряд для оборудования.'},
  potato: {name:'Картофель', icon:'potato', cost:350, day:2, max:1, info:'Открывает семенной картофель у поставщика.'},
  tomato: {name:'Томаты', icon:'tomato', cost:1200, day:5, turnover:1400, max:1, info:'Плодоносят трижды с одной посадки.'},
  berry: {name:'Клубника', icon:'berry', cost:2600, day:9, turnover:4200, requires:'tomato', max:1, info:'Дорогие ягоды с повторным плодоношением.'},
  pumpkin: {name:'Тыква', icon:'pumpkin', cost:6200, day:16, turnover:12500, requires:'potato', max:1, info:'Сочные плоды с долгим сроком хранения.'},
};
