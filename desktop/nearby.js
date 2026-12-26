import {display} from '../transfer/devices.js?v=z130';
import {t} from '../transfer/locale.js';
import {download} from '../transfer/files.js?v=z1';
const $ = id=>document.getElementById(id);
const bytes = text=>new TextEncoder().encode(text);
const encode = data=>btoa(String.fromCharCode(...new Uint8Array(data)));
const decode = text=>Uint8Array.from(atob(text),ch=>ch.charCodeAt(0));
const curve = {name:'ECDSA',namedCurve:'P-256'};
const alg = {name:'ECDSA',hash:'SHA-256'};
const peers = new Map();
const favorites = new Map(JSON.parse(localStorage.getItem('favorites')||'[]'));
let host, self, key, pub, fingerprint, hello, refresh, onSignal, saving;
let addresses=[];
let enabled = localStorage.discovery !== 'off';
let hidden = localStorage.hideTray === 'yes';
const fingerprintOf = async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',decode(data))),v=>v.toString(16).padStart(2,'0')).join('').slice(0,12).toUpperCase();
function update(){
  refresh([...peers.values()].map(p=>({...p,star:favorites.has(p.pub)})).sort((a,b)=>Number(b.star)-Number(a.star)));
}
function remember(peer,auto){
  favorites.set(peer.pub,{name:peer.name,auto});
  persist();
}
function persist(){
  localStorage.favorites=JSON.stringify([...favorites]);
  update();
  list();
}
function list(){
  $('favorites').replaceChildren();
  for(const [key,item] of favorites){
    const row=document.createElement('div');
    const check=document.createElement('input');
    check.type='checkbox';
    check.checked=item.auto;
    check.onchange=()=>{ item.auto=check.checked; persist(); };
    const label=document.createElement('label');
    label.append(check,t('免确认','Auto-accept'));
    const remove=document.createElement('button');
    remove.textContent=t('移除','Remove');
    remove.onclick=()=>{favorites.delete(key);persist()};
    const title=document.createElement('span');
    const alias=display({lan:true,pub:key}).alias;
    title.textContent=alias || item.name;
    if(alias){
      const detail=document.createElement('small');
      detail.textContent=item.name;
      title.append(detail);
    }
    row.append(title,label,remove);
    $('favorites').append(row);
  }
}
async function sign(obj){
  const body=JSON.stringify({from:self.id,pub,...obj});
  return 'ZS1 '+JSON.stringify([body,encode(await crypto.subtle.sign(alg,key,bytes(body)))]);
}
async function packet(ip,raw){
  if(!enabled || !hello) return;
  if(ip==='error') { $('connection').textContent=t('局域网不可用，检查网络权限后重新开启','Check network access and enable discovery again');return; }
  if(!raw.startsWith('ZS1 ') || raw.length>16384) return;
  const [body,sig]=JSON.parse(raw.slice(4));
  const p=JSON.parse(body);
  if(!p || p.from===self.id || !/^[a-f0-9-]{36}$/.test(p.from) || typeof p.pub!=='string' || p.pub.length!==88) return;
  const known=peers.get(p.from);
  if(known && known.pub!==p.pub) return;
  if(p.to && (p.to!==self.id || !known || Date.now()-(known.routes.get(ip)||0)>20000)) return;
  if(!known && peers.size>=100) return;
  if(known && known.raw===raw && known.routes.has(ip) && (known.ip===ip || Date.now()-known.routes.get(known.ip)<9000)){
    known.routes.set(ip,Date.now());
    known.seen=Date.now();
    return;
  }
  const verify=await crypto.subtle.importKey('raw',decode(p.pub),curve,false,['verify']);
  if(!await crypto.subtle.verify(alg,verify,decode(sig),bytes(body)) || !enabled) return;
  if(p.to){
    if(!/^[a-f0-9-]{36}$/.test(p.sid)) return;
    return onSignal(p,{...known,ip});
  }
  if(p.type!=='hello' || !['Mac','Windows'].includes(p.model)) return;
  const name=p.model+' · '+await fingerprintOf(p.pub);
  const routes=known?.routes || new Map();
  for(const [addr,seen] of routes) if(Date.now()-seen>20000) routes.delete(addr);
  const fresh=!routes.has(ip);
  routes.set(ip,Date.now());
  const preferred=known && Date.now()-routes.get(known.ip)<9000 ? known.ip : ip;
  peers.set(p.from,{id:p.from,ip:preferred,routes,name,pub:p.pub,seen:Date.now(),raw,lan:true});
  if(fresh) host('udp:'+ip+' '+hello);
  update();
}
function discover(){
  host(enabled?'beacon:'+hello:'offline');
  peers.clear();
  update();
}
function settings(direct){
  const dialog=document.createElement('dialog');
  dialog.id='options';
  dialog.innerHTML=`<h3>ZSend · ${t('设置','Settings')}</h3>
    <label><input type="checkbox" id="discover"> ${t('局域网可见','Discoverable on LAN')}</label>
    <label><input type="checkbox" id="stealth"> ${navigator.userAgent.includes('Mac') ? t('隐藏程序坞和菜单栏图标','Hide Dock and menu bar icons') : t('隐藏托盘图标','Hide tray icon')}</label>
    <small>${t('关闭窗口后常驻，重新打开应用即可恢复窗口。','Close to keep running. Relaunch to reopen.')}</small>
    <h4>${t('接收位置','Save incoming files to')}</h4><small id="dest"></small>
    <div><button id="folder">${t('选择目录','Choose folder')}</button> <button id="resetFolder">${t('恢复下载目录','Use Downloads')}</button></div>
    <h4>★ ${t('收藏设备','Favorites')}</h4>
    <small>${t('仅对可信设备开启免确认，文件将自动保存。','Trusted devices can save files without prompting.')}</small>
    <section id="favorites"></section>
    <div><button id="quit">${t('退出','Quit')}</button><button id="hide">${t('转入后台','Hide window')}</button><button class="primary" id="donePrefs">${t('完成','Done')}</button></div>`;
  document.body.append(dialog);
  const button=document.createElement('button');
  button.className='plain';
  button.textContent=t('设置','Settings');
  button.onclick=()=>{host('prefs'); list();dialog.showModal()};
  $('expand').before(button);
  const pair=document.createElement('button');
  pair.textContent=t('与网页配对','Pair with browser');
  pair.onclick=()=>{dialog.close();direct.invite()};
  $('dest').previousElementSibling.before(pair);
  if(navigator.userAgent.includes('Mac')){
    const panel=document.createElement('button');
    panel.textContent=t('桌面快传','Desktop panel');
    panel.onclick=()=>{dialog.close();host('panel')};
    pair.after(panel);
  }
  $('donePrefs').onclick=()=>dialog.close();
  for(const cmd of ['folder','resetFolder','quit','hide']) $(cmd).onclick=()=>{
    if(cmd==='hide'||cmd==='quit')dialog.close();
    host(cmd);
  };
  $('stealth').checked=hidden;
  $('stealth').onchange=()=>{
    hidden=$('stealth').checked;
    localStorage.hideTray=hidden?'yes':'no';
    host(hidden?'trayOff':'trayOn');
  };
  if(hidden) host('trayOff');
  $('discover').checked=enabled;
  $('discover').onchange=()=>{
    enabled=$('discover').checked;
    localStorage.discovery=enabled?'on':'off';
    if(hello) discover();
  };
  const trust=document.createElement('label');
  trust.id='trustOption';
  trust.innerHTML='<input id="trust" type="checkbox"> '+t('收藏并自动接收此设备以后的文件','Favorite and auto-accept future transfers');
  $('offerInfo').after(trust);
  trust.hidden=true;
}
export async function setup(send,direct){
  host=send;
  window.znative=([event,value,data])=>{
    if(event==='addresses') addresses=value.split(',');
    if(event==='packet') packet(value,data).catch(()=>{});
    if(event==='folder') $('dest').textContent=value;
    if(saving && saving.token===value && ['saved','failed'].includes(event)) saving.finish(event==='saved');
  };
  window.chrome?.webview?.addEventListener('message',e=>window.znative(JSON.parse(e.data)));
  settings(direct);
  let jwk=JSON.parse(localStorage.getItem('deviceKey')||'null');
  if(!jwk){
    const pair=await crypto.subtle.generateKey(curve,true,['sign','verify']);
    jwk=await crypto.subtle.exportKey('jwk',pair.privateKey);
    localStorage.deviceKey=JSON.stringify(jwk);
  }
  key=await crypto.subtle.importKey('jwk',jwk,curve,false,['sign']);
  const publicKey=await crypto.subtle.importKey('jwk',{kty:'EC',crv:'P-256',x:jwk.x,y:jwk.y},curve,true,['verify']);
  pub=encode(await crypto.subtle.exportKey('raw',publicKey));
  fingerprint=await fingerprintOf(pub);
  const adapter={
    enabled:()=>enabled,
    addresses:()=>enabled?addresses:[],
    label:()=>enabled ? fingerprint : t('发现已关闭','Discovery off'),
    async send(peer,payload){
      host('udp:'+peer.ip+' '+await sign(payload));
      return 'ok';
    },
    star(peer){if(peer.star){favorites.delete(peer.pub);persist()}else remember(peer,false)},
    quiet:()=>hidden && document.hidden,
    auto(peer){
      $('trustOption').hidden=!peer;
      $('trust').checked=false;
      return peer && favorites.get(peer.pub)?.auto;
    },
    accept(peer){if(peer && $('trust').checked) remember(peer,true)},
    save(blob,name){
      return new Promise((resolve,reject)=>{
        const token=crypto.randomUUID();
        const finish=ok=>{clearTimeout(timer);saving=null;ok?resolve():reject(Error('save'))};
        const timer=setTimeout(()=>finish(false),60000);
        saving={token,finish};
        host('save:'+token);
        download(blob,name.replace(/[<>:"|?*\\/\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'_').replace(/^[. ]+/,'_').replace(/[. ]+$/,'_')||'ZSend');
      });
    }
  };
  self=direct.attach(adapter);
  refresh=self.refresh; onSignal=self.signal;
  hello=await sign({type:'hello',model:self.model});
  discover();
  window.ztest=async()=>{
    await adapter.save(new Blob(['ZSend']), 'ZSend-smoke-test.txt');
    host('tested');
  };
  host('identified');
  setInterval(()=>{
    for(const [id,p] of peers) if(Date.now()-p.seen>15000){peers.delete(id);update()}
  },4000);
  window.addEventListener('online',discover);
}
