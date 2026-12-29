import {lanDescription,privateAddresses} from './routes.js?v=z140';
import {deviceList,display,browserKey,peerIP} from './devices.js?v=z140';
import {t} from './locale.js?v=z140';
import {fromPicker, fromDrop, download} from './files.js?v=z1';

const $ = id => document.getElementById(id);
const id = crypto.randomUUID();
const ua = navigator.userAgent;
const phone = /Android|iPhone|iPad/.test(ua);
const model = ['iPhone','iPad','Android','Windows','Mac','Linux'].find(x => ua.includes(x)) || 'Web';
const name = model + ' · ' + id.slice(0,4).toUpperCase();
let room, db, toast, selected, active, ready;
let account;
let peers = [], jobs = [], local = [], remote = [], native, guest, guestClient;
function attach(adapter) {
  native = adapter;
  return {id,model,signal,refresh(list){ local=list; render(); }};
}
function pairing(client){
  guestClient=client;
  const token=location.hash.match(/^#pair=([a-f0-9-]{36})$/)?.[1];
  if(token){guest=token;mode(false);connect(client,null)}
}
function invite(){
  if(active || !guestClient) return toast(t('请稍后重试','Try again later'));
  if(!guest){
    guest=crypto.randomUUID();
    connect(guestClient,undefined);
    if(!native) history.replaceState(null,'','#pair='+guest);
  }
  const field=document.createElement('input');
  field.readOnly=true;
  field.value=native?'https://zchang592.github.io/ZchangProject/transfer/#pair='+guest:location.href;
  const dialog=document.createElement('dialog');
  const hint=document.createElement('p');
  hint.textContent=t('在同一局域网的另一台设备上打开此链接。仅分享给可信的人，关闭页面结束配对。','Open this link on the same LAN. Share only with someone you trust. Close the page to leave.');
  const copy=document.createElement('button'),close=document.createElement('button');
  copy.textContent=t('复制链接','Copy link');
  copy.onclick=async()=>{field.select();try{await navigator.clipboard.writeText(field.value);dialog.close()}catch{}};
  close.textContent=t('关闭','Close');
  close.onclick=()=>dialog.close();
  const leave=document.createElement('button');
  leave.textContent=t('退出配对','Leave');
  leave.onclick=()=>{
    guest=null;
    if(!native) history.replaceState(null,'',location.pathname+location.search);
    connect(guestClient,account);
    dialog.close();
  };
  dialog.append(hint,field,copy,leave,close);
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  field.select();
}

function mode(cloud) {
  $('direct').hidden = cloud;
  $('cloud').hidden = !cloud;
  $('cloudTab').setAttribute('aria-pressed', cloud);
  $('directTab').setAttribute('aria-pressed', !cloud);
  sessionStorage.setItem('zsend-mode', cloud ? 'cloud' : 'direct');
}

function render() {
  peers=[...local,...remote.filter(p=>!local.some(l=>l.id===p.id))].map(display).sort((a,b)=>Number(b.star)-Number(a.star));
  if(!peers.some(p=>p.id===selected)) selected=peers[0]?.id;
  const current=peers.find(p=>p.id===selected);
  const info=$('connection');
  info.replaceChildren();
  if(native){
    info.append(t('本机 ','This device ')+native.label());
  } else if(!room || guest){
    const btn=document.createElement('button');
    btn.className='link';
    btn.textContent=guest ? name+' · '+(ready?t('分享配对链接','Share pairing link'):t('正在配对…','Pairing…')) : t('免登录配对 · 创建链接','Pair without signing in');
    btn.onclick=invite;
    info.append(btn);
  } else info.textContent=name+' · '+(ready?t('选择接收设备','Choose a receiver'):t('正在连接…','Connecting…'));
  deviceList($('devices'),peers,selected,!!active,value=>{selected=value;render()},native,render);
  $('send').disabled = !!active || !jobs.length || !current || (!current.lan && !ready);
  $('cancel').hidden = !active && !jobs.length;
  $('pickTitle').textContent = jobs.length ? jobs[0].title + (jobs.length > 1 ? ' +'+(jobs.length-1) : '') : t('拖放文件到这里');
}

function syncHistory(){
  $('transfers').hidden=!$('received').childElementCount;
}
function discard(node){
  if(node.querySelector('[data-temporary]') &&
    !confirm(t('移除后，尚未下载的文件将无法再下载。继续吗？','Undownloaded files will be lost. Continue?'))) return;
  if(node===$('received')) node.replaceChildren();
  else node.remove();
  syncHistory();
  if((!active || active.complete) && !jobs.length && $('transfers').hidden) status('');
}
function record(name,sent,blob){
  const row=document.createElement('div');
  row.className='transferRow';
  const label=document.createElement('span');
  label.textContent=sent?t('已发送','Sent'):blob?t('已接收','Received'):t('已保存','Saved');
  const title=document.createElement('bdi');
  title.textContent=name;
  title.title=name;
  row.append(label,title);
  if(blob){
    const save=document.createElement('button');
    save.textContent=t('下载');
    save.dataset.temporary='true';
    save.onclick=()=>download(blob,name);
    row.append(save);
  }
  const close=document.createElement('button');
  close.className='plain dismiss';
  close.textContent='×';
  close.setAttribute('aria-label',t('移除记录','Dismiss')+' '+name);
  close.onclick=()=>discard(row);
  row.append(close);
  $('received').prepend(row);
  syncHistory();
}

let clearTimer;
function status(text, fraction) {
  clearTimeout(clearTimer);
  $('transferStatus').textContent = text;
  $('dismissStatus').hidden=!text || !!active;
  $('bar').hidden = fraction == null;
  $('percent').textContent = fraction == null ? '' : Math.floor(fraction*100)+'%';
  $('bar').value = fraction || 0;
}

function connect(client, user) {
  if(user !== undefined) account=user;
  if (room) db.removeChannel(room);
  if (active && !active.lan) finish('');
  room = null;
  ready = false;
  remote = [];
  db = client;
  if (!user && !guest) {
    $('received').replaceChildren();
    syncHistory();
    return render();
  }
  const scope=guest || user.id;
  const key=guest?id:browserKey(scope);
  const channel = room = db.channel(guest?'zsend-guest:'+guest:'zsend:'+user.id, {
    config:{private:!guest, presence:{key:id}, broadcast:{ack:true}}
  });
  render();
  // Broadcast can arrive before the receiver's first presence sync. Keep
  // only an offer per sender, scoped to this channel and never auto-accept.
  const early=new Map();
  channel.on('presence',{event:'sync'}, () => {
    if (room !== channel) return;
    remote = Object.entries(channel.presenceState()).filter(([key]) => key !== id)
      .map(([key,[p]]) => ({id:key,key:scope+':'+String(p?.device || key).slice(0,48),name:String(p?.name || 'Web').slice(0,32), phone:p?.phone}));
    render();
    for(const peer of remote){
      const pending=early.get(peer.id);
      if(!pending) continue;
      early.delete(peer.id);
      if(pending.expires>Date.now()) signal(pending.payload);
    }
  }).on('broadcast',{event:'recent'},()=>{
    if(room===channel && !guest) window.dispatchEvent(new Event('recent-change'));
  }).on('broadcast',{event:'signal'}, ({payload}) => {
    if(room!==channel || payload?.to!==id) return;
    if(remote.some(p=>p.id===payload.from)) return signal(payload);
    if(payload.desc?.type!=='offer' || typeof payload.desc.sdp!=='string' ||
       payload.desc.sdp.length>32768 || typeof payload.from!=='string' || early.size>=8) return;
    const pending={payload,expires:Date.now()+5000};
    early.set(payload.from,pending);
    setTimeout(()=>{if(early.get(payload.from)===pending)early.delete(payload.from)},5000);
  }).subscribe(async state => {
    if (room !== channel) return;
    ready = state === 'SUBSCRIBED';
    render();
    if (ready && await channel.track({name,phone,device:key}) === 'ok') return;
    if (!native && room === channel) $('connection').textContent = t('配对服务已断开，正在重连…','Pairing disconnected. Reconnecting…');
  });
}

function notify(session, data) {
  if(session.lan) return native.send(session.lan,{to:session.peer,sid:session.sid,...data});
  return room.send({type:'broadcast',event:'signal',
    payload:{from:id,to:session.peer,sid:session.sid,...data}});
}

function finish(message, success=false) {
  const old = active;
  active = null;
  if (old) {
    clearTimeout(old.timer);
    old.pc.close();
    if ($('incoming').open) $('incoming').close();
    if (success && old.sending) {
      for(const file of old.files) record(file.name,true);
      jobs=[];
    }
  }
  status(message);
  if(success) clearTimer=setTimeout(()=>status(''),4500);
  render();
}

const failure = t('已发现设备，直连未建立。请检查浏览器本地网络权限及 VPN 或防火墙是否允许局域网通信。','Device found but connection failed. Check local network permission and VPN or firewall LAN access.');
function timeout(s, ms=45000) {
  clearTimeout(s.timer);
  s.timer = setTimeout(() => { if (s === active) finish(t('连接超时。','Timed out. ')+failure); }, ms);
}

function start(peer, sid, sending, lan) {
  const pc = new RTCPeerConnection({iceServers:[]});
  const s = active = {pc, peer, sid, sending, lan, index:0, total:0, bytes:0};
  pc.onconnectionstatechange = () => {
    // The receiver may already have confirmed every file while the peer closes
    // its channel. Ignore a late ICE failure after that successful completion.
    if (s === active && !s.complete && pc.connectionState === 'failed') finish(!lan && !peerIP(peer)
      ? t('未建立直连。点设备旁的“编辑”，输入对方的局域网 IPv4 后重试。','Connection failed. Choose Edit and enter the peer’s LAN IPv4, then retry.')
      : failure);
  };
  if (sending) bind(s, pc.createDataChannel('files'));
  else pc.ondatachannel = e => {
    if(s.channel || s!==active) return e.channel.close();
    bind(s, e.channel);
  };
  timeout(s);
  render();
  status(t('建立直连…','Connecting…'));
  return s;
}

// Send one complete description after host candidates have been gathered.
// No STUN, TURN, file names or file data go through the signaling service.
async function describe(s) {
  const pc = s.pc;
  await pc.setLocalDescription(s.sending ? await pc.createOffer() : await pc.createAnswer());
  if (pc.iceGatheringState !== 'complete') {
    await new Promise(resolve => {
      const timer = setTimeout(resolve, 8000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
      };
    });
  }
  if (s !== active) return;
  const {type,sdp} = pc.localDescription;
  if (!sdp.includes('a=candidate:')) {
    if(!s.sending) notify(s,{noCandidates:true});
    return finish(t('浏览器未提供可用的本地连接，请检查网络权限或更换浏览器。','No local network candidates. Check browser permissions or try another browser.'));
  }
  const message={desc:{type,sdp}};
  // Only the paired session needs these hints. Never put IPs in presence,
  // the public invite URL or discovery announcements.
  if(!s.lan && native?.addresses && sdp.includes('.local'))
    message.addresses=privateAddresses(native.addresses());
  if (await notify(s,message) !== 'ok' && active === s) finish(failure);
}

async function signal({desc,from,sid,busy,addresses,noCandidates},lan) {
  const extra=lan?.ip || peerIP(from);
  if (desc && (typeof desc.sdp !== 'string' || desc.sdp.length > 32768 ||
    desc.sdp.split(/\r?\n/).some(line=>line.startsWith('a=candidate:') && !line.includes(' typ host')))) return;
  let s = active;
  try {
    if (desc?.type === 'offer') {
      if (s || document.querySelector('dialog[open]')) return notify({peer:from,sid,lan},{busy:true});
      s = start(from,sid,false,lan);
      await s.pc.setRemoteDescription(lanDescription(desc,extra,addresses));
      if (active === s) await describe(s);
    } else if (s && s.peer === from && s.sid === sid && s.lan?.pub===lan?.pub) {
      if(noCandidates) return finish(t('对方浏览器未提供局域网地址，请检查其网络权限。','The other browser has no LAN candidates. Check its permissions.'));
      if (busy) return finish(t('对方正忙','Receiver busy'));
      if (desc?.type === 'answer' && s.sending) await s.pc.setRemoteDescription(lanDescription(desc,extra,addresses));
    }
  } catch { if (s === active) finish(failure); }
}

async function send() {
  if (active || !selected || !jobs.length) return;
  let s;
  try {
    s = start(selected,crypto.randomUUID(),true,local.find(p=>p.id===selected));
    status(t('准备文件…','Preparing…'));
    s.files = [];
    for (const job of jobs) {
      const blob = await job.read();
      if (s !== active) return;
      s.files.push({name:job.title+(job.kind==='folder'?'.zip':''),blob});
      s.total += blob.size;
    }
    status(t('建立直连…','Connecting…'));
    await describe(s);
  } catch { if (!s || s === active) finish(t('准备失败，请检查文件和浏览器支持。','Check files and browser support.')); }
}

function report(s) {
  const now = performance.now();
  if (now - (s.tick || 0) < 120) return;
  s.tick = now;
  timeout(s);
  const speed = s.bytes / 1048.576 / Math.max(now-s.since,1);
  status(s.files[s.index].name+' · '+speed.toFixed(1)+' MB/s', s.bytes / (s.total || 1));
}

async function pump(s) {
  const ch = s.channel;
  const chunk = Math.min(65536,s.pc.sctp?.maxMessageSize || 65536);
  s.since = performance.now();
  for (const {blob} of s.files) {
    const blockSize = 1024 * 1024;
    let block;
    for (let pos=0; pos<blob.size; pos+=chunk) {
      if (ch.bufferedAmount > 4*2**20) {
        await new Promise(resolve => {
          const resume = () => {
            ch.removeEventListener('close', resume);
            clearInterval(poll);
            ch.removeEventListener('bufferedamountlow', resume);
            resolve();
          };
          ch.addEventListener('bufferedamountlow', resume);
          const poll=setInterval(()=>{if(ch.bufferedAmount<=ch.bufferedAmountLowThreshold || active!==s) resume()},100);
          ch.addEventListener('close', resume);
        });
      }
      if (s !== active) return;
      const offset = pos % blockSize;
      if (!offset) block = await blob.slice(pos,pos+blockSize).arrayBuffer();
      const bytes = block.slice(offset,offset+chunk);
      ch.send(bytes);
      s.bytes += bytes.byteLength;
      report(s);
    }
    ch.send('end');
    s.index++;
  }
}

async function receive(s, msg) {
  if (!s.files) {
    const files = JSON.parse(msg);
    if (!Array.isArray(files) || !files.length || !files.every(f => typeof f.name==='string' && Number.isSafeInteger(f.size) && f.size>=0)) throw Error();
    s.files = files;
    s.total = files.reduce((n,f) => n+f.size,0);
    const sender=s.lan || remote.find(p=>p.id===s.peer);
    const alias=sender && display(sender).alias;
    $('offerInfo').textContent = (alias?alias+' · ':'')+(s.lan?.name || 'Web · '+(sender?.name || 'ZSend'))+' · '+(s.total/1048576).toFixed(2)+' MB\n'+files.map(f=>f.name).join('\n');
    if(native?.auto(s.lan)) return accept(true);
    if(native?.quiet()) return cancel();
    $('incoming').showModal();
    timeout(s,90000);
    return;
  }
  if (!s.accepted) throw Error();
  const file = s.files[s.index];
  if (msg instanceof ArrayBuffer) {
    s.offset += msg.byteLength;
    if (s.offset > file.size) throw Error();
    s.parts.push(msg);
    s.bytes += msg.byteLength;
    report(s);
    return;
  }
  if (msg !== 'end' || s.offset !== file.size) throw Error();
  const blob = new Blob(s.parts);
  if(native){
    timeout(s,65000);
    try {await native.save(blob,file.name)}
    catch {if(active===s) finish(t('保存失败，请检查接收目录','Save failed. Check the destination.'));return}
    if(active!==s) return;
  }
  record(file.name,false,native?null:blob);
  s.parts = [];
  s.offset = 0;
  if (++s.index === s.files.length) {
    s.channel.send('done');
    // The sender closes after receiving our acknowledgement.
    s.complete = true;
    $('cancel').hidden=true;
    status(native?t('已保存到接收目录','Saved to destination'):t('已接收，请下载保存','Received. Download to save.'));
    clearTimeout(s.timer);
    s.timer = setTimeout(() => { if (s === active) finish($('transferStatus').textContent,true); }, 1800);
  }
}

function bind(s,ch) {
  s.channel = ch;
  ch.binaryType = 'arraybuffer';
  ch.bufferedAmountLowThreshold = 1024*1024;
  const fail = () => { if (s === active) finish(failure); };
  ch.onclose = () => s.complete && s === active ? finish($('transferStatus').textContent,true) : fail();
  ch.onerror = fail;
  ch.onopen = () => {
    if (!s.sending || active !== s) return;
    try {
      ch.send(JSON.stringify(s.files.map(f=>({name:f.name,size:f.blob.size}))));
      status(t('等待对方接收…','Waiting for acceptance…'));
      timeout(s,90000);
    } catch { fail(); }
  };
  let chain=Promise.resolve();
  ch.onmessage = ({data}) => chain=chain.then(async () => {
    if (active !== s) return;
    try {
      if (data === 'cancel') return finish(t('对方已取消','Canceled by peer'));
      if (!s.sending) return await receive(s,data);
      if (data === 'accept' && !s.since) await pump(s);
      else if (data === 'done') finish(t('发送完成，接收端已确认','Transfer complete · receiver confirmed'),true);
    } catch { fail(); }
  });
}

function cancel() {
  if (active?.channel?.readyState === 'open') active.channel.send('cancel');
  if (!active || active.sending) jobs = [];
  finish(t('已取消','Canceled'));
}

function select(items) {
  if (active) return;
  jobs = items;
  render();
  status(items.length ? t('已选','Selected')+' · '+items.length : '');

}

function init(onToast) {
  toast = onToast;
  window.addEventListener('cloud-written',()=>{
    if(room && ready && !guest) room.send({type:'broadcast',event:'recent',payload:{}}).catch(()=>{});
  });
  mode(sessionStorage.getItem('zsend-mode') === 'cloud');
  $('cloudTab').onclick = () => mode(true);
  $('directTab').onclick = () => mode(false);
  let touchStart=null;
  document.addEventListener('touchstart',event=>{
    if(event.touches.length!==1 || !(event.target instanceof Element) || event.target.closest('button,input,textarea,select,dialog,[data-no-swipe]')){touchStart=null;return}
    touchStart={x:event.touches[0].clientX,y:event.touches[0].clientY,cloud:$('cloud').hidden===false};
  },{passive:true});
  document.addEventListener('touchend',event=>{
    if(!touchStart)return;
    const dx=event.changedTouches[0].clientX-touchStart.x,dy=event.changedTouches[0].clientY-touchStart.y;
    if(Math.abs(dx)>72 && Math.abs(dx)>Math.abs(dy)*1.35) mode(dx<0);
    touchStart=null;
  },{passive:true});
  $('choose').onclick = () => $('directFiles').click();
  $('chooseDir').onclick = () => 'webkitdirectory' in $('directDir') ? $('directDir').click() : toast(t('请先压缩为 ZIP','Zip the folder first'));
  for (const input of [$('directDir'),$('directFiles')]) input.onchange = () => {
    select(fromPicker(input.files));
    input.value = '';
  };
  for (const type of ['dragover','drop','dragleave','paste']) document.addEventListener(type, event => {
    if ($('direct').hidden) return;
    if (type !== 'paste') event.preventDefault();
    $('pad').classList.toggle('drag',type==='dragover');
    if (document.querySelector('dialog[open]')) return;
    if (type==='paste' && event.clipboardData.files.length) select(fromPicker(event.clipboardData.files));
    if (type==='drop') {
      try { select(fromDrop(event.dataTransfer)); } catch (error) { toast(error.message); }
    }
  });
  $('send').onclick = send;
  $('cancel').onclick = cancel;
  $('dismissStatus').onclick=()=>status('');
  $('clearTransfers').onclick=()=>discard($('received'));
  $('accept').onclick = () => accept(false);
  $('incoming').onclose = () => { if (active && !active.sending && !active.accepted) cancel(); };
  connect(null,null);
}

function accept(auto) {
    const s = active;
    if (!s) return;
    Object.assign(s,{accepted:true,parts:[],offset:0,since:performance.now()});
    if(!auto){
      native?.accept(s.lan);
      $('incoming').close();
      mode(false);
    }
    timeout(s);
    s.channel.send('accept');
}

export const direct = {init,attach,invite,pairing,connect,select,busy:()=>!!active,unsaved:()=>jobs.length || !!$('received').querySelector('[data-temporary]')};
