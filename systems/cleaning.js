import { weather } from './weather.js';
import { visitors, cleaning, automation } from '../data/balance.js';
import { check, sum, rand, pick, nextID } from './utils.js';
import { point, dirtCell, blocked, navigation, entrance, route } from './shop.js';

export const stains = {
  trash:{name:'Мусор',tool:'hand'},
  dust:{name:'Пыль',tool:'broom'},
  prints:{name:'Следы обуви',tool:'mop'},
  spot:{name:'Пятно',tool:'mop'},
};
export const pattern = type=>type==='trash'?[[0,0]]:type==='prints'?
  [[-.13,-.22],[.1,-.08],[-.1,.09],[.15,.22]]:
  [[-.19,-.12],[0,-.2],[.16,-.09],[-.05,0],[.22,.08],[-.21,.13],[0,.19]];
export function makeStain(s,type,x,y,fraction=1) {
  return {id:nextID(s),type,x,y,parts:pattern(type).map(()=>fraction)};
}
export const cleanliness=s=>Math.max(0,Math.round(100-100*
  sum(s.dirt,d=>sum(d.parts,x=>x)/d.parts.length)/visitors.dirtLimit));
export function soil(s,cell) {
  if(s.dirt.length>=visitors.dirtLimit || (s.dirt.length && rand(s)>visitors.dirtChance*weather(s.day).mud)) return;
  const [x,y]=point(s,cell).map(v=>v+(rand(s)-.5)*.4);
  if(s.dirt.some(d=>Math.hypot(d.x-x,d.y-y)<.48)) return;
  s.dirt.push(makeStain(s,pick(s,Object.keys(stains)),x,y));
}
// Length of a segment inside a circular brush around one dirt sample.
// Subdividing a stroke into more pointer events does not change this integral.
export function covered([x,y],[u,v],cx,cy,r) {
  const dx=u-x,dy=v-y,len=Math.hypot(dx,dy);
  if(!len) return 0;
  const projection=((cx-x)*dx+(cy-y)*dy)/len;
  const normal=((cy-y)*dx-(cx-x)*dy)/len;
  const half=Math.sqrt(Math.max(0,r*r-normal*normal));
  return Math.max(0,Math.min(len,projection+half)-Math.max(0,projection-half));
}
export function scrub(s,{id,tool,points=[]}) {
  const walls=blocked(s);
  if(tool==='hand') {
    const i=s.dirt.findIndex(d=>d.id===id && d.type==='trash' && !walls.has(dirtCell(s,d)));
    check(i>=0,'Рукой можно поднять мусор');
    s.dirt.splice(i,1);
    return;
  }
  check(['broom','mop'].includes(tool) && points.length>=2 &&
    points.every(p=>p.length===2 && p.every(Number.isFinite)));
  const radius=s.gear.kit ? cleaning.wideRadius : cleaning.radius;
  const speed=s.gear.kit ? cleaning.wideSpeed : cleaning.speed;
  for(const d of s.dirt) {
    if(stains[d.type].tool!==tool || walls.has(dirtCell(s,d))) continue;
    pattern(d.type).forEach(([dx,dy],i)=>{
      for(let j=1;j<points.length && d.parts[i]>0;j++) {
        const amount=covered(points[j-1],points[j],d.x+dx,d.y+dy,radius)*speed;
        d.parts[i]=Math.max(0,d.parts[i]-amount);
      }
    });
  }
  s.dirt=s.dirt.filter(d=>d.parts.some(p=>p>1e-8));
}

// One step on the shop clock. A final sweep includes dirt covered by a
// fixture or isolated during rebuilding, without routing through furniture.
export function runRobot(s,finish=false) {
  if(!s.gear.robot) return;
  if(finish) {
    s.dirt=[];
    s.robot=null;
    return;
  }
  if(!s.dirt.length) return;
  const {floor}=navigation(s);
  s.dirt=s.dirt.filter(d=>floor.has(dirtCell(s,d)));
  if(!s.dirt.length) return;
  const path=route(s,s.robot??entrance(s),s.dirt.map(d=>dirtCell(s,d)));
  s.robot=path[Math.min(automation.robotSteps,path.length-1)];
  s.dirt=s.dirt.filter(d=>dirtCell(s,d)!==s.robot);
}
