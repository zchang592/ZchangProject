
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/+esm';
import { initPortfolio } from './portfolio.js?v=20261203a';
const SB_URL='https://skneweesbyybsuggsvyw.supabase.co', SB_KEY='sb_publishable_kEhNeMVS8C5BwZZk8Tg1Tw_E_OBjt9K';
const db=createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
let all=[], decisions={}, favorites=new Set(), researchUpdates=[], currentUser=null, activeFilter='open', query='', pendingAction=null, toastTimeout, refreshPromise=null;
let section='all',sortField='date',sortDirection=1,detailId=null;
const quickFilters = new Set();
const desktopLayout = matchMedia('(min-width: 1100px)');
const statusLabels = {pending:'待处理',hold:'跟进中',applied:'已报名',rejected:'不再推荐'};
const statusSymbols = {pending:'○',hold:'◐',applied:'✓',rejected:'—'};
let detailTrigger = null;
const saving=new Set(), savingFavorites=new Set();
let returnFocus=null;
const $=id=>document.getElementById(id);
const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const personal=initPortfolio({db,getUser:()=>currentUser,getOpportunity:id=>all.find(x=>x.id===id),requestLogin:()=>{if($('detailDialog').open)$('detailDialog').close();showModal();},toast:message=>toast(message),onChange:()=>render(),onDraftSaved:async id=>{await markDraftInProgress(id);}});
function bjtToday(){const p=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const m={};p.forEach(t=>m[t.type]=t.value);return m.year+'-'+m.month+'-'+m.day;}
function formatDate(d){if(!d)return '日期待核实';const a=d.split('-');return a[0]+'.'+a[1]+'.'+a[2];}
function statusFor(id){return decisions[id]||'pending'}
function overdue(r){if(!r.deadline_bjt_date)return false;if(r.deadline_precision==='exact'&&r.deadline_bjt_time)return Date.parse(r.deadline_bjt_date+'T'+r.deadline_bjt_time+'+08:00')<Date.now();return r.deadline_bjt_date<bjtToday();}
function daysLeft(r){return r.deadline_bjt_date?Math.round((Date.parse(r.deadline_bjt_date+'T00:00:00+08:00')-Date.parse(bjtToday()+'T00:00:00+08:00'))/86400000):null;}
function dateOrder(a,b){return (a.deadline_bjt_date||'9999-12-31').localeCompare(b.deadline_bjt_date||'9999-12-31')||(a.deadline_bjt_time||'23:59:59').localeCompare(b.deadline_bjt_time||'23:59:59')||a.title.localeCompare(b.title);}
function precisionLabel(r){return r.deadline_precision==='exact'&&r.deadline_bjt_time?'北京时间 '+r.deadline_bjt_time.slice(0,5):r.deadline_precision==='estimate'?'建议提交日 · 非精确截止':'具体时刻 / 时区未公布';}
function totalFee(r){return Number(r.application_fee||0)+Number(r.compulsory_fee||0);}
function feeUnknown(r){return /【费用待核】/.test(r.notes||'');}
function extraUnknown(r){return /【其他费用待核】/.test(r.notes||'');}
function category(r){return r.category==='competition'||(r.category!=='opportunity'&&(/competition|contest|prize|award|smackdown|竞赛|比赛|大赛|作曲奖/i.test(r.title||'')||Number(r.id)===4))?'competition':'opportunity';}
function compareRows(a,b){if(sortField==='date'){if(!a.deadline_bjt_date||!b.deadline_bjt_date)return !a.deadline_bjt_date&&!b.deadline_bjt_date?0:(!a.deadline_bjt_date?1:-1);return sortDirection*dateOrder(a,b);}if(feeUnknown(a)||feeUnknown(b))return feeUnknown(a)&&feeUnknown(b)?dateOrder(a,b):(feeUnknown(a)?1:-1);const d=sortDirection*(totalFee(a)-totalFee(b));return d||dateOrder(a,b);}
function sourceLabel(r){try{return new URL(r.source_url).hostname.replace(/^www\./,'')}catch{return '项目来源'}}
function setFilter(view) {
  activeFilter = view;
  const archive = ['archive','rejected','expired'].includes(view);
  $('archiveFilter').hidden = !archive;
  $('archiveFilter').value = archive ? view : 'archive';
  document.querySelectorAll('.tab').forEach(el => {
    const active = el.dataset.filter === (archive ? 'archive' : view);
    el.classList.toggle('active', active);
    el.setAttribute('aria-selected', String(active));
    el.tabIndex = active ? 0 : -1;
  });
  render();
}

