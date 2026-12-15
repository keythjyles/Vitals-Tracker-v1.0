import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './gs-mail-audit-fixtures.mjs';
import {authorizeMailAudit,mailReviewCopy} from './gs-mail-audit.mjs';
import {auditHash,MAIL_AUDIT_PROTOCOL,MAIL_AUDIT_EVENT_TEXT,PACKET_MAX_BYTES} from './gs-mail-audit-store.mjs';
import {packetText,packetHash,packetHtml} from './gs-mail-packet.mjs';
const coordinator='GS-AC-20261201T020138000Z-R7N4K2QX',automation='6b0d936a65a48191bdf9d232a41e426e';
test('explicit browser activation caps authority, reads no Drive, preserves stopped legacy bytes and imports no old body/cursor/actor',async()=>{
 const h=fixture(),before=structuredClone(h.old.peek()),result=await h.activate();assert.equal(result.prepared,true);assert.equal(h.store.peek().purpose.expiresAt,before.binding.expiresAt);assert.deepEqual(h.old.peek(),before);
 assert.equal(h.reads,0);assert.equal(h.creates,0);assert.equal(h.profiles,1);assert.equal(h.store.peek().pending,null);assert.equal(h.store.peek().counts.retrieved,0);assert.equal(h.store.peek().views.ALL.items.length,0);assert.equal(h.store.peek().seen['old-item'],undefined);
 assert.equal(JSON.stringify(h.store.peek()).includes('refreshToken'),false);assert.match(h.store.peek().purpose.id,/^mail-browser-purpose-/);
 await assert.rejects(h.activate(),/purpose_preserved/);
});
test('legacy active token, ambiguous file creation, old review/seen or stale revision refuses activation before mailbox/provider use',async()=>{
 for(const change of [d=>{d.binding.refreshToken='SENSITIVE_FIXTURE';},d=>{delete d.binding.revokedAt;},d=>{d.pending.stage='FILE_CREATING';},d=>{d.pending.fileId='old-unknown-file';},d=>{d.pending.proof={};},d=>{d.reviews.push({});},d=>{d.seen.old={};}]){
  const h=fixture();h.old.mutate(change);await assert.rejects(h.activate(),/legacy_stop_guard_failed/);assert.equal(h.profiles,0);assert.equal(h.store.peek(),null);assert.equal(h.creates,0);
 }
 const h=fixture(),state=await h.runtime.status();h.old.mutate(d=>{d.revision++;});await assert.rejects(h.runtime.activate({}, {protocol:MAIL_AUDIT_PROTOCOL,activationRef:state.activationRef,rev:null,legacyRev:state.legacyRev}),/reload_required/);assert.equal(h.profiles,0);
});
test('bounded batch publishes up to10 immutable private items, with no native IDs/body/hash in public health',async()=>{
 const h=fixture();await h.activate();const packet=await h.publish();assert.equal(packet.items.length,10);assert.ok(Buffer.byteLength(packetText(packet))<=PACKET_MAX_BYTES);assert.equal(h.creates,1);
 const publicText=JSON.stringify(await h.runtime.health());for(const value of [packet.items[0].message.id,packet.items[0].message.bodies[0].text,packetHash(packet)])assert.equal(publicText.includes(value),false);
 const again=await h.runtime.readPacket(packet.purposeId,packet.generation);assert.equal(packetHash(again),packetHash(packet));assert.equal(h.store.peek().views.ALL.lastCompleteAt,null);
});
test('INTERACTIVE results complete only interactive evidence, while coordinator authority/gate and metrics remain separate',async()=>{
 const h=fixture({count:2});await h.activate();const packet=await h.publish();await h.review(packet,'INTERACTIVE');assert.equal(h.store.peek().counts.INTERACTIVE,2);assert.equal(h.store.peek().counts.COORDINATOR,0);
 for(let n=0;n<8;n++)await h.runtime.run({},h.context('step',{mode:'INTERACTIVE',actor:'owner-session',ownerSessionVerified:true}));
 const health=await h.runtime.health();assert.equal(health.views.ALL.lastCompleteMode,'INTERACTIVE');assert.equal(health.views.ALL.lastCoordinatorCompleteAt,null);assert.equal(health.lastCompleteCoordinatorCycleAt,null);assert.match(health.nativeScheduledCoverage,/REQUIRES_ACTUAL/);
 await h.review(packet,'COORDINATOR');assert.equal(h.store.peek().counts.COORDINATOR,2);assert.equal(h.store.peek().reviews.every(x=>x.draftsMutatedByAudit===false),true);
});
test('partial inspected results leave other items unread; repeated receipt is idempotent and conflicting positive result is rejected',async()=>{
 const h=fixture({count:3});await h.activate();const packet=await h.publish();const context=h.context('review',{reviewGeneration:packet.generation,reviewItems:[{itemId:packet.items[0].itemId,result:'REVIEWED'}],draftsRemainUnsent:true});
 await h.runtime.run({},context);assert.equal(h.store.peek().pending.stage,'REVIEW_REQUIRED');assert.equal(h.store.peek().counts.COORDINATOR,1);await h.runtime.run({},context);assert.equal(h.store.peek().counts.COORDINATOR,1);
 await assert.rejects(h.runtime.run({}, {...context,requestHash:'other'}),/request_conflict/);
 await assert.rejects(h.review(packet,'COORDINATOR',[{itemId:packet.items[0].itemId,result:'INCOMPLETE'}]),/review_conflict/);
 assert.equal(h.store.peek().views.ALL.lastCompleteAt,null);
});
test('security and oversized bodies remain scoped/incomplete and cannot become full review merely by requested result',async()=>{
 const raw={id:'security-message',threadId:'thread',headers:[{name:'Subject',value:'Your verification code 123456'}],labelIds:['INBOX'],bodies:[{mimeType:'text/plain',text:'Use password reset https://invalid.test/?reset_token=secret-fragment 123456'}],bodyComplete:true,attachments:[]};
 const h=fixture({message:raw});await h.activate();const packet=await h.publish();assert.equal(JSON.stringify(packet).includes('123456'),false);assert.equal(JSON.stringify(packet).includes('secret-fragment'),false);
 await h.review(packet,'COORDINATOR',[{itemId:packet.items[0].itemId,result:'REVIEWED'}]);assert.equal(h.store.peek().counts.COORDINATOR,0);assert.equal(h.store.peek().views.ALL.items[0].status,'INCOMPLETE');
 const huge=fixture({message:{...raw,id:'huge-message',headers:[],bodies:[{mimeType:'text/plain',text:'<"&'.repeat(300000)}]}});await huge.activate();const large=await huge.publish();assert.ok(Buffer.byteLength(packetText(large))<=PACKET_MAX_BYTES);assert.equal(large.items[0].message.bodyComplete,false);await huge.review(large,'COORDINATOR',[{itemId:large.items[0].itemId,result:'REVIEWED'}]);assert.equal(huge.store.peek().counts.COORDINATOR,0);
});
test('changed stable draft discovered during held packet stays pending until its new representation receives its own review',async()=>{
 const h=fixture({count:1,drafts:true});await h.activate();const old=await h.publish();h.messages[0].id='replacement-message';h.messages[0].bodies[0].text='New unsent body';for(let n=0;n<4;n++)await h.runtime.run({},h.context('inventory'));
 await h.review(old);assert.equal(h.store.peek().views.DRAFTS.items[0].status,'PENDING');assert.equal(h.store.peek().views.DRAFTS.items[0].messageId,'replacement-message');assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt,null);assert.equal(h.store.peek().reviews[0].currentRepresentation,false);
 const current=await h.publish();assert.equal(current.items[0].message.id,'replacement-message');await h.review(current);assert.equal(h.store.peek().views.DRAFTS.items[0].status,'REVIEWED');
});
test('unknown encrypted packet upload reconciles exact original object without another create or new generation',async()=>{
 const h=fixture({count:2});await h.activate();for(let n=0;n<12&&!h.store.peek().pending;n++)await h.runtime.run({},h.context());const original=h.store.peek().pending.generation;h.unknownCreate();
 await assert.rejects(h.runtime.run({},h.context()),/save_unknown/);assert.equal(h.store.peek().pending.stage,'PACKET_CREATING');assert.equal(h.creates,1);await h.runtime.run({},h.context());assert.equal(h.store.peek().pending.generation,original);assert.equal(h.store.peek().pending.stage,'REVIEW_REQUIRED');assert.equal(h.creates,1);
});
test('CAS reservation failure prevents packet upload and current packet drift or legacy drift fails closed',async()=>{
 const h=fixture({count:1});await h.activate();for(let n=0;n<12&&!h.store.peek().pending;n++)await h.runtime.run({},h.context());h.store.failNext('before');await assert.rejects(h.runtime.run({},h.context()),/save_unknown/);assert.equal(h.creates,0);
 const packet=await h.publish(),object=h.objects.get(packet.purposeId+':'+packet.generation);object.data.items[0].message.bodies[0].text='Changed';await assert.rejects(h.runtime.readPacket(packet.purposeId,packet.generation),/packet_changed/);
 h.old.mutate(d=>{d.revision++;});await assert.rejects(h.runtime.run({},h.context('inventory')),/legacy_changed/);
});
test('time reserve ends a partial body batch without advancing any unread item',async()=>{
 const h=fixture({count:12,readCostMs:7000});await h.activate();const packet=await h.publish();assert.ok(packet.items.length<10);assert.ok(packet.items.length>0);assert.equal(h.store.peek().views.ALL.lastCompleteAt,null);assert.equal(h.store.peek().views.ALL.items.every(x=>x.status==='PENDING'),true);
});
test('new purpose/protocol rejects delayed R2 events and stale purposes; stop/expiry cannot reactivate or use old events',async()=>{
 const h=fixture({count:1});await h.activate();await assert.rejects(h.runtime.run({}, {...h.context(),protocol:undefined}),/protocol_purpose_required/);const wrong={...h.context(),purposeId:'mail-browser-purpose-'+'f'.repeat(32)};await assert.rejects(h.runtime.run({},wrong),/purpose_changed/);assert.equal(h.reads,0);
 const context=h.context('inventory');await h.runtime.run({},context);const other=fixture({count:1});await other.activate();assert.notEqual(other.store.peek().purpose.id,h.store.peek().purpose.id);await assert.rejects(other.runtime.run({},context),/purpose_changed/);
 const state=await h.runtime.status();await h.runtime.stop({protocol:MAIL_AUDIT_PROTOCOL,purposeId:state.purposeId,rev:state.rev});await assert.rejects(h.runtime.run({},h.context()),/stopped_or_expired/);await assert.rejects(h.activate(),/purpose_preserved/);assert.equal((await h.runtime.health()).status,'STOPPED');
});
test('exact actor/source checks reject PAUSED/RETIRED and owner-review impersonation but retain BLOCKED reporting',()=>{
 const id='mail-browser-source-event-0001',purposeId='mail-browser-purpose-'+'a'.repeat(32),input={schema:'GS-Command-Request-1',operation:'mail_audit',protocol:MAIL_AUDIT_PROTOCOL,purposeId,automationId:automation,sessionId:coordinator,event:{id,type:'message',text:MAIL_AUDIT_EVENT_TEXT}},source={actorId:'251250579',commit:'a'.repeat(40),runId:'123456789',path:'tools-home/tools/command-center/requests/coordinator/'+id+'.json'};
 for(const status of ['PAUSED','RETIRED'])assert.throws(()=>authorizeMailAudit(input,{source,board:{sessions:{[coordinator]:{role:'00',status,workerType:'scheduled',sessionRef:automation}}}}),/actor_denied/);
 const board={sessions:{[coordinator]:{role:'00',status:'BLOCKED',workerType:'scheduled',sessionRef:automation}}};assert.equal(authorizeMailAudit(input,{source,board}).mode,'COORDINATOR');assert.throws(()=>authorizeMailAudit({...input,protocol:undefined},{source,board}),/protocol_purpose_required/);assert.throws(()=>authorizeMailAudit({...input,mode:'INTERACTIVE'},{source,board}),/request_invalid/);
});
test('HTML literal bodies and visible canonical JSON retain exact serialized source without executable mail',async()=>{
 const h=fixture({message:{id:'malicious-message',threadId:'thread',headers:[{name:'Subject',value:'<script>throw Error(1)</script>'}],labelIds:['INBOX'],bodyComplete:true,bodies:[{mimeType:'text/html',text:'</textarea><img src=x onerror=alert(1)>& café 😀'}],attachments:[]}});await h.activate();const packet=await h.publish(),html=packetHtml(packet);assert.equal(html.includes('<img src=x'),false);assert.equal(html.includes('<script>throw'),false);assert.ok(html.includes('&lt;/textarea&gt;'));assert.ok(html.includes('id="packet-canonical-json"'));assert.ok(html.includes(packetHash(packet)));
 const copy=mailReviewCopy({headers:[],bodies:[{text:'Your verification&nbsp;code is 123456'}],bodyComplete:true});assert.equal(copy.securityNotice.secretContentWithheld,true);
});

