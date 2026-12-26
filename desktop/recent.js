import {currentUser, fileName} from '../transfer/app.js';
import * as store from '../transfer/store.js?v=z12';

// Hold only visible history metadata and short text. Files are fetched on drop.
export function recent(host) {
  let visible=false, revision=0, timer, records=new Map(), last='', pending;
  const clear=()=>{
    revision++;
    records.clear();
    last='';
    clearInterval(timer);
    clearTimeout(pending);
    host(currentUser()?'unavailable':'signedOut');
  };
  async function refresh(){
    const user=currentUser();
    if(!visible || !user) return;
    const generation=++revision;
    try {
      const {items}=await store.list({limit:8});
      if(generation!==revision) return;
      const next=new Map();
      const rows=await Promise.all(items.map(async item=>{
        const id=String(item.id);
        const cached=records.get(id);
        let text=null;
        if(item.kind==='text' && Number(item.bytes)<=1024*1024){
          if(cached?.path===item.path && cached.text!=null) text=cached.text;
          else try {text=await (await store.read(item)).text()} catch {}
        }
        next.set(id,{path:item.path,text});
        return {id,name:fileName(item),kind:item.kind,title:item.title||fileName(item),text};
      }));
      if(generation!==revision || user!==currentUser()) return;
      records=next;
      const key=JSON.stringify(rows.map(({id,text})=>[id,text!=null]));
      if(key!==last) host('rows:'+JSON.stringify(rows));
      last=key;
    } catch {
      if(generation===revision){last=''; records.clear();host('unavailable')}
    }
  }
  function show(open){
    visible=open;
    clear();
    if(visible && currentUser()){
      refresh();
      timer=setInterval(refresh,6000);
    }
  }
  window.addEventListener('account-change',()=>{if(visible)show(true)});
  window.addEventListener('recent-change',()=>{
    if(!visible)return;
    clearTimeout(pending);
    pending=setTimeout(refresh,120);
  });
  return {show,async exportFile(id){
    const owner=currentUser(), entry=records.get(id);
    if(!owner || !entry || !visible) return null;
    const {data,error}=await store.client().storage.from('private-transfers').createSignedUrl(entry.path,60);
    if(error || currentUser()!==owner || records.get(id)?.path!==entry.path) return null;
    return data.signedUrl;
  }};
}
