"""Entrance geometry, rendered plants, bowls and bedding over several mornings."""
import io
import shutil
import threading
from functools import partial
from http.server import ThreadingHTTPServer

from PIL import Image
from playwright.sync_api import sync_playwright
from browser import LocalFiles
from layout import ROOT, shot
from store_browser import state, tap


def entrance(p):
    p.evaluate("""async()=>{
      const {createGame}=await import('./systems/engine.js');
      const {nextDay}=await import('./systems/time.js');
      const s=createGame(61);
      while(s.day<8) nextDay(s);
      Object.assign(s,{cash:1000000,turnover:40000});
      Object.assign(s.settings,{volume:0,animations:false});
      localStorage['raptor.gandm.save']=JSON.stringify(s);
    }""")
    for cols, rows in [(5, 4), (6, 5), (9, 8), (16, 14)]:
        p.evaluate("""async ([x,y])=>{
          const {upgrade}=await import('./systems/progression.js');
          const s=JSON.parse(localStorage['raptor.gandm.save']);
          while(s.columns<x) upgrade(s,{id:'widen'});
          while(s.rows<y) upgrade(s,{id:'room'});
          localStorage['raptor.gandm.save']=JSON.stringify(s);
        }""", [cols, rows])
        p.reload()
        tap(p, 'go:shop')
        assert state(p)['fixtures'][0]['cell'] == cols+1
        for zoom in [100, 140, 200]:
            if zoom != 100:
                for _ in range(2 if zoom == 140 else 3):
                    tap(p, 'zoom:1')
            assert p.locator('[data-action="zoom:0"]').inner_text() == f'{zoom}%'
            for fraction in [0, .35, 1]:
                p.evaluate("""f=>{
                  const v=document.querySelector('.viewport'),x=document.querySelector('#hallX');
                  v.scrollTop=v.scrollHeight;
                  x.value=Math.round(x.max*f);
                  x.dispatchEvent(new Event('input',{bubbles:true}));
                }""", fraction)
                p.evaluate("""async()=>{
                  const {entrance,threshold,serviceCell,registerCell,point}=await import('./systems/shop.js');
                  const s=JSON.parse(localStorage['raptor.gandm.save']);
                  const rect=q=>document.querySelector(q).getBoundingClientRect();
                  const b=rect('.board'),v=document.querySelector('.viewport');
                  const x=i=>b.x+b.width*point(s,i)[0]/s.columns;
                  const near=(a,b)=>{if(Math.abs(a-b)>1) throw Error(a+' != '+b)};
                  const center=q=>rect(q).x+rect(q).width/2;
                  near(x(entrance(s)),x(threshold(s)));
                  for(const q of ['.threshold','.doormat','.door-wings']) near(center(q),x(entrance(s)));
                  const wings=document.querySelector('.door-wings');
                  for(const side of ['::before','::after']){
                    const sprite=getComputedStyle(wings,side);
                    near(parseFloat(sprite.width)*1.5,parseFloat(sprite.height));
                  }
                  near(rect('.threshold').y,b.bottom);
                  near(rect('.threshold').bottom,rect('.world').bottom);
                  near(center('.till'),x(registerCell(s)));
                  near(rect('.till').y,b.bottom);
                  near(x(serviceCell(s)),(x(threshold(s))+x(registerCell(s)))/2);
                  near(v.scrollLeft,Number(document.querySelector('#hallX').value));
                  const wall=document.querySelector('.threshold');
                  for(const side of ['::before','::after'])
                    near(parseFloat(getComputedStyle(wall,side).width),rect('.world').width);
                }""")
                if cols == 16 and zoom == 100:
                    shot(p, 'hall-'+str(p.viewport_size['width'])+'-'+str(fraction))
            if cols == 9 and zoom == 140:
                p.locator('.viewport').evaluate('v=>v.scrollLeft=80')
                shot(p, 'entrance-zoom-'+str(p.viewport_size['width']))
        # Drive the actual movement and render routines synchronously so that
        # intermediate positions don't depend on frame rate or real-time waits.
        p.locator('.viewport').evaluate('v=>v.scrollLeft=0')
        p.evaluate("""async()=>{
          const {arrive,visit,queueHead}=await import('./systems/customers.js');
          const {scan,pay}=await import('./systems/checkout.js');
          const {put}=await import('./systems/inventory.js');
          const {entrance,threshold,serviceCell,point}=await import('./systems/shop.js');
          const {updatePeople}=await import('./ui/scene.js');
          const s=JSON.parse(localStorage['raptor.gandm.save']);
          put(s,s.fixtures[0].sections[0].id,'carrot',s.day,8,400);
          s.prices.carrot=1;
          arrive(s);
          Object.assign(s.customers[0],{wants:['carrot'],method:'card'});
          const board=document.querySelector('.board').getBoundingClientRect(),path=[];
          for(let i=0;s.customers.length && i<100;i++){
            const c=s.customers[0];
            path.push(c.cell);
            updatePeople(s);
            const el=document.querySelector('.guest');
            el.style.transition='none';
            const r=el.getBoundingClientRect();
            const x=board.x+board.width*point(s,c.cell)[0]/s.columns;
            if(Math.abs(x-r.x-r.width/2)>1) throw Error('guest x');
            if(queueHead(s)){
              while(c.scanned<c.basket.length) scan(s,{id:c.id,index:c.scanned});
              pay(s,{id:c.id});
            }
            visit(s);
          }
          if(path[0]!==threshold(s)||path[1]!==entrance(s)||!path.includes(serviceCell(s))||
            path.at(-1)!==threshold(s)||s.customers.length||s.stats.served!==1) throw Error(path);
        }""")
    print('PASS 4 sizes of hall, 3 zoom levels, 3 slider positions, customer route', p.viewport_size, flush=True)


