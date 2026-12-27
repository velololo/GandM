"""Touch checks for the wall, paper orders, equipment and multi-house controls."""
import json
import shutil
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, SIZES, shot
from store_browser import state, tap, button

SETUP = """async()=>{
 const {Game,createGame}=await import('./systems/engine.js');
 const {put,giveSupply}=await import('./systems/inventory.js');
 const {toolPaths}=await import('./data/balance.js');
 const g=new Game(createGame(251));
 Object.assign(g.state,{cash:180000,turnover:40000});
 g.state.settings.volume=0;
 while(g.state.day<17)g.dispatch('nextDay');
 for(const id of ['ranch','potato','orchard','factory','packer'])g.dispatch('upgrade',{id});
 const house=g.state.factory.machines[0].id;
 g.dispatch('installMachine',{id:house,plot:0});
 for(const [plot,type] of ['coop','coop','barn','barn'].entries()){
   g.dispatch('upgrade',{id:type});
   g.dispatch('build',{house:type,plot});
 }
 for(const item of ['hen','cow','goat','grain','hay'])g.dispatch('order',{item,quantity:1});
 for(const tier of [0,1]){
   for(const path of Object.values(toolPaths))g.dispatch('order',{item:path[tier],quantity:1});
   g.dispatch('nextDay');
 }
 g.dispatch('farm',{index:0,tool:'hoe'});
 g.dispatch('farm',{index:0,tool:'seeds',seed:'carrot'});
 const s=g.state;
 giveSupply(s,'sack',4,4);
 put(s,'bag','potato',s.day,20,900);
 for(let i=0;i<4;i++){
   g.dispatch('startJob',{house,slot:0,recipe:'pack',format:'potato-pack-5',confirm:true,
     inputs:[{from:'bag',id:g.state.bag[0].id,quantity:5}]});
   g.dispatch('collectJob',{id:g.state.factory.batches[0].id,to:'store'});
 }
 const order=g.state.contracts.find(o=>o.day===s.day);
 order.lines=[{product:'potato-pack-5',quantity:4,minLife:2,reference:560,payment:430},
   {product:'carrot',quantity:6,minLife:2,reference:144,payment:110}];
 put(g.state,'bag','carrot',s.day,6,400);
 localStorage['raptor.gandm.save']=JSON.stringify(g.state);
 return order.id;
}"""


