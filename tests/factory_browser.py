"""Touch flows and pixel checks for the production yard. Optional SCREENSHOTS directory."""
import io
import shutil
import threading
from functools import partial
from http.server import ThreadingHTTPServer

from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, SIZES, shot
from store_browser import tap, state, button, drag

SEED = """async()=>{
 const {Game,createGame}=await import('./systems/engine.js');
 const {put,giveSupply}=await import('./systems/inventory.js');
 const g=new Game(createGame(900));
 const act=(id)=>g.dispatch('upgrade',{id});
 g.state.cash=200000;
 g.state.turnover=20000;
 g.state.settings.volume=0;
 while(g.state.day<12)g.dispatch('nextDay');
 for(const id of ['ranch','potato','orchard','factory','wheat','factoryLand','ranchLand','ranchLand','room','widen','widen'])act(id);
 act('pigsty');
 for(const [plot,type] of ['crusher','mill','packer','mixer','butcher'].entries()){
   act(type);
   if(plot)g.dispatch('installMachine',{id:g.state.factory.machines.at(-1).id,plot});
 }
 for(const [plot,type] of ['pigsty','composter','composter','coop','barn','pigsty','composter'].entries()){
   if(plot)act(type);g.dispatch('build',{house:type,plot});
 }
 g.dispatch('order',{item:'pig',quantity:6});
 g.dispatch('nextDay');
 g.state.ranch.manure=90;
 giveSupply(g.state,'sack',10,4);
 giveSupply(g.state,'pigFeed',8,23);
 put(g.state,'bag','wheat',g.state.day,20,5000);
 put(g.state,'store','carrot',g.state.day,12,3600);
 put(g.state,'store','radish',g.state.day,6,1200);
 localStorage['raptor.gandm.save']=JSON.stringify(g.state);
}"""


RETAIL = """async()=>{
 const {Game,createGame}=await import('./systems/engine.js');
 const {put,giveSupply,stock}=await import('./systems/inventory.js');
 const {arrive,queueHead}=await import('./systems/customers.js');
 const g=new Game(createGame(900));
 g.state.cash=200000;
 g.state.turnover=20000;
 g.state.settings.volume=0;
 while(g.state.day<12)g.dispatch('nextDay');
 for(const id of ['ranch','potato','orchard','factory','wheat','packer'])g.dispatch('upgrade',{id});
 const house=g.state.factory.machines[0].id;
 g.dispatch('installMachine',{id:house,plot:0});
 put(g.state,'bag','radish',g.state.day,6,1200);
 giveSupply(g.state,'sack',1,7);
 const product='radish-pack-5';
 g.dispatch('startJob',{house,slot:0,recipe:'pack',format:product,confirm:true,
   inputs:[{from:'bag',id:g.state.bag[0].id,quantity:5}]});
 g.dispatch('collectJob',{id:g.state.factory.batches[0].id});
 const s=g.state,parts=s.fixtures[0].sections;
 stock(s,{from:'bag',to:parts[0].id,product,quantity:1});
 stock(s,{from:'bag',to:parts[1].id,product:'radish',quantity:1});
 s.phase='closing';
 arrive(s);
 Object.assign(s.customers[0],{method:'card',wants:['radish'],capacity:1,profile:'business',budget:500});
 s.rng=1200;
 s.prices[product]=50;
 for(let i=0;i<60&&!queueHead(s);i++)g.tick();
 const order=s.contracts.find(o=>o.lines.length===1 && o.day===s.day);
 const line=order.lines[0];
 put(s,'store',line.product,s.day,line.quantity,800);
 localStorage['raptor.gandm.save']=JSON.stringify(s);
 return order;
}"""


def art_pixels(el):
    """Check that the actual sprite contributes colored pixels to the viewport."""
    def snap():
        return Image.open(io.BytesIO(el.screenshot())).convert('RGB')
    normal = snap()
    try:
        # Keep the location fixed while hiding the SVG only.
        el.evaluate("e=>e.style.opacity='0'")
        blank = snap()
    finally:
        el.evaluate("e=>e.style.opacity=''")
    diff = ImageChops.difference(normal, blank).convert('L')
    assert sum(diff.histogram()[25:]) > 460