test('same native message ID with changed body has distinct evidence; incomplete cannot inherit old positive completion',async()=>{
 const h=fixture({count:1,drafts:true});await h.activate();const old=await h.publish(),oldHash=auditHash(h.messages[0]);await h.review(old,'INTERACTIVE');
 h.messages[0].bodies[0].text='Completely changed draft under the SAME native message id';for(let n=0;n<4;n++)await h.runtime.run({},h.context('inventory'));
 const current=await h.publish(),newHash=auditHash(h.messages[0]);assert.notEqual(oldHash,newHash);assert.notEqual(current.generation,old.generation);
 await h.review(current,'INTERACTIVE',[{itemId:current.items[0].itemId,result:'INCOMPLETE'}]);const row=h.store.peek().views.DRAFTS.items[0];assert.equal(row.status,'INCOMPLETE');assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt,null);
 const proof=h.store.peek().seen[h.messages[0].id].representations;assert.equal(proof[oldHash].completeBy.INTERACTIVE,true);assert.equal(proof[newHash].completeBy.INTERACTIVE,false);
 await h.review(current,'INTERACTIVE');assert.equal(h.store.peek().views.DRAFTS.items[0].status,'REVIEWED');assert.equal(h.store.peek().seen[h.messages[0].id].representations[newHash].completeBy.INTERACTIVE,true);assert.equal(h.store.peek().reviews.some(x=>x.messageHash===newHash&&x.result==='INCOMPLETE'),true);
});
test('incomplete semantic review remains visibly resumable on the SAME immutable generation after later batches progress',async()=>{
 const h=fixture({count:12});await h.activate();const packet=await h.publish();await h.review(packet,'INTERACTIVE',packet.items.map(item=>({itemId:item.itemId,result:'INCOMPLETE'})));
 assert.equal(h.store.peek().pending,null);let status=await h.runtime.status();assert.equal(status.generation,packet.generation);assert.equal(status.unresolvedGenerations[0].unresolvedItems,10);
 const second=await h.publish();assert.notEqual(second.generation,packet.generation);await h.review(second,'INTERACTIVE');status=await h.runtime.status();assert.ok(status.unresolvedGenerations.some(entry=>entry.generation===packet.generation));
 assert.equal(packetHash(await h.runtime.readPacket(packet.purposeId,packet.generation)),packetHash(packet));await h.review(packet,'INTERACTIVE');assert.equal(h.store.peek().counts.INTERACTIVE,12);assert.equal((await h.runtime.status()).unresolvedGenerations.length,0);assert.equal(h.creates,2);assert.equal(h.store.peek().reviews.filter(x=>x.result==='INCOMPLETE').length,10);
});
test('one 404 preserves all other pending items and the original page continuation without claiming a complete cycle',async()=>{
 const h=fixture({count:30});await h.activate();for(let n=0;n<4;n++)await h.runtime.run({},h.context());assert.equal(h.store.peek().views.ALL.items.length,25);h.messages.splice(0,1);
 const packet=await h.publish(),cursor=h.store.peek().views.ALL;assert.equal(cursor.items.length,25);assert.equal(cursor.nextPageToken,'25');assert.equal(cursor.items[0].status,'INCOMPLETE');assert.match(cursor.items[0].reconciliation,/NOT_FOUND/);assert.equal(cursor.lastCompleteAt,null);assert.equal(packet.items.length,9);await h.review(packet);assert.equal(h.store.peek().views.ALL.items.filter(i=>i.status==='PENDING').length,15);assert.equal(h.store.peek().views.ALL.lastCompleteAt,null);
});
test('security metadata results and counters never masquerade as complete inline-body review',async()=>{
 const h=fixture({message:{id:'security-counter',headers:[{name:'Subject',value:'Your verification code'}],bodies:[{mimeType:'text/plain',text:'123456'}],bodyComplete:true}});await h.activate();const packet=await h.publish(),result=await h.review(packet);assert.equal(result.processedItems[0].result,'SECURITY_METADATA_REVIEWED');const health=await h.runtime.health();assert.equal(health.counts.coordinatorFullBodyReviewed,0);assert.equal(health.counts.coordinatorSecurityMetadataReviewed,1);
});

