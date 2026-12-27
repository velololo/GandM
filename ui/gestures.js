import { currentArea, magnify } from './areas.js';
import { blocked, dirtCell } from '../systems/shop.js';
import { grab } from './rebuild.js';
import { icon } from './common.js';

const $=q=>document.querySelector(q);
const center=([a,b])=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const at=([x,y])=>document.elementFromPoint(x,y);
const floor=([x,y],r,{rows,columns})=>[(x-r.left)*columns/r.width,(y-r.top)*rows/r.height];

export function gestures(screen,{data,run,work,clean,finish,report,movePreview}) {
  const targets='.viewport,.item,.belt-tap,.supply,.pick,.compartment';
  // Prevent a native fling from swallowing the tap immediately after a swipe.
  screen.addEventListener('touchstart',event=>{
    const target=event.target.closest(targets);
    if(!target || !event.cancelable) return;
    if(target.matches('.compartment') && getComputedStyle(target).touchAction==='pan-y') return;
    event.preventDefault();
  },{passive:false});
  const pointers=new Map();
  let hand=null,multi=false,ghost=null,raf=0,pending=[];
  function clear() {
    if(hand?.changed && !hand.finished) finish(hand);
    if(hand?.mode==='rebuild' && hand.moved && !hand.released) movePreview(hand.previous);
    cancelAnimationFrame(raf);
    raf=0;
    ghost?.remove();
    $('.drop-plot')?.classList.remove('drop-plot');
    screen.classList.remove('carrying');
    ghost=null;
    pending=[];
    hand=null;
    document.querySelectorAll('.hover-slot').forEach(el=>el.classList.remove('hover-slot'));
  }
  function stop() {
    pointers.clear();
    multi=false;
    clear();
  }
  function draw() {
    raf=0;
    if(!hand || multi) return;
    if(ghost) ghost.style.transform='translate('+hand.last[0]+'px,'+hand.last[1]+'px)';
    if(pending.length>1) {
      clean(hand.tool,pending);
      pending=[pending.at(-1)];
    }
  }
  function cursor() {
    if(!ghost) {
      ghost=document.createElement('div');
      ghost.className='drag-sprite';
      ghost.innerHTML=hand.html||icon(hand.tool);
      document.body.append(ghost);
    }
    if(!raf) raf=requestAnimationFrame(draw);
  }
  function press(e) {
    if(e.button!==0 || $('dialog[open]')) return;
    const target=e.target.closest(targets);
    if(!target) return;
    const {ui,state}=data();
    const scene=target.matches('.viewport');
    const p=[e.clientX,e.clientY];
    pointers.set(e.pointerId,p);
    // Pointer capture cancels native focus. Activate the game frame on the first gesture.
    if(!document.hasFocus()) screen.focus({preventScroll:true});
    screen.setPointerCapture(e.pointerId);
    e.preventDefault();
    if(pointers.size>1) {
      multi=true;
      clear();
      return;
    }
    const stall=e.target.closest('.stall[data-animal]');
    const key=stall && currentArea(ui).tool==='clean'?'touch:'+stall.dataset.animal+':clean':e.target.closest('button')?.dataset.action;
    const area=currentArea(ui);
    const layout=scene && ui.mode==='layout' && !area.pan && /^(bed|site|yard|workshop):/.test(key);
    const action=layout?'layout':key==='lanes'||key==='zones'||key==='contracts'||key==='go:register'?'tap':scene?ui.page==='garden'?'farm':area.tool==='rebuild'?'rebuild':area.tool==='cursor'?'tap':'clean':'object';
    const pan=scene && (area.pan || (action==='farm' && area.tool==='yard') || (action==='farm'&&!key) || (['tap','rebuild'].includes(action)&&!key));
    const tool=area?.tool;
    hand={key,tool,mode:pan?'pan':action,first:p,last:p,seen:new Set(),moved:false,hit:false,
      html:scene?'':target.querySelector('.pixel,.currency')?.outerHTML,
      rect:scene?$('.board').getBoundingClientRect():null,rows:state.rows,columns:state.columns,
      path:[p],start:performance.now()};
    if(ui.mode==='assign' && hand.mode==='farm') hand.html=icon(ui.paint||'close');
    if(hand.mode==='layout') hand.html=icon('rebuild');
    if(hand.mode==='rebuild') {
      hand.previous=ui.moving;
      hand.grip=grab(state,ui.moving,Number(key.split(':')[1]));
    }
    if(hand.mode==='clean') {
      const [x,y]=floor(p,hand.rect,state);
      pending=[[x,y]];
      if(tool==='hand') {
        const walls=blocked(state);
        hand.trash=state.dirt.find(d=>d.type==='trash' && !walls.has(dirtCell(state,d)) && Math.hypot(d.x-x,d.y-y)<.46);
        if(hand.trash) hand.html=icon('trash');
      }
    }
  }
  function sample(a,b) {
    const n=Math.max(1,Math.ceil(distance(a,b)/9));
    for(let i=1;i<=n;i++) {
      const el=at([a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]);
      if(hand.mode==='farm') {
        const stall=el?.closest('.stall[data-animal]');
        const key=stall && hand.tool==='clean'?'touch:'+stall.dataset.animal+':clean':el?.closest('.bed,.site,.target')?.dataset.action;
        if(!key) continue;
        const hit=key+':stroke';
        if(hand.seen.has(hit)) continue;
        hand.seen.add(hit);
        if(key.startsWith('touch:')) {
          if(key.split(':')[2]!==hand.tool) continue;
          const gear=data().state.gear;
          if((hand.tool==='ration' && gear.dispenser) || (hand.tool==='drink' && gear.pipe)) {
            if(hand.groupDone) continue;
            hand.groupDone=true;
          }
          run(hit);
        } else work(Number(key.split(':')[1]),hand);
        if($('dialog[open]')) break;
      } else if(el?.closest('#scanner')) hand.hit=true;
    }
  }
  function motion(e) {
    const old=pointers.get(e.pointerId);
    if(!old) return;
    const pts=[...pointers.values()];
    const p=[e.clientX,e.clientY];
    pointers.set(e.pointerId,p);
    const {ui}=data();
    if(multi) {
      if(pts.length===2 && $('.viewport')) {
        const next=[...pointers.values()];
        const anchor=center(next);
        magnify(ui,currentArea(ui).zoom*distance(...next)/Math.max(1,distance(...pts)),anchor,
          ui.page==='shop'?anchor:center(pts));
      }
      return;
    }
    if(!hand || $('dialog[open]')) return;
    hand.last=p;
    if(!hand.moved && distance(hand.first,p)<5) return;
    if(ui.page==='shop' && hand.mode==='tap' && hand.tool==='cursor' &&
      Math.abs(p[1]-hand.first[1])>12 && Math.abs(p[0]-hand.first[0])<Math.abs(p[1]-hand.first[1]))
      hand.mode='pan';
    hand.moved=true;
    if(hand.mode==='pan') return $('.viewport')?.scrollBy(ui.page==='shop'?0:old[0]-p[0],old[1]-p[1]);
    if(hand.mode==='rebuild') {
      const [x,y]=floor(p,hand.rect,hand).map(Math.floor);
      const {selected,dx,dy}=hand.grip??{selected:hand.previous,dx:0,dy:0};
      if(!selected) return;
      const col=x-dx,row=y-dy;
      const width=hand.columns;
      const cell=col<0 || col>=width || row<0 || row>=hand.rows || x>=width || y>=hand.rows?-1:row*width+col;
      return movePreview({...selected,cell});
    }
    if(hand.mode==='layout') {
      $('.drop-plot')?.classList.remove('drop-plot');
      at(p)?.closest('.board>button')?.classList.add('drop-plot');
      return cursor();
    }
    if(hand.mode==='tap') return;
    if(hand.mode==='farm'||hand.mode==='clean') {
      if(hand.trash) screen.classList.add('carrying');
      hand.path.push(p);
      if(e.pointerType==='touch' && performance.now()-hand.start<95 && e.type!=='pointerup') return;
      if(hand.mode==='farm') {
        for(let i=0;i<hand.path.length;i++) {
          sample(hand.path[Math.max(i-1,0)],hand.path[i]);
          if($('dialog[open]')) break;
        }
      } else if(hand.tool!=='hand') {
        pending.push(...hand.path.slice(1).map(pt=>floor(pt,hand.rect,hand)));
      }
      hand.path=[p];
    } else {
      sample(old,p);
      $('.hover-slot')?.classList.remove('hover-slot');
      at(p)?.closest('.slot')?.classList.add('hover-slot');
    }
    cursor();
  }
  function release(e) {
    if(!pointers.has(e.pointerId)) return;
    if(e.type==='pointerup' && hand && !multi && !data().state.paused) {
      motion(e);
      const h=hand;
      if(!h) return stop();
      if(!$('dialog[open]')) {
        const drop=at(h.last);
        if(h.mode==='layout') {
          const key=drop?.closest('.board>button')?.dataset.action;
          if(!h.moved) run(h.key);
          else if(key && key!==h.key) run('dragPlot:'+h.key.split(':')[1]+':'+key.split(':')[1]);
        }
        if((h.mode==='farm'||h.mode==='pan') && !h.moved && /^(bed|site):/.test(h.key)) work(Number(h.key.split(':')[1]),h);
        if(!h.moved && (h.mode==='farm'||(h.mode==='pan'&&!currentArea(data().ui).pan)) && /^(workshop|station|yard|touch|category|process):/.test(h.key)) run(h.key);
        if(h.trash && (!h.moved || drop?.closest('[data-action="tool:hand"]')))
          run('collect:'+h.trash.id);
        if(h.mode==='object' && h.moved) {
          const dest=drop?.closest('.slot')?.dataset.slot;
          if(h.key.startsWith('scan:') && h.hit) run(h.key);
          else if(h.key.startsWith('note:') && drop?.closest('#change-tray')) run(h.key);
          else if(dest && h.key.startsWith('load:')) run(h.key+':'+dest);
          else if(dest && h.key.startsWith('part:')) run('between:'+h.key.split(':')[1]+':'+dest);
          else if(h.key.startsWith('part:') && drop?.closest('.stock-tray')) run('take:drag:'+h.key.split(':')[1]);
        }
        if(h.mode==='rebuild') h.released=true;
        if(!h.moved && h.key && (h.key==='zones'||h.key==='contracts'||h.key==='go:register'||['object','tap','rebuild'].includes(h.mode))) run(h.key);
      }
      if(raf) {cancelAnimationFrame(raf);draw();}
      h.finished=true;
      finish(h);
    }
    pointers.delete(e.pointerId);
    if(!pointers.size) stop();
  }
  for(const [name,fn] of Object.entries({pointerdown:press,pointermove:motion,pointerup:release,
    pointercancel:release,lostpointercapture:release})) {
    screen.addEventListener(name,e=>{try {fn(e);}catch(error){stop();report(error);}});
  }
  return stop;
}
