import { start } from '../data/balance.js';
import { clamp } from '../systems/utils.js';

// The PNG includes the wooden frame. A 73 px frame gives a 44 px tap target.
const bedRatio=1610/977;
function gardenGrid(w,h,count) {
  const gap=clamp(w*.013,4,14);
  const inset=clamp(w*.021,6,36);
  const columns=clamp(Math.floor((w-2*inset+gap)/(44*bedRatio+gap)),1,4);
  const rows=Math.ceil(count/columns);
  const cellWidth=Math.min((w-2*inset-gap*(columns-1))/columns,
    clamp(h*.48,44*bedRatio,222));
  return {rows,columns,cellWidth,cellHeight:cellWidth/bedRatio,gap};
}
function orchardGrid(w,h,count) {
  const gap=clamp(w*.012,3,14);
  const columns=w>=300?3:2;
  const cellWidth=Math.min((w*.964-gap*(columns-1))/columns,clamp(h*.39,112,248));
  return {rows:Math.ceil(count/columns),columns,cellWidth,cellHeight:cellWidth*185/180,gap};
}
function shopGrid(w,h,rows,columns) {
  const cellWidth=Math.min(w*.86/start.columns,Math.max(92,h*.27));
  // Fit the initial four rows plus the external checkout strip above the dock.
  const top=wallHeight(w,h,areas.shop);
  const height=h-top-Math.min(14,h*.025);
  const cellHeight=clamp(Math.min((height-48)/start.rows,height/(start.rows+.76)),54,cellWidth*1.6);
  return {rows,columns,cellWidth,cellHeight,gap:0};
}

// Each farming territory can supply its own renderer key, tools and map metrics.
// The factory yard camera is also persisted. Other views keep session state.
function paddockGrid(w,h,count) {
  const columns=w>700?Math.min(4,count):2;
  const cellWidth=Math.min((w-24)/columns,Math.max(160,Math.min(290,h*.53)));
  return {columns,rows:Math.ceil(count/columns),cellWidth,cellHeight:cellWidth*.84,gap:6};
}
function stallGrid(w,h,count) {
  const columns=w>=680?Math.min(4,count):2;
  const cellWidth=Math.min((w-18)/columns,Math.max(156,Math.min(255,h*.48)));
  return {columns,rows:Math.ceil(count/columns),cellWidth,cellHeight:cellWidth*214/180,gap:3};
}
const room={edge:.14,foot:.07,grid:stallGrid};
const careTools=product=>['ration','drink',...(product?[product]:[]),'clean','inspect'];
export function visibleTools(s,ui) {
  const {spec}=currentArea(ui);
  const house=s.ranch.buildings.find(b=>b.id===ui.houseId);
  return spec.tools.filter(id=>{
    if(id==='water') return !s.gear.irrigation;
    if(start.cleaning.includes(id)) return !s.gear.robot;
    if(id==='ration') return !s.gear.autoFeed || !house?.feedEnabled;
    if(id==='drink') return !s.gear.autoDrink;
    if(id==='clean') return !s.gear.autoClean;
    return true;
  });
}
export const areas={
  garden:{label:'Огород',tools:start.tools,grid:gardenGrid,edge:.255,foot:.12},
  orchard:{label:'Сад',requires:'orchard',tools:['dig','saplings','water','feed','basket','uproot'],grid:orchardGrid,edge:.238,foot:.11},
  factory:{label:'Цеха',requires:'factory',tools:['yard'],grid:paddockGrid,edge:.23,foot:.1},
  workroom:{...room,tools:['yard'],grid:(w,h,count)=>{
    const cellWidth=Math.min(w*.93,Math.max(300,Math.min(560,h*.87)));
    return {columns:1,rows:count,cellWidth,cellHeight:cellWidth*.4,gap:12};
  }},
  pigsty:{...room,tools:careTools()},
  ranch:{label:'Ферма',requires:'ranch',tools:['yard'],grid:paddockGrid,edge:.23,foot:.1},
  coop:{...room,tools:careTools('gather')},
  barn:{...room,tools:careTools('milk')},
  composter:{...room,grid:paddockGrid,tools:['yard']},
  shop:{tools:['cursor','shelf','stats','rebuild',...start.cleaning],grid:shopGrid,baseRows:start.rows,edge:.232,foot:.095},
};
export function createAreas() {
  return Object.fromEntries(Object.entries(areas).map(([id,spec])=>
    [id,{id,spec,tool:spec.tools[0],pan:false,zoom:1,x:0,y:0}]));
}
export function currentArea(ui) {
  if(ui.page!=='garden') return ui.areas[ui.page];
  if(!ui.house) return ui.areas[ui.farmArea];
  // Room state follows the building even when it moves to another plot.
  return ui.rooms[ui.houseId]??={...ui.areas[ui.house]};
}

