import { createGame } from '../../systems/engine.js';
import { nextDay } from '../../systems/time.js';
import { upgrade, install } from '../../systems/progression.js';
import { place, assign } from '../../systems/shop.js';
import { put } from '../../systems/inventory.js';
import { validate } from '../../systems/save.js';
import { products } from '../../data/products.js';

export function store(terminals=6,fair=false,small=false) {
  const s=createGame(637);
  while(s.day<21) nextDay(s);
  s.cash=2000000;
  s.turnover=50000;
  s.settings.volume=0;
  if(!fair) s.calendar=s.calendar.filter(e=>e.id!=='fair');
  for(const id of ['potato','tomato','berry','orchard','factory','packer']) upgrade(s,{id});
  while(s.columns<16) upgrade(s,{id:'widen'});
  while(s.rows<17) upgrade(s,{id:'room'});
  for(const id of ['till','autoTill','bulkStock','autoStock','kit','robot']) install(s,id,1);
  install(s,'pallet',65);
  install(s,'coldRoom',20);
  install(s,'kiosk',terminals);
  const items=['radish','carrot','lettuce','potato','tomato','berry','apple'];
  for(const id of items) {
    put(s,'store',id,s.day,1400,490000);
    const sku=id+'-pack-5',format=products[sku].format;
    for(let i=0;i<80;i++) put(s,'cold',sku,s.day,1,2550,0,
      {base:id,units:5,format,content:1750,material:600,operation:200});
  }
  for(const [id,q] of Object.entries(s.market.goods)) s.prices[id]=q.price;
  const add=(type,x,y)=>{
    install(s,type,1);
    place(s,{id:s.fixtures.at(-1).id,cell:y*s.columns+x});
  };
  if(!small) {
    add('marketIsland',2,3);
    add('coldIsland',9,3);
    add('industrialFridge',6,9);
    add('deepBin',2,9);
  }
  for(let i=0;i<(small?3:36);i++) add('bulkRack',i%12,11+Math.floor(i/12)*2);
  let i=0;
  for(const f of s.fixtures) for(const p of f.sections) {
    const product=items[i%items.length]+(Math.floor(i/items.length)%3===1?'-pack-5':'');
    assign(s,{id:p.id,product,auto:true});
    i++;
  }
  s.retail.enabled=true;
  validate(s);
  return s;
}
