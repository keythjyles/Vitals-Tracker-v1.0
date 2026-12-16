const $=id=>document.getElementById(id),mib=n=>n==null?'Unknown':(n/1048576).toFixed(1)+' MiB';
let busy=false;
async function refresh(){
 if(busy)return;busy=true;
 try{
  const response=await fetch('/api/service-health',{cache:'no-store'});if(!response.ok)throw Error('Usage check unavailable ('+response.status+')');const d=await response.json(),m=d.memory,p=d.protection;
  $('state').textContent=(p.recentlyDeferred?'Capacity protection recently postponed work':m.level==='NORMAL'?'Normal':m.level==='UNKNOWN'?'Memory accounting unavailable':m.level==='CRITICAL'?'Critical memory pressure':'Memory warning')+' · '+(p.activeOperation?'Heavy work in progress':p.queued?'Heavy work waiting':'No heavy work in progress');$('state').className=m.level==='NORMAL'&&!p.recentlyDeferred?'normal':'warning';
  $('memory').textContent=mib(m.usedBytes)+' of '+mib(m.limitBytes)+(m.percent==null?'':' · '+m.percent+'%');$('meter').value=m.percent||0;
  $('protection').textContent=p.deferrals+' heavy operations postponed safely · '+p.queued+' waiting · '+p.gcRecoveryCount+' pressure recoveries';$('peak').textContent='Peak observed since this start: '+mib(m.peakUsedBytes)+' · Active work plus safety reserve: '+mib(p.reserveBytes+p.safetyBytes)+(p.archiveBootstrapReserveBytes?' · One-time archive plus safety: '+mib(p.archiveBootstrapReserveBytes+p.safetyBytes):'');
  const totals=d.traffic.reduce((a,b)=>({requests:a.requests+b.requests,bytes:a.bytes+b.responseBytes,errors:a.errors+b.errors}),{requests:0,bytes:0,errors:0});$('traffic').textContent='Last available hour: '+totals.requests+' requests · '+mib(totals.bytes)+' response bodies · '+totals.errors+' server errors';
  $('cache').textContent=d.counters.cacheHits+' saved-summary reads avoided a full history load · '+d.counters.staleResponses+' retained readings served during protection · '+mib(d.readCache.bytes)+' summary cache';
  $('upstream').textContent=d.counters.upstreamReads+' state-file loads · '+mib(d.counters.upstreamBytes)+' upstream file data · Largest state file read: '+mib(d.counters.largestStateBytes)+' · Largest compact response: '+mib(d.counters.largestResponseBytes);
  $('updated').textContent='Checked '+new Date(d.observedAtUtc).toLocaleString('en-US',{timeZone:'America/Chicago'})+' Central · Server started '+new Date(d.bootedAtUtc).toLocaleString('en-US',{timeZone:'America/Chicago'});
 }catch(error){$('state').textContent=error.message+'. Last displayed readings retained.';$('state').className='warning';}finally{busy=false;}
}
$('refresh').addEventListener('click',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});setInterval(()=>{if(!document.hidden)refresh();},15000);refresh();