export function rememberCamera(ui) {
  const view=document.querySelector('.viewport');
  if(view) Object.assign(currentArea(ui),{x:view.scrollLeft,y:view.scrollTop});
}

// Render the centre slice of the existing illustration as many times as needed.
// Neither the scale of the illustration nor the grid pitch depends on row count.
function scenery(world,art,top,bottom,height) {
  const middle=world.querySelector('.surface');
  const band=art*.3125;
  const repeats=Math.ceil(height/band);
  while(middle.childElementCount<repeats) middle.append(document.createElement('i'));
  while(middle.childElementCount>repeats) middle.lastChild.remove();
  for(const [name,value] of Object.entries({art,top,bottom,band}))
    world.style.setProperty('--'+name,value+'px');
}
function wallHeight(w,h,spec) {
  const wall=spec===areas.shop?(h<370?92:108):62;
  return clamp(Math.max(w/1.5,h,280)*spec.edge,wall,Math.max(wall,h*.29));
}
export function layout(ui,restore=false) {
  const view=document.querySelector('.viewport');
  if(!view || !view.clientWidth || !view.clientHeight) return;
  const area=currentArea(ui),{spec,zoom}=area;
  const board=view.querySelector('.board'),world=view.querySelector('.world');
  const w=view.clientWidth,h=view.clientHeight;
  const count=Number(board.dataset.rows)||board.childElementCount;
  const {columns,rows,gap,cellWidth,cellHeight}=spec.grid(w,h,count,Number(board.dataset.columns));
  const gridWidth=columns*cellWidth+(columns-1)*gap;
  const gridHeight=rows*cellHeight+(rows-1)*gap;
  const art=Math.max(w/1.5,h,280);
  const top=wallHeight(w,h,spec);
  const bottom=area.id==='shop'?Math.max(48,cellHeight*.76):Math.min(art*spec.foot,Math.max(32,h*.13));
  const y=Math.max(top+Math.min(14,h*.025),spec.baseRows?h-bottom-spec.baseRows*cellHeight:0);
  const height=Math.max(h,y+gridHeight+bottom);
  const worldWidth=spec.baseRows?Math.max(w,w+gridWidth-start.columns*cellWidth):w;
  Object.assign(world.style,{width:worldWidth*zoom+'px',height:height*zoom+'px'});
  scenery(world,art*zoom,top*zoom,bottom*zoom,height*zoom);
  Object.assign(board.style,{width:gridWidth*zoom+'px',height:gridHeight*zoom+'px',
    top:y*zoom+'px',gap:gap*zoom+'px',gridTemplateColumns:'repeat('+columns+',minmax(0,1fr))'});
  const scene=view.closest('.scene');
  scene.querySelector('[data-action="zoom:0"]').textContent=Math.round(zoom*100)+'%';
  scene.querySelector('[data-action="zoom:-1"]').disabled=zoom<=1;
  scene.querySelector('[data-action="zoom:1"]').disabled=zoom>=2.6;
  if(restore) view.scrollTo(area.x,area.y);
}
export function magnify(ui,z,anchor,previous=anchor) {
  const view=document.querySelector('.viewport');
  if(!view) return;
  const rect=view.getBoundingClientRect();
  const camera=currentArea(ui);
  anchor??=[rect.left+rect.width/2,rect.top+rect.height/2];
  previous??=anchor;
  const x=(view.scrollLeft+previous[0]-rect.left)/camera.zoom;
  const y=(view.scrollTop+previous[1]-rect.top)/camera.zoom;
  camera.zoom=clamp(z,1,2.6);
  layout(ui);
  view.scrollLeft=x*camera.zoom-anchor[0]+rect.left;
  view.scrollTop=y*camera.zoom-anchor[1]+rect.top;
}
