const fields = {
  title: '项目名称',
  deadline: '截止日期与时区',
  instrumentation: '编制',
  duration: '作品时长',
  applicationFee: '报名费',
  participationFee: '入选后费用',
  eligibility: '申请资格',
  attendance: '是否需要到场',
};

function publicLink(input) {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/i.test(url.hostname) ||
      /\.(?:localhost|local|internal|test)$/i.test(url.hostname) ||
      [...url.searchParams.keys()].some(key => /token|signature|password|secret|credential|access_key|api.?key/i.test(key))) {
    throw new Error('请使用不含登录信息或访问令牌的公开 HTTPS 链接。');
  }
  url.hash = '';
  return url.href;
}

function extract(text) {
  const rawLines = text.slice(0, 100000).split(/\r?\n/);
  const heading = rawLines.find(line => /^#\s+/.test(line))?.replace(/^#\s+/, '');
  const replyTitle = rawLines.find(line => /^Title:\s*/i.test(line))?.replace(/^Title:\s*/i, '');
  const clean = line => line.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:#+|[-*·•\uf0b7])\s+/, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  const lines = rawLines.map(clean).filter(line => line &&
    !/^(?:title|url source|published time|markdown content|number of pages|warning):/i.test(line));
  const evidence = (label, value = /./, exclude = /$^/) => {
    const candidates = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!label.test(line) || exclude.test(line)) continue;
      const next = lines[i + 1] || '';
      const continuation = /[:：]$/.test(line) || (!value.test(line) && !/[.!?。]$/.test(line) && /^[a-z0-9]/i.test(next) && value.test(next));
      const combined = continuation && next ? line + ' ' + next : line;
      if (value.test(combined)) candidates.push(combined);
    }
    return candidates[0]?.slice(0, 440) || '';
  };
  const date = /\d{4}|\d{1,2}[\/.-]\d{1,2}|\d{1,2}\s*月|\b(?:today|january|february|march|april|may|june|july|august|september|october|november|december)\s+\d/i;
  const fee = /[€$£¥￥]\s*\d|\d\s*(?:euros?|USD|EUR|GBP|dollars?|元|欧元|美元)|\b(?:free (?:entry|submission|application)|no (?:entry |application |submission )?fee|(?:fee is )?waived|gratuit[oe]|kostenlos)\b|免费|免收|不收/i;
  const ensemble = /室内乐|独奏|管弦|交响|合唱|声乐|钢琴|小提琴|大提琴|器乐|弦乐|电子|打击乐|\b(?:instrumentalists?|solo|quartet|duo|trio|quintet|ensemble|orchestra|choir|voice|electronics|piano|strings?|percussion|strument(?:o|i|isti))\b/i;
  const duration = /\d+\s*(?:minuti?|minutes?|secs?|seconds?|分钟|秒)/i;
  const firstLine = lines.find(line => line.length < 180) || '';
  const title = heading || (/\.pdf$/i.test(replyTitle || '') ? firstLine : replyTitle) || firstLine;
  return {
    title: clean(title).slice(0, 300),
    deadline: evidence(/\bdeadline\b|\bno later than\b|\bdue (?:by|on)\b|\bcloses? (?:on|at)\b|\bscadenza\b|entro il|bando.*scade|截止|提交期限/i, date),
    instrumentation: evidence(/编制|instrumentation|scoring|written for|scored for|solo instrument|strumentazione|organico/i, ensemble) ||
      evidence(/^(?:\d+\s*[-–]\s*\d+\s+)?(?:室内乐|独奏|交响|合唱|ensemble of|orchestra|solo instrument)/i, ensemble),
    duration: evidence(/时长|分钟|\bduration\b|\blength\b|\bminutes\b|\bdurata\b/i, duration),
    applicationFee: evidence(/报名费|申请费|投稿费|(?:application|entry|submission|registration) (?:fees?|cost)|pay.*(?:per submission|per score|each piece)|contributo|(?:participation|contribution) fee/i, fee, /upon selection|if selected|入选后/i),
    participationFee: evidence(/入选.*费|强制.*费|tuition|(?:participation|attendance|program(?:me)?) fee|fee.*(?:finalists|selected)|(?:if selected|upon selection).*fee/i, fee, /\b(?:entry|application|submission) fee\b|per (?:score|piece)|each (?:sent )?piece|报名费/i),
    eligibility: evidence(/申请资格|国籍|年龄限制|面向|eligibility|eligible|open to|age limit|nationalit|categorie.*compositori/i),
    attendance: evidence(/到场|出席|亲自参加|\b(?:attend|attendance|in person|in-person|travel)\b/i, /required|mandatory|must|optional|not required|需|必须|自愿|可不|provided|covered/i),
  };
}

