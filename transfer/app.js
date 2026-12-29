import {direct} from './direct.js?v=z140';
import {t, english, localize} from './locale.js?v=z140';
import * as store from './store.js?v=z140';
import {fromPicker, fromDrop, download} from './files.js?v=z1';

const $ = id => document.getElementById(id);
const filters = document.querySelectorAll('[data-kind]');
const dialogs = document.querySelectorAll('dialog');
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
let auth, user = null, pendingAction, toastTimeout, searchTimeout;
let kind = '', limit = store.pageSize, request = 0, lastResult = '';
let uploading = false, saving = false, registering = false, refreshing = false;
let deletion = null, preview = null;
let uploadItems = [], uploadPending = [], uploadRunner = null, uploadCycle = 0;
const uploadControllers = new Set();

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}

function button(label, glyph, action) {
  const el = document.createElement('button');
  el.className = 'plain square';
  el.type = 'button';
  el.title = label;
  el.setAttribute('aria-label', label);
  el.dataset.action = action;
  el.append(icon(glyph));
  return el;
}

function toast(message) {
  clearTimeout(toastTimeout);
  const el = $('toast');
  (document.querySelector('dialog[open]') || document.body).append(el);
  el.hidden = false;
  el.textContent = message;
  toastTimeout = setTimeout(() => { el.hidden = true; }, 3400);
}

function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('themeBtn').replaceChildren(icon(dark ? 'sun' : 'moon'));
}

function updateCount() {
  $('count').textContent = !$('note').value ? '' : Array.from($('note').value).length.toLocaleString(document.documentElement.lang) + t(' 字');
}

function setAuthMode(signup) {
  registering = signup;
  $('authTitle').textContent = signup ? t('注册ZSend') : t('登录ZSend');
  $('password').autocomplete = signup ? 'new-password' : 'current-password';
  $('inviteLabel').hidden = !signup;
  $('invite').required = signup;
  $('submitAuth').textContent = signup ? t('使用邀请码注册') : t('登录');
  $('switchAuth').textContent = signup ? t('已有账号，返回登录') : t('使用邀请码注册');
  $('authError').textContent = '';
}

function login(action) {
  if (!auth) return toast(t('云端组件未加载，请检查网络并刷新。'));
  pendingAction = action;
  setAuthMode(false);
  $('authHint').textContent = action
    ? t('登录后将继续保存刚才的内容。可使用现有的作曲机会账号。')
    : t('与「作曲机会」和 QE Listening 共用账号。');
  $('auth').showModal();
}

async function authenticate(event) {
  event.preventDefault();
  const credentials = {email: $('email').value.trim(), password: $('password').value};
  const submit = $('submitAuth');
  submit.disabled = $('switchAuth').disabled = true;
  $('authError').textContent = '';
  try {
    const {data, error} = registering
      ? await auth.signUp({...credentials, options: {data: {invite_code: $('invite').value.trim()}}})
      : await auth.signInWithPassword(credentials);
    if (error) throw error;
    if (!data.session) {
      setAuthMode(false);
      $('authError').textContent = t('请查看邮箱并完成验证，然后返回登录。');
      return;
    }
    const action = $('auth').open && pendingAction;
    sessionChanged(data.user);
    if (action) action();
  } catch (error) {
    $('authError').textContent = error.code === 'email_not_confirmed'
      ? t('请先验证邮箱。')
      : error.status === 429 ? t('操作过于频繁，请稍后重试。')
      : registering ? t('注册失败，请检查邀请码、邮箱和密码是否有效。') : t('登录失败，请检查邮箱、密码和网络。');
  } finally {
    submit.disabled = $('switchAuth').disabled = false;
  }
}

function sessionChanged(next) {
  if (next?.id === user?.id) return;
  if(user && next?.id!==user.id){for(const controller of uploadControllers)controller.abort();for(const item of uploadPending)item.state='canceled';uploadPending=[];drawUploads()}
  request++;
  refreshing = false;
  clearTimeout(searchTimeout);
  if (user) {
    $('note').value = '';
    updateCount();
  }
  user = next;
  window.dispatchEvent(new Event('account-change'));
  direct.connect(store.client(), user);
  for (const el of dialogs) if (el.open) el.close();
  pendingAction = deletion = preview = null;
  $('fullText').textContent = $('deleteName').textContent = $('loadError').textContent = '';
  $('accountBtn').querySelector('span').textContent = user?.email?.split('@')[0] || t('登录');
  $('userEmail').textContent = user?.email || '';
  $('sync').textContent = user ? t('仅自己可见 · 自动同步') : t('内容仅自己可见');
  $('items').replaceChildren();
  lastResult = '';
  $('empty').hidden = false;
  $('loginBtn').hidden = !!user;
  $('clearAll').hidden = $('more').hidden = true;
  $('emptyMessage').textContent = user ? t('正在读取…') : t('登录后查看已保存的内容');
  $('reload').classList.remove('busy');
  resetFilters();
  if (user) refresh();
}

