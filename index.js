// SillyTavern extension entry point. The game has its own document and styles.
const url = new URL('./index.html?embedded=1', import.meta.url);
let popup;
function launch() {
  if (popup?.open) return;
  popup = document.createElement('dialog');
  popup.setAttribute('aria-label', "Raptor's Garden & Market");
  popup.style.cssText = 'width:100vw;height:100dvh;max-width:none;max-height:none;padding:0;border:none;margin:0;inset:0;background:#fff5da;overflow:hidden';
  const frame = document.createElement('iframe');
  frame.title = "Raptor's Garden & Market";
  frame.src = url.href;
  frame.style.cssText = 'width:100%;height:100%;border:0;display:block';
  const receive = event => {
    if (event.source === frame.contentWindow && event.origin === location.origin && event.data === 'gandm:close') popup.close();
  };
  window.addEventListener('message',receive);
  popup.addEventListener('close', () => {
    window.removeEventListener('message',receive);
    frame.contentWindow?.postMessage('gandm:stop',location.origin);
    popup.remove();
  }, {once:true});
  popup.append(frame);
  document.body.append(popup);
  popup.showModal();
  frame.focus();
}
function mount() {
  for (const [selector,id] of [['#extensionsMenu','gandm-menu'],['#extensions_settings','gandm-settings']]) {
    const parent = document.querySelector(selector);
    if (!parent || document.getElementById(id)) continue;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = id;
    button.className = id === 'gandm-menu' ? 'list-group-item flex-container flexGap5' : 'menu_button menu_button_icon';
    button.style.width = 'fit-content';
    button.innerHTML = '<i class="fa-solid fa-seedling"></i><span>Raptor’s Garden &amp; Market</span>';
    button.addEventListener('click',launch);
    parent.append(button);
  }
  return document.querySelector('#gandm-menu') && document.querySelector('#gandm-settings');
}
if (!mount()) {
  const observer = new MutationObserver(()=>{ if (mount()) observer.disconnect(); });
  observer.observe(document.documentElement,{subtree:true, childList:true});
  setTimeout(()=>observer.disconnect(),60000);
}