const scoringLabels = {vocal:'含声乐',chamber:'室内乐',orchestral:'交响乐',electronic:'含电子'};
function scoringTags(row) {
  const scoring = row.instrumentation || '';
  // Drop explicit exclusions before tagging eligible instrumentation.
  const allowed = scoring.split(/[；;。]/).map(part =>
    part.replace(/(?:不接受|不允许|不含|不可使用|不得使用|禁止|无需|仅限原声|no\b|without\b|excluding\b).*/i, '')
  ).join(' ');
  return [
    /声乐|歌手|歌唱|独唱|重唱|合唱|人声|声部|女高音|女中音|男高音|男低音|\b(?:voice|vocal|choir|chorus|choral|soprano|singer)s?\b/i.test(allowed) && 'vocal',
    /室内乐|重奏|[二三四五六七八九十2-9][人件](?:编制|组合|合奏)|\b(?:chamber|duo|trio|quartet|quintet|sextet|septet|octet)s?\b/i.test(allowed) && 'chamber',
    /交响|管弦|\b(?:orchestra|orchestral|symphony|symphonic)\b/i.test(allowed.replace(/室内(?:管弦)?乐团|chamber orchestra/gi, '')) && 'orchestral',
    /电子|电声|电音|合成器|固定媒介|\b(?:electronic|electronics|electroacoustic|synthesizer|fixed media|fixed medium|live processing)\b/i.test(allowed) && 'electronic'
  ].filter(Boolean);
}
function matchesQuickFilters(row, tags) {
  const selectedScoring = Object.keys(scoringLabels).filter(tag => quickFilters.has(tag));
  const remaining = quickFilters.has('soon') ? daysLeft(row) : null;
  return (!selectedScoring.length || selectedScoring.some(tag => tags.includes(tag)))
    && (!quickFilters.has('free') || (!feeUnknown(row) && !extraUnknown(row) && totalFee(row) === 0))
    && (!quickFilters.has('soon') || (!overdue(row) && remaining !== null && remaining >= 0 && remaining <= 30));
}
function scoringTagMarkup(row) {
  return scoringTags(row).map(tag => '<span class="scoring-tag">'+scoringLabels[tag]+'</span>').join('');
}
function markSelectedRow() {
  $('tbody').querySelectorAll('[data-detail]').forEach(button => {
    const selected = detailId === Number(button.dataset.detail) && $('detailDialog').open;
    button.setAttribute('aria-expanded', String(selected));
    button.closest('tr').classList.toggle('selected-row', selected);
  });
}
function renderDetailStatus(){if(!detailId)return;let status=statusFor(detailId);$('detailStatus').innerHTML=[['applied','✓ 已报名'],['hold','— 进行/考虑中'],['rejected','× 不要']].map(([v,t])=>'<button type="button" class="btn status-detail-'+v+' '+(status===v?'active':'')+'" data-detail-status="'+v+'" aria-pressed="'+(status===v)+'">'+t+'</button>').join('');}
function openDetail(id){
const r=all.find(x=>x.id===id);if(!r)return;
detailId=id;
if (!$('detailDialog').contains(document.activeElement)) detailTrigger = document.activeElement;
renderDetailStatus();$('detailTitle').textContent=r.title;$('detailGrid').innerHTML=[['截止日期 · 北京',formatDate(r.deadline_bjt_date)+' · '+precisionLabel(r)],['申请 + 强制参与费',feeUnknown(r)?'待核实':(totalFee(r)===0?'0 · 免费':totalFee(r)+' '+r.currency)+(extraUnknown(r)?'；其他费用待核':'')],['编制',r.instrumentation||'主办方未指定'],['作品时长',r.duration_text||'主办方未指定']].map(([k,v])=>'<dl><dt>'+safe(k)+'</dt><dd>'+safe(v)+'</dd></dl>').join('');$('detailScoringTags').innerHTML=scoringTagMarkup(r);$('detailNotes').textContent=r.notes||'请查阅主办方完整规则。';$('detailSource').href=r.source_url?.startsWith('https://')?r.source_url:'#';personal.openDetail(r);const dialog = $('detailDialog');
if (!dialog.open) {
  if (desktopLayout.matches) dialog.show();
  else dialog.showModal();
}
dialog.scrollTop = 0;
markSelectedRow();
$('closeDetail').focus({preventScroll:true});
}
function updateNext(rows) {
  const next = rows.filter(r => !overdue(r) && !['applied','rejected'].includes(statusFor(r.id)) && r.deadline_bjt_date).sort(dateOrder)[0];
  const button = $('nextProject');
  button.disabled = !next;
  button.textContent = next ? '最近截止 · ' + formatDate(next.deadline_bjt_date) + ' · ' + next.title : '暂无近期截止项目';
  button.title = next ? button.textContent : '';
  button.onclick = next ? () => openDetail(next.id) : null;
}

