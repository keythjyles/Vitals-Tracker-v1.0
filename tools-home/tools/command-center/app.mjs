const backend = 'https://gs-previewlock-api.onrender.com';
if (location.hostname.endsWith('github.io')) location.replace(backend + '/command/');
const $ = selector => document.querySelector(selector);
const roles = ['Command', 'Pighead Production', 'Engineering', 'Distribution', 'Turkey Production', 'Advertising Campaigns'];
const node = (tag, value, className) => { const n = document.createElement(tag); n.textContent = value; if (className) n.className = className; return n; };
let revision = null, ledger = null, pageToken = null, authorized = null, preparedImport = null;
let youtubePlan = null, youtubeOperation = null, youtubeEpoch = 0;
let productionStarting = false, pendingProductionStart = readPendingProduction();
function readPendingProduction(){
 try{const p=JSON.parse(sessionStorage.getItem('gs-production-pending')||'null');return p?.type==='production_start'&&/^gs-production-[a-f0-9-]{36}$/.test(p.id||'')&&/^gs-batch-[a-f0-9-]{36}$/.test(p.batchId||'')?p:null;}catch{return null;}
}
function persistPendingProduction(){try{if(pendingProductionStart)sessionStorage.setItem('gs-production-pending',JSON.stringify(pendingProductionStart));else sessionStorage.removeItem('gs-production-pending');}catch{}}
const pendingEvents = new Map();
const notice = $('#notice');
async function api(path, data) {
 const response = await fetch(path, {credentials: 'same-origin', cache: 'no-store', ...(data ? {method: 'POST',
  headers: {'content-type': 'application/json', 'x-gs-command': '1'}, body: JSON.stringify(data)} : {})});
 const result = await response.json();
 if (!response.ok) throw Object.assign(Error(result.error || 'Request unavailable'), {status: response.status, result});
 return result;
}
function clear() {
 $('#public-board').hidden = true;
 revision = null; ledger = null; authorized = null; $('#workspace').hidden = true; $('#signout').hidden = true;
 $('#production-start').disabled = true;
 for (const id of ['#agents', '#tasks', '#messages', '#decisions', '#mail-list', '#youtube-inventory']) $(id).replaceChildren();
 $('#mail-body').textContent = ''; $('#mail-body').hidden = true; $('#mail-send').hidden = true;
 $('#compose').reset(); $('#message').reset(); $('#signin').hidden = false;
 preparedImport = null; $('#board-import').reset(); $('#import-preview').textContent = ''; $('#import-save').disabled = true;
 $('#youtube-plan').textContent = ''; $('#youtube-plan').hidden = true; $('#youtube-notice').textContent = ''; $('#youtube-preview').reset();
 youtubeEpoch++; youtubePlan = null; youtubeOperation = null; $('#youtube-authorize').reset(); $('#youtube-authorize').hidden = true;
 $('#youtube-apply').hidden = true; $('#youtube-reconcile').hidden = true; $('#youtube-result').hidden = true; $('#youtube-result').textContent = '';
}
const describe = session => 'GS ' + session.role + ' · ' + session.label + ' · ' + session.workerType;
function render(data) {
 $('#public-board').hidden = true;
 ledger = data.ledger; revision = data.rev;
 renderMethods(data.methods);
 renderStorage(data.storage, ledger.storageJobs);
 renderProduction(ledger.production, ledger.sessions, true);
 $('#import-panel').hidden = Object.keys(ledger.sessions).length > 0 || ledger.events.length > 0 || ledger.imports.length > 0;
 $('#import-notice')?.remove();
 if (ledger.imports.length) { const imported = node('p', ledger.authority?.state === 'COMMAND' ? 'This is the canonical operations board. Original history is retained.' : 'Imported source history is retained. The existing board remains authoritative until GS 00 confirms cutover.', 'muted'); imported.id = 'import-notice'; $('#workspace').prepend(imported); }
 for (const id of ['#agents', '#tasks', '#messages', '#decisions']) $(id).replaceChildren();
 $('#owners').replaceChildren(); $('#recipients').replaceChildren(node('option', 'All sessions')); $('#recipients').firstChild.value = '';
 for (const [index, title] of roles.entries()) {
  const role = String(index).padStart(2, '0'), sessions = Object.values(ledger.sessions).filter(s => s.role === role);
  const group = node('article', ''); group.append(node('strong', 'GS ' + role + ' — ' + title));
  if (!sessions.length) group.append(node('p', 'No registered session', 'muted'));
  for (const session of sessions) {
   const row = node('div', ''); row.append(node('p', session.label + ' · ' + session.workerType + ' · ' + session.status + ' (reported)'));
   row.append(node('small', session.id));
   if (session.lastCheckin) {
    const age = Date.now() - Date.parse(session.lastCheckin);
    row.append(node('p', new Date(session.lastCheckin).toLocaleString() + (age > 7200000 ? ' · Old check-in' : ''), age > 7200000 ? 'stale' : 'muted'));
   }
   if (session.summary) row.append(node('p', session.summary));
   if (session.blockers) row.append(node('p', 'Blocked: ' + session.blockers));
   if (session.nextAction) row.append(node('p', 'Next: ' + session.nextAction));
   group.append(row);
   const option = node('option', describe(session)); option.value = session.id; $('#recipients').append(option);
   if (session.workerType === 'chat' && session.status !== 'RETIRED') $('#owners').append(option.cloneNode(true));
  }
  $('#agents').append(group);
 }
 for (const [id, task] of Object.entries(ledger.tasks)) {
  const row = node('article', ''); row.append(node('strong', id + ' · ' + task.status), node('p', task.ownerId));
  $('#tasks').append(row);
 }
 const acknowledgments = new Set(ledger.events.filter(e => e.input.type === 'acknowledge').map(e => e.input.messageId));
 for (const event of ledger.events.filter(e => ['message', 'handoff', 'acknowledge', 'imported_message'].includes(e.input.type)).slice(-30).reverse()) {
  const row = node('article', ''); row.append(node('small', event.actor + ' · ' + new Date(event.at).toLocaleString()),
   node('p', event.input.text), node('small', event.input.type + (event.input.task ? ' · ' + event.input.task : '') + (acknowledgments.has(event.id) ? ' · Acknowledged' : '')));
  if (event.input.toSessionId) row.append(node('small', ' · To ' + event.input.toSessionId));
  $('#messages').append(row);
 }
 for (const event of ledger.events.filter(e => e.input.type === 'decision' && e.input.status === 'PENDING')) {
  const row = node('article', ''); row.append(node('strong', 'Pending decision'), node('p', event.input.text)); $('#decisions').append(row);
 }
 if (!$('#decisions').children.length) $('#decisions').append(node('p', 'No pending decisions recorded.', 'muted'));
 $('#workspace').hidden = false; $('#signin').hidden = true; $('#signout').hidden = false;
}
function appendBoardText(parent,value){
 const text=String(value||''),pattern=/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g;let at=0;
 for(const match of text.matchAll(pattern)){
  parent.append(document.createTextNode(text.slice(at,match.index)));
  const link=node('a',match[1]);link.href=match[2];link.target='_blank';link.rel='noopener noreferrer';parent.append(link);at=match.index+match[0].length;
 }
 parent.append(document.createTextNode(text.slice(at)));return parent;
}

