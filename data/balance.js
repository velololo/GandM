import { limits } from './scale.js';
export const start = {
  cash: 1200, rating: 4.5, day: 1, beds: 6, bag: 36, store: 72,
  seeds: {radish: 8, lettuce: 5, carrot: 4}, fertilizer: 3,
  columns: 5, rows: 4, shelfCells: [6],
  tools: ['hoe', 'seeds', 'water', 'feed', 'basket', 'spade'],
  cleaning: ['hand', 'broom', 'mop'], rescueSeeds: 3,
};

export const time = {
  openHour: 8, closeHour: 18, shiftSeconds: 180, lengths:[180,300,420], firstArrival: 3,
  arrivals: [13, 20], browse: 2, speeds: [0.5, 1, 2, 3],
};

export const market = {
  trend: 0.045, momentum: 0.62, noise: 0.045, bounds: [0.65, 1.55],
  eventChance: 0.62, priceLimit: 9999, history: 14, fertilizer: 18,
  events: [
    {label:'Рост спроса', demand:1.75, price:1.1},
    {label:'Падение спроса', demand:0.5, price:0.9},
    {label:'Дефицит', demand:1.4, price:1.34},
    {label:'Избыток', demand:0.8, price:0.72},
    {label:'Подорожание семян', seeds:1.25},
    {label:'Скидки поставщиков', supplies:0.78},
  ],
};

export const visitors = {
  budget:[95, 360], patience:[65, 100], capacity:[2, 5], sensitivity:[0.8, 1.5],
  preference:0.42, secondChoice:0.52, baseChance:0.86, priceImpact:1.32,
  cardChance:0.56, notes:[10, 50, 100, 500], denominations:[500, 200, 100, 50, 20, 10, 5, 2, 1],
  missed:0.16, wait:0.32, error:0.7, dirt:0.35, reputationStep:0.08,
  neutral:0.62, popularity:0.06, dirtChance:0.62, dirtLimit:12, trackChance:.26,
  substitution:.58, variety:.19, expansion:.11, concurrent:80,
  maxExtra:2, ratingBonus:.035, budgetGrowth:.28, units:3,
};

export const cleaning={radius:.39, speed:1.28, wideRadius:.55, wideSpeed:2.1};
// The first plot includes four places. Expanding the boundary prepares
// two more places and leaves three others available for individual purchase.
export const orchard = {
  land:{cost:680,day:3,turnover:300,amount:4,capacity:6},
  expansion:{cost:850,day:5,step:20,max:Math.floor((limits.orchard-6)/5),amount:2,capacity:5},
  place:{cost:170,step:1},
  wateringSpan:3,
};

export const hall={maxArea:limits.hallSide**2};

export const profileMix=['regular','regular','family','family','bulk','business'];
export const profiles={
  regular:{name:'Посетитель',budget:1,units:1,preference:.05,sensitivity:1},
  family:{name:'Семья',budget:2.2,units:3,preference:.6,sensitivity:1.1},
  bulk:{name:'Запасливый покупатель',budget:4,units:6,preference:.87,sensitivity:1.25},
  business:{name:'Предприниматель',budget:7,units:12,preference:.98,sensitivity:1.45},
};
export const wholesale={
  clients:['Кафе «Утро»','Ресторан «Терраса»','Пекарня «Колос»','Столовая № 5','Лавка у парка','Комбинат «Урожай»'],
  offers:2,maxOffers:6,acceptDays:2,leadDays:5,minRate:.76,maxRate:.84,
};

// Tier II and III are separate paid deliveries. Existing IDs keep their quotes.
export const toolPaths={
  irrigation:['sprinkler','irrigation'],shop:['kit','robot'],clean:['stableKit','autoClean'],
  drink:['pipe','autoDrink'],ration:['dispenser','autoFeed'],
};
export const toolPrices={
  sprinkler:{cost:850,day:3}, kit:{cost:730,day:3},
  stableKit:{cost:560,day:6}, pipe:{cost:470,day:6}, dispenser:{cost:690,day:7},
  irrigation:{cost:3250,day:12,turnover:7000}, robot:{cost:3850,day:14,turnover:9500},
  autoClean:{cost:2850,day:12,turnover:6800}, autoDrink:{cost:2150,day:11,turnover:5500},
  autoFeed:{cost:3650,day:15,turnover:10500},
};
export const automation={cleanSpan:4,robotSteps:1,wateringSpan:3};

// One tick is one simulated second, irrespective of the selected playback speed.
export const retail={
  interval:6, throughput:180, refund:.5,
  terminal:{waiting:3, start:1, scan:1, card:2, cash:3, limit:visitors.concurrent},
};