function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').classList.remove('show'),3600);}
function render(){
const c={open:0,hold:0,applied:0,rejected:0,favorites:0};
const sectionRows = section === 'all' ? all : all.filter(r => category(r) === section);
sectionRows.forEach(r=>{if(favorites.has(r.id))c.favorites++;const s=statusFor(r.id);if(s==='hold'&&!overdue(r))c.hold++;if(s==='applied')c.applied++;if(s==='rejected')c.rejected++;if(!['applied','rejected'].includes(s)&&!overdue(r))c.open++;});
document.querySelectorAll('[data-count]').forEach(el=>el.textContent=c[el.dataset.count]||0);
const rows = sectionRows.filter(r => {
  const status = statusFor(r.id);
  const expired = overdue(r);
  const byView = {
    open: ['pending','hold'].includes(status) && !expired,
    hold: status === 'hold' && !expired,
    favorites: favorites.has(r.id),
    archive: expired || ['applied','rejected'].includes(status),
    applied: status === 'applied',
    rejected: status === 'rejected',
    expired
  };
  const searchable = [r.title,r.instrumentation,r.duration_text,r.notes].join(' ').toLowerCase();
  return byView[activeFilter] && searchable.includes(query.toLowerCase().trim()) && matchesQuickFilters(r, scoringTags(r));
}).sort(compareRows);
$('rowSummary').textContent='当前 '+rows.length+' 条 · 本类共 '+sectionRows.length+' 条';
updateNext(sectionRows);
if (!rows.length) {
  const message = query.trim() || quickFilters.size ? '没有符合筛选条件的项目' : activeFilter === 'favorites' && !currentUser ? '登录后可查看收藏' : activeFilter === 'applied' && !currentUser ? '登录后可查看已报名记录' : '此视图暂无项目';
  $('tbody').innerHTML = '<tr><td colspan="5" class="empty"><strong>'+message+'</strong></td></tr>';
  return;
}
$('tbody').innerHTML=rows.map(r=>{
const s=statusFor(r.id),exp=overdue(r),n=daysLeft(r),isSaving=saving.has(r.id);
const detail = '<span class="row-category">'+(category(r)==='competition'?'比赛':'机会')+'</span> · '+(r.verified==='verified'?'':'<span class="needs-check">待复核</span> ')+'<span class="source-name">'+safe(sourceLabel(r))+'</span>';
const matched=personal.summaryFor(r.id), shown=matched?.titles?.slice(0,3)||[];
const matchLine=matched?'<div class="row-match"><span>'+safe(matched.label)+'：</span>'+safe(shown.join('、')||(matched.titles.length?'':'—'))+(matched.titles.length>3?' <span>+'+(matched.titles.length-3)+'</span>':'')+'</div>':'';
return '<tr><td class="project"><button type="button" class="favorite-button '+(favorites.has(r.id)?'active':'')+'" data-favorite="'+r.id+'" aria-pressed="'+favorites.has(r.id)+'" aria-label="'+safe(r.title)+(favorites.has(r.id)?' 取消收藏':' 收藏')+'" title="'+(favorites.has(r.id)?'取消收藏':'收藏')+'" '+(savingFavorites.has(r.id)?'disabled':'')+'>'+(favorites.has(r.id)?'★':'☆')+'</button><button type="button" class="project-title" data-detail="'+r.id+'" aria-controls="detailDialog">'+safe(r.title)+'</button><div class="detail">'+detail+'</div></td>'+
'<td><div class="date">'+safe(formatDate(r.deadline_bjt_date))+'</div><div class="dateInfo '+(exp?'overdue':'')+'">'+(exp?'已截止 · ':'')+safe(precisionLabel(r))+'</div>'+(!exp&&n!==null&&n<=14?'<span class="urgency '+(n<=7?'soon':'')+'">'+(n===0?'今天':n===1?'明天':n+' 天后')+(r.deadline_precision==='exact'?'截止':' · 建议提交')+'</span>':'')+'</td>'+
'<td><div class="config">'+safe(r.instrumentation||'主办方未指定')+'</div><div class="duration">'+safe(r.duration_text||'主办方未指定')+'</div><div class="scoring-tags">'+scoringTagMarkup(r)+'</div>'+matchLine+'</td>'+
'<td><div class="fee">'+(feeUnknown(r)?'待核实':(totalFee(r)===0?'0':safe(totalFee(r))+' '+safe(r.currency)))+'<small>'+ (feeUnknown(r)?'费用未确认':(totalFee(r)===0?'免费':(extraUnknown(r)?'报名费 · 其他待核':'申请＋参与费'))) +'</small></div></td>'+
'<td><details class="status-menu" data-status-menu="'+r.id+'"><summary class="status-pill status-'+s+'" aria-label="'+safe(r.title)+'，当前状态：'+safe(statusLabels[s])+'"><span aria-hidden="true">'+statusSymbols[s]+'</span><span>'+safe(isSaving?'保存中…':statusLabels[s])+'</span><span class="status-chevron" aria-hidden="true">⌄</span></summary><div class="status-options" aria-label="选择状态">'+
Object.entries(statusLabels).map(([value,label])=>'<button type="button" class="status-option status-'+value+'" data-row-status="'+r.id+'" data-status-value="'+value+'" '+(isSaving?'disabled':'')+'><span aria-hidden="true">'+statusSymbols[value]+'</span><span>'+safe(label)+'</span>'+(s===value?'<span class="status-current">当前</span>':'')+'</button>').join('')+
'</div></details></td></tr>';
}).join('');
markSelectedRow();
}
async function refresh(){
if(refreshPromise)return refreshPromise;
if(saving.size||savingFavorites.size)return false;
refreshPromise=(async()=>{
$('syncStatus').textContent='同步中…';$('refreshBtn').disabled=true;$('refreshBtn').classList.add('is-refreshing');
try{
const {data,error}=await db.from('composer_opportunities').select('*').order('deadline_bjt_date',{ascending:true});if(error)throw error;
all=data||[];await Promise.all([refreshDecisions(),refreshFavorites(),refreshResearchUpdates(),personal.refresh()]);render();$('syncDot').classList.remove('error');$('syncStatus').textContent='已同步 '+new Date().toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit'});return true;
}catch(error){if(!all.length)$('tbody').innerHTML='<tr><td colspan="5" class="empty"><strong>暂时无法读取机会</strong>'+safe(error.message)+'<br>点击上方刷新重试</td></tr>';$('syncStatus').textContent='同步失败，保留已有清单';$('syncDot').classList.add('error');return false;
}finally{$('refreshBtn').disabled=false;$('refreshBtn').classList.remove('is-refreshing');}
})();
try{return await refreshPromise;}finally{refreshPromise=null;}
}
async function refreshDecisions(){
if(!currentUser){decisions={};return;}
const {data,error}=await db.from('composer_decisions').select('opportunity_id,status').eq('user_id',currentUser.id);
if(error){toast('无法读取个人状态：'+error.message);return;}
const next={};(data||[]).forEach(r=>next[r.opportunity_id]=r.status);decisions=next;
}
async function refreshFavorites(){
  const user=currentUser;if(!user){favorites.clear();return;}
  const {data,error}=await db.from('composer_favorites').select('opportunity_id').eq('user_id',user.id);
  if(currentUser?.id!==user.id)return;
  if(error){toast('无法读取收藏：'+error.message);return;}
  favorites=new Set((data||[]).map(x=>x.opportunity_id));
}
async function changeFavorite(id){
  if(!currentUser){pendingAction={type:'favorite',id};showModal();return;}
  if(savingFavorites.has(id))return;const user=currentUser, remove=favorites.has(id);savingFavorites.add(id);render();
  try {const result=remove?await db.from('composer_favorites').delete().eq('user_id',user.id).eq('opportunity_id',id):await db.from('composer_favorites').insert({user_id:user.id,opportunity_id:id});if(result.error)throw result.error;if(currentUser?.id!==user.id)return;remove?favorites.delete(id):favorites.add(id);toast(remove?'已取消收藏':'已收藏，跨设备同步');}
  catch(error){toast('收藏保存失败：'+error.message);}finally{savingFavorites.delete(id);render();}
}
function renderResearchUpdates(){
  const container=$('researchUpdates');
  if(!researchUpdates.length){$('latestResearch').textContent='暂无已记录的检索更新';container.innerHTML='<p class="updates-empty">下一次完成检索后，将在这里显示更新时间和新增名单。</p>';return;}
  const date=x=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(x));
  $('latestResearch').textContent=date(researchUpdates[0].completed_at)+' · 新增 '+(Array.isArray(researchUpdates[0].items)?researchUpdates[0].items.length:0)+' 项';
  container.innerHTML=researchUpdates.map((u,i)=>{const items=Array.isArray(u.items)?u.items:[];return '<details class="update-entry" '+(i===0?'open':'')+'><summary><span>'+safe(date(u.completed_at))+' <small>北京时间</small></span><span>新增 '+items.length+' 项　⌄</span></summary>'+(u.note?'<p>'+safe(u.note)+'</p>':'')+(items.length?'<ul>'+items.map(item=>{const title=safe(item.title||'未命名项目'),kind=item.category==='competition'?'比赛':'机会',id=Number(item.id);return '<li><span class="update-kind">'+kind+'</span> '+(all.some(r=>r.id===id)?'<button type="button" data-update-id="'+id+'">'+title+' ↗</button>':title)+'</li>';}).join('')+'</ul>':'<p>本次没有新增符合条件的项目。</p>')+'</details>';}).join('');
}
async function refreshResearchUpdates(){
 const {data,error}=await db.from('composer_research_updates').select('id,completed_at,items,note').order('completed_at',{ascending:false});
 if(error){$('latestResearch').textContent='更新记录读取失败';$('researchUpdates').textContent='请稍后刷新重试。';return;}
 researchUpdates=data||[];renderResearchUpdates();
}
$('researchUpdates').addEventListener('click',e=>{const button=e.target.closest('[data-update-id]');if(button)openDetail(Number(button.dataset.updateId));});
async function changeStatus(id,requested,toggle=false){
if(!currentUser){pendingAction={id,requested,toggle};if($('detailDialog').open)$('detailDialog').close();showModal();return;}if(saving.has(id))return;
const next=toggle&&statusFor(id)===requested?'pending':requested;saving.add(id);render();
try{const {error}=await db.from('composer_decisions').upsert({user_id:currentUser.id,opportunity_id:id,status:next,updated_at:new Date().toISOString()},{onConflict:'user_id,opportunity_id'});if(error)throw error;decisions[id]=next;toast('已云端保存：'+({applied:'✓ 已报名',hold:'— 进行/考虑中',rejected:'× 不要',pending:'恢复待处理'}[next]));}catch(error){toast('保存失败：'+error.message);}finally{saving.delete(id);render();renderDetailStatus();}
}
async function markDraftInProgress(id){if(!currentUser)return;if(['applied','rejected'].includes(statusFor(id)))return;const {error}=await db.from('composer_decisions').upsert({user_id:currentUser.id,opportunity_id:id,status:'hold',updated_at:new Date().toISOString()},{onConflict:'user_id,opportunity_id'});if(error)throw new Error('草稿已保存，但状态更新失败：'+error.message);decisions[id]='hold';render();renderDetailStatus();}
$('detailStatus').addEventListener('click',e=>{const b=e.target.closest('[data-detail-status]');if(b)changeStatus(detailId,b.dataset.detailStatus,true);});
document.querySelectorAll('[data-section]').forEach(button => button.addEventListener('click', () => {
  section = button.dataset.section;
  document.querySelectorAll('[data-section]').forEach(option => {
    option.classList.toggle('primary', option === button);
    option.setAttribute('aria-pressed', String(option === button));
  });
  render();
}));
$('archiveFilter').addEventListener('change', event => setFilter(event.target.value));
document.querySelectorAll('[data-quick]').forEach(button => button.addEventListener('click', () => {
  const filter = button.dataset.quick;
  if (quickFilters.has(filter)) quickFilters.delete(filter);
  else quickFilters.add(filter);
  button.setAttribute('aria-pressed', String(quickFilters.has(filter)));
  render();
}));
for(const [id,field] of [['sortDate','date'],['sortFee','fee']])$(id).addEventListener('click',()=>{sortDirection=sortField===field?-sortDirection:1;sortField=field;$('sortDate').textContent='截止日期 · 北京 '+(field==='date'?(sortDirection===1?'↑':'↓'):'↕');$('sortFee').title='按原币数字排序，不进行汇率换算；未知费用排在最后';$('sortFee').textContent='费用 '+(field==='fee'?(sortDirection===1?'↑':'↓'):'↕');$('dateHead').setAttribute('aria-sort',field==='date'?(sortDirection===1?'ascending':'descending'):'none');$('feeHead').setAttribute('aria-sort',field==='fee'?(sortDirection===1?'ascending':'descending'):'none');render();});
function showModal(){returnFocus=document.activeElement;$('authError').textContent='';$('loginModal').hidden=false;$('authEmail').focus();}
function hideModal(){$('loginModal').hidden=true;returnFocus?.focus();}
function updateLogin(){ $('loginBtn').textContent=currentUser?'退出登录':'登录';$('syncStatus').textContent=currentUser?'登录状态 · 云端同步':'未登录 · 项目可查看、状态只读';}
document.querySelectorAll('.tab').forEach(el=>{el.setAttribute('aria-selected',String(el.dataset.filter===activeFilter));el.tabIndex=el.dataset.filter===activeFilter?0:-1;el.addEventListener('click',()=>setFilter(el.dataset.filter));});
$('search').addEventListener('input',e=>{query=e.target.value;render();});
$('tbody').addEventListener('click',e=>{const favorite=e.target.closest('button[data-favorite]');if(favorite)changeFavorite(Number(favorite.dataset.favorite));const detail=e.target.closest('button[data-detail]');if(detail)openDetail(Number(detail.dataset.detail));});
$('tbody').addEventListener('click', event => {
  const option = event.target.closest('[data-row-status]');
  if (!option) return;
  const id = Number(option.dataset.rowStatus);
  const requested = option.dataset.statusValue;
  option.closest('details').open = false;
  changeStatus(id, requested);
});
document.addEventListener('click', event => {
  document.querySelectorAll('.status-menu[open]').forEach(menu => {
    if (!menu.contains(event.target)) menu.open = false;
  });
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const menu = document.querySelector('.status-menu[open]');
  if (menu) {
    event.stopImmediatePropagation();
    event.preventDefault();
    menu.open = false;
    menu.querySelector('summary').focus();
  }
}, true);
$('loginBtn').addEventListener('click',async()=>{if(currentUser){await db.auth.signOut();currentUser=null;decisions={};favorites.clear();pendingAction=null;personal.clear();updateLogin();render();toast('已退出登录');}else showModal();});
$('closeModal').addEventListener('click',()=>{pendingAction=null;hideModal();});
$('closeLoginX').addEventListener('click',()=>{pendingAction=null;hideModal();});
$('loginModal').addEventListener('click',e=>{if(e.target===$('loginModal')){pendingAction=null;hideModal()}});
$('authForm').addEventListener('submit',async e=>{e.preventDefault();$('authError').textContent='正在登录…';const {data,error}=await db.auth.signInWithPassword({email:$('authEmail').value.trim(),password:$('authPassword').value});if(error){$('authError').textContent=error.message;return;}currentUser=data.user;hideModal();updateLogin();await Promise.all([refreshDecisions(),refreshFavorites(),personal.refresh()]);render();if(pendingAction){const p=pendingAction;pendingAction=null;if(p.type==='favorite')await changeFavorite(p.id);else await changeStatus(p.id,p.requested,p.toggle);}else toast('登录成功，个人状态已同步');});
$('signupBtn').addEventListener('click',async()=>{const email=$('authEmail').value.trim(),password=$('authPassword').value;if(!email||password.length<6){$('authError').textContent='请输入邮箱和至少6位密码';return;}$('authError').textContent='正在注册…';const {data,error}=await db.auth.signUp({email,password});if(error){$('authError').textContent=error.message;return;}$('authError').textContent=data.session?'注册成功，可以开始使用':(data.user?.identities?.length===0?'邮箱可能已注册，请使用上方登录按钮':'已提交注册。如果未收到邮件，请联系管理员检查 SMTP 设置');});
$('exportCsv').addEventListener('click',()=>{
const rows=[['项目名字','截止日期_北京时间','截止时刻','编制','时长','费用','状态','来源链接','规则核验']];
[...all].sort(dateOrder).forEach(r=>rows.push([r.title,r.deadline_bjt_date||'',precisionLabel(r),r.instrumentation,r.duration_text,feeUnknown(r)?'待核实':String(totalFee(r))+' '+r.currency+(extraUnknown(r)?'（其他费用待核）':''),statusFor(r.id),r.source_url,r.verified]));
const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download='composer-opportunities.csv';a.click();URL.revokeObjectURL(u);
});
(async()=>{try{const {data}=await db.auth.getSession();currentUser=data.session?.user||null;}catch(e){currentUser=null;}updateLogin();await refresh();})();
db.auth.onAuthStateChange((ev,session)=>{if(ev==='SIGNED_OUT'){currentUser=null;decisions={};favorites.clear();personal.clear();updateLogin();render();}else if(ev==='SIGNED_IN'&&session?.user&&session.user.id!==currentUser?.id){currentUser=session.user;updateLogin();setTimeout(()=>refresh(),0);}});

