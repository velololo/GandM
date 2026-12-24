"""Touch flows on the same large farm used by industrial-balance.js."""
from functools import partial
from http.server import ThreadingHTTPServer
import shutil
import threading
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, shot
from store_browser import state, tap, button

SETUP = """async()=>{
  const {industrial}=await import('./tests/fixtures/industrial.js');
  const {s}=industrial();
  Object.assign(s.gear,{harvester:1,eggCollector:1,milker:1});
  localStorage['raptor.gandm.save']=JSON.stringify(s);
}"""


def exercise(browser, url, width, height):
    p = browser.new_page(viewport=dict(width=width, height=height), has_touch=True, is_mobile=True)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(10000)
    p.goto(url)
    p.evaluate(SETUP)
    p.reload()
    p.wait_for_selector('.board')

    def press(*names):
        for name in names:
            tap(p, name)

    def geometry(count, columns):
        assert p.locator('.board>*').count() == count
        values = p.locator('.board>*').evaluate_all("""els=>{
          const rects=els.map(el=>el.getBoundingClientRect());
          return [rects.filter(r=>r.y===rects[0].y).length,
            Math.min(...rects.map(r=>Math.min(r.width,r.height)))];
        }""")
        assert values[0] in columns and values[1] >= 43, values
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")

    def snapshot(name):
        if width == 390:
            p.wait_for_timeout(2500 if name=='yard' else 350)
            shot(p, 'scale-'+name)

    geometry(48, [4])
    # Measure handler + layout up to the second frame, excluding Playwright waits.
    samples = p.evaluate('''async()=>{
      const values=[];
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      for(const area of ['orchard','factory','ranch','garden']) {
        await frame();
        const t=performance.now();
        document.querySelector('[data-action="area:'+area+'"]').click();
        const cost=performance.now()-t;
        await frame();
        await frame();
        values.push([Math.round(cost),Math.round(performance.now()-t)]);
      }
      return values;
    }''')
    print(width, 'switch to orchard, factory, ranch, garden [handler, two frames] ms', samples, flush=True)
    press('zones', 'zone:1', 'zones')
    p.locator('#zoneName').fill('Пшеница')
    press('renameZone', 'zoom:1')
    p.locator('.viewport').evaluate('el=>el.scrollTop=180')
    press('area:garden', 'zone:0')
    assert button(p, 'zoom:0').inner_text() == '100%'
    press('area:garden', 'zone:1')
    assert p.locator('.viewport').evaluate('el=>el.scrollTop') >= 175
    p.reload()
    assert button(p, 'zoom:0').inner_text() == '120%'
    assert 'Пшеница' in button(p, 'zones').inner_text()
    assert p.locator('.viewport').evaluate('el=>el.scrollTop') >= 175
    press('zoom:0', 'area:orchard')
    geometry(40, [4])
    press('zones', 'zone:3')
    geometry(30, [4])
    assert button(p, 'site:149').count()
    press('end', 'next', 'area:ranch', 'area:ranch')
    press('routes')
    p.select_option('[data-route="to"]','cold')
    press('zones','bulk','doBulk')
    assert all(not a['lots'] for a in state(p)['ranch']['animals'])
    press('back', 'area:factory')
    geometry(24, [3])
    press('zones', 'zone:1')
    geometry(6, [3])
    press('zones', 'zone:0:0')
    assert p.locator('.located').count() == 1
    snapshot('yard')
    press('workshop:0')
    geometry(16, [3, 4])
    assert p.locator('.finished').count() == 16
    press('bulkTake')
    p.select_option('#bulkTo', 'cold')
    p.locator('.batch-choice input').first.check()
    press('collectLines:selected')
    assert len(state(p)['factory']['batches']) == 319
    assert any(l['product']=='flour' and l['quantity']==7 for l in state(p)['cold'])
    press('bulkTake')
    p.select_option('#bulkTo', 'store')
    press('collectLines:all', 'bulkLoad')
    assert len(state(p)['factory']['batches']) == 304
    p.select_option('#rawFrom', 'store')
    p.fill('#lineQty', '4')
    p.fill('#lineLoad', '3')
    assert '120 шт.' in p.inner_text('#batchPreview')
    snapshot('load')
    press('startLines')
    assert len(state(p)['factory']['batches']) == 308
    press('leaveHouse', 'area:garden', 'end', 'next')
    press('area:garden')
    press('routes')
    p.select_option('[data-route="to"]','store')
    press('zones')
    snapshot('zones')
    press('bulk','doBulk','back')
    assert sum(1 for bed in state(p)['beds'] if not bed['crop']) == 48
    press('go:crate', 'transferStock:cold:bag')
    assert sum(l['quantity'] for l in state(p)['bag']) == 600
    press('go:shop', 'tool:rebuild')
    assert p.locator('.blueprint .position').count() == 224
    press('position:17', 'position:18', 'confirmPlace')
    assert state(p)['fixtures'][0]['cell'] == 18
    press('endRebuild', 'go:truck', 'quantity:radish')
    p.fill('#cartQty', '1200')
    snapshot('order')
    press('setQuantity:radish', 'review')
    p.locator('[data-action^="payCart:"]').tap()
    assert state(p)['orders'][0]['quantity'] == 1200
    p.reload()
    assert len(state(p)['factory']['batches']) == 308
    assert not errors, errors
    print('PASS', width, height, 'zones, cameras, loads, storage, hall, supplier, reload')
    p.close()


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(LocalFiles, directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
            for size in [(390, 844), (320, 700), (412, 560)]:
                exercise(browser, f'http://127.0.0.1:{server.server_port}/', *size)
            browser.close()
        server.shutdown()