test('absolute pilot expiry caps step budget and prevents new reads or packet writes after the original bound',async()=>{
 const h=fixture({count:12,readCostMs:2000});await h.activate();for(let n=0;n<7;n++)await h.runtime.run({},h.context());h.advance(3600000-1000);const before=h.reads;
 await h.runtime.run({},h.context());assert.equal(h.reads,before);assert.equal(h.creates,0);h.advance(1001);await assert.rejects(h.runtime.run({},h.context()),/stopped_or_expired/);assert.equal((await h.runtime.health()).status,'EXPIRED');
});

test('concurrent owner STOP is re-read before the next body dispatch and prevents all later new reads/publication',async()=>{
 const h=fixture({count:12});await h.activate();for(let n=0;n<7;n++)await h.runtime.run({},h.context());const read=h.store.read;let checked=0;h.store.read=async(...args)=>{if(++checked===3)h.store.mutate(d=>{d.purpose.stoppedAt=new Date(h.now).toISOString();});return read(...args);};
 await assert.rejects(h.runtime.run({},h.context()),/stopped_or_expired/);assert.equal(h.reads,0);assert.equal(h.creates,0);assert.equal((await h.runtime.health()).status,'STOPPED');
});
test('read failure remains visible through partial progress and resolves only after later complete inventory/body cycles while history stays',async()=>{
 const h=fixture({count:1});await h.activate();for(let n=0;n<7;n++)await h.runtime.run({},h.context());h.failBodies(Object.assign(Error('gmail_refresh_failed'),{status:503}));await assert.rejects(h.runtime.run({},h.context()),/gmail_refresh_failed/);assert.equal((await h.runtime.health()).status,'INCOMPLETE');
 h.failBodies(null);h.advance(1000);const packet=await h.publish();assert.equal((await h.runtime.health()).status,'INCOMPLETE');await h.review(packet,'INTERACTIVE');assert.equal((await h.runtime.health()).status,'INCOMPLETE');
 for(let n=0;n<20;n++){h.advance(100);await h.runtime.run({},h.context('step',{mode:'INTERACTIVE',actor:'owner-session',ownerSessionVerified:true}));}assert.equal((await h.runtime.health()).lastFailure,undefined);assert.equal(h.store.peek().failures.length,1);assert.equal(h.store.peek().failures[0].code,'gmail_refresh_failed');assert.ok(h.store.peek().failures[0].resolvedAt);
});

