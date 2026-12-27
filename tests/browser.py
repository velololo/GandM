"""End-to-end tests, run with Python Playwright and a local Chromium installation."""
import base64
import json
import os
import shutil
import threading
from functools import partial
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright


class LocalFiles(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def exercise(browser, url, touch, screenshots):
    ctx = browser.new_context(viewport={"width":390, "height":844} if touch else {"width":1366,"height":768},
                              has_touch=touch, is_mobile=touch)
    page = ctx.new_page()
    page.set_default_timeout(6000)
    seed = 3 if touch else 8
    page.add_init_script(f"Math.random=()=>{seed}/4294967296")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: errors.append(r.url) if not r.url.startswith(url) else None)
    page.goto(url)
    cdp = ctx.new_cdp_session(page)

    def state():
        return page.evaluate("JSON.parse(localStorage['raptor.gandm.save'])")

    def loc(name):
        return page.locator(f'[data-action="{name}"]:visible').last

    def tap(name):
        if touch:
            loc(name).tap()
        else:
            loc(name).click()

    def center(el):
        box=el.bounding_box()
        return [round(box["x"]+box["width"]/2),round(box["y"]+box["height"]/2)]

    def drag(points):
        if touch:
            for i,(x,y) in enumerate(points):
                cdp.send('Input.dispatchTouchEvent', {"type":"touchMove" if i else "touchStart",
                         "touchPoints":[{"x":x,"y":y,"id":1}]})
            cdp.send('Input.dispatchTouchEvent', {"type":"touchEnd","touchPoints":[]})
        else:
            page.mouse.move(*points[0])
            page.mouse.down()
            for xy in points[1:]:
                page.mouse.move(*xy, steps=1)
            page.mouse.up()
        page.wait_for_timeout(450)

    def shot(name):
        if screenshots:
            page.screenshot(path=str(Path(screenshots)/f"{name}-{int(touch)}.png"))
    def load(saved):
        page.evaluate("d=>localStorage.setItem('raptor.gandm.save',JSON.stringify(d))", saved)
        page.reload()
        page.wait_for_selector(".bed")
        assert not page.locator("dialog[open]").count()

    def gesture(events):
        for index, pair in enumerate(events):
            cdp.send('Input.dispatchTouchEvent', {"type":'touchMove' if index else 'touchStart',
                     "touchPoints":[dict(x=x,y=y,id=k+1) for k,(x,y) in enumerate(pair)]})
        cdp.send('Input.dispatchTouchEvent', {"type":'touchEnd',"touchPoints":[]})
        page.wait_for_timeout(380)

    def geometry(name):
        failures=page.evaluate("""() => {
            const issues=[];
            for(const q of ['#screen','#game','#hud','.scene','.dock','.toolbar','nav','.page','.card',
                            '.display-page','.worktop','dialog[open]','.dialog-body','.stock-tray','.drawer']) {
                for(const el of document.querySelectorAll(q))
                    if(el.scrollWidth>el.clientWidth+1) issues.push([q,el.scrollWidth,el.clientWidth]);
            }
            const targets=document.querySelector('dialog[open]')?'dialog .control':'.dock button,nav button,.scene-hud button';
            for(const el of document.querySelectorAll(targets)) {
                const b=el.getBoundingClientRect();
                const target=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
                if(!el.contains(target)||b.left<0||b.right>innerWidth+1) issues.push(el.dataset.action);
            }
            const view=document.querySelector('.viewport');
            if(view && view.getBoundingClientRect().bottom>document.querySelector('.dock').getBoundingClientRect().top+1)
                issues.push("dock");
            return issues;
        }""")
        assert not failures,(name,page.viewport_size,failures)

    def menu(name):
        tap("menu")
        tap("go:"+name)

    try:
        page.wait_for_selector(".bed")
        assert page.locator(".bed").count()==6
        if touch:
            a,b=[center(loc("bed:"+str(i))) for i in [0,1]]
            gesture([[a,b],[[a[0]-40,a[1]+35],[b[0]+40,b[1]+35]]])
            assert not any(b['tilled'] for b in state()['beds'])
            assert page.locator('.viewport').evaluate('el=>el.scrollWidth>el.clientWidth')
            tap("zoom:0")
        def row():
            return [center(loc('bed:'+str(i))) for i in [0,2]]
        selected=[0,1,2]
        drag(row())
        assert [i for i,b in enumerate(state()['beds']) if b['tilled']]==selected
        tap('tool:seeds')
        tap('seed:radish')
        drag(row())
        tap('tool:water')
        drag(row())
        assert all(state()['beds'][i]['water']==1 for i in selected)
        tap('end')
        tap('next')
        shot("garden")
        drag(row())
        assert state()['bag'][0]['quantity']==18
        saved=state()
        page.reload()
        page.wait_for_selector(".bed")
        assert state()==saved
        lot=saved['bag'][0]['id']
        tap("bag")
        tap(f"move:bag:{lot}")
        page.locator("#to").select_option("store")
        page.locator("#quantity").fill("3")
        tap(f"send:bag:{lot}")
        assert state()['store'][0]['quantity']==3
        tap("go:shop")
        assert not page.locator('.position').count()
        tap("fixture:1")
        page.evaluate("window.cabinetArt = document.querySelector('.cabinet.large > img')")
        page.locator('#units').fill('4')
        drag([center(loc("load:radish")),center(loc('part:3'))])
        assert state()['fixtures'][0]['sections'][1]['lots'][0]['quantity']==4
        tap('fill')
        tap('part:2')
        tap('load:radish')
        tap('source:store')
        tap('part:4')
        tap('load:radish')
        assert [p['lots'][0]['quantity'] for p in state()['fixtures'][0]['sections']]==[8,4,3]
        tap('fill')
        page.locator('#units').fill('2')
        drag([center(loc("part:2")),center(loc('part:3'))])
        assert [p['lots'][0]['quantity'] for p in state()['fixtures'][0]['sections']]==[6,6,3]
        assert page.evaluate("window.cabinetArt === document.querySelector('.cabinet.large > img')")
        shot('shelf')
        tap('price:radish')
        tap('adjust:0')
        expected=page.locator('#predictions').inner_text()
        tap('adjust:1')
        assert expected!=page.locator('#predictions').inner_text()
        page.locator("#price").fill("10")
        tap("set:radish")
        assert all('10' in x for x in page.locator('.tag').all_inner_texts())
        tap('leaveFixture')
        tap('open')
        tap('pause')
        saved=state()
        page.wait_for_timeout(1150)
        assert saved==state() and saved['paused']
        tap('pause')
        page.evaluate("""() => {
            Object.defineProperty(document,'hidden',{value:true, configurable:true});
            document.dispatchEvent(new Event('visibilitychange'));
        }""")
        saved=state()
        page.wait_for_timeout(1200)
        assert saved==state() and page.locator('body.still').count()
        page.evaluate("delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_timeout(1150)
        assert state()['elapsed']>saved['elapsed']
        tap('close')
        tap('go:truck')
        tap('cart:radish:1')
        tap('cart:radish:1')
        tap('category:farm')
        tap('buy:up-bag')
        tap('cart:up-bag:1')
        tap('back')
        tap('review')
        page.locator('[data-action^="payCart:"]').click()
        assert state()['levels']['bag']==1 and state()['orders'][0]['quantity']==2
        tap('end')
        tap('next')
        assert state()['day']==3 and not state()['orders']
        menu('settings')
        with page.expect_download() as download:
            tap("export")
        saved=state()
        assert json.loads(download.value.path().read_text())==saved
        tap("reset")
        tap("reset:yes")
        assert state()["day"]==1
        menu('settings')
        page.locator('#import').set_input_files({"name":"game.json","mimeType":"application/json","buffer":json.dumps(saved).encode()})
        tap("import:yes")
        assert state()==saved
        menu('settings')
        page.locator('[data-option=theme]').select_option('dark')
        page.locator('[data-option=speed]').select_option('2')
        page.locator('[data-option=scale]').select_option('1.15')
        page.locator('[data-option=animations]').uncheck()
        pixel=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        page.locator('#background').set_input_files({"name":"pixel.png","mimeType":"image/png","buffer":pixel})
        page.locator('body[data-bg=custom]').wait_for()
        page.reload()
        page.wait_for_selector(".bed")
        assert state()['settings']==dict(theme="dark",speed=2,scale=1.15,animations=False,volume=0.35,background="custom")
        assert 'data:image/png' in page.locator('.world').evaluate('el=>getComputedStyle(el).backgroundImage')
        print('PASS crop to stock, purchase, visibility, import', touch, flush=True)

        old=json.loads((Path(__file__).parent/'fixtures'/'v2-queue.json').read_text())
        old['settings']['speed']=0.5
        load(old)
        assert state()['version']==15
        tap('go:register')
        shot('drawer')
        tap('return:8:0')
        drag([center(loc('note:8:5')),center(page.locator('#change-tray'))])
        assert state()['customers'][0]['change']==[5]
        tap('note:8:1')
        tap('pay:8')
        assert state()['cash']==old['cash']+24
        page.locator('.item').first.wait_for()
        page.evaluate("window.originalScanner = document.querySelector('#scanner')")
        shot('register')
        drag([center(page.locator('.item').first),center(page.locator('.packed'))])
        assert page.locator('.item').count()==1
        name=page.locator('.item').first.get_attribute('data-action')
        tap(name)
        assert page.evaluate("window.originalScanner === document.querySelector('#scanner')")
        tap('pay:10')
        assert state()['cash']==old['cash']+48
        assert state()['stats']['served']==2
        print('PASS cash and card, scanner', touch, flush=True)
        load(saved)
        tap('go:shop')
        tap('fixture:1')
        assert not page.locator('[data-action="place:1"]').count()
        tap('leaveFixture')
        tap('tool:rebuild')
        tap('position:6')
        assert page.locator('.position').count()==20
        tap('position:17')
        assert loc('confirmPlace').is_disabled()
        tap('position:8')
        tap('confirmPlace')
        assert state()['fixtures'][0]['cell']==8 and not page.locator('.preview').count()
        tap('endRebuild')
        assert not page.locator('.position').count()
        for scale in [1,1.4]:
            dirt=json.loads(json.dumps(saved))
            dirt['sequence']+=1
            dirt['dirt']=[dict(id=dirt['sequence'],type='dust',x=2.5,y=2.5,parts=[1]*7)]
            load(dirt)
            tap('go:shop')
            tap('tool:broom')
            if scale>1:
                tap('zoom:1')
                tap('zoom:1')
            b=page.locator('.board').bounding_box()
            x,y=b['x']+b['width']/2,b['y']+b['height']*2.5/4
            r=b['width']*.14
            drag([[x-r,y],[x+r,y],[x-r,y]])
            assert not state()['dirt'],(scale,state()['dirt'])
        dirt['dirt'][0].update(type='trash',parts=[1])
        load(dirt)
        tap('go:shop')
        tap('tool:hand')
        drag([center(page.locator('.trash span')),center(loc('tool:hand'))])
        assert not state()['dirt']
        print('PASS placement, trash, cleaning at 100%, 140%', touch, flush=True)

        if touch:
            expanded=json.loads(json.dumps(saved))
            expanded['levels']['beds']=4
            expanded['beds']+=12*[expanded['beds'][1]]
            load(expanded)
            tap('pan')
            view=page.locator('.viewport')
            for _ in range(5):
                drag([[180,590],[180,180]])
            assert view.evaluate('v=>v.scrollHeight-v.clientHeight-v.scrollTop<3')
            tap('tool:hoe')
            tap('bed:17')
            assert state()['beds'][-1]['tilled']
            print('PASS expanded garden and pan',flush=True)
        load(saved)
        sizes=[(320,700),(360,800),(390,844),(412,915),(360,530),(800,360),(844,390),(915,412)] if touch else [(1366,768),(1024,680)]
        for w,h in sizes:
            page.set_viewport_size(dict(width=w,height=h))
            page.wait_for_timeout(380)
            tap('go:garden')
            geometry('garden')
            if w<=h and h>=700:
                assert page.locator('.bed').evaluate_all("""beds=>beds.every(el=>{
                    const b=el.getBoundingClientRect();
                    return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
                })""")
            if touch:
                tap('fold')
                assert not page.locator('#hud .shift').is_visible()
                tap('fold')
            tap('go:shop')
            geometry('shop')
            tap('fixture:1')
            geometry('fixture')
            for name in ['crate','register','truck']:
                tap('go:'+name)
                geometry(name)
            tap('category:trade')
            geometry('trade')
            for name in ['stats','settings']:
                menu(name)
                geometry(name)
            print('PASS layout',w,h,flush=True)
        if touch:
            load(old)
            tap('go:register')
            for w,h in [(800,360),(360,530),(360,800)]:
                page.set_viewport_size(dict(width=w,height=h))
                page.wait_for_timeout(200)
                geometry('cash')
                shot('cash-'+str(w)+'-'+str(h))
            saved['settings']['scale']=1.3
            saved['cash']=135600
            load(saved)
            for name in ['garden','shop','crate','truck']:
                tap('go:'+name)
                geometry('scale '+name)
            menu('stats')
            geometry('scale stats')
            tap('go:shop')
            tap('fixture:1')
            geometry('scale stock')
            tap('price:radish')
            page.wait_for_timeout(250)
            geometry('scale price')
            print('PASS cash drawer landscape and 130% UI',flush=True)
        assert not errors, errors
    except Exception:
        shot("failure")
        print(page.locator("body").inner_text()[:750], errors)
        raise
    finally:
        ctx.close()


def embedded(browser, url):
    page=browser.new_page(viewport={"width":390,"height":540})
    page.set_default_timeout(6000)
    page.route(url+"host", lambda route: route.fulfill(content_type="text/html", body="""
        <style>body{background:black}button{color:purple}</style>
        <div id="extensionsMenu"></div><div id="extensions_settings"></div>
        <script type="module" src="index.js"></script>"""))
    page.goto(url+"host")
    page.locator('#gandm-menu').click()
    frame=page.frame_locator("iframe")
    frame.locator(".bed").first.click()
    frame.locator("[data-action='open']").click()
    frame.locator("[data-action='open:force']").click()
    frame.locator("[data-action='exit']").click()
    page.wait_for_selector("iframe",state="detached")
    elapsed=page.evaluate("JSON.parse(localStorage['raptor.gandm.save']).elapsed")
    page.wait_for_timeout(1300)
    page.locator('#gandm-settings').click()

    frame.locator(".tilled").wait_for()
    saved=page.evaluate("JSON.parse(localStorage['raptor.gandm.save'])")
    assert saved["beds"][0]["tilled"] and saved["elapsed"]==elapsed
    assert page.evaluate("getComputedStyle(document.body).backgroundColor")=="rgb(0, 0, 0)"
    page.close()
    print("PASS extension host fixture, close and reopen")


if __name__=="__main__":
    root=Path(__file__).resolve().parents[1]
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(LocalFiles,directory=str(root)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            chromium=pw.chromium.launch(executable_path=shutil.which("chromium"))
            address=f"http://127.0.0.1:{server.server_port}/"
            for mobile in [True,False]:
                exercise(chromium,address,mobile,os.getenv("SCREENSHOTS"))
            embedded(chromium,address)
            chromium.close()
    finally:
        server.shutdown()
