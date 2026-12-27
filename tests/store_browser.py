"""Store redesign checks. Use the same setup as tests/layout.py."""
import json
import shutil
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, SIZES, shot, center, remember, stable

SHOP = '#screen,.scene,.viewport,.world,.board,.dock'
LEGACY = json.loads((ROOT/'tests/fixtures/v4-hall.json').read_text())


def button(page, name):
    return page.locator(f'[data-action="{name}"]:visible').last


def tap(page, name):
    button(page, name).tap()


def state(page):
    return page.evaluate("JSON.parse(localStorage['raptor.gandm.save'])")


def drag(session, *points):
    for i,pt in enumerate(points):
        session.send('Input.dispatchTouchEvent',dict(type='touchMove' if i else 'touchStart',
                     touchPoints=[dict(x=pt[0],y=pt[1],id=1)]))
    session.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))


def load(page):
    page.evaluate("s=>localStorage.setItem('raptor.gandm.save',JSON.stringify(s))",LEGACY)
    page.reload()
    tap(page,'go:shop')
    assert state(page)['version']==16


def controls(page):
    assert page.evaluate("""() => [...document.querySelectorAll('.dock button,.view-controls button,.compact-pack')].every(e=>{
        const r=e.getBoundingClientRect();
        if(!r.width) return true;
        return r.left>=0 && r.right<=innerWidth+.01 && r.width>=34 && r.height>=34 &&
          e.scrollWidth<=e.clientWidth+1 && e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    })"""), page.evaluate("""() => [...document.querySelectorAll('.dock button,.view-controls button,.compact-pack')].map(e=>{
        const r=e.getBoundingClientRect();return [e.dataset.action,r.x,r.width,e.scrollWidth,e.clientWidth,r.height]
    })""")


def cell(page, n):
    return center(page.evaluate("i=>layoutTest.measure('.position')[i]",n))


def test_screen(page,session,w,h):
    size=f'{w}x{h}'
    page.set_viewport_size(dict(width=w,height=h))
    load(page)
    initial=remember(page,SHOP)
    controls(page)
    tap(page,'tool:rebuild')
    controls(page)
    stable(page,initial,'rebuild mode')
    assert page.locator('.position').count()==25
    a,b=cell(page,5),cell(page,1)
    if w>=1000:
        page.mouse.move(*a)
        page.mouse.down()
        page.mouse.move(*b,steps=6)
        page.mouse.up()
    else:
        drag(session,a,b)
    stable(page,initial,'drag loaded shelf')
    assert page.locator('.preview.valid').count()==1
    assert page.locator('.position.target').get_attribute('data-action')=='position:1'
    assert not button(page,'confirmPlace').is_disabled()
    assert state(page)['fixtures'][4]['cell']==5
    controls(page)
    shot(page,'preview-'+size)
    tap(page,'position:3')
    assert button(page,'confirmPlace').is_disabled() and 'Пересечение' in page.locator('.placement-status').inner_text()
    tap(page,'position:1')
    tap(page,'confirmPlace')
    s=state(page)
    assert s['fixtures'][4]=={**LEGACY['fixtures'][4],'cell':1}
    assert s['dirt']==LEGACY['dirt'] and s['cash']==LEGACY['cash']
    assert page.locator('.covered').count()==1 and not page.locator('.debris').is_visible()
    stable(page,initial,'placement')
    tap(page,'position:1')
    assert not page.locator('.display-page').count()
    tap(page,'cancelPlace')
    # A two-pointer gesture must not move any furniture.
    p,q=cell(page,1),cell(page,3)
    for move,pts in [('touchStart',[p,q]),('touchMove',[[p[0]-29,p[1]],[q[0]+28,q[1]+4]]),('touchEnd',[])]:
        session.send('Input.dispatchTouchEvent',dict(type=move,touchPoints=[
            dict(x=x,y=y,id=k+1) for k,(x,y) in enumerate(pts)]))
    assert not page.locator('.preview').count()
    assert button(page,'zoom:0').inner_text()!='100%'
    tap(page,'pan')
    rect=page.locator('.viewport').bounding_box()
    x,y=center(list(rect.values()))
    drag(session,[x+28,y+20],[x-36,y-50])
    assert not page.locator('.preview').count() and state(page)==s
    tap(page,'zoom:0')
    tap(page,'pan')
    page.evaluate("document.querySelector('.viewport').scrollTop=1e5")
    tap(page,'position:18')
    assert not page.locator('.preview').count()
    tap(page,'position:1')
    assert not page.locator('.checkout-scene').count()
    assert button(page,'removeFixture').is_visible()
    tap(page,'position:22')
    assert button(page,'confirmPlace').is_disabled() and 'вход' in page.locator('.placement-status').inner_text()
    tap(page,'position:18')
    tap(page,'confirmPlace')
    assert state(page)['fixtures'][4]['cell']==18
    tap(page,'position:21')
    controls(page)
    tap(page,'turn')
    assert button(page,'confirmPlace').is_disabled() and 'границ' in page.locator('.placement-status').inner_text()
    tap(page,'position:15')
    assert page.locator('.preview.sideways.valid').count()==1
    tap(page,'confirmPlace')
    assert state(page)['fixtures'][5]=={**LEGACY['fixtures'][5],'cell':15,'turn':90}
    tap(page,'endRebuild')
    controls(page)
    assert not page.locator('.position').count()
    page.evaluate('layoutTest.validate();layoutTest.checkWidth()')
    print('PASS placement, stable geometry, purchase state, camera, register and rotation',size,flush=True)


