"""Touch layout and deterministic game seconds in the real UI, with local assets only."""
from functools import partial
from http.server import ThreadingHTTPServer
import shutil
import threading
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT
from store_browser import state, tap

# Injected only by the local test server. Advance the same loop that runs on a timer.
HOOK = """
import { store as retailFixture } from '../tests/fixtures/retail.js';
window.fixture=()=>{
  const s=retailFixture(6,true);
  localStorage.setItem('raptor.gandm.save',JSON.stringify(s));
};
window.stepRetail=n=>{
  const times=[];
  let peak=0;
  while(n--) {
    const start=performance.now();
    lastTick=start-1000;
    advance();
    peak=Math.max(peak,game.state.customers.filter(c=>c.ticket).length);
    document.querySelector('#screen').getBoundingClientRect();
    times.push(performance.now()-start);
  }
  return {peak,p95:times.sort((a,b)=>a-b)[Math.floor(times.length*.95)]};
};
window.addEventListener('pageshow',()=>clearInterval(timer));
"""


def exercise(browser, url, w, h):
    p = browser.new_page(viewport=dict(width=w, height=h), has_touch=True, is_mobile=True)
    p.set_default_timeout(7000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('request', lambda r: errors.append(r.url) if not r.url.startswith(url) else None)
    p.route('**/ui/app.js', lambda r: r.fulfill(
        body=(ROOT/'ui/app.js').read_text()+HOOK, content_type='application/javascript'))
    p.goto(url)
    p.evaluate('fixture()')
    p.reload()

    def press(*keys):
        for key in keys:
            tap(p, key)

    def geometry():
        return p.evaluate("""()=>['.viewport','.board','.dock'].map(k=>{
          const el=document.querySelector(k),b=el.getBoundingClientRect();
          return [b.x,b.y,b.width,b.height,el.scrollTop,el.scrollLeft];
        })""")

    def fit():
        assert p.evaluate("""()=>[document.documentElement,...document.querySelectorAll(
            'dialog[open],.display-head,.dock')].every(e=>e.scrollWidth<=e.clientWidth+1)""")

    press('go:shop')
    before = geometry()
    press('tool:shelf', 'distribution')
    fit()
    p.select_option('#distFilter', 'auto')
    press('bulkAuto:0')
    assert all(not a['auto'] for a in state(p)['retail']['plans'].values())
    p.select_option('#distFilter', 'all')
    press('bulkAuto:1', 'rules')
    p.locator('details:has(#reserveSku) summary').click()
    p.select_option('#reserveSku', 'carrot')
    p.fill('#minimum', '40')
    press('minimum', 'distribution', 'refill')
    assert state(p)['retail']['minimum']['carrot'] == 40
    press('back')
    assert before == geometry()
    for f in state(p)['fixtures'][1:5]:
        p.evaluate("id=>document.querySelector('[data-action=\"fixture:'+id+'\"]').click()", f['id'])
        p.wait_for_selector('.slot')
        fit()
        assert p.locator('.slot').count() == len(f['sections'])
        assert p.locator('.showcase img').evaluate('e=>e.complete && e.naturalWidth>0')
        part = f['sections'][0]['id']
        press('sectionPlan:'+str(part))
        fit()
        p.locator('details:has(#goal) summary').click()
        p.fill('#goal', '90')
        press('savePlan:'+str(part), 'leaveFixture')
        assert state(p)['retail']['plans'][str(part)]['target'] == 90
        assert before == geometry()
    press('open', 'go:register')
    start = state(p)['stats']['autoUnits']
    p.evaluate('stepRetail(65)')
    s = state(p)
    assert s['stats']['autoUnits'] > start and s['stats']['selfServed'] > 0
    assert any(t['elapsed'] for t in s['terminals'])
    p.reload()
    press('go:shop')
    assert state(p)['cash'] == s['cash'] and state(p)['terminals'] == s['terminals']
    p.locator('.viewport').evaluate('e=>e.scrollTop=e.scrollHeight')
    assert p.locator('.self-station').count() == 6
    p.wait_for_timeout(200)
    before = geometry()
    metrics = p.evaluate('stepRetail(90)')
    assert metrics['peak'] >= 30 and metrics['p95'] < 250, metrics
    assert before == geometry()
    press('menu', 'lanes')
    fit()
    assert p.locator('#lanes progress').count() == 6
    key = 'toggleTerminal:'+str(s['terminals'][0]['id'])
    press(key)
    assert not state(p)['terminals'][0]['enabled']
    press(key, 'back', 'close')
    p.evaluate('stepRetail(220)')
    assert not state(p)['customers']
    if w == 390:
        # Removing a loaded display is reversible. Only the second dialog
        # can confirm a sale, and the original price determines the credit.
        p.locator('.viewport').evaluate('e=>e.scrollTo(0,0)')
        press('tool:rebuild', 'position:17', 'removeFixture')
        press('disposal:sell:1')
        assert state(p)['fixtures'][0]['cell'] == 17
        press('back', 'removeFixture', 'dismantle:1:store', 'endRebuild')
        assert state(p)['fixtures'][0]['cell'] is None
        press('tool:shelf', 'unused', 'selectUnused', 'disposal:sell', 'dispose')
        assert len(state(p)['fixtures']) == 40
    assert not errors, errors
    print('PASS', w, h, '41 fixtures, 6 terminals, 90 ticks incl. layout (ms)', metrics, flush=True)
    p.close()


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(LocalFiles, directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
            for size in [(390, 844), (320, 700), (844, 390)]:
                exercise(browser, f'http://127.0.0.1:{server.server_port}/', *size)
            browser.close()
        server.shutdown()