def exercise(browser, url):
    ctx = browser.new_context(has_touch=True, is_mobile=True, viewport=dict(width=390, height=844))
    p = ctx.new_page()
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.set_default_timeout(4500)
    p.goto(url)
    order = str(p.evaluate(SETUP))
    p.reload()

    def press(name):
        tap(p, name)

    def hidden(*tools):
        for tool in tools:
            assert not p.locator('[data-action="tool:'+tool+'"]').count(), tool

    hidden('water')
    press('area:orchard')
    hidden('water')
    press('go:shop')
    hidden('hand', 'broom', 'mop')
    assert p.locator('.sweeper').is_visible()
    assert p.locator('.pack-stock').inner_text() == '6/36'
    press('bag')
    assert not p.locator('.contract-link').count()
    press('back')
    for w,h in SIZES:
        p.set_viewport_size(dict(width=w, height=h))
        p.wait_for_timeout(120)
        assert p.evaluate("""()=>['.compact-pack','.order-board'].every(sel=>{
          const el=document.querySelector(sel),r=el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)) &&
            el.scrollWidth<=el.clientWidth+1 && r.height>=40;
        })"""), (w,h)
        assert p.locator('.till').bounding_box()['y'] >= p.locator('.board').bounding_box()['y'] + p.locator('.board').bounding_box()['height']-1
        if h>=700:
            till=p.locator('.till img').bounding_box()
            assert till['y']+till['height']<=p.locator('.dock').bounding_box()['y']+1
        if w==390 and h==844:
            shot(p,'wall')
        press('contracts')
        p.wait_for_timeout(210)
        if w==390 and h==844:
            shot(p,'notices')
        assert p.evaluate("""()=> {
          const notes=[...document.querySelectorAll('.contract-link')];
          return notes.length>=2 && (innerWidth>440 ||
            getComputedStyle(document.querySelector('.notices')).gridTemplateColumns.split(' ').length===2)
            && document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+1
            && notes.every(el=>el.clientWidth>=134 && el.scrollWidth<=el.clientWidth+1 &&
              el.querySelector('.requested .pixel').getBoundingClientRect().width>=40 &&
              parseFloat(getComputedStyle(el).fontSize)>=13);
        }"""), (w,h)
        press('back')
    p.set_viewport_size(dict(width=390,height=844))
    press('contracts')
    press('contract:'+order)
    assert '4 уп. × 5 шт. = 20 шт.' in p.locator('dialog').inner_text()
    press('accept:'+order)
    press('prepare:'+order)
    assert button(p,'ship:'+order).is_enabled()
    shot(p,'prepared')
    press('ship:'+order)
    press('confirmShip:'+order)
    assert p.locator('.stamp.completed').count()==1
    press('back')
    p.locator('.till').tap()
    assert p.locator('.checkout-scene').is_visible()
    press('go:garden')
    press('area:ranch')
    press('yard:0')
    hidden('clean', 'drink', 'ration', 'sweep', 'rake', 'fork')
    press('houseSettings')
    assert 'не хватает' in p.locator('dialog').inner_text()
    press('toggleFeed')
    press('back')
    assert button(p,'tool:ration').is_visible()
    press('tool:inspect')
    p.locator('.animal').first.tap()
    p.locator('[data-action^="relocate:"]').tap()
    press('zoom:1')
    press('leaveHouse')
    press('yard:1')
    assert button(p,'zoom:0').inner_text()=='100%'
    press('leaveHouse')
    press('yard:0')
    assert button(p,'zoom:0').inner_text()=='120%'
    press('leaveHouse')
    press('yard:1')
    hidden('ration')
    assert p.locator('.animal').count()==1
    press('houseSettings')
    press('upgradeHouse')
    assert p.locator('.stall').count()==8
    press('end')
    press('next')
    assert state(p)['beds'][0]['growth']==1
    p.reload()
    press('area:ranch')
    press('yard:1')
    assert state(p)['ranch']['animals'][0]['lots'][0]['quantity']==2
    press('go:truck')
    press('category:farm')
    for name in ['room','widen']:
        press('buy:up-'+name)
        press('cart:up-'+name+':1')
        press('back')
    press('review')
    p.locator('[data-action^="payCart:"]').tap()
    press('go:shop')
    assert state(p)['columns']==6
    press('zoom:1')
    p.locator('.viewport').evaluate('el=>el.scrollTo(0,0)')
    press('contracts')
    press('back')
    legacy = json.loads((ROOT/'tests/fixtures/v7-shift.json').read_text())
    p.evaluate("s=>localStorage.setItem('raptor.gandm.save',JSON.stringify(s))",legacy)
    p.reload()
    press('go:register')
    assert p.locator('.scan-count').inner_text() == '1/3 шт.'
    for _ in range(2):
        p.locator('.conveyor .item').first.tap()
    p.locator('.terminal').tap()
    current=state(p)
    assert current['version']==15 and current['cash']==legacy['cash']+24
    assert current['stats']['served']==legacy['stats']['served']+1
    assert current['contracts']==legacy['contracts']
    p.reload()
    assert state(p)['cash']==current['cash']
    assert not errors,errors
    print('PASS 10 viewports, bag, wall, two-column orders, packages, shipping, external till, automation, relocation, cameras, expansion, v7 card payment')
    ctx.close()


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            exercise(browser,f'http://127.0.0.1:{server.server_port}/')
            browser.close()
        server.shutdown()
