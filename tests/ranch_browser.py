"""Run python -B tests/ranch_browser.py with Chromium and Python Playwright."""
import shutil
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, SIZES, center, shot
from store_browser import drag, state, tap

def exercise(browser, url):
    ctx = browser.new_context(has_touch=True, is_mobile=True, viewport={'width':390,'height':844})
    p = ctx.new_page()
    p.set_default_timeout(5000)
    session = ctx.new_cdp_session(p)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('response', lambda r: errors.append(r.url) if r.status >= 400 or not r.url.startswith(url) else None)
    p.goto(url)
    p.evaluate("""async()=>{
      const {Game}=await import('./systems/engine.js');
      const g=new Game();
      g.state.cash=20000;
      g.state.turnover=5000;
      g.state.settings.volume=0;
      for(let i=0;i<6;i++) g.dispatch('nextDay');
      localStorage['raptor.gandm.save']=JSON.stringify(g.state);
    }""")
    p.reload()
    def press(name):
        tap(p,name)
    def pay():
        press('review')
        p.locator('[data-action^="payCart:"]').tap()
    def day():
        press('end')
        press('next')
    def at(selector,i=0):
        return center(list(p.locator(selector).nth(i).bounding_box().values()))
    def swipe(selector):
        a,b=at(selector),at(selector,1)
        if selector in ('.sweep','.rake'):
            radius=p.locator(selector).first.bounding_box()['width']*.45
            a,b=[a[0]-radius,a[1]],[b[0]+radius,b[1]]
        drag(session,a,b)
    def check_layout():
        issues=p.evaluate("""()=>{
          const failures=[];
          for (const el of document.querySelectorAll('.scene-hud button,.dock button')) {
            const b=el.getBoundingClientRect();
            if(b.x<0||b.right>innerWidth+.01||!el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))
              failures.push([el.dataset.action,b.x,b.right]);
          }
          for(const el of document.querySelectorAll('html,#game,.scene,.dock,.page,.card,.subgroups button'))
            if(el.scrollWidth>el.clientWidth+1) failures.push(el.className);
          return failures;
        }""")
        assert not issues,(p.viewport_size,issues)
    press('area:ranch')
    press('cart:up-ranch:1')
    press('back')
    pay()
    for h in ['coop','barn','composter']:
        press('cart:up-'+h+':1')
    pay()
    press('go:garden')
    press('area:ranch')
    for i,h in enumerate(['coop','barn','composter']):
        press('yard:'+str(i))
        press(f'build:{h}:{i}')
    press('category:livestock')
    for item in ['hen','hen','cow','goat']:
        press(f'cart:{item}:1')
    assert p.locator('[data-action="cart:goat:1"]').is_disabled()
    press('category:seed')
    press('category:fodder')
    for item in ['grain']*4+['hay']*6:
        press(f'cart:{item}:1')
    pay()
    day()
    def herd():
        return state(p)['ranch']['animals']
    assert len(herd())==4
    for i in [0,1]:
        press('yard:'+str(i))
        swipe('.ration')
        press('tool:drink')
        swipe('.drink')
        press('leaveHouse')
    assert all(a['water'] and a['food'] for a in herd()),herd()
    day()
    press('yard:0')
    press('tool:gather')
    a,b=at('.gather'),at('.gather',1)
    for event,points in [('touchStart',[a,b]),('touchMove',[[a[0]-28,a[1]],[b[0]+22,b[1]]]),('touchEnd',[])]:
        session.send('Input.dispatchTouchEvent',dict(type=event,touchPoints=[
            dict(x=x,y=y,id=k+1) for k,(x,y) in enumerate(points)]))
    assert p.locator('[data-action="zoom:0"]').inner_text()!='100%'
    assert not state(p)['bag']
    press('zoom:0')
    swipe('.gather')
    assert state(p)['bag'][0]['quantity']==4
    for tool in ['sweep','rake','fork']:
        press('tool:'+tool)
        swipe('.'+tool)
    assert state(p)['ranch']['manure']==2
    assert not any(any(a['dirt']) or any(a['litter']) for a in herd()[:2])
    p.locator('.animal').first.tap()
    p.locator('#petName').fill('Булочка')
    press('rename:'+str(herd()[0]['id']))
    press('leaveHouse')
    press('yard:1')
    press('tool:fork')
    swipe('.fork')
    press('tool:milk')
    p.locator('.animal').first.tap()
    cow=str(herd()[2]['id'])
    press('squeeze:'+cow)
    assert herd()[2]['steps']==1
    p.reload()
    press('area:ranch')
    press('yard:1')
    press('tool:milk')
    p.locator('.animal').first.tap()
    press('squeeze:'+cow)
    shot(p,'milking')
    press('squeeze:'+cow)
    assert state(p)['bag'][-1]['quantity']==5
    press('leaveHouse')
    press('yard:2')
    press('process:0')
    day()
    day()
    press('process:0')
    assert not state(p)['ranch']['batches']
    assert sum(x['quantity'] for x in state(p)['supplies'] if x['item']=='fertilizer')==4
    press('leaveHouse')
    press('zoom:1')
    press('area:garden')
    press('area:ranch')
    assert p.locator('[data-action="zoom:0"]').inner_text()=='120%'
    press('zoom:0')
    shot(p,'pasture')
    for w,h in SIZES:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_timeout(100)
        check_layout()
        press('yard:0')
        check_layout()
        assert p.locator('.critter svg').first.evaluate('el=>el.getBBox().width>40')
        press('leaveHouse')
    p.set_viewport_size(dict(width=320,height=700))
    press('menu')
    press('go:settings')
    p.locator('[data-option="scale"]').select_option('1.3')
    p.locator('[data-option="animations"]').uncheck()
    press('go:garden')
    check_layout()
    press('yard:0')
    check_layout()
    assert p.locator('.critter').first.evaluate("el=>el.getAnimations({subtree:true}).length")==0
    press('leaveHouse')
    press('category:livestock')
    check_layout()
    press('category:seed')
    check_layout()
    press('go:garden')
    press('yard:0')
    p.locator('.animal').first.tap()
    hen=str(herd()[0]['id'])
    press('resell:'+hen)
    press('back')
    assert len(herd())==4
    p.locator('.animal').first.tap()
    press('resell:'+hen)
    press('sell:'+hen)
    assert len(herd())==3
    p.evaluate("""async()=>{const {decode}=await import('./systems/save.js');decode(localStorage['raptor.gandm.save'])}""")
    assert not errors,errors
    print('PASS mobile cart, placement, delivery, care strokes, cleanup, collection, reload, milking, compost, cameras, resale, 10 sizes')
    ctx.close()

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            exercise(browser,f'http://127.0.0.1:{server.server_port}/')
            browser.close()
        server.shutdown()
