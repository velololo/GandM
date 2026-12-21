"""Geometry regression suite. Run python -B tests/layout.py with Playwright and Chromium."""
import io
import os
import shutil
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from browser import LocalFiles

ROOT = Path(__file__).resolve().parents[1]
SIZES = [(320, 700), (360, 800), (390, 844), (412, 915),
         (320, 480), (360, 530), (390, 545), (412, 560),
         (800, 360), (1366, 768)]
COUNTER = '#screen,.checkout-scene,.worktop,.till-top,.monitor,.receipt,.terminal,.scanner-line,.conveyor,#scanner,.packed'
GARDEN = '#screen,.viewport,.world,.board,.bed'


def remember(page, selector):
    rects = page.evaluate('s=>layoutTest.remember(s)', selector)
    assert len(rects) >= len(selector.split(',')), selector
    return rects


def stable(page, initial, event):
    after = page.evaluate('() => {layoutTest.checkWidth(); return layoutTest.read()}')
    assert after == initial, (event, [(a, b) for a, b in zip(initial, after) if a != b])


def shot(page, name):
    if os.getenv('SCREENSHOTS'):
        page.screenshot(path=str(Path(os.getenv('SCREENSHOTS')) / (name+'.png')))


def tap(page, selector):
    page.locator(selector).first.tap()


def center(rect):
    x, y, w, h = rect
    return [round(x+w/2), round(y+h/2)]


def visible_units(page, pixels=False):
    """Distinguish a clickable empty item from a painted, unclipped sprite."""
    assert page.evaluate("""() => {
      const belt=document.querySelector('.conveyor').getBoundingClientRect();
      const items=[...document.querySelectorAll('.item')];
      const buyer=layoutTest.head();
      const next=buyer.basket[buyer.scanned];
      return items.length && Number(items[0].dataset.unit)===next.unit && items.every((el,i)=>{
        const r=el.querySelector('.pixel').getBoundingClientRect();
        return r.width>=28 && r.height>=28 && r.left>=belt.left && r.right<=belt.right &&
          r.top>=belt.top && r.bottom<=belt.bottom && (i || belt.right-r.right<30) &&
          el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      });
    }"""), 'Hidden, clipped, undersized, misplaced or covered item'
    if not pixels:
        return
    belt = page.locator('.conveyor')
    sprites = belt.locator('.item .pixel')
    positions = sprites.evaluate_all("""xs=>xs.map(e=>{
      const r=e.getBoundingClientRect(), b=e.closest('.conveyor').getBoundingClientRect();
      return [r.left-b.left,r.top-b.top,r.right-b.left,r.bottom-b.top].map(Math.round)
    })""")
    painted = Image.open(io.BytesIO(belt.screenshot())).convert('RGB')
    sprites.evaluate_all("xs=>xs.forEach(e=>e.style.visibility='hidden')")
    try:
        blank = Image.open(io.BytesIO(belt.screenshot())).convert('RGB')
    finally:
        sprites.evaluate_all("xs=>xs.forEach(e=>e.style.removeProperty('visibility'))")
    diff = ImageChops.difference(painted, blank).convert('L')
    for rect in positions:
        assert sum(diff.crop(rect).histogram()[26:]) > 75, ('No sprite pixels', rect)


def conveyor_regression(page, size):
    page.evaluate("layoutTest.till(3,true,['potato'])")
    initial = remember(page, COUNTER)
    table, belt, packed = page.evaluate("layoutTest.measure('.worktop,.conveyor,.packed')")
    scene = page.evaluate("layoutTest.measure('.checkout-scene')[0]")
    assert (table[0], table[2]) == (scene[0], scene[2])
    if page.viewport_size['width'] <= 412:
        assert table[0] == belt[0] == 0
        assert abs(table[2] - packed[0] - packed[2]) < .02
        assert table[2] == page.viewport_size['width']
    page.touchscreen.tap(center(belt)[0], round(belt[1]+3))
    page.wait_for_timeout(300)
    assert page.locator('.scan-count').inner_text() == '1/3 шт.'
    assert page.locator('.item .pixel').count() == 2 and page.locator('.parcel .pixel').count() == 1
    visible_units(page, True)
    stable(page, initial, 'potatoes at 1/3')
    shot(page, 'potatoes-'+size)
    page.evaluate("layoutTest.till(3,false,['apple','potato'])")
    visible_units(page, True)
    tap(page, '.item')
    assert page.locator('.parcel .pixel').first.evaluate("e=>getComputedStyle(e).backgroundImage.includes('fruit-apple')")
    visible_units(page)


