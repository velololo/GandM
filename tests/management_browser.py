"""Touch checks for procurement, strokes, assignment visibility and cross-zone moves."""
from functools import partial
from http.server import ThreadingHTTPServer
import shutil
import threading
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, shot
from store_browser import state, tap, button, drag


def exercise(browser, url, width, height):
    p = browser.new_page(viewport=dict(width=width, height=height), has_touch=True, is_mobile=True)
    session = p.context.new_cdp_session(p)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(12000)
    p.goto(url)
    p.wait_for_selector('.bed')

    def press(*names):
        for name in names:
            tap(p, name)

    def geometry():
        return p.evaluate("""()=>['.viewport','.board','.dock'].map(sel=>{
          const el=document.querySelector(sel),r=el.getBoundingClientRect();
          return [r.x,r.y,r.width,r.height,el.scrollTop,el.scrollLeft];
        })""")

    def snapshot(name):
        p.wait_for_timeout(240)
        assert p.evaluate("""()=>[document.documentElement,...document.querySelectorAll('dialog[open],.dock,.field-mode')].
          every(el=>el.scrollWidth<=el.clientWidth+1)"""), name
        if width == 390:
            shot(p, 'logistics-'+name)

    def swipe(a,b):
        def xy(key):
            r=button(p,key).bounding_box()
            return (r['x']+r['width']/2,r['y']+r['height']/2)
        drag(session,xy(a),xy(b))
        p.wait_for_timeout(200)

    press('go:truck','plan','plan:seed')
    p.fill('[data-target="radish"]','1200')
    press('adjustStock:lettuce:10')
    snapshot('plan')
    press('replenish')
    assert button(p,'payPlan').is_disabled()
    p.fill('[data-draft="radish"]','12')
    press('adjustStock:lettuce:0')
    snapshot('draft')
    press('payPlan','plan','replenish')
    assert p.input_value('[data-draft="radish"]')=='1180'
    assert len(state(p)['orders'])==1
    press('back','go:garden')
    initial=geometry()
    press('zones','assignments','paint:carrot')
    swipe('bed:0','bed:2')
    assert all(b.get('assigned')=='carrot' for b in state(p)['beds'][:3])
    press('finishMode')
    assert geometry()==initial
    assert p.locator('.assignment:visible').count()==3
    press('zones','layoutMode','bed:0','deselect')
    swipe('bed:0','bed:4')
    assert state(p)['beds'][4]['assigned']=='carrot'
    assert not state(p)['beds'][0].get('assigned')
    snapshot('move')
    press('finishMode','zones','assignments')
    p.uncheck('#showAssignments')
    press('back')
    assert not p.locator('.assignment:visible').count()
    p.reload()
    p.wait_for_selector('.board')
    assert state(p)['management']['targets']['radish']==1200
    assert state(p)['beds'][4]['assigned']=='carrot'
    p.evaluate("""async()=>{
      const {industrial}=await import('./tests/fixtures/industrial.js');
      const {s}=industrial();
      Object.assign(s.gear,{harvester:1,seeder:1,cultivator:1,spreader:1});
      localStorage['raptor.gandm.save']=JSON.stringify(s);
    }""")
    p.reload()
    press('zones','assignments','paint:radish','assignZone','confirmZone','finishMode')
    assert sum('assigned' in b for b in state(p)['beds'])==48
    press('zoom:1')
    p.locator('.viewport').evaluate('el=>el.scrollTop=94')
    initial=geometry()
    press('area:garden','layoutMode')
    assert geometry()==initial
    press('bed:8','area:garden','zone:1','bed:48','finishMode')
    assert state(p)['beds'][48]['assigned']=='radish'
    assert state(p)['beds'][8]['crop']=='wheat'
    press('area:factory','zones','layoutMode')
    jobs=state(p)['factory']['batches']
    swipe('workshop:0','workshop:1')
    assert state(p)['factory']['plots'][1]==jobs[0]['house']
    assert state(p)['factory']['batches']==jobs
    press('finishMode','area:garden','end','next','end','next','area:garden','scope:all')
    snapshot('panel')
    press('routes')
    p.select_option('[data-route="to"]','store')
    press('zones','bulk')
    snapshot('preview')
    press('doBulk','back','area:garden','cultivate:seeds','doWork')
    assert sum(b['crop']=='radish' for b in state(p)['beds'])==8
    press('cultivate:feed','doWork')
    assert sum(b['fed'] for b in state(p)['beds'])==3
    assert not errors, errors
    print('PASS',width,height,'management, logistics, camera and gestures',flush=True)
    p.close()


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            for size in [(390,844),(320,700),(412,560)]:
                exercise(browser,f'http://127.0.0.1:{server.server_port}/',*size)
            browser.close()
        server.shutdown()