async function logout() {
  $('logout').disabled = true;
  try {
    const {error} = await auth.signOut({scope: 'local'});
    if (error) throw error;
    sessionChanged(null);
    toast(t('已在此设备退出登录'));
  } catch {
    toast(t('退出失败，请检查网络并重试。'));
  } finally {
    $('logout').disabled = false;
  }
}

function formatSize(bytes) {
  let size = Number(bytes) || 0, unit = 0;
  while (size >= 1024 && unit < 4) { size /= 1024; unit++; }
  return Number(size.toFixed(1)) + ' ' + ['B','KB','MB','GB','TB'][unit];
}

function renderItem(item) {
  const row = document.createElement('article');
  const type = ['folder','text'].includes(item.kind) ? item.kind : 'file';
  const text = type === 'text';
  const title = item.title || t('未命名');
  row.className = 'item ' + type;
  const tile = document.createElement('span');
  tile.className = text ? 'tile purple' : 'tile';
  tile.append(icon(text ? 'note' : type));
  const details = document.createElement('div');
  details.className = 'details';
  const name = document.createElement('button');
  name.className = 'plain name';
  name.title = (text ? t('查看全文') : t('下载')) + ' · ' + title;
  name.textContent = title;
  name.dataset.action = text ? 'view' : 'download';
  const metadata = document.createElement('p');
  metadata.className = 'muted';
  const date = new Date(item.created_at).toLocaleString(document.documentElement.lang, {
    year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'
  });
  const label = text ? item.item_count + t(' 字') : (type === 'folder' ? item.item_count + t(' 个文件 · ZIP · ') : '') + formatSize(item.bytes);
  metadata.textContent = label + ' · ' + date;
  details.append(name, metadata);
  row.append(tile, details);
  if (text) row.append(button(t('复制全文'), 'copy', 'copy'));
  row.append(button(type === 'folder' ? t('下载 ZIP') : t('下载'), 'download', 'download'), button(t('删除'), 'trash', 'delete'));
  row.addEventListener('click', event => {
    const btn = event.target.closest('button');
    if (!btn) return;
    if (btn.dataset.action === 'delete') confirmDeletion([item], false);
    else openItem(item, btn);
  });
  return row;
}

function setKind(value) {
  kind = value;
  limit = store.pageSize;
  for (const btn of filters) btn.setAttribute('aria-pressed', String(btn.dataset.kind === value));
}

function resetFilters() {
  setKind('');
  $('search').value = '';
}

async function refresh(manual = false) {
  if (!user) return;
  const id = ++request;
  refreshing = true;
  const search = $('search').value.trim();
  if (manual) $('reload').classList.add('busy');
  try {
    const {items, more} = await store.list({kind, search, limit});
    if (id !== request) return;
    const result = JSON.stringify(items);
    if (result !== lastResult) {
      $('items').replaceChildren(...items.map(renderItem));
      lastResult = result;
    }
    if (preview && !more && !kind && !search && !items.some(item => item.id === preview.item.id)) {
      $('preview').close();
      toast(t('这条文本已被删除'));
    }
    $('loadError').textContent = '';
    $('empty').hidden = !!items.length;
    $('clearAll').hidden = !(items.length || kind || search);
    $('emptyMessage').textContent = kind || search ? t('没有匹配的内容') : t('还没有保存的内容');
    $('more').hidden = !more;
    $('sync').textContent = t('仅自己可见 · 自动同步');
    if (manual) toast(t('已刷新'));
  } catch {
    if (id !== request) return;
    $('loadError').textContent = t('未能同步最新内容，请检查网络后刷新。');
    $('empty').hidden = true;
    $('sync').textContent = t('同步中断');
  } finally {
    if (id === request) {
      refreshing = false;
      $('reload').classList.remove('busy');
    }
  }
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t('已复制全文'));
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('fullText'));
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    toast(t('请手动复制选中的文字'));
  }
}

function fileName(item) {
  if (item.kind === 'text') return t('ZSend-') + item.created_at.slice(0, 10) + '.txt';
  return (item.title || t('未命名')) + (item.kind === 'folder' ? '.zip' : '');
}

