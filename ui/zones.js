import { husbandry } from '../data/ranch.js';
import { sum } from '../systems/utils.js';
import { zoneAnimals, zoneItems, zoneCount, zonePage, zoneName } from '../systems/zones.js';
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
function manualCollection(s,ui) {
  const eggs=zoneAnimals(s,'gather'),milk=zoneAnimals(s,'milk');
  if(!eggs.length && !milk.length) return '';
  const count=list=>sum(list,readyCount);
  const step=milk.length?Math.min(...milk.map(a=>a.steps))+1:0;
  return destinations(s,ui.harvestTo)+'<div class="actions quick">'+
    (eggs.length?btn('collectAnimals:gather','Собрать яйца · '+count(eggs),'primary'):'')+
    (milk.length?btn('collectAnimals:milk','Доить · '+step+' / '+husbandry.milkSteps+' · молоко × '+count(milk),'primary'):'')+
    '</div><small>Ручной сбор на текущем участке. Непоместившаяся продукция останется у животных.</small>';
}
export function zones(s,ui) {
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
  return modal(screens[id]+' · участки',
    '<small>Галочка ведёт к готовой продукции. Плюс показывает свободные места или линии.</small>'+
    '<div class="zone-list">'+list+'</div>'+
    '<div class="actions"><input id="zoneName" maxlength="32" aria-label="Название текущего участка" value="'+
    escape(zoneName(s,id,page))+'">'+btn('renameZone','Назвать','soft')+'</div>'+
    (id==='ranch'?manualCollection(s,ui):'')+
    (farm?destinations(s,ui.harvestTo)+btn('harvestZone','Собрать созревшее на этом участке','primary'):'')+
    btn('category:'+(id==='factory'?'factory':id==='ranch'?'livestock':'farm'),'Расширить территорию','soft'));
}
