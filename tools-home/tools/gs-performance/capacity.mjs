const $=id=>document.getElementById(id),mib=n=>n==null?'Unknown':(n/1048576).toFixed(1)+' MiB';
let busy=false;
const central=t=>t?new Date(t).toLocaleString('en-US',{timeZone:'America/Chicago'})+' Central':'Not observed';
async function keythchat(){
 try{
  const r=await fetch('/health/keythchat',{cache:'no-store',signal:AbortSignal.timeout(10000)});const d=await r.json();
  if(d.service!=='keythchat'||typeof d.status!=='string')throw Error('Unexpected health response');
  const last=Date.parse(d.lastCompletedAt),fresh=Number.isFinite(last)&&Date.now()-last<600000&&Date.now()-last>=-60000;
  $('keythchat-state').textContent=(!r.ok?'Needs attention':!fresh?'No recent completed check':d.status==='running'?'Running':d.status==='degraded'?'Running with an unresolved issue':d.status)+' · checked '+central(new Date().toISOString());
  $('keythchat-state').className=r.ok&&fresh&&d.status==='running'?'normal':'warning';
  $('keythchat-time').textContent='Latest completed check: '+central(d.lastCompletedAt)+' · Expected check every five minutes.';
  $('keythchat-runners').textContent=['household','communicationsHealth',...(d.replyEngine?['householdReplies']:[])].map(k=>{const x=d.runners?.[k],name=k==='household'?'Household routine':k==='householdReplies'?'Hosted SMS replies':'Message health';return name+': '+(!x?'not reported':x.failed?'failed':x.running?'checking':x.completedAt?'last check completed':'not yet completed');}).join(' · ')+(d.replyEngine?' · Reply engine '+(d.replyEngine.enabled?'enabled':'paused')+(d.replyEngine.error?' · needs attention':''):'');
  $('keythchat-incidents').textContent=(Number.isInteger(d.openIncidents)?d.openIncidents:'Unknown')+' unresolved incident(s). A historical failure remains open until reconciled; that alone does not mean today’s texts failed. Voice attachments are not supported by the current SMS adapter.';
 }catch{ $('keythchat-state').textContent='KeythChat check unavailable · '+central(new Date().toISOString());$('keythchat-state').className='warning';$('keythchat-time').textContent='Any earlier reading below is historical. Open Messages to inspect actual receipts.'; }
}
async function refresh(){
 if(busy)return;busy=true;
 const communicationCheck=keythchat();
 try{
  const response=await fetch('/api/service-health',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('Usage check unavailable ('+response.status+')');const d=await response.json(),m=d.memory,p=d.protection;
  $('state').textContent=(p.recentlyDeferred?'Capacity protection recently postponed work':m.level==='NORMAL'?'Normal':m.level==='UNKNOWN'?'Memory accounting unavailable':m.level==='CRITICAL'?'Critical memory pressure':'Memory warning')+' · '+(p.activeOperation?'Heavy work in progress':p.queued?'Heavy work waiting':'No heavy work in progress');$('state').className=m.level==='NORMAL'&&!p.recentlyDeferred?'normal':'warning';
  $('memory').textContent=mib(m.usedBytes)+' of '+mib(m.limitBytes)+(m.percent==null?'':' · '+m.percent+'%');$('meter').value=m.percent||0;
  $('protection').textContent=p.deferrals+' heavy operations postponed safely · '+p.queued+' waiting · '+p.gcRecoveryCount+' pressure recoveries';$('peak').textContent='Peak observed since this start: '+mib(m.peakUsedBytes)+' · Active work plus safety reserve: '+mib(p.reserveBytes+p.safetyBytes)+(p.archiveBootstrapReserveBytes?' · One-time archive plus safety: '+mib(p.archiveBootstrapReserveBytes+p.safetyBytes):'');
  const totals=d.traffic.reduce((a,b)=>({requests:a.requests+b.requests,bytes:a.bytes+b.responseBytes,errors:a.errors+b.errors}),{requests:0,bytes:0,errors:0});$('traffic').textContent='Last available hour: '+totals.requests+' requests · '+mib(totals.bytes)+' response bodies · '+totals.errors+' server errors';
  $('cache').textContent=d.counters.cacheHits+' saved-summary reads avoided a full history load · '+d.counters.staleResponses+' retained readings served during protection · '+mib(d.readCache.bytes)+' summary cache';
  $('upstream').textContent=d.counters.upstreamReads+' state-file loads · '+mib(d.counters.upstreamBytes)+' upstream file data · Largest state file read: '+mib(d.counters.largestStateBytes)+' · Largest compact response: '+mib(d.counters.largestResponseBytes);
  $('updated').textContent='Checked '+new Date(d.observedAtUtc).toLocaleString('en-US',{timeZone:'America/Chicago'})+' Central · Server started '+new Date(d.bootedAtUtc).toLocaleString('en-US',{timeZone:'America/Chicago'});
 }catch(error){$('state').textContent=error.message+'. Last displayed readings retained.';$('state').className='warning';}finally{await communicationCheck;busy=false;}
}
$('refresh').addEventListener('click',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)refresh();},15000);refresh();