async function openItem(item, btn) {
  const owner = user;
  btn.disabled = true;
  try {
    const blob = await store.read(item);
    if (owner !== user) return;
    if (btn.dataset.action === 'download') return download(blob, fileName(item));
    const text = await blob.text();
    if (owner !== user) return;
    if (btn.dataset.action === 'copy') {
      try {
        await navigator.clipboard.writeText(text);
        return toast(t('已复制全文'));
      } catch { /* Some browsers require a fresh user gesture after a download. */ }
    }
    preview = {item, blob};
    $('fullText').textContent = text;
    $('preview').showModal();
  } catch {
    if (owner === user) toast(t('读取失败，内容可能已删除。请刷新重试。'));
  } finally { btn.disabled = false; }
}

function confirmDeletion(records, all) {
  deletion = records;
  const size = formatSize(records.reduce((sum, record) => sum + Number(record.bytes), 0));
  $('deleteTitle').textContent = all ? t('清空全部 ') + records.length + t(' 条内容？') : t('删除这条内容？');
  $('deleteName').textContent = all
    ? t('共 ') + size + t('，包含此账号中转站内的所有文本、文件和文件夹，包括未显示的记录。')
    : records[0].title + '（' + size + '）';
  $('deleteError').textContent = '';
  $('deleteBtn').textContent = all ? t('确认清空全部') : t('确认删除');
  $('confirm').showModal();
  $('confirm').querySelector('[data-close]').focus();
}

async function clearAll() {
  const owner = user;
  $('clearAll').disabled = true;
  try {
    const records = await store.snapshot();
    if (user !== owner) return;
    if (records.length) confirmDeletion(records, true);
    else { toast(t('中转站已是空的')); refresh(); }
  } catch { toast(t('未能读取全部记录，请刷新后重试。')); }
  finally { $('clearAll').disabled = false; }
}

async function deleteRecords() {
  const owner = user;
  const records = deletion;
  if (!records || !owner) return;
  const buttons = $('confirm').querySelectorAll('button');
  for (const btn of buttons) btn.disabled = true;
  $('deleteError').textContent = t('正在删除…');
  try {
    await store.remove(records, () => owner === user);
    if (owner !== user) return;
    $('confirm').close();
    toast(t('已从云端删除 ') + records.length + t(' 条内容'));
  } catch {
    $('deleteError').textContent = t('部分内容可能尚未删除，列表已请求刷新。请检查后重试。');
  } finally {
    for (const btn of buttons) btn.disabled = false;
    if (user === owner) refresh();
  }
}

function saveError(error) {
  if (Number(error.statusCode) === 413 || /too large|exceeded.*size/i.test(error.message)) {
    return t('超出云端的上传大小限制。');
  }
  return t('请检查网络、登录状态和云端剩余空间。');
}

async function saveNote() {
  const text = $('note').value;
  if (saving) return;
  if (!text.trim()) { $('note').focus(); return toast(t('请先输入或粘贴文本')); }
  if (!user) return login(saveNote);
  const owner = user;
  $('saveBtn').disabled = saving = true;
  $('saveBtn').querySelector('span').textContent = t('保存中…');
  try {
    const chars = Array.from(text);
    await store.save(owner.id, {
      kind: 'text', title: chars.slice(0, 160).join('').trim() || t('文本'),
      count: chars.length, read: () => new Blob([text], {type: 'text/plain;charset=utf-8'})
    });
    if (owner !== user) return;
    if ($('note').value === text) $('note').value = '';
    updateCount();
    resetFilters();
    toast(t('文本已保存到云端'));
    refresh();
  } catch (error) {
    if (owner === user) toast(t('文本未保存。') + saveError(error));
  } finally {
    $('saveBtn').disabled = saving = false;
    $('saveBtn').querySelector('span').textContent = t('保存文本');
  }
}

function drawUploads(){
  const list=$('uploadQueue');
  list.replaceChildren();
  list.hidden=!uploadItems.length;
  for(const item of uploadItems){
    const row=document.createElement('div');row.className='upload-row';
    const name=document.createElement('span');name.className='upload-name';name.textContent=item.job.title;
    const detail=document.createElement('span');detail.className='upload-detail';
    detail.textContent=item.state==='uploading' ? Math.floor(item.loaded/Math.max(item.total,1)*100)+'%' : t(({queued:'排队中',done:'已完成',canceled:'已取消',failed:'上传失败'})[item.state] || item.state);
    const bar=document.createElement('progress');bar.max=1;bar.value=item.state==='done'?1:item.loaded/Math.max(item.total,1);
    const cancel=document.createElement('button');cancel.className='plain upload-cancel';cancel.textContent=item.state==='uploading'?t('取消'):t('移除');
    cancel.onclick=()=>{
      if(item.state==='uploading') item.controller?.abort();
      else if(item.state==='queued'){
        uploadPending=uploadPending.filter(x=>x!==item);
        item.state='canceled';
        drawUploads();
      } else {uploadItems=uploadItems.filter(x=>x!==item);drawUploads()}
    };
    row.append(name,bar,detail,cancel);list.append(row);
  }
}

