import {recent} from './recent.js';
import {quickSave, desktopUpload, desktopBusy, desktopToast} from '../transfer/app.js';
import {direct} from '../transfer/direct.js?v=z140';
import {t} from '../transfer/locale.js?v=z140';
import {fromPicker} from '../transfer/files.js?v=z1';

const el = id => document.getElementById(id);
function host(message) {
  const bridge = window.webkit?.messageHandlers?.zsend || window.chrome?.webview;
  bridge?.postMessage(message);
}
function expand(open) {
  document.body.classList.toggle('expanded',open);
  el('expand').textContent = open ? t('收起  ↑','Collapse  ↑') : t('展开  ↓','Expand  ↓');
  host(open ? 'expand' : 'compact');
}
const pending = [];
let running = false;
async function flush() {
  if (running) return;
  running = true;
  try {
    while (pending.length) {
      if (desktopBusy() || document.querySelector('dialog[open]')) {
        setTimeout(flush,750);
        break;
      }
      const files = pending.splice(0);
      await desktopUpload(fromPicker(files));
    }
  } finally { running = false; }
}
document.addEventListener('DOMContentLoaded',()=>{
  expand(false);
  if(window.webkit?.messageHandlers?.zsend){
    const title=document.createElement('h3');
    title.textContent=t('Mac 快捷键','Mac shortcuts');
    const keys=document.createElement('p');
    keys.className='macKeys';
    keys.textContent=[
      '⌘0 / ⌘1    '+t('主窗口、桌面快传','Main window, quick panel'),
      '⌘H    '+t('隐藏 ZSend','Hide ZSend'),
      '⌘W / ⌘M    '+t('最小化窗口或收起面板','Minimize or hide panel'),
      '⌘Q    '+t('完全退出 ZSend','Quit ZSend'),
      '⌘S    '+t('保存快传面板文本','Save panel note'),
      '⌘↩    '+t('保存主窗口云端文本','Save cloud note'),
      '⌘A / ⌘C / ⌘V / ⌘X    '+t('全选、复制、粘贴、剪切','Select all, copy, paste, cut'),
      '⌘Z / ⇧⌘Z    '+t('撤销、重做','Undo, redo')
    ].join('\n');
    el('helpTitle').after(title,keys);
  }
  el('expand').onclick = () => expand(!document.body.classList.contains('expanded'));
  el('cloudTab').addEventListener('click',()=>expand(true));
  el('directTab').addEventListener('click',()=>expand(false));
  el('incoming').addEventListener('close',()=>expand(true));
  // Only the native file picker / shell can supply bytes. No web command accepts a path.
  let parts = [], batch=[];
  const history=recent(host);
  window.zsend = (action, value) => {
    switch(action) {
      case 'shortcuts':
        if(!document.querySelector('dialog[open]'))el('helpBtn').click();
        el('help').scrollTop=0; break;
      case 'recent': history.show(value==='on');break;
      case 'export': return history.exportFile(value);
      case 'batchStart': batch=[];break;
      case 'batchFile': batch.push(new File(parts,value));parts=[];break;
      case 'batchEnd': {
        el('directTab').click();
        const files=batch;
        batch=[];
        if(direct.busy()) return desktopToast(t('请等待传输结束','Finish the current transfer first'));
        if(files.length) direct.select(fromPicker(files));
        break;
      }
      case 'start': parts = []; break;
      case 'chunk': parts.push(Uint8Array.from(atob(value), c=>c.charCodeAt(0))); break;
      case 'quickText': return quickSave(value);
      case 'quickFile': {
        const file = new File(parts,value);
        parts = [];
        return quickSave(file);
      }
      case 'upload':
      case 'send': {
        const file = new File(parts,value);
        parts = [];
        if (action==='upload') {
          el('cloudTab').click();
          pending.push(file);
          setTimeout(flush,100);
        } else {
          el('directTab').click();
          if(direct.busy()) return desktopToast(t('请等待传输结束','Finish the current transfer first'));
          direct.select(fromPicker([file]));
        }
        break;
      }
      case 'note': el('cloudTab').click(); el('note').focus(); break;
      case 'cloud': el('cloudTab').click(); break;
      case 'direct': el('directTab').click(); break;
      case 'error': parts=[]; desktopToast(t('无法读取该文件','Unable to read file')); break;
    }
  };
  new MutationObserver(() => {
    if (el('incoming').open) host('incoming');
  }).observe(el('incoming'), {attributes:true,attributeFilter:['open']});
  host('ready');
});

import {setup} from './nearby.js';
document.addEventListener('DOMContentLoaded',()=>setup(host,direct).catch(()=>desktopToast(t('设备密钥初始化失败','Device identity unavailable'))));
