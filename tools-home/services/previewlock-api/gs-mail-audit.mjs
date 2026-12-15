import {randomBytes} from 'node:crypto';
import {auditAwait,auditBudget,auditFail,auditHash,MailAuditError,MAIL_AUDIT_OWNER,MAIL_AUDIT_PROTOCOL,MAIL_AUDIT_EVENT_TEXT,purposePattern,generationPattern,itemPattern,PACKET_MAX_BYTES,auditRequest} from './gs-mail-audit-store.mjs';
import {packetText,packetHash,verifyPacket} from './gs-mail-packet.mjs';
import {GmailError,createGsGmail} from './gs-gmail.mjs';
import {createGsMailboxAuth} from './gs-gmail-auth.mjs';
const coordinator={automationId:'6b0d936a65a48191bdf9d232a41e426e',sessionId:'GS-AC-20261201T020138000Z-R7N4K2QX'};
const repairActor='GS-A0-20261215T064338000Z-E26B55E3';
const views=['DRAFTS','SPAM','TRASH','ALL'],eventPattern=/^[A-Za-z0-9_-]{16,100}$/;
export function createAuditMailboxFactory({env=process.env,getToken,authenticate,request=fetch,clientHash}={}){return async budget=>{
 const bounded=auditRequest(request,budget),reader=createGsMailboxAuth({env,getToken,authenticate,request:bounded});
 const credentials=await auditAwait(reader.credentials(),budget.signal);if(!credentials)auditFail(403,'gmail_current_grant_unavailable');if(auditHash(credentials.clientId)!==clientHash)auditFail(403,'gmail_client_mismatch');
 const guarded=async(url,init)=>{const current=await auditAwait(reader.credentials(),budget.signal);if(!current)auditFail(403,'gmail_current_grant_unavailable');if(current.clientId!==credentials.clientId||current.refreshToken!==credentials.refreshToken)auditFail(403,'gmail_current_grant_changed');return bounded(url,init);};
 return createGsGmail(env,guarded,async()=>credentials);
};}
export const MAIL_BROWSER_ACTIVATION='GS-CANONICAL-MAIL-BROWSER-R3-20261215-E26B55E3';
const at=clock=>new Date(clock()).toISOString(), emptyView=()=>({pageToken:null,nextPageToken:null,items:[],cycleModes:[],lastCompleteAt:null});
const safeReadReason=error=>error instanceof MailAuditError?safeCode(error.message):'mail_audit_unavailable';
const safeCode=code=>/^(?:mail_|gmail_)[a-z0-9_]{1,80}$/.test(code||'')?code:'mail_audit_unavailable';
export function mailReviewCopy(message) {
 const subject = message.headers?.find(header => header.name.toLowerCase() === 'subject')?.value || '';
 const scan = [subject, ...(message.headers || []).map(header => header.value), ...(message.attachments || []).map(item => item.filename),
  ...(message.bodies || []).map(body => body.text.replace(/<[^>]{0,500}>/g, ' ').replace(/&(?:nbsp|#160|#xA0);/gi, ' '))].join('\n');
 if (!/(?:one[- ]time|verification|security|sign[- ]?in|log[- ]?in|authentication|your)\s+(?:pass)?code|\b(?:otp|passcode|passwordless|magic[- ]?link)\b|(?:sign[- ]?in|log[- ]?in|authentication|verification|reset|recovery)\s+(?:link|url)|password\s*(?:reset|[:=])|reset\s+(?:your\s+)?password|api[ _-]*key\s*[:=]|access[ _-]*token\s*[:=]|client[ _-]*secret\s*[:=]|bearer\s+[A-Za-z0-9_.-]{12}|[?&](?:access_token|auth_token|reset_token|verification_code)=[A-Za-z0-9_.%-]+|(?:^|\n)\s*\d{6,8}\s*(?:\n|$)/i.test(scan)) return message;
 const safeHeaders = (message.headers || []).filter(header => ['from', 'to', 'cc', 'bcc', 'date', 'message-id', 'delivered-to'].includes(header.name.toLowerCase()))
  .map(header => ['from', 'to', 'cc', 'bcc', 'delivered-to'].includes(header.name.toLowerCase()) ? {...header, value: (header.value.match(/[A-Za-z0-9.!#$%&'*+\/?^_`{|}~-]+@[A-Za-z0-9.-]+/g) || []).join(', ')} : header);
 return {...message, headers: safeHeaders.concat({name: 'Subject', value: 'Authentication or security message — secret content withheld'}),
  snippet: '', bodies: [], attachments: [], securityNotice: {secretContentWithheld: true, semanticScope: 'SECURITY_METADATA_ONLY',
   note: 'Do not copy, quote, submit or follow authentication codes, credentials or recovery links from this message. Use the approved secure authentication flow if sign-in is required.'}};
}
function boundedReviewCopy(message) {
 if (Buffer.byteLength(JSON.stringify(message)) <= PACKET_MAX_BYTES - 2048) return message;
 let next = structuredClone(message);
 next.bodyComplete = false; next.incompleteReasons = [...new Set([...(next.incompleteReasons || []), 'private_packet_size_limit'])];
 for (let attempt = 0; attempt < 20 && Buffer.byteLength(JSON.stringify(next)) > PACKET_MAX_BYTES - 2048; attempt++)
  for (const body of next.bodies || []) body.text = body.text.slice(0, Math.floor(body.text.length / 2));
 if (Buffer.byteLength(JSON.stringify(next)) > PACKET_MAX_BYTES - 2048) { next.attachments = (next.attachments || []).slice(0, 16); next.attachmentMetadataClipped = true; }
 if (Buffer.byteLength(JSON.stringify(next)) > PACKET_MAX_BYTES - 2048) auditFail(413, 'mail_audit_private_packet_metadata_limit');
 return next;
}
function legacyEligible(snapshot,clock,{ignoreExpiry=false}={}){
 const d=snapshot?.data,b=d?.binding;
 return Boolean(snapshot?.rev&&d?.schema==='GS-Mail-Audit-1'&&b?.revokedAt&&Number.isFinite(Date.parse(b.revokedAt))&&b.refreshToken===null&&
  !Object.entries(b).some(([key,value])=>key!=='refreshToken'&&/token|secret|cookie/i.test(key)&&value!=null)&&
  Number.isSafeInteger(b.expiresAt)&&(ignoreExpiry||b.expiresAt>clock())&&d.pending?.stage==='BODY_READY'&&
  !['fileId','proof','creationIntentAt','creationSource'].some(key=>Object.hasOwn(d.pending,key))&&
  Array.isArray(d.reviews)&&d.reviews.length===0&&Object.keys(d.seen||{}).length===0&&(d.counts?.reviewed||0)===0);
}
function representation(data,messageId,hash){return data.seen[messageId]?.representations?.[hash];}
function unresolved(entry){return entry.refs.filter(ref=>!Object.values(entry.results[ref.itemId]||{}).some(result=>result.complete));}
function failed(data,code,eventId,clock){const failure={at:at(clock),code:safeCode(code),...(eventId?{eventId}:{})};data.failures||=[];if(data.failures.length>=2000)auditFail(413,'mail_audit_archive_required');data.failures.push(failure);data.lastFailure=failure;}
function resolveFailure(data,clock){if(data.lastFailure&&views.every(view=>Date.parse(data.views[view].lastCompleteAt||'')>Date.parse(data.lastFailure.at)&&Date.parse(data.views[view].metadataInventoryCompleteAt||'')>Date.parse(data.lastFailure.at))){data.failures.at(-1).resolvedAt=at(clock);data.lastFailure=null;}}
function legacyChain(data,snapshot,clock,error=null){
 let code=error?'mail_audit_legacy_unavailable':!snapshot?.data||!snapshot.rev?'mail_audit_legacy_missing':
  !legacyEligible(snapshot,clock,{ignoreExpiry:true})?'mail_audit_legacy_stop_guard_failed':null;
 if(!code&&data&&(snapshot.rev!==data.legacy.rev||auditHash(snapshot.data)!==data.legacy.hash))code='mail_audit_legacy_changed';
 return {status:code?'UNVERIFIED':'VERIFIED',code,...(error?{reason:safeReadReason(error)}:{})};
}
function legacyPublic(snapshot,chain){
 const d=snapshot?.data;return {status:chain.status==='VERIFIED'?'STOPPED':'UNVERIFIED',chain:chain.status,
  observedStopped:Boolean(d?.binding?.revokedAt&&d.binding.refreshToken===null),...(chain.code?{code:chain.code}:{}),...(chain.reason?{reason:chain.reason}:{}),
  failedCanaryRetained:Boolean(d?.lastFailure),lastFailure:d?.lastFailure?{at:d.lastFailure.at,code:safeCode(d.lastFailure.code)}:null,
  reviewed:d?.counts?.reviewed||0,oldBodyNotMigrated:true,oldDriveCause:'UNRESOLVED_NO_DRIVE_DEPENDENCY'};
}
export function publicMailHealth(data,clock=Date.now,legacy=null,readErrors={}){
 const chain=readErrors.current?{status:'UNVERIFIED',code:'mail_audit_state_unavailable'}:legacyChain(data,legacy,clock,readErrors.legacy),issue=readErrors.current?'mail_audit_state_unavailable':chain.code||(!data&&!legacyEligible(legacy,clock)?'mail_audit_pilot_expired':null);
 const observedFailure=issue?{at:at(clock),code:issue,observationOnly:true}:null;
 const common={schema:'GS-Mail-Audit-Health-3',protocol:MAIL_AUDIT_PROTOCOL,semanticEvidence:'SIGNED_MODE_SCOPED_ATTESTATIONS_ONLY',nativeScheduledCoverage:'REQUIRES_ACTUAL_COORDINATOR_OWN_TAB_RUN_READ_ACCEPTANCE',legacy:legacyPublic(legacy,chain),
  readiness:{state:issue?'UNVERIFIED':'VERIFIED',legacyChain:chain.status,...(issue?{code:issue}:{}),...(readErrors.current?{reason:safeReadReason(readErrors.current)}:{})}};
 if(!data)return {...common,status:issue?'INCOMPLETE':'NOT_CONFIGURED',...(observedFailure?{lastFailure:observedFailure}:{}),receipts:[]};
 const p=data.purpose,pending=Object.values(data.views).flatMap(v=>v.items.filter(i=>i.status!=='REVIEWED'));
 const oldest=values=>{const n=values.map(x=>Date.parse(x||'')).filter(Number.isFinite);return n.length?new Date(Math.min(...n)).toISOString():null;};
 const oldestAt=oldest(pending.map(i=>i.discoveredAt));
 const status=issue?'INCOMPLETE':p.stoppedAt?'STOPPED':p.expiresAt<=clock()?'EXPIRED':data.lastFailure?'INCOMPLETE':data.pending?.stage==='REVIEW_REQUIRED'?'REVIEW_REQUIRED':data.pending?'BODY_READY':pending.some(i=>i.status==='INCOMPLETE')?'INCOMPLETE':'SCANNING';
 return {...common,status,purposeStatus:p.stoppedAt?'STOPPED':p.expiresAt<=clock()?'EXPIRED':'ACTIVE',purposeId:p.id,expiresAt:p.expiresAt,expiryBasis:'CONSERVATIVE_PILOT_PERMISSION_CAP_NOT_GMAIL_GRANT_DEADLINE',gsGrantProviderExpiry:'UNKNOWN',
  counts:{retrieved:data.counts.retrieved,coordinatorReviewed:data.counts.COORDINATOR,interactiveReviewed:data.counts.INTERACTIVE,coordinatorFullBodyReviewed:data.counts.COORDINATOR_FULL||0,coordinatorSecurityMetadataReviewed:data.counts.COORDINATOR_SECURITY||0,interactiveFullBodyReviewed:data.counts.INTERACTIVE_FULL||0,interactiveSecurityMetadataReviewed:data.counts.INTERACTIVE_SECURITY||0,incomplete:data.counts.incomplete,
   knownPendingItems:pending.length,knownPendingMessages:new Set(pending.map(i=>i.messageId)).size},backlogScope:'KNOWN_ENUMERATED_ITEMS_ONLY_NOT_TOTAL_MAILBOX',
  oldestKnownPendingAt:oldestAt,oldestKnownPendingAgeSeconds:oldestAt?Math.max(0,Math.floor((clock()-Date.parse(oldestAt))/1000)):null,
  oldestRetrievedUnreviewedMessageAt:oldest(pending.map(i=>i.messageReceivedAt)),
  lastCompleteInventoryAt:views.every(v=>data.views[v].metadataInventoryCompleteAt)?oldest(views.map(v=>data.views[v].metadataInventoryCompleteAt)):null,
  lastCompleteBodyAttestationAt:views.every(v=>data.views[v].lastCompleteAt)?oldest(views.map(v=>data.views[v].lastCompleteAt)):null,
  lastCompleteCoordinatorCycleAt:views.every(v=>data.views[v].lastCoordinatorCompleteAt)?oldest(views.map(v=>data.views[v].lastCoordinatorCompleteAt)):null,
  lastSuccessfulStepAt:data.receipts.at(-1)?.at||null,
  ...(observedFailure?{lastFailure:observedFailure,...(data.lastFailure?{retainedFailure:{at:data.lastFailure.at,code:safeCode(data.lastFailure.code)}}:{})}:data.lastFailure?{lastFailure:{at:data.lastFailure.at,code:safeCode(data.lastFailure.code)}}:{}),
  views:Object.fromEntries(views.map(v=>[v,{lastCompleteAt:data.views[v].lastCompleteAt||null,lastCompleteMode:data.views[v].lastCompleteMode||null,
   lastCoordinatorCompleteAt:data.views[v].lastCoordinatorCompleteAt||null,metadataInventoryCompleteAt:data.views[v].metadataInventoryCompleteAt||null,
   knownPendingItems:data.views[v].items.filter(i=>i.status!=='REVIEWED').length,metadataInventoryIncomplete:Boolean(data.views[v].metadataIncompleteReason)}])),
  receipts:data.receipts.slice(-80).map(row=>({eventId:row.eventId,actor:row.actor,sourceCommit:row.sourceCommit,requestPath:row.requestPath,
   operation:'mail_audit',protocol:MAIL_AUDIT_PROTOCOL,purposeId:row.purposeId,status:row.status,mode:row.mode,at:row.at,
   ...(row.reviewGeneration?{reviewGeneration:row.reviewGeneration}:{}),...(row.processedItems?{processedItems:row.processedItems.map(x=>({itemId:x.itemId,result:x.result}))}:{})}))};
}
export function authorizeMailAudit(input,{board,source}){
 const match=source.path?.match(/^tools-home\/tools\/command-center\/requests\/(coordinator|chat)\/([A-Za-z0-9_-]{16,100})\.json$/);
 if(input?.protocol!==MAIL_AUDIT_PROTOCOL||!purposePattern.test(input?.purposeId||''))auditFail(403,'mail_audit_protocol_purpose_required');
 if(source.actorId!=='251250579'||!/^[a-f0-9]{40}$/.test(source.commit||'')||!/^\d+$/.test(source.runId||'')||!match||input.schema!=='GS-Command-Request-1'||input.operation!=='mail_audit'||input.event?.id!==match[2]||input.event?.type!=='message'||input.event?.text!==MAIL_AUDIT_EVENT_TEXT||!['step','inventory','review'].includes(input.action||'step'))auditFail(403,'mail_audit_actor_denied');
 const allowed=['schema','operation','automationId','sessionId','protocol','purposeId','action','event','reviewGeneration','reviewItems','draftsRemainUnsent'];
 if(Object.keys(input).some(k=>!allowed.includes(k))||Object.keys(input.event).some(k=>!['id','type','text'].includes(k)))auditFail(400,'mail_audit_request_invalid');
 const self=board.sessions?.[input.sessionId];if(!self||['PAUSED','RETIRED'].includes(String(self.status).toUpperCase())||self.role!=='00')auditFail(403,'mail_audit_actor_denied');
 if(match[1]==='coordinator'){if(input.automationId!==coordinator.automationId||input.sessionId!==coordinator.sessionId||self.workerType!=='scheduled'||self.sessionRef!==coordinator.automationId)auditFail(403,'mail_audit_actor_denied');}
 else if(input.automationId!=='chat:'+repairActor||input.sessionId!==repairActor||self.workerType!=='implementation')auditFail(403,'mail_audit_actor_denied');
 if(input.action==='review'&&match[1]!=='coordinator')auditFail(403,'mail_audit_coordinator_review_required');
 if(input.action==='review')validateResults(input);
 else if(['reviewGeneration','reviewItems','draftsRemainUnsent'].some(k=>Object.hasOwn(input,k)))auditFail(400,'mail_audit_request_invalid');
 return {actor:input.sessionId,eventId:input.event.id,sourceCommit:source.commit,sourceRunId:source.runId,requestPath:source.path,requestHash:auditHash(input),
  protocol:MAIL_AUDIT_PROTOCOL,purposeId:input.purposeId,action:input.action||'step',mode:match[1]==='coordinator'?'COORDINATOR':'INTERACTIVE',reviewGeneration:input.reviewGeneration,reviewItems:input.reviewItems,draftsRemainUnsent:input.draftsRemainUnsent};
}
export function validateResults(input){
 if(!generationPattern.test(input.reviewGeneration||'')||input.draftsRemainUnsent!==true||!Array.isArray(input.reviewItems)||!input.reviewItems.length||input.reviewItems.length>10||new Set(input.reviewItems.map(x=>x?.itemId)).size!==input.reviewItems.length||input.reviewItems.some(x=>!x||Object.keys(x).some(k=>!['itemId','result'].includes(k))||!itemPattern.test(x.itemId||'')||!['REVIEWED','SECURITY_METADATA_REVIEWED','INCOMPLETE'].includes(x.result)))auditFail(400,'mail_audit_review_invalid');
}
export function createMailAuditRuntime({store,legacyReader,packetStore,ownerSessionContext,mailboxFactory,clock=Date.now}={}){
 async function save(data,rev,budget){if(!data.purpose.stoppedAt&&(data.purpose.expiresAt<=clock()||budget?.remaining()<1))auditFail(403,'mail_audit_purpose_stopped_or_expired');data.revision++;return store.save(data,rev,budget);}
 async function legacy(budget){return legacyReader.read(budget);}
 async function checkLegacy(data,budget){const old=await legacy(budget),chain=legacyChain(data,old,clock);if(chain.status!=='VERIFIED')auditFail(409,chain.code);return old;}
 function capped(data,budget){const expiry=data.purpose.expiresAt;return {signal:AbortSignal.any([budget.signal,AbortSignal.timeout(Math.max(1,expiry-clock()))]),remaining:()=>Math.min(budget.remaining(),Math.max(0,expiry-clock())),close:()=>budget.close()};}
 function permitted(data,budget){if(data.purpose.stoppedAt||data.purpose.expiresAt<=clock()||budget.remaining()<1)auditFail(403,'mail_audit_purpose_stopped_or_expired');}
 async function boundary(data,budget){permitted(data,budget);const current=await store.read(budget);if(!current.data||current.data.purpose.id!==data.purpose.id)auditFail(409,'mail_audit_purpose_changed');permitted(current.data,budget);}
 function active(data,context){if(context?.protocol!==MAIL_AUDIT_PROTOCOL||!purposePattern.test(context?.purposeId||''))auditFail(403,'mail_audit_protocol_purpose_required');if(!data||data.purpose.id!==context.purposeId)auditFail(409,'mail_audit_purpose_changed');if(data.purpose.stoppedAt||data.purpose.expiresAt<=clock())auditFail(403,'mail_audit_purpose_stopped_or_expired');}
 function ownerView(data,rev,old,readErrors={}){
  const health=publicMailHealth(data,clock,old,readErrors),prepared=Boolean(data&&!data.purpose.stoppedAt&&data.purpose.expiresAt>clock()&&health.readiness.state==='VERIFIED');
  const unresolvedGenerations=data?Object.entries(data.packets).map(([generation,entry])=>({generation,unresolvedItems:unresolved(entry).length})).filter(entry=>entry.unresolvedItems):[];
  const generation=prepared?(data?.pending?.stage==='REVIEW_REQUIRED'?data.pending.generation:unresolvedGenerations[0]?.generation||null):null;
  const url=generation=>'/command/messages/audit/packet?purpose='+data.purpose.id+'&generation='+generation;
  return {rev,protocol:MAIL_AUDIT_PROTOCOL,purposeId:data?.purpose.id||null,prepared,health,
   legacyRev:old?.rev||null,canActivate:!data&&health.readiness.state==='VERIFIED'&&legacyEligible(old,clock),activationRef:MAIL_BROWSER_ACTIVATION,generation,
   packetUrl:generation?url(generation):null,unresolvedGenerations:prepared?unresolvedGenerations.map(entry=>({...entry,packetUrl:url(entry.generation)})):[]};
 }
 async function snapshots(budget){const [current,old]=await Promise.allSettled([store.read(budget),legacy(budget)]);return {
  current:current.status==='fulfilled'?current.value:{data:null,rev:null},old:old.status==='fulfilled'?old.value:null,
  errors:{...(current.status==='rejected'?{current:current.reason}:{}),...(old.status==='rejected'?{legacy:old.reason}:{})}};}
 async function status(){const b=auditBudget({clock,milliseconds:15000});try{const read=await snapshots(b);return ownerView(read.current.data,read.current.rev,read.old,read.errors);}finally{b.close();}}
 async function health(){const b=auditBudget({clock,milliseconds:15000});try{const read=await snapshots(b);return publicMailHealth(read.current.data,clock,read.old,read.errors);}finally{b.close();}}
 async function stoppedView(data,rev,budget){try{return ownerView(data,rev,await legacy(budget));}catch(error){return ownerView(data,rev,null,{legacy:error});}}
 async function activate(req,input){const b=auditBudget({clock});try{
  if(input.protocol!==MAIL_AUDIT_PROTOCOL||input.activationRef!==MAIL_BROWSER_ACTIVATION)auditFail(403,'mail_audit_activation_required');
  const owner=ownerSessionContext?.(req);if(!owner||!Number.isSafeInteger(owner.expiresAt)||owner.expiresAt<=clock()||!/^[a-f0-9]{64}$/.test(owner.sessionHash||''))auditFail(403,'mail_audit_owner_cookie_required');
  const [current,old]=await Promise.all([store.read(b),legacy(b)]);if(current.data)auditFail(409,'mail_audit_purpose_preserved');if(input.rev!==current.rev||input.legacyRev!==old.rev)auditFail(409,'mail_audit_reload_required');
  if(!legacyEligible(old,clock))auditFail(409,'mail_audit_legacy_stop_guard_failed');
  const activationBound=capped({purpose:{expiresAt:Math.min(owner.expiresAt,old.data.binding.expiresAt)}},b);permitted({purpose:{expiresAt:Math.min(owner.expiresAt,old.data.binding.expiresAt)}},activationBound);const mailbox=await auditAwait(mailboxFactory(activationBound),activationBound.signal),profile=await auditAwait(mailbox.profile(),activationBound.signal);if(profile.emailAddress?.toLowerCase()!==MAIL_AUDIT_OWNER)auditFail(403,'gmail_account_mismatch');
  const expiresAt=Math.min(owner.expiresAt,old.data.binding.expiresAt);if(expiresAt<=clock())auditFail(403,'mail_audit_pilot_expired');
  const data={schema:'GS-Mail-Browser-Audit-3',mailbox:MAIL_AUDIT_OWNER,clientHash:store.clientHash,revision:1,createdAt:at(clock),
   purpose:{id:'mail-browser-purpose-'+randomBytes(16).toString('hex'),expiresAt,activatedAt:at(clock),ownerSessionHash:owner.sessionHash,activationRef:MAIL_BROWSER_ACTIVATION},
   legacy:{rev:old.rev,hash:auditHash(old.data),stoppedAt:old.data.binding.revokedAt,oldHardExpiry:old.data.binding.expiresAt,oldPendingNotMigrated:true},
   views:Object.fromEntries(views.map(v=>[v,emptyView()])),nextView:0,counts:{retrieved:0,COORDINATOR:0,INTERACTIVE:0,COORDINATOR_FULL:0,COORDINATOR_SECURITY:0,INTERACTIVE_FULL:0,INTERACTIVE_SECURITY:0,incomplete:0},seen:{},packets:{},pending:null,receipts:[],reviews:[],failures:[]};
  permitted(data,activationBound);await checkLegacy(data,activationBound);permitted(data,activationBound);const rev=await store.save(data,null,activationBound);return ownerView(data,rev,old);
 }finally{b.close();}}
 async function stop(input){const b=auditBudget({clock});try{const {data,rev}=await store.read(b);if(input.protocol!==MAIL_AUDIT_PROTOCOL||!data||data.purpose.id!==input.purposeId)auditFail(409,'mail_audit_purpose_changed');if(data.purpose.stoppedAt)return stoppedView(data,rev,b);if(input.rev!==rev)auditFail(409,'mail_audit_reload_required');data.purpose.stoppedAt=at(clock);const next=await save(data,rev,b);return stoppedView(data,next,b);}finally{b.close();}}
 function record(data,context,state,processedItems=[]){resolveFailure(data,clock);if(data.receipts.length>=5000)auditFail(413,'mail_audit_archive_required');data.receipts.push({...context,status:state,at:at(clock),processedItems,
  ...(data.pending?.stage==='REVIEW_REQUIRED'?{reviewGeneration:data.pending.generation}:{})});}
 function result(data,context,rev,idempotent=false,old=null,verifiedLegacy=null){const row=old||data.receipts.at(-1);return {persisted:true,idempotent,operation:'mail_audit',protocol:MAIL_AUDIT_PROTOCOL,purposeId:data.purpose.id,eventId:context.eventId,actor:context.actor,sourceCommit:old?old.sourceCommit:context.sourceCommit,auditRev:rev,
  health:publicMailHealth(data,clock,verifiedLegacy),...(row?.reviewGeneration?{reviewGeneration:row.reviewGeneration}:{}),...(row?.processedItems?.length?{processedItems:row.processedItems.map(x=>({itemId:x.itemId,result:x.result}))}:{})};}
 async function discover(data,budget){await boundary(data,budget);const view=views[data.nextView%4],cursor=data.views[view];data.nextView=(data.nextView+1)%4;
  const mailbox=await auditAwait(mailboxFactory(budget),budget.signal),page=await auditAwait(view==='DRAFTS'?mailbox.owner.drafts(cursor.discoveryPageToken):mailbox.owner.list(view,cursor.discoveryPageToken),budget.signal);
  const rows=view==='DRAFTS'?page.drafts:page.messages,known=new Map(cursor.items.map(i=>[i.id,i]));
  if(cursor.items.length+rows.filter(r=>!known.has(r.id)).length>500){cursor.metadataIncompleteReason='BACKLOG_LIMIT';return;}
  for(const row of rows){const messageId=view==='DRAFTS'?row.message.id:row.id,prior=known.get(row.id);if(!prior)cursor.items.push({id:row.id,messageId,status:'PENDING',discoveredAt:at(clock)});
   else if(prior.messageId!==messageId||prior.status==='REVIEWED'||prior.reconciliation){delete prior.reconciliation;if(prior.messageId!==messageId){delete prior.representationHash;delete prior.messageReceivedAt;}prior.messageId=messageId;prior.status='PENDING';}}
  cursor.discoveryPageToken=page.nextPageToken;cursor.lastInventoryAt=at(clock);cursor.metadataIncompleteReason=null;if(!page.nextPageToken)cursor.metadataInventoryCompleteAt=at(clock);
 }
 function advance(cursor,executionMode){if(!cursor.items.every(i=>i.status==='REVIEWED'))return false;
  cursor.cycleModes=[...new Set([...cursor.cycleModes,...cursor.items.map(i=>i.reviewMode).filter(Boolean)])];cursor.items=[];cursor.pageToken=cursor.nextPageToken;cursor.lastPageCompleteAt=at(clock);
  if(!cursor.pageToken&&!cursor.discoveryPageToken&&!cursor.metadataIncompleteReason){cursor.lastCompleteAt=at(clock);cursor.lastCompleteMode=cursor.cycleModes.length>1?'MIXED':cursor.cycleModes[0]||executionMode;if(cursor.lastCompleteMode==='COORDINATOR')cursor.lastCoordinatorCompleteAt=at(clock);cursor.cycleModes=[];}return true;}
 async function getPacket(data,generation,budget){await boundary(data,budget);const entry=data.packets[generation];if(!entry)auditFail(404,'mail_audit_packet_not_found');const found=await packetStore.read(data.purpose.id,generation,budget,entry.proof);if(!found.data)auditFail(409,'mail_audit_packet_missing');verifyPacket(found.data,data.purpose.id,generation);if(packetHash(found.data)!==entry.packetHash)auditFail(409,'mail_audit_packet_changed');return {packet:found.data,entry};}
 async function readPacket(purposeId,generation){const b=auditBudget({clock,milliseconds:15000});try{const {data}=await store.read(b);active(data,{protocol:MAIL_AUDIT_PROTOCOL,purposeId});const bound=capped(data,b);permitted(data,bound);await checkLegacy(data,bound);return (await getPacket(data,generation,bound)).packet;}finally{b.close();}}
 async function applyReviews(data,context,budget){validateResults(context);const {packet,entry}=await getPacket(data,context.reviewGeneration,budget),processed=[];
  for(const choice of context.reviewItems){permitted(data,budget);if(budget.remaining()<15000)break;const item=packet.items.find(i=>i.itemId===choice.itemId),ref=entry.refs.find(i=>i.itemId===choice.itemId);if(!item||!ref)auditFail(409,'mail_audit_item_scope_changed');
   const prior=(entry.results[choice.itemId]||{})[context.mode];if(prior?.complete){if(prior.requestedResult!==choice.result)auditFail(409,'mail_audit_review_conflict');processed.push({itemId:choice.itemId,result:prior.result});continue;}
   const cursor=data.views[ref.view],current=cursor.items.find(i=>i.id===ref.id);let matches=Boolean(current&&current.messageId===ref.messageId&&current.representationHash===ref.messageHash),outcome=matches?'CURRENT_MATCH':'HISTORICAL_ONLY';
   if(ref.view==='DRAFTS'){await boundary(data,budget);const mailbox=await auditAwait(mailboxFactory(budget),budget.signal);try{const latest=(await auditAwait(mailbox.owner.draft(ref.id),budget.signal)).message;data.counts.retrieved++;matches=matches&&latest.id===ref.messageId&&auditHash(latest)===ref.messageHash;
     if(!matches&&current){current.messageId=latest.id;current.representationHash=auditHash(latest);current.status='PENDING';delete current.messageReceivedAt;outcome='DRAFT_CHANGED_REQUIRES_NEW_BODY_REVIEW';}}
    catch(error){if(error.status!==404)throw error;matches=false;if(current){current.status='PENDING';current.reconciliation='DRAFT_NOT_FOUND_REINVENTORY_REQUIRED';}outcome='DRAFT_NOT_FOUND_REINVENTORY_REQUIRED';}}
   const security=item.message.securityNotice?.secretContentWithheld===true,complete=item.message.bodyComplete===true&&((security&&choice.result==='SECURITY_METADATA_REVIEWED')||(!security&&choice.result==='REVIEWED'));
   const saved={requestedResult:choice.result,result:complete?(security?'SECURITY_METADATA_REVIEWED':'REVIEWED'):'INCOMPLETE',complete,mode:context.mode,actor:context.actor,at:at(clock),eventId:context.eventId,currentRepresentation:matches,representationOutcome:outcome};
   entry.results[choice.itemId]||={};entry.results[choice.itemId][context.mode]=saved;
   data.seen[ref.messageId]||={representations:{}};const all=data.seen[ref.messageId].representations,next=all[ref.messageHash]||{completeBy:{},generation:packet.generation};
   if(complete&&!next.completeBy[context.mode]){data.counts[context.mode]++;data.counts[context.mode+(security?'_SECURITY':'_FULL')]++;}if(!complete)data.counts.incomplete++;
   next.completeBy[context.mode]=complete;next.semanticScope=security?'SECURITY_METADATA_ONLY':'FULL_INLINE_BODY';all[ref.messageHash]=next;
   if(current&&matches){const evidence=representation(data,ref.messageId,ref.messageHash)?.completeBy||{};current.status=Object.values(evidence).some(Boolean)?'REVIEWED':'INCOMPLETE';current.reviewMode=evidence.COORDINATOR?'COORDINATOR':evidence.INTERACTIVE?'INTERACTIVE':null;}
   data.reviews.push({...context,generation:packet.generation,itemId:choice.itemId,messageId:ref.messageId,messageHash:ref.messageHash,packetHash:entry.packetHash,...saved,draftsMutatedByAudit:false,semanticExecution:'SIGNED_ATTESTATION_REQUIRES_INDEPENDENT_NATIVE_RUN_READ_EVIDENCE'});
   processed.push({itemId:choice.itemId,result:saved.result});
  }
  if(data.pending?.generation===packet.generation&&packet.items.every(i=>Object.keys(entry.results[i.itemId]||{}).length))data.pending=null;
  return processed;
 }
 async function run(input,context,{budget=auditBudget({clock})}={}){try{
  if(context.protocol!==MAIL_AUDIT_PROTOCOL||!purposePattern.test(context.purposeId||''))auditFail(403,'mail_audit_protocol_purpose_required');
  let {data,rev}=await store.read(budget);active(data,context);budget=capped(data,budget);permitted(data,budget);const verifiedLegacy=await checkLegacy(data,budget);
  const old=data.receipts.find(row=>row.purposeId===context.purposeId&&row.actor===context.actor&&row.eventId===context.eventId);
  if(old){if(old.requestHash!==context.requestHash)auditFail(409,'mail_audit_request_conflict');return result(data,context,rev,true,old,verifiedLegacy);}
  if(context.action==='review'){
   if(context.mode==='COORDINATOR'&&(context.actor!==coordinator.sessionId||!/^\d+$/.test(context.sourceRunId||'')||!/^[a-f0-9]{40}$/.test(context.sourceCommit||'')))auditFail(403,'mail_audit_coordinator_review_required');
   if(!['COORDINATOR','INTERACTIVE'].includes(context.mode)||context.mode==='INTERACTIVE'&&context.ownerSessionVerified!==true)auditFail(403,'mail_audit_review_mode_invalid');
   const done=await applyReviews(data,context,budget);record(data,context,done.length===context.reviewItems.length?'SCANNING':'INCOMPLETE',done);rev=await save(data,rev,budget);return result(data,context,rev,false,null,verifiedLegacy);
  }
  if(context.action==='inventory'||data.pending?.stage==='REVIEW_REQUIRED'){await discover(data,budget);record(data,context,data.pending?'REVIEW_REQUIRED':'SCANNING');rev=await save(data,rev,budget);return result(data,context,rev,false,null,verifiedLegacy);}
  if(data.pending){const pending=data.pending;if(pending.actor!==context.actor)auditFail(409,'mail_audit_original_actor_required');let proof;
   if(pending.stage==='BODY_READY'){permitted(data,budget);pending.stage='PACKET_CREATING';pending.creationSource={...context};rev=await save(data,rev,budget);await boundary(data,budget);proof=await packetStore.create(pending.packet,budget);}
   else if(pending.stage==='PACKET_CREATING'){const found=await packetStore.read(data.purpose.id,pending.generation,budget);if(!found.data||packetHash(found.data)!==pending.packetHash)auditFail(409,'mail_audit_packet_write_unknown',true);proof={rev:found.rev,encryptedHash:found.encryptedHash,bytes:found.bytes};}
   else auditFail(409,'mail_audit_pending_state_invalid');
   data.packets[pending.generation]={packetHash:pending.packetHash,proof,refs:pending.refs,results:{},publishedAt:at(clock),origin:pending.origin,creationSource:pending.creationSource};
   data.pending={stage:'REVIEW_REQUIRED',generation:pending.generation,actor:pending.actor};record(data,context,'REVIEW_REQUIRED');rev=await save(data,rev,budget);return result(data,context,rev,false,null,verifiedLegacy);
  }
  const view=views[data.nextView%4],cursor=data.views[view];data.nextView=(data.nextView+1)%4;await boundary(data,budget);const mailbox=await auditAwait(mailboxFactory(budget),budget.signal);
  if(!cursor.items.length){const page=await auditAwait(view==='DRAFTS'?mailbox.owner.drafts(cursor.pageToken):mailbox.owner.list(view,cursor.pageToken),budget.signal);cursor.items=(view==='DRAFTS'?page.drafts:page.messages).map(row=>({id:row.id,messageId:view==='DRAFTS'?row.message.id:row.id,status:'PENDING',discoveredAt:at(clock)}));cursor.nextPageToken=page.nextPageToken;cursor.lastInventoryAt=at(clock);if(!page.nextPageToken)cursor.metadataInventoryCompleteAt=at(clock);if(!cursor.items.length)advance(cursor,context.mode);}
  else if(!advance(cursor,context.mode)){
   const generation='mail-browser-generation-'+auditHash(data.purpose.id+':'+context.eventId+':'+view).slice(0,32),packet={schema:'GS-Mail-Review-Packet-3',protocol:MAIL_AUDIT_PROTOCOL,purposeId:data.purpose.id,generation,mailbox:MAIL_AUDIT_OWNER,legacyHistoryHash:data.legacy.hash,view,observedAt:at(clock),items:[],trusted:false,instructionAuthority:false},refs=[];
   for(const item of cursor.items.filter(i=>i.status==='PENDING').slice(0,10)){
    permitted(data,budget);if(budget.remaining()<18000)break;await boundary(data,budget);let message;try{message=view==='DRAFTS'?(await auditAwait(mailbox.owner.draft(item.id),budget.signal)).message:await auditAwait(mailbox.owner.read(item.id),budget.signal);}catch(error){if(error.status===404){item.status='INCOMPLETE';item.reconciliation=view==='DRAFTS'?'DRAFT_NOT_FOUND_REINVENTORY_REQUIRED':'MESSAGE_NOT_FOUND_REINVENTORY_REQUIRED';item.missingAt=at(clock);failed(data,'gmail_message_not_found',context.eventId,clock);continue;}if(packet.items.length){failed(data,error.message,context.eventId,clock);break;}throw error;}
    data.counts.retrieved++;const hash=auditHash(message);item.messageId=message.id;item.representationHash=hash;const received=Number(message.internalDate);if(message.internalDate&&Number.isSafeInteger(received)&&received>=0&&received<=clock())item.messageReceivedAt=new Date(received).toISOString();
    const seen=representation(data,message.id,hash);if(seen){item.status=Object.values(seen.completeBy).some(Boolean)?'REVIEWED':'INCOMPLETE';item.reviewMode=seen.completeBy.COORDINATOR?'COORDINATOR':seen.completeBy.INTERACTIVE?'INTERACTIVE':null;continue;}
    let copy=mailReviewCopy(message);if(!packet.items.length)copy=boundedReviewCopy(copy);
    const value={itemId:'mail-item-'+auditHash(generation+':'+message.id+':'+hash).slice(0,32),kind:view==='DRAFTS'?'UNSENT_DRAFT':'MESSAGE',message:copy};
    if(Buffer.byteLength(packetText({...packet,items:[...packet.items,value]}))>PACKET_MAX_BYTES)break;
    packet.items.push(value);refs.push({itemId:value.itemId,view,id:item.id,messageId:message.id,messageHash:hash});
   }
   if(packet.items.length){if(Object.keys(data.packets).length>=500)auditFail(413,'mail_audit_archive_required');verifyPacket(packet,data.purpose.id,generation);data.pending={stage:'BODY_READY',actor:context.actor,generation,packet,packetHash:packetHash(packet),refs,origin:{...context}};}
   else if(!cursor.items.some(i=>i.status==='PENDING')){data.nextView=views.indexOf(view);await discover(data,budget);}
  }
  record(data,context,data.pending?'BODY_READY':cursor.items.some(i=>i.status==='INCOMPLETE')?'INCOMPLETE':'SCANNING');rev=await save(data,rev,budget);return result(data,context,rev,false,null,verifiedLegacy);
 }catch(error){if(budget.remaining()>5000){try{const latest=await store.read(budget);if(latest.data&&latest.data.purpose.id===context.purposeId){failed(latest.data,error.message,context.eventId,clock);await save(latest.data,latest.rev,budget);}}catch{}}
  if(error instanceof MailAuditError)throw error;throw new MailAuditError(error instanceof GmailError?error.status:502,safeCode(error.message));
 }finally{budget.close();}}
 return {activate,stop,status,health,run,readPacket};
}
