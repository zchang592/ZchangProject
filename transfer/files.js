import {t} from './locale.js';
// Use one object per selection, including a complete ZIP for each folder.
// Reads are deferred until after login. DataTransfer entries must be captured at drop time.
function asFile(file) {
  return {kind: 'file', title: file.name, read: async () => file};
}

function safePath(path) {
  if (path.includes('\\') || path.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error(t('文件路径无效，请重命名后重试。'));
  }
  return path;
}

function asFolder(title, entries) {
  return {
    kind: 'folder', title,
    async read() {
      if (!window.fflate) throw new Error(t('打包组件加载失败，请刷新后重试。'));
      const archive = Object.create(null);
      let count = 0;
      for (const {path, file} of await entries()) {
        const key = safePath(path) + (file ? '' : '/');
        if (Object.hasOwn(archive, key)) throw new Error(t('文件路径重复，请检查文件夹。'));
        archive[key] = file ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array();
        if (file) count++;
      }
      this.count = count;
      return new Blob([window.fflate.zipSync(archive, {level: 0})], {type: 'application/zip'});
    }
  };
}

export function fromPicker(files) {
  const jobs = [];
  const folders = new Map();
  for (const file of files) {
    const path = file.webkitRelativePath;
    if (!path) {
      jobs.push(asFile(file));
      continue;
    }
    const root = path.split('/')[0];
    if (!folders.has(root)) folders.set(root, []);
    folders.get(root).push({path, file});
  }
  for (const [root, entries] of folders) jobs.push(asFolder(root, () => entries));
  return jobs;
}

async function walk(entry, parent, entries) {
  const path = parent + safePath(entry.name);
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    entries.push({path, file});
    return;
  }
  entries.push({path});
  const reader = entry.createReader();
  // Chromium returns at most 100 children per batch.
  while (true) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!batch.length) break;
    for (const child of batch) await walk(child, path + '/', entries);
  }
}

export function fromDrop(data) {
  const items = Array.from(data.items || []).filter(item => item.kind === 'file');
  if (!items.length) return fromPicker(data.files);
  return items.map(item => {
    const entry = item.webkitGetAsEntry?.();
    if (entry?.isDirectory) {
      return asFolder(entry.name, async () => {
        const entries = [];
        await walk(entry, '', entries);
        return entries;
      });
    }
    const file = item.getAsFile();
    if (!file) throw new Error(t('无法读取拖入的项目，请使用选择按钮。'));
    return asFile(file);
  });
}

export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[\\/\u0000-\u001f]/g, '_');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
