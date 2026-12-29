import {t} from './locale.js';
const url = 'https://skneweesbyybsuggsvyw.supabase.co';
const key = 'sb_publishable_kEhNeMVS8C5BwZZk8Tg1Tw_E_OBjt9K';
const bucket = 'private-transfers';
let db;
export const client = () => db;

export function connect(onSession) {
  db = window.supabase.createClient(url, key, {auth: {detectSessionInUrl: false}});
  db.auth.onAuthStateChange((event, session) => {
    if (['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT'].includes(event)) {
      // Don't call another Supabase API while the auth callback holds the lock.
      setTimeout(() => onSession(session?.user || null), 0);
    }
  });
  return db.auth;
}

function unwrap({data, error}) {
  if (error) throw error;
  return data;
}

function changed(){
  window.dispatchEvent(new Event('recent-change'));
  window.dispatchEvent(new Event('cloud-written'));
}
export async function save(userId, job, {signal, onProgress} = {}) {
  if (signal?.aborted) throw new DOMException('Upload canceled','AbortError');
  const blob = await job.read();
  if (signal?.aborted) throw new DOMException('Upload canceled','AbortError');
  const path = userId + '/' + crypto.randomUUID();
  const {data:{session},error} = await db.auth.getSession();
  if (error) throw error;
  if (!session?.access_token) throw new Error('Sign in again to upload.');
  const metadata = btoa(unescape(encodeURIComponent(JSON.stringify({kind:job.kind,title:job.title,count:job.count}))));
  const endpoint = url + '/storage/v1/object/' + bucket + '/' + path.split('/').map(encodeURIComponent).join('/');
  const cleanup = async () => {
    for(let attempt=0;attempt<3;attempt++){
      if(attempt) await new Promise(resolve=>setTimeout(resolve,250));
      try {
        const response=await fetch(url+'/storage/v1/object/'+bucket,{method:'DELETE',headers:{apikey:key,Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({prefixes:[path]})});
        if(response.ok || response.status===404)return;
      } catch {}
    }
  };
  await new Promise((resolve,reject)=>{
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open('POST',endpoint);
    xhr.setRequestHeader('apikey',key);
    xhr.setRequestHeader('Authorization','Bearer '+session.access_token);
    xhr.setRequestHeader('Content-Type',blob.type || 'application/octet-stream');
    xhr.setRequestHeader('cache-control','0');
    xhr.setRequestHeader('x-upsert','false');
    xhr.setRequestHeader('x-metadata',metadata);
    xhr.upload.onprogress = event => {if(event.lengthComputable) onProgress?.(event.loaded,event.total)};
    xhr.onload = () => xhr.status>=200 && xhr.status<300 ? resolve() : reject(Object.assign(new Error(xhr.responseText || 'Upload failed'),{statusCode:xhr.status}));
    xhr.onerror = () => reject(new TypeError('Network error'));
    xhr.onabort = async () => {
      // A canceled request may still finish at the storage service. Clean up
      // with the same account token that created this exact UUID object.
      await cleanup();
      reject(new DOMException('Upload canceled','AbortError'));
    };
    signal?.addEventListener('abort',abort,{once:true});
    xhr.onloadend = () => signal?.removeEventListener('abort',abort);
    xhr.send(blob);
  });
  changed();
  return path;
}

export const pageSize = 30;

export async function list({kind, search, limit}) {
  let query = db.from('transfer_items').select('*')
    .order('created_at', {ascending: false}).order('id');
  if (kind) query = query.eq('kind', kind);
  if (search) query = query.ilike('title', '%' + search.replace(/[\\%_]/g, '\\$&') + '%');
  const rows = [];
  // Fetch one extra for the "more" button, without depending on the API row cap.
  while (rows.length <= limit) {
    const batch = unwrap(await query.range(rows.length, Math.min(limit, rows.length + 499)));
    rows.push(...batch);
    if (batch.length < 500) break;
  }
  return {items: rows.slice(0, limit), more: rows.length > limit};
}

export async function read(item) {
  // Do not replay a cached download after another device has deleted the object.
  return unwrap(await db.storage.from(bucket).download(item.path,
    {cacheNonce: crypto.randomUUID()}, {cache: 'no-store'}));
}

// Snapshot the exact paths before confirmation. A later upload from another
// device gets a new UUID and won't be included in this deletion.
export async function snapshot() {
  const records = [];
  while (true) {
    let query = db.from('transfer_items').select('id,path,bytes').order('id').limit(500);
    if (records.length) query = query.gt('id', records.at(-1).id);
    const batch = unwrap(await query);
    records.push(...batch);
    if (batch.length < 500) return records;
  }
}

export async function remove(records, isCurrentUser) {
  for (let start = 0; start < records.length; start += 50) {
    if (!isCurrentUser()) throw new Error(t('账号已切换'));
    const batch = records.slice(start, start + 50);
    const deleted = unwrap(await db.storage.from(bucket).remove(batch.map(item => item.path)));
    // A denied or already removed path may be omitted without an HTTP error.
    changed();
    if (deleted.length !== batch.length) {
      const left = unwrap(await db.from('transfer_items').select('id').in('id', batch.map(item => item.id)));
      if (left.length) throw new Error(t('删除未完成'));
    }
  }
}
