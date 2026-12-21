"""Playwright regression tests for orchard controls, SVG rendering and persistence."""
import shutil
import threading
from functools import partial
from http.server import ThreadingHTTPServer

from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, SIZES, shot, center, remember, stable, stroke

FIELD = '#screen,.viewport,.world,.board,.site'
CAMERA = """() => {
    const v=document.querySelector('.viewport');
    return [v.scrollLeft,v.scrollTop,document.querySelector('[data-action="zoom:0"]').textContent];
}"""


def press(page, name):
    page.locator(f'[data-action="{name}"]:visible').last.tap()


def purchase(page):
    press(page, 'review')
    page.locator('[data-action^="payCart:"]').tap()


def next_day(page):
    press(page, 'end')
    press(page, 'next')
    page.evaluate('layoutTest.validate()')


def cycle(page, session):
    page.evaluate('layoutTest.orchard()')
    press(page, 'area:orchard')
    assert page.locator('dialog').is_visible()
    press(page, 'cart:up-orchard:1')
    press(page, 'back')
    purchase(page)
    press(page, 'category:seed')
    press(page, 'category:sapling')
    for _ in range(3):
        press(page, 'cart:sapling-apple:1')
    press(page, 'category:feed')
    press(page, 'cart:fertilizer:1')
    purchase(page)
    assert page.evaluate('layoutTest.state().orders.length') == 2
    press(page, 'go:garden')
    press(page, 'area:orchard')
    assert page.locator('.site').count() == 4
    next_day(page)
    before = remember(page, FIELD)
    start, end = [center(r) for r in page.evaluate("layoutTest.measure('.site')")[::2]]
    stroke(page, session, start, end)
    assert page.locator('.site.pit').count() == 3
    press(page, 'tool:saplings')
    press(page, 'sapling:apple')
    stroke(page, session, start, end)
    assert page.locator('.site.young').count() == 3
    press(page, 'tool:feed')
    page.touchscreen.tap(*start)
    stable(page, before, 'planting')
    assert page.evaluate('layoutTest.state().orchard[0].fed')
    for phase in ['growing','adult','bloom','forming','ripe']:
        before = remember(page, FIELD)
        press(page, 'tool:water')
        stroke(page, session, start, end)
        assert page.locator('.site.watered').count() == 3
        stable(page, before, 'orchard watering')
        next_day(page)
        assert page.locator('.site.'+phase).count() == 3
        shot(page, 'cycle-'+phase)
    # Resume in the normal app with a real schema-4 save. No test-only state after reload.
    page.evaluate("localStorage.setItem('raptor.gandm.save',JSON.stringify(layoutTest.state()))")
    page.reload()
    press(page, 'area:orchard')
    assert page.locator('.site.ripe').count() == 3
    press(page, 'tool:basket')
    stroke(page, session, start, end)
    assert page.evaluate('layoutTest.state().bag[0].quantity') == 28
    assert page.locator('.site.bloom').count() == 3
    for _ in range(2):
        press(page,'tool:water')
        stroke(page, session, start, end)
        next_day(page)
    press(page, 'tool:basket')
    page.touchscreen.tap(*start)
    assert page.evaluate('layoutTest.state().bag[1].quantity') == 8
    page.touchscreen.tap(*end)
    assert page.locator('.site.ripe').count() == 2
    assert 'рюкзак' in page.locator('#notice').inner_text()
    press(page, 'tool:uproot')
    page.touchscreen.tap(*end)
    press(page, 'back')
    assert page.locator('.site.ripe').count() == 2
    page.touchscreen.tap(*end)
    press(page, 'uproot:2')
    assert page.locator('.site.empty').count() == 2
    press(page, 'go:shop')
    press(page, 'fixture:1')
    press(page, 'load:apple')
    assert page.locator('.slot .fruit-pile .pixel').count() > 0
    press(page, 'price:apple')
    page.locator('#price').fill('24')
    press(page, 'set:apple')
    assert page.evaluate("JSON.parse(localStorage['raptor.gandm.save']).prices.apple") == 24
    page.evaluate("layoutTest.validate()")
    print('PASS cart, delivery, planting, watering, compost, harvest, reload, repeat, capacity, removal and pricing')


