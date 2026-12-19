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
    page.set_default_timeout(5500)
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
                page.mouse.move(*xy, steps=6)
            page.mouse.up()
        page.wait_for_timeout(400)

    def shot(name):
        if screenshots:
            page.screenshot(path=str(Path(screenshots)/f"{name}-{int(touch)}.png"))

    try:
        page.wait_for_selector(".bed")
        assert page.locator(".bed").count()==6
        xy=[center(loc("bed:"+str(i))) for i in [0,1]]
        drag(xy)
        assert all(b["tilled"] for b in state()["beds"][:2])
        tap("tool:seeds")
        tap("seed:radish")
        drag(xy)
        tap("tool:water")
        drag(xy)
        assert all(b["crop"]=="radish" and b["water"] for b in state()["beds"][:2])
        tap("end")
        tap("next")
        assert state()["day"]==2
        shot("garden")
        drag(xy)
        saved=state()
        assert saved["bag"][0]["quantity"]==12
        page.reload()
        page.wait_for_selector(".bed")
        assert saved==state()
        lot=saved['bag'][0]['id']
        for target in ["store", "1"]:
            tap("bag")
            tap(f"move:bag:{lot}")
            page.locator("#to").select_option(target)
            if target=="store":
                page.locator("#quantity").fill("3")
            else:
                tap("all")
            tap(f"send:bag:{lot}")
        assert not state()["bag"] and state()["store"][0]["quantity"]==3
        assert state()["shelves"][0]["lots"][0]["quantity"]==9
        tap("go:shop")
        tap("cell:6")
        tap("price:radish")
        page.locator("#price").fill("10")
        tap("set:radish")
        tap("open")
        tap("pause")
        saved=state()
        page.wait_for_timeout(1100)
        assert saved==state() and saved["paused"]
        tap("pause")
        tap("go:garden")
        page.locator("nav .badge").wait_for(timeout=16000)
        tap("close")
        tap("go:register")
        customer=state()["customers"][0]
        assert len(customer["basket"])==3
        cid=customer["id"]
        shot("queue")
        drag([center(loc(f"scan:{cid}:0")),center(page.locator("#scanner"))])
        assert state()["customers"][0]["scanned"]==1
        page.reload()
        tap("go:register")
        for i in (1,2):
            tap(f"scan:{cid}:{i}")
        assert state()["cash"]==1200
        if touch:
            tap(f"note:{cid}:20")
        shot("till")
        tap(f"pay:{cid}")
        assert state()["cash"]==1230 and state()["stats"]["served"]==1
        tap("go:shop")
        tap("tool:mop")
        x,y=center(loc("cell:"+str(state()["dirt"][0]["cell"])))
        drag([[x+dx,y] for dx in [-18,0,18,0,-18,0,18]])
        assert not state()["dirt"]
        tap("go:truck")
        tap("buy:radish")
        page.locator("#quantity").fill("2")
        tap("order:radish")
        tap("go:upgrade")
        tap("upgrade:bag")
        tap("upgrade:bag:yes")
        assert state()["levels"]["bag"]==1 and state()["orders"][0]["quantity"]==2
        tap("end")
        tap("next")
        assert state()["day"]==3 and not state()["orders"]
        tap("go:settings")
        with page.expect_download() as download:
            tap("export")
        saved=state()
        assert json.loads(download.value.path().read_text())==saved
        tap("reset")
        tap("reset:yes")
        assert state()["day"]==1
        tap("go:settings")
        page.locator('#import').set_input_files({"name":"game.json","mimeType":"application/json","buffer":json.dumps(saved).encode()})
        tap("import:yes")
        assert state()==saved
        for screen in ['shop','crate','register','truck','upgrade','stats','settings','garden']:
            tap('go:'+screen)
            assert page.evaluate("['#screen','#hud'].every(s=>{let b=document.querySelector(s);return b.scrollWidth<=b.clientWidth+1})"),screen
        tap('zoom:1')
        assert page.locator('.viewport').evaluate('el=>el.scrollWidth>el.clientWidth')
        tap('zoom:0')
        tap('go:settings')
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
        assert 'data:image/png' in page.locator('.terrain').evaluate('el=>getComputedStyle(el).backgroundImage')
        assert not errors, errors
        print("PASS", "touch, cash" if touch else "mouse, card")
    except Exception:
        shot("failure")
        print(page.locator("body").inner_text()[:750], errors)
        raise
    finally:
        ctx.close()


def embedded(browser, url):
    page=browser.new_page(viewport={"width":1024,"height":768})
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