def farm(p):
    p.evaluate("""async()=>{
      const {Game,createGame}=await import('./systems/engine.js');
      const {toolPaths}=await import('./data/balance.js');
      const {install}=await import('./systems/progression.js');
      const g=new Game(createGame(614));
      while(g.state.day<16) g.dispatch('nextDay');
      Object.assign(g.state,{cash:100000,turnover:50000});
      Object.assign(g.state.settings,{volume:0,animations:false});
      for(const id of ['ranch','potato','orchard','tree-raspberry']) g.dispatch('upgrade',{id});
      for(const [plot,id] of ['coop','barn','pigsty'].entries()){
        g.dispatch('upgrade',{id});
        g.dispatch('build',{plot,house:id});
      }
      for(const [item,quantity] of Object.entries({hen:1,cow:1,goat:1,pig:1,grain:2,hay:6,pigFeed:2,
        'sapling-apple':1,'sapling-raspberry':1})) g.dispatch('order',{item,quantity});
      g.dispatch('nextDay');
      for(const [index,species] of ['apple','raspberry'].entries())
        for(const tool of ['dig','saplings']) g.dispatch('tend',{index,tool,species});
      for(const tool of ['hoe','seeds']) g.dispatch('farm',{index:0,seed:'carrot',tool});
      // Shape of a 0.6.0 save before the first prepared morning.
      for(const path of ['clean','drink','ration','irrigation'])
        for(const item of toolPaths[path]) install(g.state,item,1);
      for(const a of g.state.ranch.animals) Object.assign(a,{dirt:[1,1,1],litter:[1,1,1],manure:1});
      localStorage['raptor.gandm.save']=JSON.stringify(g.state);
    }""")
    p.reload()

    def press(*names):
        for name in names:
            tap(p, name)

    def verify_soil():
        assert not p.locator('.dry,.thirsty,[data-action="tool:water"],[title*="ужен полив"]').count()

    def check_stalls(index, full):
        press('yard:'+str(index))
        assert not p.locator('[data-action="tool:clean"],[data-action="tool:drink"],[data-action="tool:ration"]').count()
        for a in state(p)['ranch']['animals']:
            el = p.locator('[data-animal="'+str(a['id'])+'"]')
            if not el.count():
                continue
            assert el.locator('.hay-bed.fresh').is_visible()
            assert not el.locator('.hay-bed>*').count()
            n = 2 if a['type']=='cow' else 1
            assert el.locator('.drink b').inner_text() == f'{n}/{n}'
            assert el.locator('.drink i').is_visible()
            assert el.locator('.ration b').inner_text() == f'{n if full else 0}/{n}'
            assert el.locator('.ration i').count() == int(full)
        if index == 1:
            shot(p, 'barn-full' if full else 'barn-short')
            return Image.open(io.BytesIO(p.locator('.ration').first.screenshot())).convert('RGB')

    verify_soil()
    assert p.locator('.bed.wet').count()==1
    assert state(p)['ranch']['manure']==4
    press('tool:hoe','bed:1','tool:seeds','seed:carrot','bed:1')
    assert p.locator('.bed.wet').count()==2
    press('end','next')
    verify_soil()
    assert p.locator('.bed.wet').count()==2
    shot(p,'garden-water')
    press('area:orchard')
    verify_soil()
    assert p.locator('.site.watered').count()==2
    assert p.locator('.site use[href$="#wet"]').count()==2
    shot(p,'orchard-water')
    press('area:ranch')
    for index in [0,2,1]:
        full=check_stalls(index,True)
        press('leaveHouse')
    before=state(p)
    assert before['ranch']['manure']==10
    p.reload()
    assert state(p)['ranch']==before['ranch']
    press('end','next')
    assert state(p)['ranch']['manure']==16
    assert 'не хватает' in state(p)['news'][0]['text']
    assert 'Не хватает корма' in p.locator('#notice .error').inner_text()
    press('area:ranch')
    empty=check_stalls(1,False)
    def yellow(img):
        return sum(n for n,(r,g,b) in img.getcolors(img.width*img.height) if r>240 and g>175 and b<100)
    assert yellow(full)>yellow(empty)+10
    press('leaveHouse','go:truck','category:fodder','cart:hay:1','cart:hay:1','cart:hay:1','review')
    p.locator('[data-action^="payCart:"]').tap()
    press('end','next')
    check_stalls(1,True)
    assert state(p)['ranch']['manure']==16
    assert state(p)['history'][-1]['consumedFeed']==0
    print('PASS wet garden, orchard, litter, manure, trough pixels, shortage, delivery, reload', flush=True)


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),partial(LocalFiles,directory=ROOT)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            errors=[]
            for w,h in [(390,844),(1024,680)]:
                p=browser.new_page(viewport=dict(width=w,height=h),has_touch=True,is_mobile=True)
                p.on('pageerror',lambda e: errors.append(str(e)))
                p.set_default_timeout(10000)
                p.goto(f'http://127.0.0.1:{server.server_port}/')
                entrance(p)
                if w==390:
                    farm(p)
                p.close()
            assert not errors,errors
            browser.close()
        server.shutdown()
