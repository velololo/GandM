import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, prestige } from '../systems/engine.js';
import { addTurnover, revenue, goal, won } from '../systems/economy.js';
import { decode } from '../systems/save.js';
import { prestigePanel } from '../ui/pages.js';

const reload=s=>decode(JSON.stringify(s));
test('million unlocks once, including sales crossing the target',()=>{
  const s=createGame();
  s.turnover=goal-1;
  assert.throws(()=>prestige(s,true));
  assert.doesNotMatch(prestigePanel(s),/data-action="prestige"/);
  revenue(s,1,0,0);
  assert.ok(won(s));
  addTurnover(s,100);
  assert.equal(s.news.filter(n=>n.text.includes('Первый миллион')).length,1);
  assert.match(prestigePanel(s),/data-action="prestige"/);
  assert.throws(()=>prestige(s,false));
});
test('existing millionaire starts fresh with settings and count only, including after reload',()=>{
  const s=createGame();
  s.turnover=1421112;
  s.settings.speed=3;
  s.cash=14621;
  s.levels.potato=1;
  const old=reload(s);
  assert.ok(won(old));
  const next=reload(prestige(old,true));
  assert.deepEqual(old,s);
  const fresh=createGame();
  for(const key of ['cash','day','turnover','levels','gear','history','orders','stats','factory','store','ranch','orchard','terminals'])
    assert.deepEqual(next[key],fresh[key]);
  assert.deepEqual(next.settings,s.settings);
  assert.equal(next.prestige,1);
  assert.throws(()=>prestige(next,true));
  next.turnover=goal;
  assert.equal(reload(prestige(next,true)).prestige,2);
  for(const prestige of [-1,1.2,'1',null]) assert.throws(()=>reload({...next,prestige}));
});