function renderMethods(view) {
 const list=$('#methods-catalog'), agents=$('#methods-agents'), uses=$('#methods-uses');
 list.replaceChildren(); agents.replaceChildren(); uses.replaceChildren();
 if(!view?.catalog){$('#methods-status').textContent='Methods are unavailable. Preserve an honest blocked checkpoint and retry through the existing Command read route.';$('#methods-coverage').textContent='Adoption is unverified.';return;}
 $('#methods-status').textContent='Version '+view.libraryVersion+' · '+(view.policy?.enabled?'Required for new work':'Rollout verification in progress');
 $('#methods-status').className=view.policy?.enabled?'method-pass':'';
 const c=view.counts;
 $('#methods-coverage').textContent=c.acknowledged+' of '+c.registered+' registered sessions acknowledged this version; '+c.recordedUses+' recorded uses, '+c.verifiedUses+' independently verified. '+c.productionArtifactsWithEvidence+' production artifacts carry method evidence. Dormant sessions adopt on their next execution.';
 for(const method of view.catalog.methods){
  const card=node('article',''); card.append(node('h3',method.title),node('p',method.version+' · '+method.status),node('p',method.scope));
  for(const [title,items] of [['Required inputs',method.inputs],['Execution',method.steps],['Acceptance',method.acceptance],['Known failures',method.knownFailures]]){
   const section=node('details','');section.append(node('summary',title));const rows=node(title==='Execution'?'ol':'ul','');for(const item of items)rows.append(node('li',item));section.append(rows);card.append(section);
  }
  const link=node('a','Read method and evidence format');link.href='https://github.com/keythjyles/Vitals-Tracker-v1.0/blob/gs-command-center-r1/tools-home/tools/command-center/methods/'+method.document;link.target='_blank';link.rel='noopener noreferrer';card.append(link);list.append(card);
 }
 for(const s of [...view.sessions].sort((a,b)=>Number(b.current)-Number(a.current))){const row=node('p',s.label+' · '+(s.current?'Acknowledged '+new Date(s.acknowledgedAt).toLocaleString():'Pending next execution'));if(s.current)row.className='method-pass';agents.append(row);}
 for(const u of [...view.uses].reverse().slice(0,20)){const row=node('article','');row.append(node('strong',u.methodId+' '+u.version+' · '+u.status),node('p',u.targetId),node('small','Creator '+u.creatorId+(u.reviewerId?' · Reviewer '+u.reviewerId:'')));uses.append(row);}
 if(!view.uses.length)uses.append(node('p','No method-use evidence saved yet. A prompt update alone does not count.','muted'));
}

function renderPublic(data) {
 renderMethods(data.methods);
 renderStorage(data.storage, data.storageJobs);
 renderProduction(data.production, data.sessions, false);
 $('#public-status').textContent = data.authority?.state === 'COMMAND' ? 'Current operations board. Check-ins show the latest saved reports.' : 'Migration checks are in progress. The existing board remains active.';
 $('#public-instructions').textContent = data.instructions || '';
 for (const id of ['#public-agents','#public-tasks','#public-messages']) $(id).replaceChildren();
 for (const s of Object.values(data.sessions || {})) {
  const row=node('article','');row.append(node('strong',s.label+' · '+s.workerType),node('p',s.status+' · '+s.id));
  if(s.lastCheckin)row.append(node('small',new Date(s.lastCheckin).toLocaleString()));
  for(const k of ['summary','blockers','nextAction'])if(s[k])row.append(node('p',s[k]));
  $('#public-agents').append(row);
 }
 for(const [id,t] of Object.entries(data.tasks || {})){
  const row=node('article','');row.append(node('strong',id+' · '+t.status),node('p',t.ownerId));
  if(t.description)row.append(appendBoardText(node('p',''),t.description));$('#public-tasks').append(row);
 }
 for(const e of (data.events||[]).slice(-30).reverse()){
  const row=node('article','');row.append(node('small',e.actor+' · '+new Date(e.at).toLocaleString()),appendBoardText(node('p',''),e.input.text||''));$('#public-messages').append(row);
 }
 $('#public-board').hidden=false;
}