/* Appearance is a local device preference; opportunity states remain in Supabase. */
const themeStorageKey='composer-opportunities-theme';
function getPreferredTheme(){try{const t=localStorage.getItem(themeStorageKey);if(t==='light'||t==='dark')return t;}catch(_){}return matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}
function setTheme(t,save=true){
document.documentElement.dataset.theme=t;
$('themeIcon').textContent=t==='dark'?'☀':'☾';
$('themeLabel').textContent=t==='dark'?'浅色':'深色';
$('themeToggle').setAttribute('aria-label',t==='dark'?'切换为浅色模式':'切换为深色模式');
document.querySelector('meta[name="theme-color"]').setAttribute('content',t==='dark'?'#11161b':'#edf0f3');
if(save){try{localStorage.setItem(themeStorageKey,t)}catch(_){}}
}
setTheme(getPreferredTheme(),false);
$('themeToggle').addEventListener('click',()=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark'));
$('refreshBtn').addEventListener('click',async()=>{if(await refresh())toast('已同步现有清单；新机会需经检索核实后加入。');});
let lastCloudRefresh=Date.now();
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-lastCloudRefresh>60000){lastCloudRefresh=Date.now();refresh();}});


// Refresh the open page; this never schedules research or changes user decisions.
setInterval(()=>{if(!document.hidden&&$('loginModal').hidden&&!$('detailDialog').open)refresh();},60000);
desktopLayout.addEventListener('change', () => {
  if ($('detailDialog').open) $('detailDialog').close();
});
$('detailDialog').addEventListener('close', () => {
  const trigger = detailTrigger?.isConnected ? detailTrigger : $('tbody').querySelector('[data-detail="'+detailId+'"]');
  detailId = null;
  detailTrigger = null;
  markSelectedRow();
  if ($('loginModal').hidden && !document.querySelector('dialog[open]')) trigger?.focus({preventScroll:true});
});
$('closeDetail').addEventListener('click',()=>$('detailDialog').close());
$('detailDialog').addEventListener('click',e=>{if(e.target===$('detailDialog')){const r=$('detailDialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('detailDialog').close();}});
if(!/Mac|iPhone|iPad/.test(navigator.platform))$('searchShortcut').textContent='Ctrl K';
document.addEventListener('keydown',e=>{
if (e.key==='Escape' && $('detailDialog').open && desktopLayout.matches && $('loginModal').hidden && !document.querySelector('dialog:modal')) {
  $('detailDialog').close();
}
if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&$('loginModal').hidden&&!$('detailDialog').open){e.preventDefault();$('search').focus();}
if(!$('loginModal').hidden){if(e.key==='Escape'){e.preventDefault();pendingAction=null;hideModal();}if(e.key==='Tab'){const focusables=[...$('loginModal').querySelectorAll('input,button')].filter(el=>!el.disabled);const first=focusables[0],last=focusables.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}
const focused=e.target.closest('.tab');if(focused&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const tabs=[...document.querySelectorAll('.tab')],i=tabs.indexOf(focused),n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;setFilter(tabs[n].dataset.filter);tabs[n].focus();}
});