def checkout(page, session, n, size):
    animated = n in (1, 30)
    page.evaluate('a=>layoutTest.till(...a)', [n, animated])
    initial = remember(page, COUNTER)
    table, monitor, receipt, terminal, belt, scanner, packed = page.evaluate(
        """() => ['.worktop','.monitor','.receipt','.terminal','.conveyor','#scanner','.packed']
            .map(q=>layoutTest.measure(q)[0])""")
    assert table[1] < initial[0][1]+30 and table[2] >= 290, table
    assert min(el[3] for el in [monitor, receipt, terminal]) >= 95
    assert belt[0] <= initial[0][0] and min(el[3] for el in [belt, scanner, packed]) >= 44
    assert page.locator('.scan-count').inner_text() == f'0/{n} шт.'
    assert 0 < page.locator('.item').count() <= min(n, 5)
    assert page.locator('.drawer').evaluate('el=>el.inert')
    assert page.locator('.drawer').evaluate("e=>parseFloat(getComputedStyle(e).transitionDuration)>0") == animated
    page.evaluate('layoutTest.notify(); layoutTest.notify()')
    assert page.locator('#notice .repeat').inner_text() == '×2'
    stable(page, initial, 'notification')
    if size == '360x800' and n == 1:
        page.locator('#notice:empty').wait_for(state='attached')
        stable(page, initial, 'notification expired')
    total = page.evaluate('layoutTest.head().tender-5')
    cash = page.evaluate('layoutTest.state().cash')
    visible_units(page, size=='360x800')
    # Press the bare belt above the sprites, then choose a unit out of order.
    nearest = page.evaluate('layoutTest.head().basket[0].unit')
    if n > 1:
        following = page.locator('.item').nth(1)
        second = following.get_attribute('data-unit')
        old_x = following.bounding_box()['x']
    page.touchscreen.tap(center(belt)[0], round(belt[1]+3))
    assert page.evaluate('layoutTest.head().scanned') == 1
    assert page.evaluate('layoutTest.head().basket[0].unit') == nearest
    stable(page, initial, 'first unit')
    if n > 1:
        if animated:
            page.wait_for_timeout(240)
        visible_units(page, size=='360x800')
        assert page.locator(f'.item[data-unit="{second}"]').bounding_box()['x'] > old_x
        other = page.locator('.item').nth(1)
        chosen = int(other.get_attribute('data-unit'))
        other.tap()
        assert page.evaluate('layoutTest.head().scanned') == 2
        assert page.evaluate('layoutTest.head().basket[1].unit') == chosen
        stable(page, initial, 'selected sprite')
        # Force layout after every individual action. The button also supports keyboard activation.
        page.evaluate("""([count, fixed])=>{
          for(let i=3;i<=count;i++) {
            document.querySelector('.belt-tap').click();
            const check=layoutTest.read();
            if(JSON.stringify(check)!==JSON.stringify(fixed)) {
              const changed=check.map((r,j)=>[fixed[j],r]).filter(([a,b])=>String(a)!==String(b));
              throw Error('Shift at item '+i+' '+JSON.stringify(changed));
            }
            if(layoutTest.head().scanned!==i) throw Error('Wrong count '+i);
            if(document.querySelectorAll('.item').length>Math.min(count-i,5)) throw Error('Belt overflow');
            if(document.querySelectorAll('.parcel').length>5) throw Error('Packing overflow');
          }
        }""", [n, initial])
    assert page.locator('.receipt .bill-lines .pair').count() == min(7, n)
    assert ''.join(page.locator('.receipt > .pair b').text_content().split()) == f'{total}₽'
    assert page.locator('.drawer.open').count() == 1
    if animated:
        page.wait_for_timeout(250)
    stable(page, initial, 'open drawer')
    if n == 30:
        shot(page, 'basket-'+size)
        assert '×' in page.locator('.bill-lines').inner_text()
        if size == '320x480':
            x, y = center(page.evaluate("layoutTest.measure('.compartment')[6]"))
            for dy in (0, 15, 33, 54, 72):
                session.send('Input.dispatchTouchEvent', dict(type='touchMove' if dy else 'touchStart',
                             touchPoints=[dict(x=x, y=y-dy, id=1)]))
            session.send('Input.dispatchTouchEvent', dict(type='touchEnd', touchPoints=[]))
            page.wait_for_function("document.querySelector('.drawer').scrollTop > 0")
            assert page.evaluate('layoutTest.head().change') == []
            stable(page, initial, 'drawer swipe')
        # Verify the hit target of each denomination after independent scrolling.
        assert page.evaluate("""() => [...document.querySelectorAll('.compartment,#change-tray,.change-line button')].every(el=>{
          el.scrollIntoView({block:'nearest'});
          const r=el.getBoundingClientRect();
          return r.width>=32 && r.height>=32 && el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        })"""), 'Unreachable drawer control'
    tap(page, '.compartment[data-value="5"]')
    assert page.evaluate('layoutTest.head().change') == [5]
    stable(page, initial, 'change')
    tap(page, '.change-line .primary')
    assert page.evaluate('layoutTest.state().cash') == cash+total
    assert page.locator('.drawer').evaluate('el=>el.inert')
    stable(page, initial, 'close drawer')
    page.evaluate('layoutTest.tick()')
    assert page.evaluate('layoutTest.head().method') == 'card'
    stable(page, initial, 'next buyer')
    tap(page, '.item')
    assert page.locator('.terminal').is_enabled()
    stable(page, initial, 'card ready')
    tap(page, '.terminal')
    page.evaluate('layoutTest.tick(20)')
    if animated:
        page.wait_for_timeout(250)
    assert page.evaluate('layoutTest.state().stats.served') == 2
    assert not page.evaluate('layoutTest.state().customers')
    stable(page, initial, 'empty queue')
    assert page.evaluate("""() => {
      const drawer=document.querySelector('.drawer');
      return drawer.getBoundingClientRect().bottom<=drawer.parentElement.getBoundingClientRect().top+12;
    }""")


