import { clamp } from '../systems/utils.js';
import { width } from '../systems/shop.js';
import { icon } from './common.js';

const $=q=>document.querySelector(q);
const center=([a,b])=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const at=([x,y])=>document.elementFromPoint(x,y);
const floor=([x,y],r,rows)=>[(x-r.left)*width/r.width,(y-r.top)*rows/r.height];

export function layout(ui) {
  const view=$('.viewport');
  if(!view) return;
  const w=view.clientWidth,h=view.clientHeight,z=ui.zoom[ui.page];
  const board=$('.board'),world=$('.world');
  const garden=ui.page==='garden';
  const columns=garden?(w<h*1.05?2:3):width;
  const rows=garden?Math.ceil(board.childElementCount/columns):Number($('.scene').style.getPropertyValue('--rows'));
  const gap=garden?clamp(.029*w,9,30):0;
  const top=Math.max(58,h*(garden ? .255 : .232));
  const bottom=Math.max(14,h*(garden ? .075 : .097));
  const available=Math.max(125,h-top-bottom);
  const initial=garden?6/columns:4;
  const bh=Math.max(garden?65:62,(available-gap*(initial-1))/initial);
  const bw=Math.min((w*(garden ? .92 : .86)-gap*(columns-1))/columns,bh*(garden?1.72:1.75));
  const tileH=garden?Math.min(bh,bw*.82):bh;
  const height=rows*tileH+(rows-1)*gap, grid=columns*bw+(columns-1)*gap;
  // Grow the world with its background so added rows stay off the walls.
  const worldH=Math.max(h,top+bottom+height,height/(garden ? .67 : .671));
  const scale=Math.max(z,44/bw,44/tileH);
  Object.assign(world.style,{width:w*scale+'px',height:worldH*scale+'px'});
  Object.assign(board.style,{width:grid*scale+'px',height:height*scale+'px',
    top:Math.max(worldH*(garden ? .255 : .232),top+(worldH-top-bottom-height)/2)*scale+'px',gap:gap*scale+'px',
    gridTemplateColumns:'repeat('+columns+',minmax(0,1fr))'});
  $('[data-action="zoom:0"]').textContent=Math.round(z*100)+'%';
  $('[data-action="zoom:-1"]').disabled=z<=1;
  $('[data-action="zoom:1"]').disabled=z>=2.6;
}
export function magnify(ui,z,anchor,previous=anchor) {
  const view=$('.viewport');
  if(!view) return;
  const rect=view.getBoundingClientRect();
  anchor??=[rect.left+rect.width/2,rect.top+rect.height/2];
  previous??=anchor;
  const x=(view.scrollLeft+previous[0]-rect.left)/view.scrollWidth;
  const y=(view.scrollTop+previous[1]-rect.top)/view.scrollHeight;
  ui.zoom[ui.page]=clamp(z,1,2.6);
  layout(ui);
  view.scrollLeft=x*view.scrollWidth-anchor[0]+rect.left;
  view.scrollTop=y*view.scrollHeight-anchor[1]+rect.top;
}

export function gestures(screen,{data,run,work,clean,finish,report}) {
  const targets='.viewport,.item,.supply,.pick,.compartment';
  // Prevent a native fling from swallowing the tap immediately after a swipe.
  screen.addEventListener('touchstart',event=>{
    if(event.cancelable && event.target.closest(targets)) event.preventDefault();
  },{passive:false});
  const pointers=new Map();
  let hand=null,multi=false,ghost=null,raf=0,pending=[];
  function clear() {
    cancelAnimationFrame(raf);
    raf=0;
    ghost?.remove();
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
    screen.setPointerCapture(e.pointerId);
    e.preventDefault();
    if(pointers.size>1) {
      multi=true;
      clear();
      return;
    }
    const key=e.target.closest('button')?.dataset.action;
    const action=scene?ui.page==='garden'?'farm':ui.cleaner==='cursor'||ui.moving?'tap':'clean':'object';
    const pan=scene && (ui.pan || (action==='farm'&&!key) || (action==='tap'&&!key));
    const tool=ui.page==='garden'?ui.tool:ui.cleaner;
    hand={key,tool,mode:pan?'pan':action,first:p,last:p,seen:new Set(),moved:false,hit:false,
      html:scene?'':target.querySelector('.pixel,.currency')?.outerHTML,
      rect:scene?$('.board').getBoundingClientRect():null,rows:state.rows,
      path:[p],start:performance.now()};
    if(hand.mode==='clean') {
      const [x,y]=floor(p,hand.rect,state.rows);
      pending=[[x,y]];
      if(tool==='hand') {
        hand.trash=state.dirt.find(d=>d.type==='trash' && Math.hypot(d.x-x,d.y-y)<.46);
        if(hand.trash) hand.html=icon('trash');
      }
    }
  }
  function sample(a,b) {
    const n=Math.max(1,Math.ceil(distance(a,b)/9));
    for(let i=1;i<=n;i++) {
      const el=at([a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]);
      if(hand.mode==='farm') {
        const key=el?.closest('.bed')?.dataset.action;
        if(!key||hand.seen.has(key)) continue;
        hand.seen.add(key);
        work(Number(key.split(':')[1]),hand);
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
        magnify(ui,ui.zoom[ui.page]*distance(...next)/Math.max(1,distance(...pts)),center(next),center(pts));
      }
      return;
    }
    if(!hand || $('dialog[open]')) return;
    hand.last=p;
    if(!hand.moved && distance(hand.first,p)<5) return;
    hand.moved=true;
    if(hand.mode==='pan') return $('.viewport')?.scrollBy(old[0]-p[0],old[1]-p[1]);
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
        pending.push(...hand.path.slice(1).map(pt=>floor(pt,hand.rect,hand.rows)));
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
        if(h.mode==='farm' && !h.moved && h.key) work(Number(h.key.split(':')[1]),h);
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
        if(!h.moved && h.key && ['object','tap'].includes(h.mode)) run(h.key);
      }
      if(raf) {cancelAnimationFrame(raf);draw();}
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
