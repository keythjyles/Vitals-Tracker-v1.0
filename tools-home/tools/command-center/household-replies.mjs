const root=document.getElementById('household-replies');
const $=id=>document.getElementById(id),authority='GS-KEYTHCHAT-GEMINI-20261219-74A3EE71';
let state=null,busy=false;
const cash=n=>'$'+Number(n).toFixed(5);
async function api(body,path=''){
 const r=await fetch('/api/gs-comms/household-replies'+path,{method:body?'POST':'GET',cache:'no-store',credentials:'same-origin',headers:body?{'content-type':'application/json','x-gs-command':'1'}:{},...(body?{body:JSON.stringify(body)}:{})});
 const d=await r.json();if(!r.ok)throw Error(d.error||'reply_status_unavailable');return d;
}
function render(){
 $('household-state').textContent=(state.enabled?'Hosted SMS replies enabled':'Hosted SMS replies paused')+' · '+(state.configured?'Gemini connection saved':'Gemini connection unavailable')+'. Email replies and separate Work reminders use their existing workers.';
 $('household-budget').textContent=state.month+' Central calendar month: '+cash(state.spentUsd)+' recorded use + '+cash(state.reservedUsd)+' held for pending/uncertain requests. Limit $5.00. A $0.32 reservation is required before each new generation; unused money is released after verified usage.';
 $('household-canary').textContent=state.canary?.status==='PASS'?'Connection test passed: '+state.canary.text:state.canaryOperation?'Original connection test: '+state.canaryOperation.status.replaceAll('_',' ')+'. Its reservation and original outcome must be reconciled; a repeated click does not submit a replacement request.':'No successful connection test is recorded. Testing creates one reply without sending SMS or email; its API use counts toward $5.';
 $('household-toggle').textContent=state.enabled?'Pause hosted replies':'Enable hosted replies';
 $('household-paused').textContent=state.pausedRecipients?.length?'Participant pauses: '+state.pausedRecipients.join(', ')+'. They remain paused when the global switch is enabled.':'No participant pause is recorded.';
 const select=$('household-resume-person'),prior=select.value;select.replaceChildren();
 for(const person of state.pausedRecipients||[]){const option=document.createElement('option');option.value=person;option.textContent=person;select.append(option);}
 if([...select.options].some(o=>o.value===prior))select.value=prior;
 $('household-resume').hidden=!state.pausedRecipients?.length;
}
async function refresh(){state=await api();render();}
async function run(action){
 if(busy)return;busy=true;root.querySelectorAll('button').forEach(b=>b.disabled=true);
 try{await action();}catch(e){$('household-state').textContent=e.message.replaceAll('_',' ')+'. No uncertain operation will be retried automatically. Refresh status and consult recovery instructions.';}
 finally{busy=false;root.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
if(root){
 $('household-refresh').addEventListener('click',()=>run(refresh));
 $('household-probe').addEventListener('click',()=>run(async()=>{await refresh();const d=await api(undefined,'/preflight');$('household-state').textContent=d.ready?'Selected Gemini model is available. This check generated no reply and sent no message.':'Selected Gemini model unavailable'+(d.providerStatus?' (provider '+d.providerStatus+')':'')+'. Preserve existing messages; enable remains blocked.';}));
 $('household-test').addEventListener('click',()=>run(async()=>{state=await api({action:'canary'});render();}));
 $('household-toggle').addEventListener('click',()=>run(async()=>{if(!state)await refresh();state=await api({action:'configure',enabled:!state.enabled,expectedVersion:state.version,authorityRef:authority});render();}));
 $('household-resume').addEventListener('submit',e=>{e.preventDefault();run(async()=>{if(!$('household-resume-consent').checked)throw Error('participant_request_to_resume_required');state=await api({action:'resumeRecipient',enabled:state.enabled,expectedVersion:state.version,authorityRef:authority,recipient:$('household-resume-person').value,participantRequestedResume:true});$('household-resume-consent').checked=false;render();});});
 document.addEventListener('gs-messages-loaded',()=>run(refresh));
 void run(refresh);
}