def stroke(page, session, start, end):
    def send(kind, points):
        session.send('Input.dispatchTouchEvent', dict(type=kind, touchPoints=points))
    send('touchStart', [dict(x=start[0], y=start[1], id=1)])
    page.evaluate('layoutTest.notify()')
    send('touchMove', [dict(x=end[0], y=end[1], id=1)])
    send('touchEnd', [])


def garden(page, session, size):
    page.evaluate('layoutTest.garden(6)')
    small = page.evaluate("layoutTest.measure('.bed')")
    assert len(small) == 6
    art = page.evaluate("layoutTest.measure('.horizon,.surface i:first-child')")
    page.evaluate('layoutTest.garden(48)')
    beds = page.evaluate("layoutTest.measure('.bed')")
    assert len(beds) == 48
    assert sum(r[1] == beds[0][1] for r in beds) == 4
    for a, b in zip(small, beds):
        assert all(abs(v-w) <= .02 for v, w in zip(a, b)), (a, b)
    assert art == page.evaluate("layoutTest.measure('.horizon,.surface i:first-child')")
    assert all(r[3] >= 44 and abs(r[2]/r[3]-1610/977) < .002 for r in beds)
    before = remember(page, GARDEN)
    start, end = center(beds[0]), center(beds[3])
    for action in ('hoe', 'hoe', 'seed:radish', 'tool:water'):
        if action != 'hoe':
            page.evaluate('a=>layoutTest.action(a)', action)
        stroke(page, session, start, end)
        stable(page, before, action)
        assert page.locator('.bed.tilled').count() == 4
        assert 'уже подготовлена' not in page.locator('#notice').inner_text()
    assert page.locator('.bed.wet').count() == 4
    tap(page, '[data-action="tool:feed"]')
    page.touchscreen.tap(*start)
    assert page.locator('.bed.fed').count() == 1
    stable(page, before, 'feed')
    tap(page, '.pan')
    page.touchscreen.tap(*start)
    assert 'Редис' in page.locator('dialog').inner_text()
    page.evaluate("layoutTest.action('back')")
    stable(page, before, 'bed details')
    page.evaluate("layoutTest.action('tool:hoe')")
    shot(page, 'garden-'+size)
    # Pan the expanded world at 120% to its bottom right, then treat the last bed.
    tap(page, '[data-action="zoom:1"]')
    page.evaluate("""() => {
        const view=document.querySelector('.viewport');
        view.scrollTo(view.scrollWidth,view.scrollHeight);
    }""")
    camera = "(()=>{const v=document.querySelector('.viewport');return [v.scrollLeft,v.scrollTop]})()"
    scrolled = page.evaluate(camera)
    assert min(scrolled) > 0, scrolled
    before = remember(page, GARDEN)
    last = center(page.evaluate("layoutTest.measure('.bed').at(-1)"))
    page.touchscreen.tap(*last)
    assert page.locator('.bed.tilled').count() == 5
    page.evaluate("layoutTest.notify(); layoutTest.notify()")
    stable(page, before, 'last bed')
    assert page.evaluate(camera) == scrolled
    page.evaluate("layoutTest.action('go:shop')")
    assert page.evaluate(camera) == [0, 0]
    page.evaluate("layoutTest.action('go:garden')")
    assert page.evaluate(camera) == scrolled
    assert remember(page, GARDEN) == before
    for rows in [4, 8]:
        page.evaluate('rows=>layoutTest.shop(rows)', rows)
        current = page.evaluate("layoutTest.measure('.horizon,.surface i:first-child')")
        if rows == 4:
            shop = current
        else:
            assert current == shop
        rect = page.evaluate("layoutTest.measure('.cabinet.shelf')[0]")
        assert abs(rect[2]/rect[3] - 4/5) < .002, rect
    tap(page, '.furniture[data-action^="fixture:"]')
    rect = page.evaluate("layoutTest.measure('.cabinet.large')[0]")
    assert abs(rect[2]/rect[3] - 6/5) < .002, rect
    if size == '360x800':
        # The second notification must not dismiss or obscure a failed save.
        page.evaluate("layoutTest.garden(6)")
        before = remember(page, GARDEN)
        page.evaluate('layoutTest.saveError(); layoutTest.notify(); layoutTest.notify()')
        assert page.locator('#save-warning').is_visible()
        assert page.locator('#notice .repeat').inner_text() == '×2'
        stable(page, before, 'save warning')
        page.locator('#notice:empty').wait_for(state='attached')
        assert page.locator('#save-warning').is_visible()
        stable(page, before, 'notice expired')


