export function check(ok, message = 'Недопустимое действие') {
  if (!ok) throw new Error(message);
}
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const sum = (list, fn) => list.reduce((total, item) => total + fn(item), 0);
export const positive = n => Number.isSafeInteger(n) && n > 0;
export function rand(s) {
  // Save the PRNG state alongside the day. Rendering never consumes randomness.
  s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0;
  return s.rng / 4294967296;
}
export const between = (s, [a,b]) => a + rand(s) * (b-a);
export const roll = (s, [a,b]) => Math.floor(between(s, [a,b+1]));
export const pick = (s, list) => list[roll(s, [0,list.length-1])];
export const nextID = s => ++s.sequence;
export function log(s, text) {
  s.news.unshift({day:s.day, text});
  s.news.length = Math.min(30, s.news.length);
  s.unread = true;
}
