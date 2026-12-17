const validDate=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const stamp=v=>validDate(v)?new Date(v).toLocaleString('en-US',{timeZone:'America/Chicago'})+' CT':'unavailable';
const rows=data=>data?.grid?.rows||[];
const latest=(data,platform)=>rows(data).filter(r=>r.platform===platform&&validDate(r.observedAtUtc)).reduce((at,r)=>!at||Date.parse(r.observedAtUtc)>Date.parse(at)?r.observedAtUtc:at,null);
const reconnectCodes=new Set(['facebook_authorization_required','facebook_permission_required','facebook_choose_page','facebook_app_setup_required']);
function sourceFailure(result){
 const code=result?.errorCategory;
 if(code==='facebook_authorization_required'||result?.status==='auth_expired')return 'Facebook access expired or was revoked. Reconnect Facebook; last good readings kept.';
 if(code==='facebook_permission_required')return 'Facebook denied the required access. Reconnect Facebook; last good readings kept.';
 if(code==='facebook_choose_page')return 'Choose the Facebook Page to resume collection; last good readings kept.';
 if(code==='facebook_app_setup_required')return 'Facebook connection needs setup; last good readings kept.';
 if(code==='facebook_rate_limited'||result?.status==='rate_limited')return 'Facebook limited requests'+(validDate(result.nextEligibleUtc)?'; retry after '+stamp(result.nextEligibleUtc):'')+'. Last good readings kept.';
 if(result?.status==='error'||code&&!['facebook_collection_in_progress','facebook_collection_not_due'].includes(code))return 'Facebook refresh failed ('+(code||'source unavailable')+'); last good readings kept.';
 return null;
}
export function sourceDescription(data,platform=''){
 return [...new Set(rows(data).filter(r=>!platform||r.platform===platform).map(r=>r.platform))].map(p=>{
  const selected=rows(data).filter(r=>r.platform===p),sources=[...new Set(selected.map(r=>r.source).filter(Boolean))];
  const label=({facebook:'Facebook',instagram:'Instagram'})[p]||p;
  const source=sources.length&&sources.every(s=>s.startsWith('facebook_graph:'))?'Facebook API':sources.length&&sources.every(s=>s==='metricool_mcp')?label+' via Metricool':p+' · '+(sources.join(', ')||'source unavailable');
  return source+' · latest saved reading '+stamp(latest(data,p))+(selected.some(r=>r.stale===true)?' · Older readings':'');
 }).join(' | ');
}
// Initial load reads only the small checkpoint. Explicit Refresh uses the
// existing guarded Facebook collector once, then reads its saved result.
// A transport failure never automatically repeats a collection request.
export function createRefresh({request=fetch,clock=Date.now,onBusy=()=>{},onData=()=>{},onStatus=()=>{},onSignIn=()=>{},onReconnect=()=>{},pending={get:()=>null,set:()=>{}}}={}){
 let busy=false,data=null,pendingAt=pending.get();if(!validDate(pendingAt))pendingAt=null;
 const remember=at=>{pendingAt=at;pending.set(at);};
 async function getCheckpoint(){
  let response;try{response=await request('/api/gs-performance/cockpit',{cache:'no-store',signal:AbortSignal.timeout(15000)});}catch(error){throw Error(/Timeout|Abort/.test(error.name)?'Loading saved readings timed out; last good readings kept.':'Could not reach the cockpit; last good readings kept.');}
  onSignIn(response.status===401);
  if(response.status===401)throw Error('Sign in to read the cockpit; last good readings kept.');
  if(!response.ok)throw Error('Could not load saved readings (HTTP '+response.status+'); last good readings kept.');
  const next=await response.json();
  if(!Array.isArray(next.grid?.rows))throw Error('Invalid checkpoint; last good readings kept.');
  data=next;onData(next);return next;
 }
 function report(text,level='ok',result=data?.collection?.facebook){onReconnect(reconnectCodes.has(result?.errorCategory)||result?.status==='auth_expired');onStatus(text,level);}
 function savedStatus(prefix,platform){
  const result=platform==='instagram'?null:data?.collection?.facebook,failure=sourceFailure(result);
  if(data.checkpoint?.lastError)return report('Checkpoint save failed; showing the last verified readings.','error');
  report(failure||prefix+(data.stale?' · Older saved readings':'')+' · Checked '+stamp(data.retrievedAtUtc||new Date(clock()).toISOString()),failure?'error':data.stale?'warning':'ok',result);
 }
 async function refresh({collect=false,platform=''}={}){
  if(busy)return;busy=true;onBusy(true);onStatus(collect?'Refreshing… Checking source status':'Loading saved readings…','busy');
  let posted=false;
  try{
   const before=data;await getCheckpoint();
   const cp=data.collection?.facebook||{};
   if(pendingAt){
    if(validDate(cp.lastAttemptAtUtc)&&Date.parse(cp.lastAttemptAtUtc)>=Date.parse(pendingAt))remember(null);
    else return report('Previous Facebook refresh is still unconfirmed. Saved readings loaded; collection has not been repeated.','warning');
   }
   if(!collect)return savedStatus('Saved readings loaded',platform);
   if(platform==='instagram')return savedStatus('Instagram saved readings loaded; Metricool is not collected by this button',platform);
   if(validDate(cp.inProgressUntilUtc)&&Date.parse(cp.inProgressUntilUtc)>clock())return report('Facebook collection is already running; saved readings loaded. Refresh again when it finishes.','warning');
   const comparison=before||data;
   onStatus('Refreshing… Requesting Facebook API readings','busy');
   remember(validDate(data.retrievedAtUtc)?data.retrievedAtUtc:new Date(clock()).toISOString());posted=true;
   const response=await request('/api/gs-performance/widget/refresh',{method:'POST',headers:{'x-gs-command':'1'},cache:'no-store',signal:AbortSignal.timeout(90000)});
   if(response.status===401||response.status===403){remember(null);posted=false;onSignIn(true);throw Error('Sign in again to refresh Facebook; last good readings kept.');}
   if(!response.ok)throw Error('Facebook refresh could not be confirmed (HTTP '+response.status+').');
   const result=await response.json();
   if(!['success','partial','no_observations','auth_expired','rate_limited','error','skipped_checkpoint','unavailable'].includes(result?.status))throw Error('Facebook returned an unrecognized refresh result.');
   // The existing collector returns only after its result is persisted, or a
   // confirmed skip. A later checkpoint-read failure does not repeat this POST.
   remember(null);posted=false;onStatus('Refreshing… Loading saved result','busy');await getCheckpoint();
   const failure=sourceFailure(result)||sourceFailure(data.collection?.facebook);
   if(failure)return report(failure,'error',result);
   if(data.checkpoint?.lastError)return report('Facebook responded, but the cockpit checkpoint could not be saved. Last verified readings kept.','error',result);
   if(result.status==='skipped_checkpoint')return report((result.errorCategory==='facebook_collection_in_progress'?'Facebook collection is already running':'Facebook collection deferred')+(validDate(result.nextEligibleUtc)?' · Next eligible '+stamp(result.nextEligibleUtc):'')+'; saved readings loaded.','warning',result);
   if(result.status==='no_observations'||result.status==='unavailable')return report('Facebook returned no new readings; last good readings kept.','warning',result);
   if(!validDate(result.observedAtUtc)||!latest(data,'facebook')||Date.parse(latest(data,'facebook'))<Date.parse(result.observedAtUtc))return report('Facebook responded, but its new readings are not yet confirmed in the cockpit. Last verified readings shown.','warning',result);
   const advanced=!latest(comparison,'facebook')||Date.parse(latest(data,'facebook'))>Date.parse(latest(comparison,'facebook')),old=new Map(rows(comparison).map(r=>[r.publicationId,r.qty])),changed=rows(data).some(r=>r.platform==='facebook'&&old.get(r.publicationId)!==r.qty);
   const partial=result.status==='partial'?(result.held?.length?' · Some films unavailable':result.inventoryLimited?' · Catalog scan incomplete':' · Partial collection'):'';
   report((advanced?'New Facebook readings loaded': 'Facebook readings unchanged')+(advanced&&!changed?' · View counts unchanged':'')+partial+' · Checked '+stamp(data.retrievedAtUtc||new Date(clock()).toISOString()),result.status==='partial'?'warning':'ok',result);
  }catch(error){report(posted?'Facebook refresh result could not be confirmed. Last good readings kept; the next refresh will check its status before another collection.':error.message,'error');}
  finally{busy=false;onBusy(false);}
 }
 return {refresh};
}
