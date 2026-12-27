// Fixed forecast across reloads. Viewing the calendar never advances the shop RNG.
const clear={name:'☀️ Ясно',flow:1,mud:1};
const rain={name:'🌧️ Дождь',flow:.85,mud:1.35};
const storm={name:'⛈️ Гроза',flow:.65,mud:1.6};
export function weather(day) {
  const roll=(Math.imul(day+1,2654435761)>>>0)/4294967296;
  return day<=2 || roll>=.3 ? clear : roll<.08 ? storm : rain;
}
