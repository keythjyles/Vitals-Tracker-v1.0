const $=id=>document.getElementById(id);
let state=null, prepareId=null;
const operation=()=> 'nextdoor-'+crypto.randomUUID();
const notice=(message)=>{$('notice').textContent=message;};
async function api(path='',body) {
 const response=await fetch('/api/gs-nextdoor'+path,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'content-type':'application/json','x-gs-command':'1'},body:JSON.stringify(body)}:{})});
 const result=await response.json();
 if(!response.ok) {if(response.status===401){$('signin').hidden=false;$('workspace').hidden=true;}throw Error(response.status===401?'Sign in with your existing Command account.':response.status===409?'This draft or setting changed. Your caption is still visible; copy it before refreshing.':response.status===413?'The Nextdoor queue needs archiving before another save. Existing posts are preserved.':result.error||'The queue could not be saved.');}
 return result;
}
const format=value=>new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(new Date(value));
const labels={READY:'Ready to open',HANDOFF_PREPARED:'Handoff prepared · publication unverified',LINK_RECORDED:'Post link recorded · unverified'};
async function action(button,fn){button.disabled=true;try{await fn();}catch(error){notice(error.message);}finally{button.disabled=false;}}
async function load(){state=await api();render();notice('Queue loaded from your saved cloud copy.');}
function render(){
 $('workspace').hidden=false;$('signin').hidden=true;
 document.querySelector('.status').textContent=(state.settings.enabled?'Automatic draft preparation.':'Draft preparation paused.')+' Publish in Nextdoor.';
 const mode=$('filter').value,rows=state.drafts.filter(d=>mode==='all'||(mode==='recorded'?d.state==='LINK_RECORDED':d.state!=='LINK_RECORDED'));
 $('summary').textContent=`${state.drafts.filter(d=>d.state==='READY').length} ready · ${state.drafts.filter(d=>d.state==='HANDOFF_PREPARED').length} awaiting post link · ${state.sources.filter(s=>!state.drafts.some(d=>d.sourceId===s.id)).length} unused topics`;
 $('queue').replaceChildren();
 if(!rows.length){const p=document.createElement('p');p.textContent='No posts in this view. Prepare the next post or choose All posts.';$('queue').append(p);}
 for(const draft of rows){
  const card=$('card').content.firstElementChild.cloneNode(true),area=card.querySelector('textarea');card.dataset.draftId=draft.id;
  card.querySelector('h2').textContent=draft.title;
  card.querySelector('.meta').textContent=`${draft.topic} · ${labels[draft.state]} · ${format(draft.preparedAt)}`;
  area.value=draft.body;area.setAttribute('aria-label','Caption for '+draft.title);area.readOnly=draft.state!=='READY';
  const count=()=>{card.querySelector('.count').textContent=`${area.value.length} characters · ${encodeURIComponent(area.value).length}/3,500 encoded share characters`;};count();area.addEventListener('input',count);
  const save=card.querySelector('.save'),open=card.querySelector('.open');save.hidden=draft.state!=='READY';open.hidden=draft.state==='LINK_RECORDED';
  if(draft.state==='HANDOFF_PREPARED')open.textContent='Reopen same draft';
  save.addEventListener('click',()=>action(save,async()=>{state=await api('/draft',{id:draft.id,rev:state.rev,version:draft.version,title:draft.title,body:area.value});render();notice('Caption saved.');}));
  open.addEventListener('click',()=>action(open,async()=>{
   if(area.value!==draft.body)throw Error('Save your caption before opening Nextdoor.');
   const child=window.open('about:blank','_blank');if(child)child.opener=null;
   try{
    const result=await api('/handoff',{id:draft.id,rev:state.rev,version:draft.version});state=result;render();
    if(child)child.location.href=result.shareUrl;
    else{const link=[...$('queue').querySelectorAll('article')].find(c=>c.dataset.draftId===draft.id)?.querySelector('.continue');if(link){link.href=result.shareUrl;link.hidden=false;}notice('Your browser blocked a new tab. Use Continue to Nextdoor below.');return;}
    notice('Nextdoor is opening with your caption. Choose the audience and publish there. Check Activity before retrying an interrupted post.');
   }catch(error){if(child)child.close();throw error;}
  }));
  card.querySelector('.copy').addEventListener('click',event=>action(event.currentTarget,async()=>{try{await navigator.clipboard.writeText(area.value);notice('Caption copied.');}catch{area.focus();area.select();notice('Caption selected. Use your device’s Copy command.');}}));
  const receipt=card.querySelector('.receipt');receipt.hidden=draft.state==='READY'||draft.state==='LINK_RECORDED';
  receipt.querySelector('form').addEventListener('submit',event=>{event.preventDefault();action(event.submitter,async()=>{state=await api('/receipt',{id:draft.id,version:draft.version,rev:state.rev,url:new FormData(event.currentTarget).get('url')});render();notice('Post link recorded. The actual publication has not been independently verified.');});});
  if(draft.receipt){const a=document.createElement('a');a.href=draft.receipt.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Open recorded Nextdoor post';card.querySelector('.receipt-status').append(a);}
  $('queue').append(card);
 }
 const f=$('settings');f.elements.enabled.checked=state.settings.enabled;f.elements.hour.value=state.settings.hour;
 for(const input of $('days').querySelectorAll('input'))input.checked=state.settings.days.includes(Number(input.value));
 const last=state.runs[0];$('last-run').textContent=last?`Last preparation: ${format(last.at)} · ${last.status.replaceAll('_',' ').toLowerCase()}`:'First preparation has not run yet.';
 $('sources').textContent=state.sources.map(s=>`${s.title}${state.drafts.some(d=>d.sourceId===s.id)?' (prepared)':''}`).join(' · ');
}
['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach((day,i)=>{const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.value=i;label.append(box,document.createTextNode(day));$('days').append(label);});
for(let hour=0;hour<24;hour++){const option=document.createElement('option');option.value=hour;option.textContent=`${hour%12||12}:00 ${hour<12?'a.m.':'p.m.'}`;$('hour').append(option);}
$('refresh').addEventListener('click',event=>action(event.currentTarget,load));$('filter').addEventListener('change',()=>render());
$('prepare').addEventListener('click',event=>action(event.currentTarget,async()=>{prepareId||=operation();const result=await api('/prepare',{id:prepareId});prepareId=null;state=result;render();const messages={PREPARED:'Prepared and saved the next post.',ALREADY_PREPARED:'That preparation was already saved. No duplicate was created.',NEEDS_FILM:'All saved topics have been prepared. Add another film or local post.',ARCHIVE_REQUIRED:'The queue needs archiving before another post can be prepared. Existing posts are preserved.'};notice(messages[result.result.status]||'No new post was prepared.');}));
$('settings').addEventListener('submit',event=>{event.preventDefault();action(event.submitter,async()=>{const f=event.currentTarget;state=await api('/settings',{rev:state.rev,settingsVersion:state.settings.version||1,enabled:f.elements.enabled.checked,days:[...$('days').querySelectorAll('input:checked')].map(x=>Number(x.value)),hour:Number(f.elements.hour.value)});render();notice('Preparation timing saved. Posting still happens inside Nextdoor.');});});
let sourceId=null;
$('source').addEventListener('submit',event=>{event.preventDefault();action(event.submitter,async()=>{sourceId||=operation();const form=event.currentTarget;state=await api('/source',{...Object.fromEntries(new FormData(form)),id:sourceId,rev:state.rev});sourceId=null;form.reset();render();notice('Added to the saved preparation list.');});});
load().catch(error=>notice(error.message));
