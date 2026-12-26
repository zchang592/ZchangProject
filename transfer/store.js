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
export async function save(userId, job) {
  const blob = await job.read();
  const path = userId + '/' + crypto.randomUUID();
  // Keep filenames (including Unicode) and text previews out of object paths.
  const metadata = {kind: job.kind, title: job.title, count: job.count};
  unwrap(await db.storage.from(bucket).upload(path, blob, {metadata, cacheControl: '0'}));
  changed();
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