def interrupted_drag(page,session):
    page.set_viewport_size(dict(width=320,height=480))
    old={**LEGACY,'settings':{**LEGACY['settings'],'scale':1.3}}
    page.evaluate("s=>localStorage.setItem('raptor.gandm.save',JSON.stringify(s))",old)
    page.reload()
    tap(page,'go:shop')
    controls(page)
    tap(page,'tool:rebuild')
    tap(page,'position:5')
    a,b,c=cell(page,5),cell(page,1),cell(page,4)
    def touch(kind,points):
        session.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=[
            dict(x=x,y=y,id=k+1) for k,(x,y) in enumerate(points)]))
    touch('touchStart',[a])
    touch('touchMove',[b])
    page.locator('[data-action="position:1"].target').wait_for()
    touch('touchStart',[b,c])
    touch('touchMove',[(b[0]+22,b[1]),(c[0]-22,c[1])])
    touch('touchEnd',[])
    assert page.locator('.position.target').get_attribute('data-action')=='position:5'
    controls(page)
    # Both storage locations have just seven free spaces. Nothing may move.
    page.evaluate("""() => {
        const s=layoutTest.state()
        layoutTest.put(s,'bag','apple',s.day,77,0)
        layoutTest.put(s,'store','radish',s.day,65,123)
        layoutTest.validate()
    }""")
    snapshot=page.evaluate('layoutTest.state()')
    tap(page,'removeFixture')
    for to in ['bag','store']:
        assert button(page,'dismantle:17:'+to).is_disabled()
    assert 'не хватает 1' in page.locator('dialog').inner_text()
    assert page.locator('dialog').evaluate('e=>e.scrollWidth<=e.clientWidth')
    tap(page,'back')
    page.keyboard.press('Escape')
    assert not page.locator('.preview').count()
    page.keyboard.press('Escape')
    assert not page.locator('.position').count()
    assert page.evaluate('layoutTest.state()')==snapshot
    print('PASS 130% UI, interrupted drag, storage limits and keyboard cancellation')


