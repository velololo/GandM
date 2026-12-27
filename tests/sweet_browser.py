"""Touch, wheel, sale, recipe and cash tests against the production ES modules."""
from functools import partial
from http.server import ThreadingHTTPServer
import shutil
import threading
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, shot
from store_browser import state, tap, drag

SETUP = """async()=>{
 const {createGame}=await import('./systems/engine.js');
 const {nextDay}=await import('./systems/time.js');
 const {upgrade,install}=await import('./systems/progression.js');
 const {put,giveSupply}=await import('./systems/inventory.js');
 const {installMachine}=await import('./systems/factory.js');
 const {makeStain}=await import('./systems/cleaning.js');
 const s=createGame(37);
 while(s.day<17) nextDay(s);
 Object.assign(s,{cash:250000,turnover:40000});
 s.settings.speed=.5;
 s.settings.volume=0;
 for(const id of ['potato','orchard','factory','sugarBeet','sugarPlant','cannery','packer','mixer']) upgrade(s,{id});
 for(let i=0;i<10;i++) for(const id of ['widen','room']) upgrade(s,{id});
 s.factory.machines.forEach((m,plot)=>installMachine(s,{id:m.id,plot}));
 s.fixtures[0].cell=67;
 for(const p of s.fixtures[0].sections) put(s,p.id,'sugar',s.day,5,1832);
 install(s,'coldRoom',1);
 install(s,'till',1);
 install(s,'autoTill',1);
 put(s,'cold','sugarBeet',s.day,25,7110);
 put(s,'store','apple',s.day,12,1020);
 put(s,'bag','sugar',s.day,4,782);
 giveSupply(s,'jar',6,8);
 s.dirt.push(makeStain(s,'dust',6.5,4.5));
 localStorage['raptor.gandm.save']=JSON.stringify(s);
}"""
CASH = """async()=>{
 const {decode}=await import('./systems/save.js');
 const {open,tick}=await import('./systems/time.js');
 const {queueHead,arrive}=await import('./systems/customers.js');
 const s=decode(localStorage['raptor.gandm.save']);
 s.prices.sugar=15;
 open(s);
 s.nextArrival=150;
 arrive(s);
 Object.assign(s.customers[0],{method:'cash',wants:['sugar'],capacity:1});
 for(let i=0;i<80 && !queueHead(s);i++)tick(s);
 const c=queueHead(s);
 c.tender=100;
 localStorage['raptor.gandm.save']=JSON.stringify(s);
 return c.id;
}"""


def exercise(browser, url, w, h):
    p = browser.new_page(viewport=dict(width=w, height=h), has_touch=True, is_mobile=True)
    p.set_default_timeout(6500)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
    p.goto(url)
    session = p.context.new_cdp_session(p)

    def press(*names):
        for name in names:
            tap(p, name)

    def camera():
        return p.locator('.viewport').evaluate('v=>[v.scrollLeft,v.scrollTop]')

    press('go:shop')
    assert not p.locator('#hallX').is_visible()
    p.evaluate(SETUP)
    p.reload()
    press('go:shop', 'slide:1')
    assert camera()[0] == 120
    press('slide:-1')
    assert camera()[0] == 0
    p.locator('#hallX').evaluate("e=>{e.value=250;e.dispatchEvent(new Event('input',{bubbles:true}))}")
    assert camera()[0] == 250
    v = p.locator('.viewport').bounding_box()
    x, y = w/2, v['y']+v['height']*.78
    p.mouse.move(x, y)
    p.mouse.wheel(0, 100)
    p.wait_for_timeout(350)
    top = camera()[1]
    assert top > 0
    drag(session, [x, y], [x-60, y-80], [x-80, y-112])
    assert camera()[0] == 250 and camera()[1] > top
    press('calendar')
    assert p.locator('.month button').count() == 28
    press('calendar:21')
    assert 'Большая ярмарка' in p.inner_text('dialog h3:first-of-type')
    shot(p, 'sweet-calendar')
    press('shiftTime:420', 'back')
    assert state(p)['shiftSeconds'] == 420
    press('tool:broom', 'pan')
    before = state(p)['dirt']
    drag(session, [x, y], [x+55, y-90])
    assert state(p)['dirt'] == before
    press('tool:rebuild', 'pan')
    drag(session, [x, y], [x+40, y-100])
    assert not p.locator('.preview').count()
    press('endRebuild')
    p.locator('.viewport').evaluate('v=>v.scrollTo(290,270)')
    p.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
    assert p.locator('#hallX').input_value() == '290'
    shot(p, 'sweet-shop')
    position = camera()
    shelf = p.locator('[data-action="fixture:1"]').bounding_box()
    sx, sy = shelf['x']+shelf['width']/2, shelf['y']+shelf['height']/2
    drag(session, [sx, sy], [sx+50, sy+3])
    assert camera() == position
    press('fixture:1', 'promo', 'discount:30')
    assert p.locator('#salePercent').input_value() == '30'
    shot(p, 'sweet-sale')
    p.select_option('#promoDays', '3')
    press('promote:sugar')
    assert p.locator('.tag.sale').count() == 1
    press('promo')
    p.locator('#promoAll').check()
    press('promote:sugar')
    assert p.locator('.tag.sale').count() == 3
    press('leaveFixture')
    assert camera() == position
    assert p.locator('.sale-tag').count() == 1
    press('contracts', 'back', 'bag', 'back')
    assert camera() == position
    press('go:garden', 'area:factory')
    shot(p, 'sweet-yard')
    press('workshop:0', 'bulkLoad')
    p.select_option('#rawFrom', 'cold')
    press('allLines')
    assert '20 шт.' in p.inner_text('#batchPreview')
    assert state(p)['cold'][0]['quantity'] == 25
    press('startLines', 'leaveHouse', 'workshop:1', 'bulkLoad', 'bulkLoad:appleJam')
    shot(p, 'sweet-load')
    press('startLines', 'leaveHouse')
    assert len(state(p)['factory']['batches']) == 4
    first = p.evaluate(CASH)
    p.reload()
    press('go:register')
    scanner = p.locator('#scanner').bounding_box()
    cash = state(p)['cash']
    p.locator('.item').first.tap()
    assert p.locator('#scanner').bounding_box() == scanner
    old = state(p)
    c = next(c for c in old['customers'] if c['id'] == first)
    assert sum(c['change']) == 100-c['basket'][0]['price']
    p.reload()
    press('go:register')
    assert state(p)['cash'] == cash
    press('pay:'+str(first))
    assert state(p)['cash'] == cash+c['basket'][0]['price']
    assert state(p)['stats']['served'] == 1
    assert not errors, errors
    p.close()
    print('PASS', w, h, 'camera, wall, promo, raw stock, bulk jobs, cash III', flush=True)


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(LocalFiles, directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
            for size in [(390, 844), (320, 700)]:
                exercise(browser, f'http://127.0.0.1:{server.server_port}/', *size)
            browser.close()
        server.shutdown()
