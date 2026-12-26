import {t} from './locale.js';
import {fromPicker, fromDrop, download} from './files.js?v=z1';

const $ = id => document.getElementById(id);
const id = crypto.randomUUID();
const ua = navigator.userAgent;
const phone = /Android|iPhone|iPad/.test(ua);
const model = ['iPhone','iPad','Android','Windows','Mac','Linux'].find(x => ua.includes(x)) || 'Web';
const name = model + ' · ' + id.slice(0,4).toUpperCase();
let room, db, login, toast, selected, active, ready;
let peers = [], jobs = [];

function mode(cloud) {
  $('direct').hidden = cloud;
  $('cloud').hidden = !cloud;
  $('cloudTab').setAttribute('aria-pressed', cloud);
  $('directTab').setAttribute('aria-pressed', !cloud);
  sessionStorage.setItem('zsend-mode', cloud ? 'cloud' : 'direct');
}

function render() {
  const rack = $('devices');
  rack.replaceChildren();
  const visible = peers.length ? peers : [{name:t('电脑','Computer')},{phone:true,name:t('手机','Phone')}];
  for (const peer of visible) {
    const el = document.createElement('button');
    el.className = 'device';
    el.disabled = !peer.id || !!active;
    el.setAttribute('aria-pressed', !!peer.id && selected === peer.id);
    el.innerHTML = peer.phone
      ? '<svg viewBox="0 0 60 120"><rect x="3" y="3" width="54" height="114" rx="10"/><path d="M24 11h12"/></svg>'
      : '<svg viewBox="0 0 210 130"><path d="M14 117V11q0-7 7-7h168q7 0 7 7v106M2 117h206q0 10-10 10H12q-10 0-10-10Z"/></svg>';
    const label = document.createElement('span');
    label.textContent = peer.name;
    el.append(label);
    el.onclick = () => { selected = peer.id; render(); };
    rack.append(el);
  }
  $('send').disabled = !!active || !jobs.length || !selected || !ready;
  $('cancel').hidden = !active && !jobs.length;
  $('pickTitle').textContent = jobs.length ? jobs[0].title + (jobs.length > 1 ? ' +'+(jobs.length-1) : '') : t('拖放文件到这里');
}

function status(text, fraction) {
  $('transferStatus').textContent = text;
  $('bar').hidden = fraction == null;
  $('percent').textContent = fraction == null ? '' : Math.floor(fraction*100)+'%';
  $('bar').value = fraction || 0;
}

function connect(client, user) {
  if (room) db.removeChannel(room);
  if (active) finish('');
  room = selected = null;
  ready = false;
  peers = [];
  db = client;
  if (!user) {
    jobs = [];
    status('');
    $('received').replaceChildren();
    $('connection').replaceChildren();
    const btn = document.createElement('button');
    btn.className = 'link';
    btn.textContent = t('登录后连接设备','Sign in to connect devices');
    btn.onclick = login;
    $('connection').append(btn);
    return render();
  }
  render();
  $('connection').textContent = t('正在连接…','Connecting…');
  const channel = room = db.channel('zsend:'+user.id, {
    config:{private:true, presence:{key:id}, broadcast:{ack:true}}
  });
  channel.on('presence',{event:'sync'}, () => {
    if (room !== channel) return;
    peers = Object.entries(channel.presenceState()).filter(([key]) => key !== id)
      .map(([key,[p]]) => ({id:key, name:String(p?.name || 'Web').slice(0,32), phone:p?.phone}));
    if (!peers.some(p => p.id === selected)) selected = peers[0]?.id;
    $('connection').textContent = name + ' · ' + (peers.length
      ? t('选择接收设备','Choose a receiver')
      : t('在同一网络的另一台设备登录此账号','Sign in on another device on this network'));
    render();
  }).on('broadcast',{event:'signal'}, ({payload}) => {
    if (room === channel && payload?.to === id) signal(payload);
  }).subscribe(async state => {
    if (room !== channel) return;
    ready = state === 'SUBSCRIBED';
    render();
    if (ready && await channel.track({name,phone}) === 'ok') return;
    if (room === channel) $('connection').textContent = t('配对服务已断开，正在重连…','Pairing disconnected. Reconnecting…');
  });
}

function notify(session, data) {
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
    if (success && old.sending) jobs = [];
  }
  status(message, success ? 1 : undefined);
  render();
}

const failure = t('无法直连，请检查两端是否在同一局域网并保持页面打开。','Could not connect. Keep both pages open on the same LAN.');
function timeout(s, ms=45000) {
  clearTimeout(s.timer);
  s.timer = setTimeout(() => { if (s === active) finish(t('连接超时。','Timed out. ')+failure); }, ms);
}

