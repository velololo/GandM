import { managementPanel } from './management.js';
import { zoneItems, zoneCount, zonePage, zoneName } from '../systems/zones.js';
import { ripe } from '../systems/farming.js';
import { fruitReady } from '../systems/orchard.js';
import { houseById, readyCount, residents } from '../systems/ranch.js';
import { machine } from '../systems/factory.js';
import { daysLeft } from '../systems/processing.js';
import { lineCount } from '../data/factory.js';
import { storeKeys, storeNames, free } from '../systems/storage.js';
import { btn, icon, modal, escape, screens } from './common.js';

function status(s,area,item) {
  if(area==='garden') return [Number(ripe(item)),Number(!item.crop)];
  if(area==='orchard') return [Number(fruitReady(item)),Number(!item.tree)];
  if(!item) return [0,0];
  const factory=area==='factory';
  if(!factory && houseById(s,item).type!=='composter')
    return [residents(s,item).filter(readyCount).length,0];
  const jobs=s[area].batches.filter(b=>b.house===item);
  return [jobs.filter(b=>!daysLeft(s,b)).length,factory?lineCount(machine(s,item))-jobs.length:0];
}
export function destinations(s,to) {
  return '<label class="destination">Ручной сбор · свободно<select id="harvestTo">'+
    storeKeys(s).map(k=>'<option value="'+k+'" '+(to===k?'selected':'')+'>'+storeNames[k]+' · '+free(s,k)+'</option>').join('')+
    '</select></label>';
}
export function zones(s,ui,result='') {
  const id=ui.farmArea,page=zonePage(s,id),farm=id==='garden'||id==='orchard';
  const list=Array.from({length:zoneCount(s,id)},(_,i)=>{
    let ready=0,vacant=0,first=-1,empty=-1;
    zoneItems(s,id,(item,index)=>{
      const [n,k]=status(s,id,item);
      if(n && first===-1) first=index;
      if(k && empty===-1) empty=index;
      ready+=n;
      vacant+=k;
    },i);
    return '<div class="zone-row">'+btn('zone:'+i,escape(zoneName(s,id,i)),i===page?'primary':'soft')+
      (ready?btn('zone:'+i+':'+first,icon('check')+ready,'soft','title="К готовым"'):'')+
      (vacant?btn('zone:'+i+':'+empty,icon('plus')+vacant,'soft','title="К свободным"'):'')+'</div>';
  }).join('');
  return modal(screens[id]+' · управление',
    (result?'<b class="good">'+escape(result)+'</b>':'')+
    managementPanel(s,ui)+
    (!ui.mode && (farm || id==='ranch')?destinations(s,ui.harvestTo):'')+
    '<small>Галочка ведёт к готовой продукции. Плюс показывает свободные места или линии.</small>'+
    '<div class="zone-list">'+list+'</div>'+
    '<div class="actions"><input id="zoneName" maxlength="32" aria-label="Название текущего участка" value="'+
    escape(zoneName(s,id,page))+'">'+btn('renameZone','Назвать','soft')+'</div>'+
    btn('category:'+(id==='factory'?'factory':id==='ranch'?'livestock':'farm'),'Расширить территорию','soft'));
}
