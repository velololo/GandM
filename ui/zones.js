import { managementPanel } from './management.js';
import { storeKeys, storeNames, free } from '../systems/storage.js';
import { modal, escape, screens } from './common.js';

export function destinations(s,to) {
  return '<label class="destination">Ручной сбор · свободно<select id="harvestTo">'+
    storeKeys(s).map(k=>'<option value="'+k+'" '+(to===k?'selected':'')+'>'+storeNames[k]+' · '+free(s,k)+'</option>').join('')+
    '</select></label>';
}
export function zones(s,ui,result='') {
  return modal(screens[ui.farmArea]+' · управление',
    (result?'<b class="good">'+escape(result)+'</b>':'')+managementPanel(s,ui));
}