function start(peer, sid, sending) {
  const pc = new RTCPeerConnection({iceServers:[]});
  const s = active = {pc, peer, sid, sending, index:0, total:0, bytes:0};
  pc.onconnectionstatechange = () => {
    if (s === active && pc.connectionState === 'failed') finish(failure);
  };
  if (sending) bind(s, pc.createDataChannel('files'));
  else pc.ondatachannel = e => bind(s, e.channel);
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
      const timer = setTimeout(resolve, 4000);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
      };
    });
  }
  if (s !== active) return;
  const {type,sdp} = pc.localDescription;
  if (!sdp.includes('a=candidate:')) return finish(t('浏览器未提供可用的本地连接，请检查网络权限或更换浏览器。','No local network candidates. Check browser permissions or try another browser.'));
  if (await notify(s,{desc:{type,sdp}}) !== 'ok' && active === s) finish(failure);
}

async function signal({desc,from,sid,busy}) {
  let s = active;
  try {
    if (desc?.type === 'offer') {
      if (s || document.querySelector('dialog[open]')) return notify({peer:from,sid},{busy:true});
      s = start(from,sid,false);
      await s.pc.setRemoteDescription(desc);
      if (active === s) await describe(s);
    } else if (s && s.peer === from && s.sid === sid) {
      if (busy) return finish(t('对方正忙','Receiver busy'));
      if (desc?.type === 'answer' && s.sending) await s.pc.setRemoteDescription(desc);
    }
  } catch { if (s === active) finish(failure); }
}

async function send() {
  if (active || !selected || !jobs.length) return;
  let s;
  try {
    s = start(selected,crypto.randomUUID(),true);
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
  const chunk = 16384;
  s.since = performance.now();
  for (const {blob} of s.files) {
    const blockSize = 1024 * 1024;
    let block;
    for (let pos=0; pos<blob.size; pos+=chunk) {
      if (ch.bufferedAmount > 2**20) {
        await new Promise(resolve => {
          const resume = () => {
            ch.removeEventListener('close', resume);
            ch.removeEventListener('bufferedamountlow', resume);
            resolve();
          };
          ch.addEventListener('bufferedamountlow', resume);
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

function receive(s, msg) {
  if (!s.files) {
    const files = JSON.parse(msg);
    if (!Array.isArray(files) || !files.length || !files.every(f => typeof f.name==='string' && Number.isSafeInteger(f.size) && f.size>=0)) throw Error();
    s.files = files;
    s.total = files.reduce((n,f) => n+f.size,0);
    $('offerInfo').textContent = (peers.find(p=>p.id===s.peer)?.name || 'ZSend')+' · '+(s.total/1048576).toFixed(2)+' MB\n'+files.map(f=>f.name).join('\n');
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
  const btn = document.createElement('button');
  btn.textContent = t('下载')+' · '+file.name;
  btn.onclick = () => download(blob,file.name);
  $('received').append(btn);
  s.parts = [];
  s.offset = 0;
  if (++s.index === s.files.length) {
    s.channel.send('done');
    // The sender closes after receiving our acknowledgement.
    s.complete = true;
    status(t('已接收，请下载保存','Received. Download to save.'),1);
    clearTimeout(s.timer);
    s.timer = setTimeout(() => { if (s === active) finish($('transferStatus').textContent,true); }, 1800);
  }
}

function bind(s,ch) {
  s.channel = ch;
  ch.binaryType = 'arraybuffer';
  ch.bufferedAmountLowThreshold = 262144;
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
  ch.onmessage = async ({data}) => {
    if (active !== s) return;
    try {
      if (data === 'cancel') return finish(t('对方已取消','Canceled by peer'));
      if (!s.sending) return receive(s,data);
      if (data === 'accept' && !s.since) await pump(s);
      else if (data === 'done') finish(t('发送完成','Sent'),true);
    } catch { fail(); }
  };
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
  if (!room && items.length) login();
}

function init(onLogin, onToast) {
  login = onLogin;
  toast = onToast;
  mode(sessionStorage.getItem('zsend-mode') === 'cloud');
  $('cloudTab').onclick = () => mode(true);
  $('directTab').onclick = () => mode(false);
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
  $('accept').onclick = () => {
    const s = active;
    if (!s) return;
    Object.assign(s,{accepted:true,parts:[],offset:0,since:performance.now()});
    $('incoming').close();
    mode(false);
    timeout(s);
    s.channel.send('accept');
  };
  $('incoming').onclose = () => { if (active && !active.sending && !active.accepted) cancel(); };
  connect(null,null);
}

export const direct = {init,connect,select,busy:()=>!!active,unsaved:()=>jobs.length || $('received').childElementCount};