def controls(p):
    issues = p.evaluate("""() => [...document.querySelectorAll('.scene-hud button,.dock button')].filter(e=>{
      const r=e.getBoundingClientRect();
      return r.left<0 || r.right>innerWidth+.01 || r.bottom>innerHeight ||
        !e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    }).map(e=>[e.dataset.action,e.getBoundingClientRect().right])""")
    assert not issues,(p.viewport_size,issues)
    assert p.evaluate("()=>document.querySelector('.scene').scrollWidth<=innerWidth+1")


def exercise(browser, url):
    ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
    p=ctx.new_page()
    p.set_default_timeout(6000)
    session=ctx.new_cdp_session(p)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('response',lambda r: errors.append(r.url) if r.status>=400 or not r.url.startswith(url) else None)
    p.goto(url)
    p.evaluate(SEED)
    p.reload()
    def press(key):
        tap(p,key)
    def validate():
        p.evaluate("""async()=>{const {decode}=await import('./systems/save.js');decode(localStorage['raptor.gandm.save'])}""")
    def next_day():
        press('end')
        press('next')
        validate()
    def shot_after(name):
        p.wait_for_selector('#notice:empty',state='attached')
        p.wait_for_timeout(200)
        shot(p,name)
    try:
        press('go:truck')
        press('cart:radish:1')
        press('category:unlock')
        p.select_option('#mapJump','up-factory')
        assert button(p,'buy:up-factory').is_visible()
        assert 'owned' in button(p,'buy:up-factory').get_attribute('class')
        assert state(p)['cart']['items']=={'radish':1}
        press('go:garden')
        press('area:factory')
        press('workshop:0')
        key=state(p)['factory']['machines'][0]['id']
        press(f'install:{key}:0')
        shot_after('factory-yard')
        art_pixels(p.locator('.yard-plot>svg+svg').first)
        press('workshop:0')
        for index in range(2):
            press('station:'+str(index))
            assert '10 шт.' in p.inner_text('#batchPreview')
            press('startLines')
        assert not state(p)['bag']
        validate()
        p.reload()
        press('area:factory')
        press('workshop:0')
        shot_after('factory-running')
        art_pixels(p.locator('.device svg').first)
        next_day()
        press('station:0')
        job=state(p)['factory']['batches'][0]['id']
        press(f'output:{job}:bag')
        assert sum(b['quantity'] for b in state(p)['supplies'] if b['item']=='grain')==8
        press('leaveHouse')
        press('workshop:3')
        press('station:0')
        press('mix:carrot:3')
        press('mix:radish:3')
        press('startLines')
        press('leaveHouse')
        press('workshop:2')
        press('station:0')
        press('selectBase:carrot')
        press('format:carrot-pack-5')
        press('startLines')
        press('station:0')
        job=state(p)['factory']['batches'][-1]['id']
        press(f'output:{job}:bag')
        assert state(p)['bag'][0]['pack']['units']==5
        press('bag')
        press('unpack:bag:'+str(state(p)['bag'][0]['id']))
        press('unseal:bag:'+str(state(p)['bag'][0]['id']))
        assert state(p)['bag'][0]['quantity']==5
        press('leaveHouse')
        press('zoom:1')
        press('area:ranch')
        press('yard:1')
        press('process:load')
        press('upgradeHouse')
        press('process:load')
        press('leaveHouse')
        press('yard:2')
        press('process:load')
        assert len(state(p)['ranch']['batches'])==9
        press('leaveHouse')
        press('yard:0')
        press('houseSettings')
        press('upgradeHouse')
        press('tool:ration')
        press('touch:'+str(state(p)['ranch']['animals'][0]['id'])+':ration')
        shot_after('factory-pigsty')
        press('leaveHouse')
        press('area:factory')
        assert button(p,'zoom:0').inner_text()=='120%'
        p.reload()
        press('area:factory')
        assert button(p,'zoom:0').inner_text()=='120%'
        press('zoom:0')
        for w,h in SIZES:
            p.set_viewport_size(dict(width=w,height=h))
            p.wait_for_timeout(110)
            controls(p)
            press('workshop:0')
            controls(p)
            art_pixels(p.locator('.device svg').first)
            press('leaveHouse')
            press('area:ranch')
            press('yard:1')
            controls(p)
            press('leaveHouse')
            press('area:factory')
        p.set_viewport_size(dict(width=320,height=700))
        press('go:shop')
        assert p.locator('.board').get_attribute('data-columns')=='7'
        press('tool:rebuild')
        assert p.locator('.position').count()==35
        press('position:8')
        press('position:10')
        press('confirmPlace')
        assert state(p)['fixtures'][0]['cell']==10
        press('endRebuild')
        press('pan')
        drag(session,[245,275],[61,275])
        assert p.locator('.viewport').evaluate('e=>e.scrollLeft')==0
        press('slide:1')
        assert p.locator('.viewport').evaluate('e=>e.scrollLeft')>0
        press('contracts')
        p.locator('.contract-link').first.tap()
        p.locator('[data-action^="accept:"]').tap()
        assert any(o['status']=='active' for o in state(p)['contracts'])
        shot_after('factory-contract')
        press('back')
        validate()
        # Raise one named pig with daily care and check the irreversible transfer
        # through an actual station, including the confirmation and a reload.
        pig=p.evaluate("""async()=>{
          const {Game}=await import('./systems/engine.js');
          const g=new Game(JSON.parse(localStorage['raptor.gandm.save']));
          const id=g.state.ranch.animals[0].id;
          const care=tool=>g.dispatch('care',{id,tool,name:'Роза'});
          care('name');
          for(let d=0;d<8;d++){
            if(d) care('ration');
            for(const t of ['drink','clean'])care(t);
            g.dispatch('nextDay');
          }
          care('clean');
          localStorage['raptor.gandm.save']=JSON.stringify(g.state);
          return id;
        }""")
        p.reload()
        press('area:factory')
        press('workshop:4')
        press('station:0')
        assert p.locator('#pig').input_value()==str(pig)
        press('reviewJob')
        assert 'необратима' in p.locator('dialog').inner_text()
        assert len(state(p)['ranch']['animals'])==6
        press('startJob')
        validate()
        p.reload()
        assert len(state(p)['ranch']['animals'])==5
        press('area:factory')
        press('workshop:4')
        next_day()
        press('station:0')
        job=next(j for j in state(p)['factory']['batches'] if j['recipe']=='meat')
        assert job['animal']==pig
        press(f"output:{job['id']}:store")
        assert {l['product']:l['quantity'] for l in state(p)['store']}=={'pork':12,'fat':5,'offal':3}
        validate()
        order=p.evaluate(RETAIL)
        p.reload()
        press('go:register')
        item=p.locator('.item')
        assert item.count()==1 and '× 5' in item.get_attribute('aria-label')
        art_pixels(item.locator('.parcel-art'))
        scanner=p.locator('#scanner').bounding_box()
        shot(p,'factory-scan')
        payment=state(p)['cash']
        item.tap()
        assert p.locator('#scanner').bounding_box()==scanner
        p.locator('.terminal').tap()
        assert state(p)['stats']['sold']=={'radish':5}
        assert state(p)['cash']==payment+50
        press('go:shop')
        press('contracts')
        key=str(order['id'])
        press('contract:'+key)
        press('accept:'+key)
        for i in range(2):
            p.locator('[data-action^="reserve:"]').first.tap()
            if not i:
                p.locator('[data-action^="restore:"][data-action$=":store"]').tap()
                assert button(p,'ship:'+key).is_disabled()
        shot_after('factory-shipping')
        press('ship:'+key)
        press('confirmShip:'+key)
        assert state(p)['cash']==payment+50+order['lines'][0]['payment']
        assert state(p)['stats']['shipped']==1
        validate()
        assert not errors,errors
        print('PASS 10 sizes, painted machines, large farm, cart, touch, 2 simultaneous slots, reload, packing, mature pig processing, one-scan sale, contract return and shipping, wide hall')
    except Exception:
        print(errors,p.locator('body').inner_text()[-700:])
        shot(p,'factory-failure')
        raise
    finally:
        ctx.close()


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            exercise(browser,f'http://127.0.0.1:{server.server_port}/')
            browser.close()
        server.shutdown()