async function upload(jobs) {
  if (!jobs.length) return toast(t('没有可读取的文件，请重新选择。'));
  if (!user) return login(() => upload(jobs));
  if(!uploadRunner)uploadCycle++;
  const cycle=uploadCycle;
  for(const job of jobs){const item={job,state:'queued',loaded:0,total:0,controller:null,owner:user,cycle};uploadItems.push(item);uploadPending.push(item)}
  uploading=true;drawUploads();
  if(uploadRunner)return;
  uploadRunner=(async()=>{
    async function worker(){
      while(uploadPending.length){
        const item=uploadPending.shift();
        if(item.owner!==user){item.state='canceled';drawUploads();continue}
        item.controller=new AbortController();uploadControllers.add(item.controller);
        item.state='uploading';drawUploads();
        let progressPaint=0;
        try{
          await store.save(item.owner.id,item.job,{signal:item.controller.signal,onProgress:(loaded,total)=>{
            item.loaded=loaded;item.total=total;
            if(loaded===total || performance.now()-progressPaint>100){progressPaint=performance.now();drawUploads()}
          }});
          item.state='done';item.loaded=item.total||item.loaded;
        }catch(error){
          item.state=error.name==='AbortError'?'canceled':'failed';
          item.error=error.name==='Error'?error.message:saveError(error);
        }finally{uploadControllers.delete(item.controller);item.controller=null;drawUploads()}
      }
    }
    await Promise.all(Array.from({length:3},worker));
  })().finally(()=>{
    uploadRunner=null;uploading=false;
    const batch=uploadItems.filter(x=>x.cycle===cycle);
    const done=batch.filter(x=>x.state==='done').length;
    const failed=batch.filter(x=>x.state==='failed').length;
    if(done){resetFilters();refresh()}
    if(done||failed)toast(failed?t('已上传 ')+done+' / '+batch.length+t(' 项。')+batch.find(x=>x.state==='failed')?.error:t('已上传 ')+done+t(' 项'));
  });
}