const storageBytes = v => {if(typeof v!=='number'||!Number.isFinite(v))return 'Unknown';const i=v>0?Math.min(4,Math.floor(Math.log10(v)/3)):0;return new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(v/1000**i)+' '+['B','KB','MB','GB','TB'][i];};
let storageOffset=0, storageBusy=false, storageQuery=null;
function storageTable(parent, rows){const table=node('table','');for(const [label,value] of rows){const row=node('tr','');row.append(node('th',label),node('td',value));table.append(row);}parent.append(table);}
function renderStorage(data, queued=[]){
 const providers=data?.summary?.providers || data?.providers || {};
 $('#storage-providers').replaceChildren();$('#storage-jobs').replaceChildren();$('#storage-trends').replaceChildren();
 if(!data || data.status==='UNAVAILABLE'){$('#storage-notice').textContent='Storage measurements are unavailable. Existing assets remain retained.';return;}
 $('#storage-notice').textContent=(data.updatedAt||data.summary?.at?'Measured '+new Date(data.updatedAt||data.summary.at).toLocaleString()+'. ':'')+'Reclaimed space and recoverable removals are recorded separately. Verified cumulative reclaimed: '+storageBytes(data.totals?.verifiedReclaimedBytes??data.totals?.storageReclaimedBytes)+'.';
 const select=$('#storage-search select[name=provider]'),selected=select.value;select.replaceChildren(node('option','All providers'));select.firstChild.value='';
 for(const [id,p] of Object.entries(providers)){
  const option=node('option',p.label||id);option.value=id;select.append(option);
  const card=node('article','');card.append(node('strong',p.label||id));
  storageTable(card,[['Total storage used',storageBytes(p.totalStorageUsedBytes)],['Available capacity',storageBytes(p.availableCapacityBytes)],['Utilized',typeof p.percentageUtilized==='number'?p.percentageUtilized.toFixed(1)+'%':'Unknown'],[['descript','heygen'].includes(id)?'Indexed resource records':'Indexed files',String(p.totalIndexedFiles??p.indexedFiles??'Unknown')],['Known indexed bytes',storageBytes(p.knownIndexedBytes)],['Files with unmeasured size',String(p.unknownSizeFiles??'Unknown')],['Exact duplicates identified',String(p.duplicateFilesIdentified??'Unknown')],['Cleanup candidates',String(p.cleanupCandidates??'Unknown')],['Recoverable candidates',storageBytes(p.recoverableStorageBytes)],['Space reclaimed',storageBytes(p.actualReclaimedBytes)],['Quarantined assets',String(p.quarantinedAssets??'Unknown')],['Permanent assets verified',String(p.permanentAssetsPreserved??'Unknown')],['Unclassified issues',String(p.unresolvedClassificationIssues??'Unknown')]]);
  if(p.indexComplete!==undefined)card.append(node('p',p.indexComplete?'Accessible listing complete.':'Listing is incomplete.','muted'));
  if(p.accessGap||p.scope)card.append(node('p',p.accessGap||p.scope,'muted'));$('#storage-providers').append(card);
 }
 if([...select.options].some(o=>o.value===selected))select.value=selected;
 const p=data.policy||{};$('#storage-policy').textContent='Permanent, final and reusable assets are retained. Intermediate renders: '+(p.intermediateDays??7)+' days after verified completion. Disposable tests: '+(p.disposableHours??48)+' hours after verified classification and dependencies. Recoverable quarantine: '+(p.quarantineDays??30)+' days where supported. Unclassified assets remain held. Routine eligible rerenders are already authorized.';
 const queuedJobs=Array.isArray(queued)?queued:Object.values(queued||{});
 const jobs=[...new Map([...queuedJobs,...(data.boardCompletionJobs||[]),...(data.jobs||[])].map(j=>[j.id,j])).values()];
 for(const j of jobs.slice(-15).reverse()){const row=node('p',(j.projectId||j.sourceId||j.id)+' · '+(j.status||'REVIEW_PENDING'));$('#storage-jobs').append(row);}
 if(!jobs.length)$('#storage-jobs').append(node('p','No new completion reviews queued.','muted'));
 for(const t of (data.trends||data.trend||[]).slice(-12).reverse())$('#storage-trends').append(node('p',new Date(t.at||t.observedAt).toLocaleString()+' · indexed '+storageBytes(t.indexedBytes??t.totalIndexedBytes)+' · reclaimed '+storageBytes(t.actualReclaimedBytes)));
 if(!$('#storage-trends').children.length)$('#storage-trends').append(node('p','Trends begin with the first measured baseline.','muted'));
}
async function searchStorage(more=false){
 if(storageBusy)return;storageBusy=true;$('#storage-more').disabled=true;
 if(!more){storageOffset=0;storageQuery=new URLSearchParams(new FormData($('#storage-search')));$('#storage-assets').replaceChildren();}
 const params=new URLSearchParams(storageQuery);params.set('limit','50');params.set('offset',String(storageOffset));
 $('#storage-results-notice').textContent='Searching the measured asset index…';
 try{const result=await api('/api/gs-command/storage/assets?'+params);const assets=result.assets||result.items||[];
  for(const a of assets){const card=node('article','');card.append(node('strong',a.name||a.filename||a.assetId),node('p',(a.provider||'')+' · '+(a.category||'E')+' · '+storageBytes(a.sizeBytes)),node('small',a.assetId||''));
   const location=node('p','');const url=a.url||a.locationUrl||a.location;if(/^https:\/\//.test(url||''))productionLink(location,'Open asset',url);else location.textContent=String(url||'');card.append(location);
   if(a.projectIds?.length)card.append(node('p','Projects: '+a.projectIds.join(', ')));if(a.hash)card.append(node('small',a.hash.algorithm+': '+a.hash.value));$('#storage-assets').append(card);}
  storageOffset+=assets.length;$('#storage-results-notice').textContent=String(result.total??storageOffset)+' matching indexed assets. Unclassified files are retained.';$('#storage-more').hidden=!(result.hasMore??result.has_more??(typeof result.total==='number'&&storageOffset<result.total));
 }catch{$('#storage-results-notice').textContent='Asset search is unavailable. Try again after the next inventory update.';$('#storage-more').hidden=true;}
 finally{storageBusy=false;$('#storage-more').disabled=false;}
}
$('#storage-search').addEventListener('submit',e=>{e.preventDefault();searchStorage(false);});$('#storage-more').addEventListener('click',()=>searchStorage(true));

const productionStages = {research:'Audience and concept',script:'Script and hook',assets:'Existing assets',method:'Production method',narration_visuals:'Narration and visuals',assembly_mix:'Assembly and mix',graphics:'Graphics and cover',packaging:'Platform packages',review:'Independent review',postable:'Ready to post'};
function productionLink(parent, label, url) {
 try { const u = new URL(url); if (u.protocol !== 'https:') return; const link=node('a',label);link.href=u.href;link.target='_blank';link.rel='noopener noreferrer';parent.append(link); } catch {}
}
function renderProduction(production, sessions, connected) {
 const reconciled=pendingProductionStart&&production?.batches?.[pendingProductionStart.batchId];
 if(reconciled){pendingProductionStart=null;persistPendingProduction();}
 $('#production-start').disabled = !connected || productionStarting;
 $('#production-start').textContent=pendingProductionStart?'Retry same batch':'Produce 5';
 const batches = Object.values(production?.batches || {}).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
 $('#production-notice').textContent = connected ? 'One batch creates five jobs for the existing workers. Reuse assets first; new generation budget $0. A finished batch needs five independent passes.' : 'Sign in to start a batch. Saved progress is visible below.';
 if(connected&&pendingProductionStart)$('#production-notice').textContent='A previous batch save is unverified. Retry preserves that exact batch; refresh reconciles any saved result.';
 if(connected&&reconciled)$('#production-notice').textContent='Previous batch save verified from the current board. Its five jobs are shown below.';
 const list=$('#production-batches');list.replaceChildren();
 if (!batches.length) { list.append(node('p','No production batch saved yet.','muted'));return; }
 for(const batch of batches) {
  const units=Array.isArray(batch.units)?batch.units:Object.values(batch.units||{});
  const ready=units.filter(u=>u.status==='POSTABLE').length;
  const card=node('article','','production-batch');
  card.append(node('strong',ready+' / 5 ready · '+(batch.status||'QUEUED')),node('small',batch.id+' · '+new Date(batch.createdAt).toLocaleString()));
  if(batch.brief)card.append(node('p',batch.brief));
  const costs=units.map(u=>u.costs?.generationUsd).filter(Number.isFinite);
  card.append(node('p','New generation: '+(costs.length?'$'+costs.reduce((a,b)=>a+b,0).toFixed(2):'not incurred')+' · Work usage: '+(units.some(u=>Number.isFinite(u.costs?.workUsage))?'see unit records':'not exposed'),'muted'));
  for(const unit of units){
   const detail=node('details','','production-unit');detail.append(node('summary',unit.title+' · '+unit.status));
   if(unit.methodVersions)detail.append(node('p','Methods: '+Object.entries(unit.methodVersions).map(([id,v])=>id+' '+v).join(' · ')));
   detail.append(node('p','Next: '+(unit.nextAction||productionStages[unit.stage]||unit.stage||'Audience and concept')));
   if(unit.blocker?.reason)detail.append(node('p',unit.blocker.reason,'stale'));
   detail.append(node('small','Owner: '+(sessions?.[unit.ownerId]?.label||unit.ownerId||'Unassigned')));
   const links=node('p','','production-links');productionLink(links,'Watch video',unit.artifact?.media?.url);productionLink(links,'View cover',unit.artifact?.cover?.url);if(links.children.length)detail.append(links);
   if(unit.review){
    detail.append(node('p','Independent review: '+(unit.review.passed?'PASS':'FIX')+(Number.isFinite(unit.review.weightedScore)?' · '+unit.review.weightedScore+'/100':'')));
    const table=node('table','');const head=node('tr','');head.append(node('th','Force'),node('th','Score'));table.append(head);
    for(const force of ['Stop','Gap','Momentum','Feeling','Reach']){const row=node('tr','');row.append(node('td',force),node('td',String(unit.review.forces?.[force]?.score??'—')+'/10'));table.append(row);}detail.append(table);
    if(unit.review.sendScenario)detail.append(node('p',unit.review.sendScenario.sender+' → '+unit.review.sendScenario.recipient+': '+unit.review.sendScenario.reason));
    if(unit.review.limits?.length)detail.append(node('p','Review limits: '+unit.review.limits.join('; '),'muted'));
   }
   for(const defect of unit.defects||unit.review?.defects||[])if(!defect.resolved)detail.append(node('p',defect.severity+' · '+(defect.start??'')+'s · '+defect.issue+' → '+defect.fix));
   if(unit.artifact?.packages){const packs=node('details','');packs.append(node('summary','Distribution packages'));for(const [platform,pkg]of Object.entries(unit.artifact.packages)){packs.append(node('h3',platform),node('strong',pkg.title),node('p',pkg.description),node('p',(pkg.hashtags||[]).join(' ')),node('p','CTA: '+pkg.cta));if(pkg.pinnedComment)packs.append(node('p','Pinned comment: '+pkg.pinnedComment));}detail.append(packs);}
   card.append(detail);
  }
  list.append(card);
 }
}

async function refresh() {
 $('#refresh').disabled = true;
 try {
  const session = await api('/api/gs-command/session');
  if (!session.connected) { clear(); const data=await api('/api/gs-command/public'); renderPublic(data); notice.textContent = session.signInAvailable ? 'Sign in with your Grill Sergeant Google account.' : 'Owner sign-in needs service configuration.'; return; }
  const data = await api('/api/gs-command');
  if (data.ledger?.schema !== 2) throw Error('Unsupported command ledger');
  render(data); notice.textContent = 'Snapshot verified ' + new Date().toLocaleString() + '.';
 } catch (error) { clear(); notice.textContent = error.status === 401 ? 'Sign in to view Command.' : 'Command connection unavailable. Refresh to retry.'; }
 finally { $('#refresh').disabled = false; }
}
async function saveEvent(event) {
 const signature = JSON.stringify(event);
 if (!pendingEvents.has(signature)) pendingEvents.set(signature, crypto.randomUUID());
 try { await api('/api/gs-command', {rev: revision, event: {id: pendingEvents.get(signature), ...event}}); pendingEvents.delete(signature); await refresh(); return true; }
 catch (error) { notice.textContent = error.status === 409 ? 'The board changed. Refresh before saving again.' : 'Change was not verified: ' + error.message; return false; }
}
$('#production-start').addEventListener('click', async () => {
 if(productionStarting||!ledger)return;
 productionStarting=true;$('#production-start').disabled=true;
 if(!pendingProductionStart){pendingProductionStart={id:'gs-production-'+crypto.randomUUID(),type:'production_start',batchId:'gs-batch-'+crypto.randomUUID(),authorizationRef:'Authenticated owner clicked Produce 5 in GS Command Center under the Autonomous Five-Unit Production directive of December 6, 2026.',brief:$('#production-brief').value.trim()};persistPendingProduction();}
 $('#production-notice').textContent='Saving five production jobs…';
 try{if(await saveEvent(pendingProductionStart)){pendingProductionStart=null;persistPendingProduction();$('#production-brief').value='';$('#production-notice').textContent='Five jobs saved and read back. The existing workers continue from this checkpoint.';}else $('#production-notice').textContent='Batch save is unverified. Refresh, then retry this same batch; its identity is retained.';}
 finally{productionStarting=false;$('#production-start').disabled=!ledger;}
});
$('#refresh').addEventListener('click', refresh);
$('#signout').addEventListener('click', async () => { try { await api('/api/gs-command/logout', {}); clear(); notice.textContent = 'Signed out.'; } catch { notice.textContent = 'Sign-out could not be verified.'; } });
$('#message').addEventListener('submit', async event => {
 event.preventDefault(); const input = Object.fromEntries(new FormData(event.target));
 if (await saveEvent({type: 'message', text: input.text, ...(input.task ? {task: input.task} : {}), ...(input.toSessionId ? {toSessionId: input.toSessionId} : {})})) event.target.reset();
});
$('#assignment').addEventListener('submit', async event => { event.preventDefault(); await saveEvent({type: 'assign', ...Object.fromEntries(new FormData(event.target))}); });
$('#import-file').addEventListener('change', async event => {
 preparedImport = null; $('#import-save').disabled = true;
 try {
  const file = event.target.files[0]; if (!file) return;
  if (file.size > 2 * 1024 * 1024) throw Error('Choose a board file smaller than 2 MB.');
  const input = JSON.parse(await file.text());
  if (!input.id || !input.authorizationRef || !Array.isArray(input.sessions) || !Array.isArray(input.tasks) || !input.snapshot?.content?.blocks || !input.sourceDigests) throw Error('Choose the prepared board import file.');
  preparedImport = input; $('#import-preview').textContent = input.sessions.length + ' sessions · ' + input.tasks.length + ' assignments · ' + input.snapshot.content.blocks.length + ' source blocks. Original IDs and history will be retained.';
  $('#import-save').disabled = false;
 } catch (error) { $('#import-preview').textContent = error instanceof SyntaxError ? 'The saved board file could not be read.' : error.message; }
});
$('#board-import').addEventListener('submit', async event => {
 event.preventDefault(); if (!preparedImport) return; $('#import-save').disabled = true;
 try {
  const result = await api('/api/gs-command/import', {rev: revision, import: preparedImport});
  revision = result.rev; await refresh(); $('#import-preview').textContent = 'History saved and verified. Existing board authority is retained.';
 } catch (error) { $('#import-preview').textContent = 'Import was not verified: ' + error.message; $('#import-save').disabled = false; }
});
async function checkMailConnection() {
 try {
  const result = await api('/api/gs-mail/connection');
  $('#mail-connect').hidden = result.accountVerified === true;
  const returned = new URLSearchParams(location.search).get('mail');
  const connectionIssue = {'gmail-api-disabled': 'Google accepted the permissions, but Gmail API is disabled in the existing Google project. Enable Gmail API there, then reconnect.',
   'gmail-api-denied': 'Google accepted the permissions, but Gmail API denied mailbox verification. Review the existing project and account restrictions before reconnecting.',
   'gmail-access-rejected': 'Google rejected the mailbox access token. Reconnect the GS account.',
   'gmail-api-unavailable': 'Google accepted the permissions, but the Gmail verification request was unavailable. No mailbox credential was saved.',
   'wrong-account': 'The connected account was not the GS mailbox. Connect grill.sergeant.collection@gmail.com.',
   'scope-or-offline-access-missing': 'Both requested email permissions and offline access are required. The connection was not saved.',
   'expired': 'The connection approval expired. Start a fresh GS Gmail connection.',
   'failed': 'Mailbox authorization was not verified or saved. Review the connection before retrying.'}[returned];
  $('#mail-connection').textContent = result.accountVerified ? 'GS mailbox verified.' : result.configured ? 'Mailbox connection needs attention: ' + (result.error || 'Verify access.') : connectionIssue || 'Connect grill.sergeant.collection@gmail.com to read mail. Sending still requires approval of each exact email.';
 } catch (error) { $('#mail-connection').textContent = 'Connection check unavailable: ' + error.message; }
}
$('#mail-check').addEventListener('click', checkMailConnection);
const youtubeErrors = {youtube_consent_required: 'Connect the Grill Sergeant YouTube account first.',
 youtube_api_not_enabled: 'Google accepted the permission, but YouTube Data API is disabled in the existing Google project. Enable it there, then reconnect.', youtube_wrong_channel: 'Choose the Grill Sergeant channel when connecting.',
 youtube_configuration_missing: 'YouTube connection needs service configuration.', youtube_management_scope_missing: 'Google did not grant the requested YouTube management permission.',
 youtube_unexpected_scope: 'Google returned unrelated permissions. The connection was not saved.',
 youtube_offline_grant_missing: 'Google did not return offline access. Start a fresh YouTube connection.',
 youtube_oauth_state_invalid: 'The YouTube connection approval could not be verified. Start a fresh connection.',
 youtube_oauth_state_expired: 'The YouTube connection approval expired. Start a fresh connection.',
 youtube_oauth_canceled: 'The YouTube connection was canceled.',
 youtube_quota_unavailable: 'YouTube quota is unavailable. Check the existing project before retrying.',
 youtube_storage_conflict: 'The saved YouTube connection changed. Check it before reconnecting.',
 youtube_storage_unavailable: 'Private YouTube credential storage is unavailable. Check the saved connection before retrying.',
 youtube_storage_invalid: 'The saved YouTube connection could not be verified. Review its private storage before reconnecting.',
 youtube_storage_write_unverified: 'YouTube credential storage was not verified. Check the saved connection before reconnecting.',
 youtube_authorization_failed: 'YouTube authorization was not verified. Check the saved connection before retrying.',
 youtube_snapshot_incomplete: 'The inventory is incomplete. Resolve missing items before previewing changes.',
 youtube_plan_state_changed: 'The channel changed after this preview. Create a fresh preview before authorizing another change.',
 youtube_authorization_expired: 'This exact-change authorization expired. Create and review a fresh preview.',
 youtube_execution_in_progress: 'A previous channel change needs verification before another can run.',
 youtube_outcome_needs_review: 'The result is uncertain. Verify the saved result; do not submit a replacement operation.',
 youtube_operation_write_unverified: 'The saved operation could not be verified. Check its result before taking another action.'};
const youtubeError = error => Object.hasOwn(youtubeErrors, error.message) ? youtubeErrors[error.message] : 'YouTube request was not verified: ' + error.message;
async function checkYouTubeConnection() {
 try {
  const result = await api('/api/gs-youtube/status');
  const returned = new URLSearchParams(location.search).get('youtube');
  const callbackIssue = returned && returned !== 'connected' ? youtubeError({message: Object.hasOwn(youtubeErrors, returned) ? returned : 'youtube_authorization_failed'}) : null;
  $('#youtube-notice').textContent = callbackIssue ? callbackIssue + (result.credentialStored ? ' The earlier saved connection is retained.' : '') :
   result.credentialStored ? 'Saved YouTube authorization found. Load inventory to verify current access.' :
   result.configured ? 'Connect the Grill Sergeant YouTube account to verify and save access.' : 'YouTube connection needs service configuration.';
  if (!callbackIssue && result.credentialStored && !youtubeOperation) {
   let id; try { id = localStorage.getItem('gs-youtube-operation'); } catch {}
   if (/^[A-Za-z0-9_-]{16,64}$/.test(id || '')) {
    try {
     const saved = await api('/api/gs-youtube/operation?id=' + encodeURIComponent(id));
     youtubePlan = saved.operation.plan; $('#youtube-plan').textContent = JSON.stringify(youtubePlan, null, 2); $('#youtube-plan').hidden = false;
     showYouTubeOperation(saved);
    } catch (error) {
     if (error.status === 404) { try { localStorage.removeItem('gs-youtube-operation'); } catch {} }
     else $('#youtube-notice').textContent = youtubeError(error) + ' The previous saved operation still needs review.';
    }
   }
  }
 } catch (error) { $('#youtube-notice').textContent = youtubeError(error); }
}
$('#youtube-check').addEventListener('click', checkYouTubeConnection);
$('#youtube-connect').addEventListener('click', async () => {
 $('#youtube-connect').disabled = true;
 try {
  const result = await api('/api/gs-youtube/connect', {}), destination = new URL(result.authorizationUrl);
  if (destination.origin !== 'https://accounts.google.com' || destination.pathname !== '/o/oauth2/v2/auth') throw Error('Invalid authorization destination');
  location.assign(destination.href);
 } catch (error) { $('#youtube-notice').textContent = youtubeError(error); }
 finally { $('#youtube-connect').disabled = false; }
});
$('#youtube-load').addEventListener('click', async () => {
 $('#youtube-load').disabled = true;
 try {
  const snapshot = await api('/api/gs-youtube/inventory');
  $('#youtube-inventory').replaceChildren();
  $('#youtube-inventory').append(node('p', snapshot.channel.snippet?.title + ' · ' + snapshot.videos.length + ' videos · ' + snapshot.playlists.length + ' playlists'));
  for (const list of snapshot.playlists) {
   const row = node('article', ''); row.append(node('strong', list.snippet?.title || list.id), node('p', list.id + ' · ' + list.items.length + ' memberships · ' + list.duplicateVideoIds.length + ' repeated videos'));
   $('#youtube-inventory').append(row);
  }
  $('#youtube-notice').textContent = snapshot.complete ? 'Fresh channel inventory verified. Previews read current state again before describing a change.' : 'Inventory contains unresolved items. Changes cannot be previewed until the inventory is complete.';
 } catch (error) { $('#youtube-inventory').replaceChildren(); $('#youtube-notice').textContent = youtubeError(error); }
 finally { $('#youtube-load').disabled = false; }
});
const pendingYouTubeResult = () => ['MUTATING', 'VERIFYING', 'UNKNOWN'].includes(youtubeOperation?.status);
function invalidateYouTubePlan() {
 youtubeEpoch++; youtubePlan = null; if (!pendingYouTubeResult()) youtubeOperation = null;
 $('#youtube-plan').hidden = true; $('#youtube-plan').textContent = ''; $('#youtube-authorize').hidden = true; $('#youtube-authorize').reset(); $('#youtube-apply').hidden = true;
}
const setYouTubeBusy = busy => {
 for (const input of document.querySelectorAll('#youtube-preview input,#youtube-preview select,#youtube-preview button,#youtube-authorize input,#youtube-authorize button,#youtube-apply,#youtube-reconcile')) input.disabled = busy;
};
function showYouTubeOperation(result) {
 const operation = result.operation; youtubeOperation = operation;
 $('#youtube-result').textContent = JSON.stringify(result, null, 2); $('#youtube-result').hidden = false;
 $('#youtube-authorize').hidden = true;
 $('#youtube-apply').hidden = operation.status !== 'AUTHORIZED' || Date.parse(operation.expiresAt) <= Date.now();
 $('#youtube-reconcile').hidden = !['MUTATING', 'VERIFYING', 'UNKNOWN'].includes(operation.status);
 try { localStorage.setItem('gs-youtube-operation', operation.id); } catch {}
 $('#youtube-notice').textContent = operation.status === 'AUTHORIZED' ? 'Exact YouTube change authorized for 15 minutes. Select Apply to make it.' :
  operation.status === 'COMPLETED' ? 'YouTube change saved and independently verified.' : operation.status === 'NOOP' ? 'The channel already matches the preview. No YouTube write was needed.' :
  operation.status === 'REJECTED' ? 'The change was not applied. The saved result records the reason.' : 'YouTube result needs verification. Do not submit a replacement operation.';
}
$('#youtube-preview').addEventListener('input', invalidateYouTubePlan);
$('#youtube-preview').addEventListener('submit', async event => {
 event.preventDefault();
 if (pendingYouTubeResult()) { $('#youtube-notice').textContent = 'Verify the previous YouTube result before creating another change.'; return; }
 invalidateYouTubePlan(); const epoch = youtubeEpoch;
 const input = Object.fromEntries(new FormData(event.target)), change = input.type === 'video.visibility' ? {type: input.type, videoId: input.videoId.trim(), privacyStatus: input.privacyStatus} :
  input.type === 'playlist.remove' ? {type: input.type, playlistId: input.playlistId.trim(), itemId: input.itemId.trim()} : {type: input.type, playlistId: input.playlistId.trim(), videoId: input.videoId.trim()};
 try {
  const plan = await api('/api/gs-youtube/preview', change);
  if (epoch !== youtubeEpoch) return;
  if (plan.executionImplemented !== true || plan.state !== 'preview' || !/^[a-f0-9]{64}$/.test(plan.planHash || '')) throw Error('Unexpected preview response');
  youtubePlan = plan; $('#youtube-authorize').hidden = false;
  $('#youtube-plan').textContent = JSON.stringify(plan, null, 2); $('#youtube-plan').hidden = false;
  $('#youtube-notice').textContent = 'Exact preview only. No YouTube change was made.';
 } catch (error) { $('#youtube-notice').textContent = youtubeError(error); }
});
$('#youtube-authorize').addEventListener('submit', async event => {
 event.preventDefault(); if (!youtubePlan) return;
 const plan = youtubePlan, epoch = youtubeEpoch, input = Object.fromEntries(new FormData(event.target)); setYouTubeBusy(true);
 try {
  const result = await api('/api/gs-youtube/authorize', {operationId: crypto.randomUUID(), plan, planHash: plan.planHash,
   ownerConfirmed: input.confirmed === 'on', authorizationRef: input.authorizationRef});
  if (epoch === youtubeEpoch) showYouTubeOperation(result);
 } catch (error) { if (epoch === youtubeEpoch) $('#youtube-notice').textContent = youtubeError(error); }
 finally { setYouTubeBusy(false); }
});
async function runYouTubeOperation(action) {
 if (!youtubeOperation) return;
 const operation = youtubeOperation, epoch = youtubeEpoch; setYouTubeBusy(true); $('#youtube-apply').hidden = true;
 try {
  const result = await api('/api/gs-youtube/' + action, {operationId: operation.id, planHash: operation.plan.planHash});
  if (epoch === youtubeEpoch) showYouTubeOperation(result);
 } catch (error) {
  if (epoch !== youtubeEpoch) return;
  if (error.result?.operation) showYouTubeOperation(error.result);
  else {
   $('#youtube-notice').textContent = youtubeError(error) + ' Verify the saved operation before taking another action.';
   $('#youtube-reconcile').hidden = false;
  }
 } finally { setYouTubeBusy(false); }
}
$('#youtube-apply').addEventListener('click', () => runYouTubeOperation('execute'));
$('#youtube-reconcile').addEventListener('click', async () => {
 if (!youtubeOperation) return;
 const epoch = youtubeEpoch; setYouTubeBusy(true);
 try {
  const saved = await api('/api/gs-youtube/operation?id=' + encodeURIComponent(youtubeOperation.id));
  if (epoch !== youtubeEpoch) return;
  showYouTubeOperation(saved);
  if (['MUTATING', 'VERIFYING', 'UNKNOWN'].includes(saved.operation.status)) await runYouTubeOperation('reconcile');
 } catch (error) { if (epoch === youtubeEpoch) $('#youtube-notice').textContent = youtubeError(error); }
 finally { setYouTubeBusy(false); }
});
const mailPath = () => '/api/gs-mail?role=' + $('#mail-role').value;
async function loadMail(more = false) {
 try {
  const result = await api(mailPath() + (more && pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''));
  if (!more) $('#mail-list').replaceChildren();
  pageToken = result.result.nextPageToken; $('#mail-more').hidden = !pageToken;
  for (const message of result.result.messages) {
   const button = node('button', message.id); button.type = 'button';
   button.addEventListener('click', async () => {
    try {
     const data = (await api(mailPath() + '&id=' + encodeURIComponent(message.id))).result;
     $('#mail-body').textContent = data.headers.map(h => h.name + ': ' + h.value).join('\n') + '\n\n' +
      (data.bodies.find(b => b.mimeType === 'text/plain')?.text || data.bodies.map(b => b.text).join('\n')) +
      (data.attachments.length ? '\n\nAttachments: ' + data.attachments.map(a => a.filename).join(', ') : '');
     $('#mail-body').hidden = false;
    } catch (error) { $('#mail-notice').textContent = error.message; }
   }); $('#mail-list').append(button);
  }
  $('#mail-notice').textContent = result.result.messages.length ? 'Select a message.' : 'No messages in this result.';
 } catch (error) { $('#mail-notice').textContent = error.message === 'gmail_not_configured' ? 'GS mailbox connection needs service configuration.' : 'Mailbox unavailable: ' + error.message; }
}
$('#mail-load').addEventListener('click', () => loadMail());
$('#mail-more').addEventListener('click', () => loadMail(true));
const invalidateMail = () => { authorized = null; $('#mail-send').hidden = true; };
$('#compose').addEventListener('input', invalidateMail);
$('#mail-role').addEventListener('change', () => { invalidateMail(); pageToken = null; $('#mail-list').replaceChildren(); $('#mail-body').textContent = ''; $('#mail-body').hidden = true; });
$('#compose').addEventListener('submit', async event => {
 event.preventDefault(); const input = Object.fromEntries(new FormData(event.target));
 try {
  const data = await api(mailPath(), {action: 'authorize', operationId: crypto.randomUUID(), rev: revision, ownerConfirmed: input.confirmed === 'on',
   authorizationRef: 'Owner reviewed exact recipients, subject and body in GS Command R3.', mail: {to: input.to.split(',').map(s => s.trim()), subject: input.subject, text: input.text}});
  authorized = data.operation; revision = data.rev; $('#mail-send').hidden = false; $('#mail-notice').textContent = 'Exact email authorized for 15 minutes. Select Send to deliver it.';
 } catch (error) { $('#mail-notice').textContent = 'Email authorization was not saved: ' + error.message; }
});
$('#mail-send').addEventListener('click', async () => {
 if (!authorized) return;
 $('#mail-send').disabled = true;
 try {
  const data = await api(mailPath(), {action: 'send', operationId: authorized.id, fingerprint: authorized.fingerprint, rev: revision});
  revision = data.rev; $('#mail-notice').textContent = data.operation.status === 'ACCEPTED' ? 'Gmail accepted the email. Receipt: ' + data.operation.receipt.id : 'Delivery needs review; do not retry.';
  invalidateMail();
 } catch (error) { invalidateMail(); $('#mail-notice').textContent = 'Check the delivery record before any further attempt: ' + error.message; }
 finally { $('#mail-send').disabled = false; }
});
if (!location.hostname.endsWith('github.io')) refresh().then(() => {
 if (!ledger) return;
 const returned = new URLSearchParams(location.search);
 if (returned.has('mail')) { $('#mail-panel').open = true; checkMailConnection(); }
 if (returned.has('youtube')) { $('#youtube-panel').open = true; checkYouTubeConnection(); }
});