def landscapes(page, session, size):
    page.evaluate('layoutTest.orchard(true)')
    press(page, 'zoom:1')
    garden = page.evaluate(CAMERA)
    press(page, 'area:orchard')
    assert page.evaluate(CAMERA) == [0, 0, '100%']
    page.wait_for_function("""() => [...document.querySelectorAll('.site.ripe .tree-layer:last-of-type')]
        .every(e=>e.getBBox().width>100 && e.getBBox().height>90)""")
    page.evaluate('layoutTest.checkWidth()')
    rects = page.evaluate("layoutTest.measure('.site')")
    assert len(rects) == 26 and sum(r[1]==rects[0][1] for r in rects) == 3
    assert page.evaluate("""() => [...document.querySelectorAll('.territory,.view-controls button,.dock button,nav button')].every(e=>{
        const r=e.getBoundingClientRect();
        return r.x>=0 && r.right<=innerWidth+.01 && e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    })""")
    shot(page,'orchard-'+size)
    press(page, 'tool:basket')
    a, b = center(rects[0]), center(rects[1])
    for name, pair in [('touchStart',[a,b]),('touchMove',[[a[0]-24,a[1]+15],[b[0]+34,b[1]+10]]),('touchEnd',[])]:
        session.send('Input.dispatchTouchEvent', dict(type=name,touchPoints=[
            dict(x=x,y=y,id=k+1) for k,(x,y) in enumerate(pair)]))
    assert page.evaluate('layoutTest.state().bag.length') == 0
    assert page.evaluate(CAMERA)[2] != '100%'
    press(page, 'pan')
    field = page.locator('.viewport').bounding_box()
    x, y = center(list(field.values()))
    stroke(page, session, [x, y+28], [x-25, y-60])
    orchard = page.evaluate(CAMERA)
    assert orchard[1] > 0, orchard
    press(page, 'area:garden')
    assert page.evaluate(CAMERA) == garden
    press(page, 'area:orchard')
    assert page.evaluate(CAMERA) == orchard
    assert page.locator('.pan').get_attribute('aria-pressed') == 'true'
    press(page, 'zoom:0')
    page.evaluate("document.querySelector('.viewport').scrollTop=99999")
    press(page, 'tool:dig')
    press(page, 'site:25')
    assert page.locator('.site.pit').count() == 2
    page.evaluate('layoutTest.validate()')
    print('PASS three columns, pinch, pan, independent cameras, 26 sites',size,flush=True)


def mouse_harvest(page):
    page.evaluate('layoutTest.orchard(true)')
    page.locator('[data-action="area:orchard"]').click()
    page.locator('[data-action="tool:basket"]').click()
    sites = page.evaluate("layoutTest.measure('.site')")
    page.mouse.move(*center(sites[0]))
    page.mouse.down()
    page.mouse.move(*center(sites[2]))
    page.mouse.up()
    assert page.evaluate('layoutTest.state().bag.map(l=>[l.product,l.quantity])') == [
        ['apple',8],['pear',10],['plum',12]]
    assert page.evaluate('layoutTest.state().orchard.slice(0,4).map(p=>p.cycles)') == [1,1,1,0]
    page.evaluate('layoutTest.validate()')
    print('PASS mouse stroke across three species')


def exercise(browser, url):
    ctx = browser.new_context(viewport=dict(width=360,height=800),has_touch=True,is_mobile=True)
    page = ctx.new_page()
    page.set_default_timeout(5500)
    session = ctx.new_cdp_session(page)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('requestfailed', lambda r: errors.append(r.url))
    module = (ROOT/'ui/app.js').read_text() + '\n' + (ROOT/'tests/fixtures/layout.js').read_text()
    page.route(url+'ui/app.js',lambda r:r.fulfill(body=module,content_type='text/javascript'))
    page.goto(url)
    try:
        cycle(page,session)
        for w,h in SIZES:
            page.set_viewport_size(dict(width=w,height=h))
            landscapes(page,session,f'{w}x{h}')
        mouse_harvest(page)
        assert not errors, errors
    except Exception:
        shot(page,'orchard-failure')
        print(errors, page.locator('#alerts').inner_text())
        raise
    finally:
        ctx.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            chromium = pw.chromium.launch(executable_path=shutil.which('chromium'))
            exercise(chromium, f'http://127.0.0.1:{server.server_port}/')
            chromium.close()
    finally:
        server.shutdown()