def catalogue(page):
    page.evaluate("layoutTest.garden(6); layoutTest.action('go:truck')")
    tap(page, '[data-action="cart:radish:1"]')
    for index, key in enumerate(['feed', 'clean', 'storage', 'unlock']):
        page.locator('.groups button').nth(index).tap()
        tap(page, f'.subgroups [data-action="category:{key}"]')
        assert page.evaluate("layoutTest.state().cart.items") == {'radish': 1}
        assert page.locator('.subgroups button').count() == (3 if index == 0 else 2)
        groups = page.evaluate("layoutTest.measure('.groups button')")
        assert len(groups) == 4 and len({r[1] for r in groups}) == 1
        page.evaluate('layoutTest.checkWidth()')


def exercise(browser, url):
    ctx = browser.new_context(has_touch=True, is_mobile=True)
    page = ctx.new_page()
    page.set_default_timeout(5500)
    session = ctx.new_cdp_session(page)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    # Serve the fixture inside this page only. No test hooks ship in the app.
    module = (ROOT/'ui/app.js').read_text() + '\n' + (ROOT/'tests/fixtures/layout.js').read_text()
    page.route(url+'ui/app.js', lambda r: r.fulfill(body=module, content_type='text/javascript'))
    page.goto(url)
    page.evaluate('document.fonts.ready')
    try:
        for w, h in SIZES:
            size = f'{w}x{h}'
            print('Checking', size, flush=True)
            page.set_viewport_size(dict(width=w, height=h))
            page.evaluate("layoutTest.garden(6); layoutTest.action('go:register')")
            empty = page.evaluate('s=>layoutTest.measure(s)', COUNTER)
            assert page.locator('.amount').inner_text() == 'Нет очереди'
            conveyor_regression(page, size)
            for n in (1, 6, 12, 30):
                checkout(page, session, n, size)
                assert page.evaluate('s=>layoutTest.measure(s)', COUNTER) == empty
            print('PASS painted items, 1/3/6/12/30 cash and card', size, flush=True)
            garden(page, session, size)
            catalogue(page)
            print('PASS 6/48 beds, camera, groups', size, flush=True)
            assert not errors, errors
    except Exception:
        shot(page, 'geometry-failure')
        print(errors, page.locator('#alerts').inner_text(), flush=True)
        raise
    finally:
        ctx.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(LocalFiles, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            chromium = pw.chromium.launch(executable_path=shutil.which('chromium'))
            exercise(chromium, f'http://127.0.0.1:{server.server_port}/')
            chromium.close()
    finally:
        server.shutdown()