function wireUploads() {
  for (const id of ['files', 'folders']) {
    $(id).addEventListener('change', event => {
      const jobs = fromPicker(event.target.files);
      event.target.value = '';
      upload(jobs);
    });
  }
  $('fileBtn').onclick = () => $('files').click();
  $('folderBtn').onclick = () => {
    if ('webkitdirectory' in $('folders')) $('folders').click();
    else toast(t('此浏览器无法选择文件夹，请先压缩为 ZIP。'));
  };
  document.addEventListener('dragover', event => {
    if (!$('direct').hidden || !event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (!document.querySelector('dialog[open]')) $('uploads').classList.add('drag');
  });
  document.addEventListener('dragleave', event => {
    if (!event.relatedTarget) $('uploads').classList.remove('drag');
  });
  document.addEventListener('drop', event => {
    $('uploads').classList.remove('drag');
    if (!$('direct').hidden || !event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    if (document.querySelector('dialog[open]')) return;
    try { upload(fromDrop(event.dataTransfer)); }
    catch (error) { toast(error.message); }
  });
  document.addEventListener('paste', event => {
    if (document.querySelector('dialog[open]') || event.target.tagName === 'INPUT') return;
    if (!$('direct').hidden) return;
    const data = event.clipboardData;
    if (data.files.length) {
      event.preventDefault();
      upload(fromPicker(data.files));
    } else if (event.target !== $('note') && data.getData('text/plain')) {
      event.preventDefault();
      insertText(data.getData('text/plain'));
    }
  });
}

function insertText(value) {
  const note = $('note');
  note.focus();
  if (value) {
    note.setRangeText(value, note.selectionStart, note.selectionEnd, 'end');
    updateCount();
  } else toast(t('剪贴板中没有可粘贴的文本'));
}

function init() {
  localize();
  direct.init(toast);
  $('language').textContent = english ? '中文' : 'EN';
  $('language').onclick = () => {
    if (direct.busy() || uploading || saving) return toast(t('请等待传输结束','Wait for transfers to finish'));
    if (direct.unsaved() && !confirm(t('切换语言将清除临时文件，继续？','Switching languages clears temporary files. Continue?'))) return;
    sessionStorage.setItem('zsend-draft', $('note').value);
    localStorage.setItem('zsend-language', english ? 'zh' : 'en');
    location.reload();
  };
  $('note').value = sessionStorage.getItem('zsend-draft') || '';
  sessionStorage.removeItem('zsend-draft');
  updateCount();
  let theme;
  try { theme = localStorage.getItem('transfer-theme'); } catch {}
  setTheme(theme ? theme === 'dark' : true);
  $('themeBtn').onclick = () => {
    setTheme(document.documentElement.dataset.theme !== 'dark');
    try { localStorage.setItem('transfer-theme', document.documentElement.dataset.theme); } catch {}
  };
  for (const el of dialogs) {
    const close = button(t('关闭'), 'close', 'close');
    close.classList.add('close');
    el.append(close);
    el.addEventListener('click', event => {
      if (event.target.closest('[data-close], .close')) el.close();
    });
    el.addEventListener('close', () => {
      if (el.contains($('toast'))) $('toast').hidden = true;
    });
  }
  $('auth').onclose = () => { pendingAction = null; $('authForm').reset(); };
  $('confirm').oncancel = event => { if ($('deleteBtn').disabled) event.preventDefault(); };
  $('confirm').onclose = () => { deletion = null; $('deleteName').textContent = ''; };
  $('preview').onclose = () => { preview = null; $('fullText').textContent = ''; };
  $('helpBtn').onclick = () => $('help').showModal();
  $('loginBtn').onclick = () => login();
  $('accountBtn').onclick = () => user ? $('account').showModal() : login();
  $('authForm').onsubmit = authenticate;
  $('switchAuth').onclick = () => setAuthMode(!registering);
  $('logout').onclick = logout;
  $('saveBtn').onclick = saveNote;
  $('note').oninput = updateCount;
  if (isMac) $('modifier').textContent = '⌘';
  $('note').onkeydown = event => {
    if (event.key === 'Enter' && !event.isComposing && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      saveNote();
    }
  };
  $('pasteBtn').onclick = async () => {
    try { insertText(await navigator.clipboard.readText()); }
    catch {
      $('note').focus();
      toast(t('无法访问剪贴板，请在文本框内手动粘贴。'));
    }
  };
  wireUploads();
  $('toolsToggle').onclick=()=>{
    const tools=$('historyTools');
    tools.hidden=!tools.hidden;
    $('toolsToggle').setAttribute('aria-expanded',String(!tools.hidden));
    if(tools.hidden && kind) setKind('');
  };
  $('reload').onclick = () => user ? refresh(true) : login();
  for (const btn of filters) btn.onclick = () => {
    setKind(btn.dataset.kind);
    refresh();
  };
  $('search').oninput = () => {
    limit = store.pageSize;
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => refresh(), 250);
  };
  $('more').onclick = () => { limit += store.pageSize; refresh(); };
  $('copyText').onclick = () => copy($('fullText').textContent);
  $('saveFile').onclick = () => download(preview.blob, fileName(preview.item));
  $('clearAll').onclick = clearAll;
  $('deleteBtn').onclick = deleteRecords;
  if (!window.supabase) {
    $('loadError').textContent = t('未能加载云端组件，请检查网络并刷新。');
    return;
  }
  auth = store.connect(sessionChanged);
  direct.pairing(store.client());
  const sync = () => { if (!document.hidden && !$('cloud').hidden && !refreshing) refresh(); };
  $('cloudTab').addEventListener('click', sync);
  window.addEventListener('focus', sync);
  window.addEventListener('online', sync);
  document.addEventListener('visibilitychange', sync);
  setInterval(sync, 6000);
}

document.addEventListener('DOMContentLoaded', init);

// Used only by the bundled desktop entry.
export const currentUser=()=>user;
export {fileName, upload as desktopUpload, toast as desktopToast};
export const desktopBusy = () => uploading || saving;

// Keep panel uploads separate from the main editor's draft.
export async function quickSave(input) {
  if (!user) {
    if (!document.querySelector('dialog[open]')) login();
    return 'login';
  }
  const owner = user;
  let job;
  if (typeof input === 'string') {
    if (!input.trim()) return 'error';
    const chars = Array.from(input);
    job = {kind:'text', title:chars.slice(0,160).join('').trim() || t('文本'),
      count:chars.length, read:()=>new Blob([input],{type:'text/plain;charset=utf-8'})};
  } else {
    [job] = fromPicker([input]);
  }
  try {
    await store.save(owner.id,job);
    if (user === owner) refresh();
    return 'ok';
  } catch { return 'error'; }
}
