export const monthDays=28;
export const events=[
  {day:5,id:'market',name:'День рынка',days:1,flow:1.55,volume:1.1,
    categories:{vegetable:2,fruit:2},profiles:['regular'],note:'За свежими овощами и фруктами приходят чаще.'},
  {day:10,id:'berries',name:'Ягодный фестиваль',days:2,flow:1.9,volume:1.3,
    categories:{berry:4,fruit:2,preserve:3,sugar:3},profiles:['family','bulk'],note:'Гости запасаются ягодами и сладостями.'},
  {day:15,id:'family',name:'Семейный праздник',days:1,flow:1.75,volume:1.4,
    categories:{egg:3,dairy:3,fruit:2},profiles:['family','family','bulk'],note:'Семьи ищут молоко, яйца и крупные упаковки.'},
  {day:21,id:'fair',name:'Большая ярмарка',days:1,flow:2.7,volume:1.65,
    categories:{},profiles:['business','business','bulk','bulk'],note:'Предприниматели берут больше товаров, особенно в упаковках.'},
  {day:26,id:'harvest',name:'Праздник урожая',days:2,flow:2.1,volume:1.35,
    categories:{vegetable:2,fruit:2,flour:2,preserve:2,sugar:2},profiles:['bulk'],note:'Востребованы урожай и продукты переработки.'},
];
export const categoryNames={vegetable:'Овощи',fruit:'Фрукты',berry:'Ягоды',egg:'Яйца',dairy:'Молоко',
  preserve:'Варенье и джемы',sugar:'Сахар',flour:'Мука'};