test('direct health and owner readiness independently detect changed legacy revision/hash without any step or mutation',async()=>{
 const h=fixture();await h.activate();h.old.mutate(d=>{d.revision++;});const old=structuredClone(h.old.peek()),current=await h.store.read(),health=await h.runtime.health(),status=await h.runtime.status();
 assert.equal(health.status,'INCOMPLETE');assert.equal(health.legacy.chain,'UNVERIFIED');assert.equal(health.legacy.status,'UNVERIFIED');assert.equal(health.legacy.observedStopped,true);assert.equal(health.lastFailure.code,'mail_audit_legacy_changed');assert.equal(health.lastFailure.observationOnly,true);
 assert.equal(status.prepared,false);assert.equal(status.canActivate,false);assert.equal(status.generation,null);assert.deepEqual(status.unresolvedGenerations,[]);assert.equal(h.reads,0);assert.equal(h.creates,0);assert.equal(h.profiles,1);assert.deepEqual(h.old.peek(),old);assert.deepEqual(await h.store.read(),current);
 await assert.rejects(h.runtime.run({},h.context()),/legacy_changed/);assert.equal(h.reads,0);
});
test('legacy record missing/read failure and current-state read failure return typed incomplete Health3 without ready controls or secret error text',async()=>{
 for(const stateExists of [false,true])for(const fault of ['missing','legacy-read','current-read']){
  const h=fixture();if(stateExists)await h.activate();const beforeOld=structuredClone(h.old.peek()),beforeCurrent=structuredClone(h.store.peek());
  if(fault==='missing')h.legacyReader.read=async()=>({data:null,rev:null});else if(fault==='legacy-read')h.legacyReader.read=async()=>{throw Error('mail_audit_private_fixture_secret');};else h.store.read=async()=>{throw Error('mail_audit_private_fixture_secret');};
  const health=await h.runtime.health(),status=await h.runtime.status();assert.equal(health.schema,'GS-Mail-Audit-Health-3');assert.equal(health.protocol,MAIL_AUDIT_PROTOCOL);assert.equal(health.status,'INCOMPLETE');assert.equal(health.legacy.chain,'UNVERIFIED');assert.equal(health.readiness.state,'UNVERIFIED');assert.equal(status.prepared,false);assert.equal(status.canActivate,false);assert.equal(status.generation,null);assert.deepEqual(status.unresolvedGenerations,[]);assert.equal(JSON.stringify({health,status}).includes('mail_audit_private_fixture_secret'),false);
  assert.equal(h.reads,0);assert.equal(h.creates,0);assert.deepEqual(h.old.peek(),beforeOld);assert.deepEqual(h.store.peek(),beforeCurrent);
 }
});
test('verified absent new purpose remains NOT_CONFIGURED with correct schema and explicit eligible setup, never semantic coverage',async()=>{
 const h=fixture(),health=await h.runtime.health(),status=await h.runtime.status();assert.equal(health.schema,'GS-Mail-Audit-Health-3');assert.equal(health.status,'NOT_CONFIGURED');assert.equal(health.legacy.chain,'VERIFIED');assert.equal(status.prepared,false);assert.equal(status.canActivate,true);assert.equal(status.purposeId,null);assert.equal(h.profiles,0);assert.match(health.nativeScheduledCoverage,/REQUIRES_ACTUAL/);
});
test('owner STOP remains durable even when legacy health is unreadable, with both stopped state and unverified readiness visible',async()=>{
 const h=fixture();await h.activate();const current=await h.store.read(),old=structuredClone(h.old.peek());h.legacyReader.read=async()=>{throw Error('read unavailable');};const result=await h.runtime.stop({protocol:MAIL_AUDIT_PROTOCOL,purposeId:current.data.purpose.id,rev:current.rev});assert.equal(result.health.status,'INCOMPLETE');assert.equal(result.health.purposeStatus,'STOPPED');assert.equal(result.health.legacy.chain,'UNVERIFIED');assert.equal(result.prepared,false);assert.ok(h.store.peek().purpose.stoppedAt);assert.deepEqual(h.old.peek(),old);assert.equal(h.reads,0);assert.equal(h.creates,0);
});
test('legacy drift hides already published owner links and prevents packet bytes before any blob/body read',async()=>{
 const h=fixture({count:1});await h.activate();const packet=await h.publish();h.old.mutate(d=>{d.counts.retrieved++;});let blobs=0;h.packetStore.read=async()=>{blobs++;throw Error('must not read blob');};const before=h.reads,status=await h.runtime.status();assert.equal(status.prepared,false);assert.equal(status.packetUrl,null);assert.equal(status.generation,null);assert.deepEqual(status.unresolvedGenerations,[]);await assert.rejects(h.runtime.readPacket(packet.purposeId,packet.generation),/legacy_changed/);assert.equal(blobs,0);assert.equal(h.reads,before);
});
