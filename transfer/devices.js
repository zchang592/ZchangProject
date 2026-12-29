import {privateAddresses} from './routes.js?v=z140';
import {t} from './locale.js';

// UI preferences only. Browser presence IDs never confer auto-accept rights.
// Optional peer addresses are session-only and never sent to the pairing service.
const manual=new Map();
export function peerIP(id){return manual.get(id)}
const saved = new Map(JSON.parse(localStorage.getItem('zsend-device-labels') || '[]'));
const persist = () => localStorage.setItem('zsend-device-labels',JSON.stringify([...saved]));
export function browserKey(scope) {
  const key='zsend-browser-'+scope;
  if(!localStorage.getItem(key)) localStorage.setItem(key,crypto.randomUUID());
  return localStorage.getItem(key);
}
function identity(p){return p.lan?'lan:'+p.pub:'web:'+p.key}
export function display(p) {
  const prefs=saved.get(identity(p));
  return {...p,alias:prefs?.alias || '',star:p.lan?p.star:!!prefs?.star};
}
function update(peer,values){
  const key=identity(peer);
  const prefs={...saved.get(key),...values};
  if(prefs.alias || prefs.star) saved.set(key,prefs);
  else saved.delete(key);
  persist();
}
function button(text,action){
  const node=document.createElement('button');
  node.type='button';
  node.textContent=text;
  node.onclick=action;
  return node;
}
function rename(peer,render){
  const dialog=document.createElement('dialog');
  dialog.className='nickname';
  const label=document.createElement('label');
  label.textContent=t('设备昵称','Device nickname')+' · '+peer.name;
  const input=document.createElement('input');
  input.maxLength=30;
  input.placeholder=t('例如：书房的电脑','e.g. Office Mac');
  input.value=peer.alias;
  label.append(input);
  const address=document.createElement('input');
  address.placeholder='LAN / VPN IPv4';
  address.value=manual.get(peer.id)||'';
  address.inputMode='decimal';
  const network=document.createElement('label');
  network.className='peerIP';
  network.hidden=!!peer.lan;
  network.textContent=t('对方的局域网或 VPN IPv4（可选）','Peer LAN or VPN IPv4 (optional)');
  const hint=document.createElement('small');
  hint.textContent=t('两端用网页且 VPN 影响直连时，填对方可路由的局域网或 VPN IPv4，仅本次连接使用。VPN 需要允许设备互通。','If VPN affects browser pairing, enter the peer’s reachable LAN or VPN IPv4 for this session. The VPN must permit device routing.');
  network.append(address,hint);
  const actions=document.createElement('div');
  actions.className='actions';
  function save(){
    const ip=address.value.trim();
    if(ip && !privateAddresses([ip]).length){
      address.setCustomValidity(t('请输入可路由的局域网或 VPN IPv4 地址','Enter a reachable LAN or VPN IPv4 address'));
      address.reportValidity();
      return;
    }
    if(ip) manual.set(peer.id,ip); else manual.delete(peer.id);
    update(peer,{alias:input.value.trim()});
    dialog.close();
    render();
  }
  const apply=button(t('保存','Save'),save);
  apply.className='primary';
  actions.append(button(t('重置','Reset'),()=>{input.value='';address.value='';save()}),button(t('取消','Cancel'),()=>dialog.close()),apply);
  input.onkeydown=e=>{if(e.key==='Enter' && !e.isComposing)save()};
  address.oninput=()=>address.setCustomValidity('');
  address.onkeydown=input.onkeydown;
  dialog.append(label,network,actions);
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  input.select();
}
export function deviceList(rack,peers,selected,busy,choose,adapter,render){
  const offset=rack.scrollTop;
  rack.replaceChildren();
  if(!peers.length){
    const empty=document.createElement('p');
    empty.textContent=adapter ? (adapter.enabled()?t('正在查找局域网设备…','Looking for LAN devices…'):t('局域网发现已关闭','LAN discovery is off')) : t('暂无在线设备','No devices online');
    rack.append(empty);
  }
  for(const peer of peers){
    const row=document.createElement('div');
    row.className='peerRow';
    const pick=button('',()=>choose(peer.id));
    pick.className='peerPick';
    pick.disabled=busy;
    pick.setAttribute('aria-pressed',peer.id===selected);
    const label=document.createElement('strong'),detail=document.createElement('small');
    label.textContent=peer.alias || peer.name;
    const via=peer.lan?t('局域网','LAN')+' · '+peer.ip:(manual.get(peer.id)||t('在线配对','Paired online'));
    detail.textContent=peer.lan && peer.alias ? peer.name+' · '+peer.ip : (peer.alias?peer.name+' · ':'')+via;
    pick.title=peer.name+' · '+via;
    pick.append(label,detail);
    const star=button(peer.star?'★':'☆',()=>{
      if(peer.lan) adapter.star(peer);
      else {update(peer,{star:!peer.star});render()}
    });
    star.className='peerStar';
    star.title=peer.star?t('取消收藏','Remove favorite'):t('收藏','Favorite');
    star.setAttribute('aria-label',star.title+' '+label.textContent);
    star.setAttribute('aria-pressed',peer.star);
    const edit=button(peer.lan?t('昵称','Rename'):t('编辑','Edit'),()=>rename(peer,render));
    edit.className='peerEdit';
    row.append(pick,star,edit);
    rack.append(row);
  }
  rack.scrollTop=offset;
}