def exchange(page,session):
    page.set_viewport_size(dict(width=360,height=800))
    load(page)
    tap(page,'tool:rebuild')
    tap(page,'position:5')
    tap(page,'removeFixture')
    assert 'занято мест 8' in page.locator('dialog').inner_text()
    tap(page,'dismantle:17:store')
    assert state(page)['fixtures'][4]['cell'] is None
    tap(page,'tool:shelf')
    assert page.locator('dialog .fixture-group').count()==2
    page.locator('dialog').evaluate('e=>Promise.all(e.getAnimations().map(a=>a.finished))')
    shot(page,'fixture-list')
    tap(page,'place:17')
    assert button(page,'confirmPlace').is_disabled()
    tap(page,'position:1')
    tap(page,'confirmPlace')
    assert state(page)['cash']==LEGACY['cash']
    tap(page,'endRebuild')
    tap(page,'go:truck')
    tap(page,'category:trade')
    tap(page,'cart:large_bin:1')
    tap(page,'review')
    page.locator('[data-action^="payCart:"]').tap()
    assert state(page)['gear']['large_bin']==0
    tap(page,'end')
    tap(page,'next')
    tap(page,'go:shop')
    tap(page,'tool:shelf')
    f=next(f for f in state(page)['fixtures'] if f['type']=='large_bin')
    tap(page,'place:'+str(f['id']))
    tap(page,'position:10')
    tap(page,'confirmPlace')
    tap(page,'endRebuild')
    # Add fruit from two different harvests to the bag for the fill test.
    page.evaluate("""() => {
        const s=layoutTest.state()
        layoutTest.put(s,'bag','apple',s.day,30,0)
        layoutTest.put(s,'bag','apple',s.day-1,18,1800)
        layoutTest.validate()
    }""")
    tap(page,'fixture:'+str(f['id']))
    shot(page,'empty')
    tap(page,'load:apple')
    assert page.locator('.woven .fruit-pile .pixel').count()==1
    tap(page,'fill')
    tap(page,'load:apple')
    assert page.locator('.woven .fruit-pile .pixel').count()==18
    assert page.locator('.woven .qty').inner_text()=='48/48'
    assert page.locator('.woven .tag').is_visible()
    shot(page,'full')
    tap(page,'leaveFixture')
    shot(page,'floor')
    page.reload()
    tap(page,'go:shop')
    tap(page,'tool:rebuild')
    drag(session,cell(page,11),cell(page,12))
    assert page.locator('.position.target').get_attribute('data-action')=='position:11'
    tap(page,'turn')
    tap(page,'position:10')
    tap(page,'confirmPlace')
    tap(page,'endRebuild')
    shot(page,'turned')
    assert '48/48' in page.locator('.bin-count').inner_text()
    tap(page,'tool:rebuild')
    tap(page,'position:10')
    tap(page,'removeFixture')
    tap(page,'dismantle:'+str(f['id'])+':bag')
    page.evaluate('layoutTest.validate()')
    print('PASS removal, list, reinstall, delivery, basket capacity, price tag, rotation, unload')


def exercise(browser,url):
    context=browser.new_context(has_touch=True,is_mobile=True)
    page=context.new_page()
    session=context.new_cdp_session(page)
    page.set_default_timeout(5000)
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('requestfailed',lambda r: errors.append(r.url))
    script=(ROOT/'ui/app.js').read_text()+'\n'+(ROOT/'tests/fixtures/layout.js').read_text()
    page.route(url+'ui/app.js',lambda r:r.fulfill(body=script,content_type='text/javascript'))
    page.goto(url)
    try:
        for w,h in SIZES:
            test_screen(page,session,w,h)
        interrupted_drag(page,session)
        exchange(page,session)
        assert not errors,errors
    except Exception:
        shot(page,'store-failure')
        print(errors, page.locator('#alerts').inner_text())
        raise
    finally:
        context.close()


if __name__=='__main__':
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            chromium=pw.chromium.launch(executable_path=shutil.which('chromium'))
            exercise(chromium, f'http://127.0.0.1:{server.server_port}/')
            chromium.close()
    finally:
        server.shutdown()
