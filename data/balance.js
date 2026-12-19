export const start = {
  cash: 1200, rating: 4.5, day: 1, beds: 6, bag: 36, store: 72,
  seeds: {radish: 8, lettuce: 5, carrot: 4}, fertilizer: 3,
  columns: 5, rows: 4, shelfCells: [6], registerCell: 18,
  tools: ['hoe', 'seeds', 'water', 'feed', 'basket', 'spade'],
  cleaning: ['hand', 'broom', 'mop'], rescueSeeds: 3,
};

export const time = {
  openHour: 8, closeHour: 18, shiftSeconds: 180, firstArrival: 3,
  arrivals: [10, 16], browse: 4, speeds: [0.5, 1, 2, 3],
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
  preference:0.85, secondChoice:0.55, baseChance:0.96, priceImpact:1.45,
  cardChance:0.56, notes:[10, 50, 100, 500], denominations:[500, 200, 100, 50, 20, 10, 5, 2, 1],
  missed:0.16, wait:0.32, error:0.7, dirt:0.35, reputationStep:0.08,
  neutral:0.62, popularity:0.06, dirtChance:0.78, dirtLimit:12, scrubSteps:5,
};
