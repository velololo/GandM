"""Exercise the unpacked web build in an iframe without a platform SDK."""
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
import shutil
import sys
import tempfile
import threading
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
from browser import LocalFiles

ROOT = Path(__file__).resolve().parents[1]


def exercise(browser, url):
    page = browser.new_page(viewport={'width': 360, 'height': 800})
    page.set_default_timeout(4000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.on('request', lambda r: errors.append(r.url) if not r.url.startswith(url) else None)
    page.goto(url)
    game = page.frame_locator('iframe')
    game.locator('.bed').first.wait_for()
    assert not game.locator('[data-action="exit"]').count()
    for event in ('contextmenu', 'dragstart'):
        assert game.locator('.bed').first.evaluate(
            '(el,t)=>!el.dispatchEvent(new Event(t,{bubbles:true,cancelable:true}))', event)
    page.frames[-1].evaluate('''()=>{
      const proto=OscillatorNode.prototype,disconnect=proto.disconnect;
      proto.disconnect=function(...args){
        window.toneStopped=true;
        return disconnect.apply(this,args);
      };
    }''')
    game.locator('.bed').first.click()
    assert page.frames[-1].evaluate('''()=>{
      window.dispatchEvent(new Event('blur'));
      return window.toneStopped;
    }''')
    page.evaluate("""()=>{
      const k='raptor.gandm.save',s=JSON.parse(localStorage[k]);
      s.cash=1421112;s.settings.scale=1.3;
      localStorage[k]=JSON.stringify(s);
    }""")
    page.reload()
    game.locator('.bed.tilled').first.wait_for()
    for width,height in [(320,568),(390,844),(740,360),(1024,768),(1366,768),(2560,1080)]:
        page.set_viewport_size(dict(width=width,height=height))
        page.wait_for_timeout(140)
        assert game.locator('#game').evaluate("""el=>{
          const doc=el.ownerDocument;
          const root=doc.documentElement;
          const hud=doc.querySelector('#hud');
          return root.scrollHeight<=root.clientHeight && root.scrollWidth<=root.clientWidth &&
            hud.scrollWidth<=hud.clientWidth+1 &&
            el.clientWidth<=2*el.clientHeight;
        }"""), (width,height)
    game.locator('[data-action="menu"]:visible').first.click()
    game.locator('[data-action="help"]').click()
    assert 'первой продажи' in game.locator('dialog').inner_text()
    assert not errors, errors
    page.close()


def run(archive):
    with tempfile.TemporaryDirectory() as folder, ZipFile(archive) as z:
        assert 'index.html' in z.namelist() and 'index.js' not in z.namelist()
        z.extractall(Path(folder)/'game')
        (Path(folder)/'index.html').write_text(
            '<style>body{margin:0}iframe{display:block;width:100%;height:100%;border:0}</style>'
            '<iframe src="game/"></iframe>')
        server=ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=folder))
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
                exercise(browser, f'http://127.0.0.1:{server.server_port}/')
                browser.close()
        finally:
            server.shutdown()
            server.server_close()
    print('PASS web ZIP, iframe, controls, persistence, resize and help')


if __name__ == '__main__':
    run(Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'dist'/'GandM-web.zip')