const get = id => document.getElementById(id);
const dialog = get('importDialog');
const urlInput = get('importUrl');
const form = get('importDraftForm');
const status = get('importStatus');
const saved = get('savedImports');
const storageKey = 'composer-opportunity-imports-v1';
let reading;
let draftId;
let source = '';

function library() {
  try {
    const drafts = JSON.parse(localStorage.getItem(storageKey) || '[]');
    return Array.isArray(drafts) ? drafts.filter(draft => draft?.id && draft.values?.title) : [];
  } catch {
    return [];
  }
}
function showLibrary() {
  const drafts = library();
  saved.replaceChildren(new Option('选择一份草稿', ''), ...drafts.map(draft => new Option(draft.values.title, draft.id)));
  saved.value = draftId || '';
  get('importLibrary').hidden = !drafts.length;
}
function showDraft(values, url, id) {
  draftId = id;
  source = url;
  get('importSource').hidden = !source;
  if (source) get('importSource').href = source;
  for (const name of Object.keys(fields)) form.elements.namedItem(name).value = values[name] || '';
  form.hidden = false;
  showLibrary();
}
function readDraft() {
  return Object.fromEntries(Object.keys(fields).map(name => [name, form.elements.namedItem(name).value.trim()]));
}
function stopReading() {
  reading?.abort();
  reading = undefined;
  get('readImport').disabled = false;
}
function openFallback(message) {
  status.textContent = message;
  get('importFallback').open = true;
}

get('openImport').addEventListener('click', () => {
  showLibrary();
  dialog.showModal();
  urlInput.focus();
});
get('closeImport').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  if (reading) status.textContent = '';
  stopReading();
});

get('importLinkForm').addEventListener('submit', async event => {
  event.preventDefault();
  let url;
  try {
    url = publicLink(urlInput.value.trim());
  } catch {
    openFallback('请填写有效的公开 HTTPS 链接，或粘贴规则文字。');
    return;
  }
  stopReading();
  const controller = new AbortController();
  reading = controller;
  get('readImport').disabled = true;
  status.textContent = '正在读取公开页面…';
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetch('https://r.jina.ai/' + url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) throw new Error('Reader request failed');
    const values = extract(await response.text());
    if (reading !== controller) return;
    showDraft(values, url);
    if (!Object.keys(fields).slice(1).some(name => values[name])) {
      openFallback('页面未返回可识别的申请规则。可以粘贴正文，或试用主办方的规则链接。');
    } else {
      status.textContent = '已提取原文片段，可以核对和编辑。';
      get('importFallback').open = false;
    }
  } catch {
    if (reading === controller) openFallback('未能读取链接。可以复制主办方规则文字继续识别。');
  } finally {
    clearTimeout(timer);
    if (reading === controller) stopReading();
  }
});

get('readImportText').addEventListener('click', () => {
  const body = get('importText').value.trim();
  if (!body) {
    openFallback('请先粘贴规则文字。');
    return;
  }
  stopReading();
  let url = '';
  try { url = publicLink(urlInput.value.trim()); } catch { /* Pasted text can be used without a link. */ }
  showDraft(extract(body), url);
  status.textContent = '已提取文字中的信息，可以核对和编辑。';
});

saved.addEventListener('change', () => {
  const draft = library().find(entry => entry.id === saved.value);
  if (!draft) return;
  stopReading();
  urlInput.value = draft.source || '';
  showDraft(draft.values, draft.source || '', draft.id);
  status.textContent = '已打开本机草稿。';
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const values = readDraft();
  if (!values.title) {
    status.textContent = '请填写项目名称。';
    form.elements.namedItem('title').focus();
    return;
  }
  const drafts = library();
  const id = draftId || (source && drafts.find(entry => entry.source === source)?.id) || crypto.randomUUID();
  try {
    localStorage.setItem(storageKey, JSON.stringify([{id, source, values}, ...drafts.filter(entry => entry.id !== id)]));
    draftId = id;
    showLibrary();
    status.textContent = '已保存到这台设备的浏览器。';
  } catch {
    status.textContent = '浏览器无法保存，请复制草稿以保留内容。';
  }
});

get('copyImport').addEventListener('click', async () => {
  const values = readDraft();
  const lines = Object.entries(fields).map(([name, label]) => label + '：' + (values[name] || '待确认'));
  if (source) lines.push('来源：' + source);
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    status.textContent = '已复制草稿。';
  } catch {
    status.textContent = '浏览器未允许复制，请选中字段文字手动复制。';
  }
});
