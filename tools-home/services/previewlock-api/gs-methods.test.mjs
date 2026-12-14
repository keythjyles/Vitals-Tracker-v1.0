import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {applyEvent, emptyLedger, handleCommand} from './gs-command.mjs';
import {METHODS_CATALOG, METHODS_HASH, currentMethodContext, methodsView, validateProductionMethods, validateMethodEvidence, methodFingerprint, validateMethodState} from './gs-methods.mjs';
import {applyGithubBoardRequest, publicBoard, HELPERS, REQUEST_ROOT, createGithubBoardBridge} from './gs-command-github.mjs';
const now='2026-12-11T10:00:00Z', owner={kind:'owner'};
const worker=(role,suffix,workerType='chat')=>({kind:'worker',role,workerType,sessionId:`GS-A${Number(role)}-20261211T090000000Z-${suffix}`,scopes:['command.read','command.write']});
const creator=worker('00','METHOD01'), reviewer=worker('05','METHOD02'), helper=worker('02','METHOD03','scheduled');
let seq=0; const event=(type,props={})=>({id:'gs-method-fixture-'+String(++seq).padStart(6,'0'),type,...props});
const emit=(s,type,props={},actor=creator)=>applyEvent(s,event(type,props),actor,now);
function base(){let s=emptyLedger();for(const a of [creator,reviewer,helper])s=emit(s,'register',{sessionId:a.sessionId,role:a.role,workerType:a.workerType,sessionRef:a===helper?HELPERS.engineering.id:a.sessionId,label:'Synthetic Methods test'},a);return s;}
const activate=s=>emit(s,'methods_activate',{...currentMethodContext(),authorizationRef:'Synthetic owner-scope test'});
const ack=(s,a=creator)=>emit(s,'methods_acknowledge',{methodContext:currentMethodContext()},a);
const target={id:'synthetic-code',kind:'code',name:'synthetic-output.json',bytes:123,sha256:'a'.repeat(64),url:'https://example.invalid/exact-output'};
const delivery=(t=target)=>({version:'1.1.0',targetSha256:t.sha256,targetBytes:t.bytes,outputName:t.name,observedAt:now,destination:t.url,providerReceiptRef:'Synthetic provider identity',readbackRef:'PRIVATE-READBACK-SENTINEL',outcome:'DELIVERED',...(['video','cover','narration','audio'].includes(t.kind)||/\.(mp4|png)$/.test(t.url)?{
 productionFamily:{id:'synthetic-family',rootFilename:t.name||'master.mp4',rootSha256:t.sha256,relativePath:t.name||'master.mp4',folderId:'synthetic-family-folder'},providerFileId:'synthetic-file',providerFolderId:'synthetic-family-folder',activeFolderVerified:true,trashed:false,trashEvidenceRef:'Synthetic current provider state',trashObservedAt:now,recipientRole:'owner',downloadAllowed:true,downloadPermissionRef:'Synthetic owner download capability',downloadUrl:t.url,downloadTest:{url:t.url,surface:'browser-attachment',accountRole:'owner',result:'PASS',complete:true,bytes:t.bytes,sha256:t.sha256,observedAt:now,evidenceRef:'Synthetic full downloaded bytes'},physicalAndroid:{status:'UNOBSERVED'},deliveryReceiptRef:'Synthetic preserved receipt',isDerivative:false
 }:{})});
const use=s=>emit(s,'method_use',{methodId:'GS-METHOD-DELIVERY',target,evidence:delivery()});
const lastUse=s=>Object.values(s.methodLibrary.uses).at(-1);
const reviewProps=s=>({useId:lastUse(s).id,fingerprint:lastUse(s).fingerprint,readiness:'PASS',reviewRef:'Synthetic exact-output review',limits:[],checks:METHODS_CATALOG.methods.find(m=>m.id===lastUse(s).methodId).acceptance.map((_,i)=>({criterion:i+1,result:'PASS',evidenceRef:'Synthetic criterion evidence '+i}))});
const checkin=(status,extra={})=>({status,...(status==='DONE'?{completedWork:{id:target.id,sha256:target.sha256,outcome:'DELIVERED'}}:{}),text:'Actual synthetic test state',nextAction:'Synthetic next action',...extra});

function inspectedDocument(){
 const t={...target,id:'synthetic-document',kind:'document',name:'report.pdf'};
 const e={...delivery(t),nonMediaInspection:{kind:t.kind,mimeType:'application/pdf',sha256:t.sha256,observedAt:now,inspectionRef:'Synthetic decoded exact PDF inspection'},
  recipientRole:'owner',downloadAllowed:true,downloadPermissionRef:'Synthetic recipient permission',downloadUrl:t.url,
  downloadTest:{url:t.url,surface:'recipient-download',accountRole:'owner',result:'PASS',complete:true,bytes:t.bytes,sha256:t.sha256,observedAt:now,evidenceRef:'Synthetic downloaded complete exact file'},
  physicalAndroid:{status:'UNOBSERVED'},providerFileId:'synthetic-file',providerFolderId:'synthetic-folder',deliveryReceiptRef:'Synthetic preserved receipt'};
 return {t,e};
}
test('inspected exact non-media delivery can truthfully mark only media-family criterion 6 N/A',()=>{
 const {t,e}=inspectedDocument();let s=ack(ack(activate(base()),reviewer));
 s=emit(s,'method_use',{methodId:'GS-METHOD-DELIVERY',target:t,evidence:e});
 const r=reviewProps(s);r.checks[5].result='NOT_APPLICABLE';
 s=emit(s,'method_review',r,reviewer);assert.equal(lastUse(s).review.verified,true);
 const old=structuredClone(s);
 s=emit(s,'method_review',{...r,limits:['Actual uninspected destination']},reviewer);
 assert.equal(lastUse(s).review.verified,false);assert.equal(lastUse(s).reviewHistory[0].verified,true);
 assert.deepEqual(lastUse(old).evidence,e);
 for(const criterion of [1,2,3,4,5,7,8]){
  const bad=structuredClone(r);bad.checks[criterion-1].result='NOT_APPLICABLE';
  assert.equal(lastUse(emit(old,'method_review',bad,reviewer)).review.verified,false);
 }
});
test('non-media N/A never bypasses source classification, exact bytes, download or media gates',()=>{
 const mutations=[
  ({e})=>delete e.nonMediaInspection,
  ({e})=>e.nonMediaInspection.sha256='e'.repeat(64),
  ({e})=>e.nonMediaInspection.kind='code',
  ({e})=>e.nonMediaInspection.mimeType='video/mp4',
  ({t,e})=>{t.name='disguised.mp4';e.outputName=t.name;},
  ({e})=>e.nonMediaInspection.inspectionRef='',
  ({e})=>e.nonMediaInspection.observedAt='2099-01-01T00:00:00Z',
  ({e})=>e.downloadTest.complete=false,
  ({e})=>e.downloadTest.sha256='e'.repeat(64),
  ({e})=>e.downloadTest.bytes++,
  ({e})=>e.downloadTest.accountRole='other-recipient',
  ({e})=>e.downloadTest.observedAt='2099-01-01T00:00:00Z',
  ({e})=>e.downloadAllowed=false,
  ({e})=>delete e.providerFolderId,
  ({e})=>delete e.deliveryReceiptRef,
  ({e})=>e.physicalAndroid={status:'PASS'},
 ];
 for(const mutate of mutations){
  const v=inspectedDocument();mutate(v);let s=ack(ack(activate(base()),reviewer));
  s=emit(s,'method_use',{methodId:'GS-METHOD-DELIVERY',target:v.t,evidence:v.e});
  const r=reviewProps(s);r.checks[5].result='NOT_APPLICABLE';
  assert.equal(lastUse(emit(s,'method_review',r,reviewer)).review.verified,false);
 }
 for(const kind of ['video','cover','narration','audio']){
  const t={...target,kind,name:'actual.mp4'},e=delivery(t);let s=ack(ack(activate(base()),reviewer));
  s=emit(s,'method_use',{methodId:'GS-METHOD-DELIVERY',target:t,evidence:e});
  const r=reviewProps(s);r.checks[5].result='NOT_APPLICABLE';
  assert.equal(lastUse(emit(s,'method_review',r,reviewer)).review.verified,false);
 }
});

test('four versioned methods retain execution, acceptance, examples and known failures',()=>{
 assert.equal(METHODS_CATALOG.methods.length,4);assert.match(METHODS_HASH,/^[a-f0-9]{64}$/);
 for(const m of METHODS_CATALOG.methods){assert.ok(['1.0.0','1.1.0'].includes(m.version));assert.equal(m.status,'experimental');for(const k of ['inputs','steps','acceptance','knownFailures','examples'])assert.ok(m[k].length>0);}
});
test('activation preserves old ledger/history and cannot grant a scheduled helper policy or management',()=>{
 const s=base();assert.equal(s.methodLibrary,undefined);const old=structuredClone(s),a=activate(s);
 assert.deepEqual(a.tasks,old.tasks);assert.deepEqual(a.sessions,old.sessions);assert.deepEqual(a.events.slice(0,-1),old.events);assert.equal(methodsView(a).counts.acknowledged,0);
 assert.throws(()=>emit(s,'methods_activate',{...currentMethodContext(),authorizationRef:'Fake helper scope'},helper),/methods_activation_coordinator_required/);
 assert.throws(()=>emit(s,'methods_activate',{...currentMethodContext(),authorizationRef:'Fake reviewer scope'},reviewer),/methods_activation_coordinator_required/);
 const input={schema:'GS-Command-Request-1',automationId:HELPERS.engineering.id,sessionId:helper.sessionId,event:event('methods_activate',{...currentMethodContext(),authorizationRef:'Synthetic'})};
 assert.throws(()=>applyGithubBoardRequest(s,input,{actorId:'251250579',path:REQUEST_ROOT+'engineering/'+input.event.id+'.json'},null,now),/support_only_worker/);
});
test('active work requires own current acknowledgment while honest blocked reports remain available',()=>{
 let s=activate(base());assert.throws(()=>emit(s,'checkin',checkin('ACTIVE')),/methods_acknowledgment_required/);
 assert.throws(()=>emit(s,'checkin',checkin('ACTIVE',{methodContext:{libraryVersion:'1.0.0',catalogSha256:'0'.repeat(64)}})),/methods_current_catalog_required/);
 s=emit(s,'checkin',checkin('BLOCKED'));assert.equal(methodsView(s).counts.acknowledged,0);
 s=emit(s,'checkin',checkin('ACTIVE',{methodContext:currentMethodContext()}));assert.equal(methodsView(s).counts.acknowledged,1);
 assert.throws(()=>emit(s,'checkin',checkin('ACTIVE'),helper),/methods_acknowledgment_required/);
 const e=event('methods_acknowledge',{methodContext:currentMethodContext()});s=applyEvent(s,e,helper,now);assert.equal(applyEvent(s,e,helper,now),s);
 assert.equal(methodsView(s).counts.acknowledged,2);
});
test('DONE needs an exact use, independent complete review and real delivery evidence',()=>{
 let s=ack(ack(activate(base()),reviewer));assert.throws(()=>emit(s,'checkin',checkin('DONE')),/methods_verified_completion_uses_required/);
 const e=delivery();delete e.readbackRef;assert.throws(()=>emit(s,'method_use',{methodId:'GS-METHOD-DELIVERY',target,evidence:e}),/methods_delivery_receipt_and_readback_required/);
 s=use(s);const id=lastUse(s).id;assert.throws(()=>emit(s,'checkin',checkin('DONE',{methodUseIds:[id]})),/methods_verified_completion_uses_required/);
 assert.throws(()=>emit(s,'method_review',reviewProps(s)),/methods_independent_reviewer_required/);
 assert.throws(()=>emit(s,'method_review',{...reviewProps(s),fingerprint:'b'.repeat(64)},reviewer),/methods_review_version_changed/);
 assert.throws(()=>emit(s,'method_review',{...reviewProps(s),checks:[]},reviewer),/methods_review_all_criteria_required/);
 let r=reviewProps(s);r.checks[0].result='UNOBSERVED';s=emit(s,'method_review',r,reviewer);assert.equal(lastUse(s).review.verified,false);
 s=emit(s,'method_review',reviewProps(s),reviewer);s=emit(s,'checkin',checkin('DONE',{methodUseIds:[id]}));assert.equal(s.sessions[creator.sessionId].status,'DONE');
 assert.equal(methodsView(s).counts.verifiedUses,1);assert.equal(lastUse(s).reviewHistory.length,1);
 assert.throws(()=>emit(s,'checkin',checkin('DONE',{methodUseIds:[id],completedWork:{id:'different-work',sha256:target.sha256,outcome:'DELIVERED'}})),/methods_matching_completion_delivery_required/);
 assert.throws(()=>emit(s,'checkin',checkin('DONE',{methodUseIds:[id],completedWork:{id:target.id,sha256:'e'.repeat(64),outcome:'DELIVERED'}})),/methods_matching_completion_delivery_required/);
 assert.throws(()=>emit(s,'checkin',checkin('DONE',{methodUseIds:[id],completedWork:{id:target.id,sha256:target.sha256,outcome:'PUBLISHED'}})),/methods_matching_completion_delivery_required/);
 assert.equal(JSON.stringify(publicBoard(s,'r')).includes('PRIVATE-READBACK-SENTINEL'),false);
});
function productionArtifact(){
 const media={name:'master.mp4',bytes:12345,sha256:'b'.repeat(64),url:'https://example.invalid/master.mp4'},cover={name:'portrait.png',bytes:300,sha256:'c'.repeat(64),url:'https://example.invalid/portrait.png',width:1080,height:1920};
 return {media,cover,packages:Object.fromEntries(['facebook','instagram','tiktok','youtube'].map(p=>[p,{}])),recipe:{narration:null},methods:{
  'GS-METHOD-DELIVERY':{...delivery(media),coverSha256:cover.sha256,coverReadbackRef:'Synthetic exact cover readback',packageReadbackRef:'Synthetic exact package readback'},
  'GS-METHOD-THUMBNAIL':{version:'1.0.0',targetSha256:cover.sha256,observedAt:now,portrait:true,productionSha256:media.sha256,width:1080,height:1920,phoneWidth:390,phonePreviewRef:'Synthetic phone preview',crops:['facebook','instagram','tiktok','youtube'].map(platform=>({platform,shape:'Actual intended grid',previewRef:'Synthetic exact crop',readable:true,textInside:true}))},
  'GS-METHOD-NARRATION':{version:'1.0.0',targetSha256:media.sha256,observedAt:now,applicable:false,noSpokenNarration:true,productionSha256:media.sha256,reason:'This synthetic fixture is text-only.',applicabilityRef:'Synthetic source-bound no-narration recipe'}
 }};
}
test('production methods bind exact media/cover, every platform crop, phone size and true narration applicability',()=>{
 const a=productionArtifact();assert.equal(Object.keys(validateProductionMethods(a,now)).length,3);
 for(const [mutate,error]of[[v=>delete v.methods,/methods_production_evidence_required/],[v=>v.methods['GS-METHOD-THUMBNAIL'].targetSha256='d'.repeat(64),/methods_exact_version_and_target_required/],[v=>v.methods['GS-METHOD-THUMBNAIL'].phoneWidth=1080,/methods_phone_readability_evidence_required/],[v=>v.methods['GS-METHOD-THUMBNAIL'].width=1920,/methods_portrait_master_required/],[v=>v.methods['GS-METHOD-THUMBNAIL'].crops.pop(),/methods_each_platform_crop_required/],[v=>v.methods['GS-METHOD-THUMBNAIL'].crops[0].readable=false,/methods_readable_crop_required/],[v=>v.recipe.narration={voice:'present'},/methods_narration_absence_must_match_recipe/]]){const bad=structuredClone(a);mutate(bad);assert.throws(()=>validateProductionMethods(bad,now),error);}
});
test('narration records require all five original assets and actual voice settings',()=>{
 let s=ack(activate(base()));const narrationTarget={...target,kind:'narration',sha256:'d'.repeat(64)};const e={version:'1.0.0',targetSha256:narrationTarget.sha256,productionSha256:narrationTarget.sha256,observedAt:now,voiceId:'actual-fixture-voice',modelId:'actual-fixture-model',settings:{stability:.4},generationRef:null,generationUnavailableReason:'Provider does not expose history ID in this synthetic test.',scriptEqualityRef:'Synthetic spoken-copy comparison',assets:['script','cuedScript','audio','settings','notes'].map(role=>({role,sha256:'d'.repeat(64),bytes:30,url:'https://example.invalid/'+role,readbackRef:'Synthetic saved source bytes'}))};
 assert.doesNotThrow(()=>emit(s,'method_use',{methodId:'GS-METHOD-NARRATION',target:narrationTarget,evidence:e}));
 assert.doesNotThrow(()=>emit(s,'method_use',{methodId:'GS-METHOD-NARRATION',target:narrationTarget,evidence:{...e,voiceId:null,voiceUnavailableReason:'Not exposed in recovered provider history.',modelId:null,modelUnavailableReason:'Not exposed.',settings:null,settingsUnavailableReason:'Not exposed.'}}));
 assert.throws(()=>emit(s,'method_use',{methodId:'GS-METHOD-NARRATION',target:{...narrationTarget,sha256:'e'.repeat(64)},evidence:{...e,targetSha256:'e'.repeat(64),productionSha256:'e'.repeat(64)}}),/methods_narration_audio_target_required/);
 for(const mutate of [v=>v.assets.pop(),v=>v.assets[0].readbackRef='',v=>v.voiceId='',v=>v.generationUnavailableReason='']){const bad=structuredClone(e);mutate(bad);assert.throws(()=>emit(s,'method_use',{methodId:'GS-METHOD-NARRATION',target:narrationTarget,evidence:bad}),/methods_/);}
});
test('scheduled helper acknowledgment travels through its own OIDC namespace without claiming another identity',()=>{
 const s=activate(base()),input={schema:'GS-Command-Request-1',automationId:HELPERS.engineering.id,sessionId:helper.sessionId,event:event('methods_acknowledge',{methodContext:currentMethodContext(),sessionId:creator.sessionId})};
 const source={actorId:'251250579',path:REQUEST_ROOT+'engineering/'+input.event.id+'.json',commit:'fixture',runId:'fixture'};
 const next=applyGithubBoardRequest(s,input,source,null,now).next;assert.equal(methodsView(next).sessions.find(s=>s.sessionId===helper.sessionId).current,true);assert.equal(methodsView(next).sessions.find(s=>s.sessionId===creator.sessionId).current,false);
 assert.deepEqual(next.tasks,s.tasks);
});
test('read endpoint is read-only and returns actual acknowledgment/use counts with cache disabled',async()=>{
 let s=use(ack(activate(base()))),writes=0;
 const bridge=createGithubBoardBridge(null,{store:{read:async()=>({ledger:s,rev:'exact-rev'}),save:async()=>{writes++;}},getInstructions:async()=>''});
 const response=()=>({writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.body=JSON.parse(body);}});
 let res=response();await bridge({method:'GET'},res,new URL('https://example.invalid/api/gs-command/methods'));assert.equal(res.status,200);assert.equal(res.body.counts.recordedUses,1);assert.equal(res.headers['cache-control'],'no-store');assert.equal(writes,0);
 res=response();await bridge({method:'POST'},res,new URL('https://example.invalid/api/gs-command/methods'));assert.equal(res.status,405);assert.equal(writes,0);
 res=response();await handleCommand({method:'GET'},res,new URL('https://example.invalid/api/gs-command'),null,{authenticate:()=>owner,store:{read:async()=>({ledger:s,rev:'r'})}});assert.equal(res.body.methods.catalogSha256,METHODS_HASH);
});

test('activated production path rejects missing methods and unbound PASS, preserves exact review invalidation and public privacy',()=>{
 const producer=worker('04','METHOD04');let s=base();s=emit(s,'register',{sessionId:producer.sessionId,role:producer.role,workerType:'chat',sessionRef:producer.sessionId,label:'Synthetic existing producer'},producer);
 for(const [task,a]of [['GS-004',producer],['GS-005',reviewer]])s=emit(s,'assign',{task,ownerId:a.sessionId,reason:'Synthetic existing task ownership'},owner);
 s=ack(ack(activate(s),reviewer));const batchId='methods-production-batch';s=emit(s,'production_start',{batchId,authorizationRef:'Synthetic authorized five-unit execution'});
 const unitId=s.production.batches[batchId].units[0].id;
 for(const stage of ['research','script','assets','method','narration_visuals','assembly_mix','graphics','packaging'])s=emit(s,'production_checkpoint',{batchId,unitId,stage,text:'Synthetic observed stage',evidence:{sourceRef:'fixture'}});
 const a=productionArtifact();Object.assign(a.media,{bytes:12345,width:1080,height:1920,fps:25,duration:4,videoCodec:'h264',audioCodec:'aac',pixelFormat:'yuv420p',fullDecode:true});
 a.methods['GS-METHOD-DELIVERY'].targetBytes=a.media.bytes;
 a.delivery={verified:true,receiptRef:'Synthetic saved exact media/cover/package readback'};a.sources=[{id:'original-score',sha256:'f'.repeat(64)}];a.recipe={...a.recipe,automaticDucking:false,music:{kind:'original',sourceId:'original-score'}};
 for(const p of Object.values(a.packages))Object.assign(p,{title:'Call your son',description:'Synthetic complete package.',hashtags:['#FatherAndSon'],cta:'Tag your son and tell him you love him.',presentation:'Exact reviewed portrait crop'});
 const bad=structuredClone(a);delete bad.methods;assert.throws(()=>emit(s,'production_artifact',{batchId,unitId,artifact:bad}),/methods_production_evidence_required/);
 s=emit(s,'production_artifact',{batchId,unitId,artifact:a});let u=s.production.batches[batchId].units[0];
 const r={readiness:'PASS',forces:Object.fromEntries(['Stop','Gap','Momentum','Feeling','Reach'].map(k=>[k,{score:9,evidence:[{start:0,end:4,observation:'Synthetic observed force'}]}])),coverage:{continuousPlayback:true,audioListened:true,mobileCrops:true,packaging:true},timeline:Array.from({length:4},(_,i)=>({start:i,end:i+1,observation:'Synthetic observed second'})),sendScenario:{sender:'Father',recipient:'Son',reason:'Express love'},defects:[],limits:[]};
 assert.throws(()=>emit(s,'production_review',{batchId,unitId,fingerprint:u.fingerprint,review:r},reviewer),/methods_independent_production_checks_required/);
 r.methodChecks=Object.fromEntries(Object.keys(a.methods).map(id=>[id,{version:a.methods[id].version,checked:true,evidenceRef:'Synthetic independent exact method check'}]));
 s=emit(s,'production_review',{batchId,unitId,fingerprint:u.fingerprint,review:r},reviewer);u=s.production.batches[batchId].units[0];assert.equal(u.status,'POSTABLE');assert.equal(Object.keys(u.methodVersions).length,3);
 const pub=publicBoard(s,'r');assert.equal(pub.production.batches[batchId].units[0].artifact.methods['GS-METHOD-DELIVERY'].readbackRef,undefined);assert.ok(s.production.batches[batchId].units[0].artifact.methods['GS-METHOD-DELIVERY'].readbackRef);
 const changed=structuredClone(a);changed.methods['GS-METHOD-THUMBNAIL'].phonePreviewRef='Corrected exact phone preview';const fingerprint=u.fingerprint;s=emit(s,'production_artifact',{batchId,unitId,artifact:changed});u=s.production.batches[batchId].units[0];assert.notEqual(u.fingerprint,fingerprint);assert.equal(u.review,null);
});

test('specialized agents can aggregate independently verified exact related work but cannot reuse an older video version',()=>{
 const mediaCreator=worker('04','METHOD05');let s=base();s=emit(s,'register',{sessionId:mediaCreator.sessionId,role:mediaCreator.role,workerType:'chat',sessionRef:mediaCreator.sessionId,label:'Synthetic specialized cover/narration creator'},mediaCreator);
 s=ack(ack(ack(activate(s),mediaCreator),reviewer));const a=productionArtifact(),workId='specialized-video',video={id:workId,kind:'video',name:'video.mp4',bytes:200,sha256:a.media.sha256,url:a.media.url},cover={id:workId,kind:'cover',name:'cover.png',bytes:100,sha256:a.cover.sha256,url:a.cover.url};
 s=emit(s,'method_use',{methodId:'GS-METHOD-THUMBNAIL',target:cover,evidence:a.methods['GS-METHOD-THUMBNAIL']},mediaCreator);const coverUse=lastUse(s).id;s=emit(s,'method_review',reviewProps(s),reviewer);
 s=emit(s,'method_use',{methodId:'GS-METHOD-NARRATION',target:video,evidence:a.methods['GS-METHOD-NARRATION']},mediaCreator);const narrationUse=lastUse(s).id;const nr=reviewProps(s);nr.checks.forEach(c=>c.result='NOT_APPLICABLE');s=emit(s,'method_review',nr,reviewer);
 const evidence={...delivery(video),noSpokenNarration:true,related:{'GS-METHOD-THUMBNAIL':{useId:coverUse,sha256:cover.sha256},'GS-METHOD-NARRATION':{useId:narrationUse,sha256:video.sha256}}};
 s=emit(s,'method_use',{methodId:'GS-METHOD-DELIVERY',target:video,evidence});const deliveryUse=lastUse(s).id;s=emit(s,'method_review',reviewProps(s),reviewer);
 const props={methodUseIds:[coverUse,narrationUse,deliveryUse],completedWork:{id:workId,sha256:video.sha256,outcome:'DELIVERED'}};
 assert.doesNotThrow(()=>emit(s,'checkin',checkin('DONE',props)));assert.throws(()=>emit(ack(s,helper),'checkin',checkin('DONE',props),helper),/methods_completion_participant_required/);
 const revised={...video,sha256:'e'.repeat(64)};s=emit(s,'method_use',{methodId:'GS-METHOD-DELIVERY',target:revised,evidence:{...delivery(revised),noSpokenNarration:true,related:evidence.related}});const revisedUse=lastUse(s).id;s=emit(s,'method_review',reviewProps(s),reviewer);
 assert.throws(()=>emit(s,'checkin',checkin('DONE',{methodUseIds:[coverUse,narrationUse,revisedUse],completedWork:{id:workId,sha256:revised.sha256,outcome:'DELIVERED'}})),/methods_exact_related_completion_use_required/);
 assert.throws(()=>emit(s,'method_use',{methodId:'GS-METHOD-THUMBNAIL',target:cover,evidence:{...a.methods['GS-METHOD-THUMBNAIL'],applicable:false,reason:'Skip cover',applicabilityRef:'Synthetic'}}),/methods_not_applicable_requires_evidence/);
});

test('media delivery rejects preview/API-only, Trash, wrong folder/recipient and mismatched bytes without claiming Android acceptance',()=>{
 const t={...target,kind:'video',name:'Master.mp4',url:'https://example.invalid/download/Master.mp4'},e=delivery(t);
 assert.doesNotThrow(()=>validateMethodEvidence('GS-METHOD-DELIVERY',e,t,now));
 assert.equal(e.physicalAndroid.status,'UNOBSERVED');
 for(const change of [v=>delete v.productionFamily,v=>v.trashed=true,v=>v.activeFolderVerified=false,v=>delete v.trashEvidenceRef,v=>v.providerFolderId='outside-folder',v=>v.downloadAllowed=false,v=>v.downloadTest.surface='authenticated-api',v=>v.downloadTest.accountRole='agent-only',v=>v.downloadTest.bytes++,v=>v.downloadTest.sha256='f'.repeat(64),v=>v.downloadTest.complete=false,v=>v.downloadTest.url='https://example.invalid/preview',v=>v.physicalAndroid={status:'PASS'},v=>delete v.deliveryReceiptRef]){
  const bad=structuredClone(e);change(bad);assert.throws(()=>validateMethodEvidence('GS-METHOD-DELIVERY',bad,t,now),/methods_/);
 }
 const nested={...e,providerFolderId:'covers-child',providerAncestorFolderIds:[e.productionFamily.folderId],familyAncestryRef:'Actual nested-folder ancestry observation'};
 assert.doesNotThrow(()=>validateMethodEvidence('GS-METHOD-DELIVERY',nested,t,now));
});

function derivativeFixture(number=1,branch=false){
 const root='Master.mp4',parent=branch?'1_Master.mp4':root,r={number,trim_start_frames:7,trim_end_frames:7,speed:1.04,zoom_end:1.03,preserve_pitch:true};
 const t={...target,kind:'video',name:`${number}_${parent.replace('.mp4','')}.mp4`,url:'https://example.invalid/download/derivative'};
 const l={familyId:'synthetic-family',rootFilename:root,rootSha256:'b'.repeat(64),parentFilename:parent,parentSha256:branch?'c'.repeat(64):'b'.repeat(64),recipeNumber:number,recipeSha256:methodFingerprint(r),outputFilename:t.name,outputSha256:t.sha256,relativePath:(branch?'branches/':'')+t.name,branch,...(branch?{branchAuthorizationRef:'Exact explicit user branch authorization'}:{})};
 return {t,e:{version:'1.1.0',targetSha256:t.sha256,productionSha256:t.sha256,observedAt:now,lineage:l,recipe:r,originalUnchanged:true,originalReadbackRef:'Exact unchanged original readback',comparisonParentSha256:l.parentSha256,familyReceiptRef:'Preserved complete family manifest',independentReviewRef:'Exact independent inspection',recipeVerification:{allScenes:true,broll:true,pitchPreserved:true,metadataClean:true,runtimeChanged:true,evidenceRef:'Actual recipe checks'}}};
}
test('derivatives bind exact parent/root/numeric recipe and protected Recipe01; branches require explicit real parent',()=>{
 const {t,e}=derivativeFixture();assert.doesNotThrow(()=>validateMethodEvidence('GS-METHOD-DERIVATIVE',e,t,now));
 for(const change of [v=>v.comparisonParentSha256='e'.repeat(64),v=>v.lineage.parentFilename='Similar_Master.mp4',v=>v.lineage.parentSha256='e'.repeat(64),v=>v.lineage.outputSha256='e'.repeat(64),v=>v.lineage.outputFilename='1_Unrelated.mp4',v=>v.lineage.recipeSha256='e'.repeat(64),v=>v.lineage.relativePath='other/1_Master.mp4',v=>v.originalUnchanged=false,v=>v.recipeVerification.broll=false,v=>v.recipe.speed=1.03]){
  const bad=structuredClone(e);change(bad);assert.throws(()=>validateMethodEvidence('GS-METHOD-DERIVATIVE',bad,t,now),/methods_/);
 }
 const b=derivativeFixture(2,true);assert.doesNotThrow(()=>validateMethodEvidence('GS-METHOD-DERIVATIVE',b.e,b.t,now));
 delete b.e.lineage.branchAuthorizationRef;assert.throws(()=>validateMethodEvidence('GS-METHOD-DERIVATIVE',b.e,b.t,now),/methods_explicit_actual_branch_required/);
});

test('Recipe01 method evidence rejects contradictory controls even when recipe hashes and claimed QA flags match',()=>{
 const {t,e}=derivativeFixture();
 const normalized={...e.recipe,speed_mode:'constant',speed_start:1.04,speed_end:1.04,speed_amplitude:.03,speed_period:4,speed_chunk_seconds:.5,ken_burns:{enabled:true,zoom_start:1,zoom_end:1.03,direction:'center',pan_start:[.5,.5],pan_end:[.5,.5]},filename_prefix:'1',score:{enabled:false,volume:.3},narration_volume:1};
 const check=recipe=>validateMethodEvidence('GS-METHOD-DERIVATIVE',{...e,recipe,lineage:{...e.lineage,recipeSha256:methodFingerprint(recipe)}},t,now);
 assert.doesNotThrow(()=>check(normalized));
 for(const controls of [
  {speed_mode:'accelerating',speed_end:1.5,ken_burns:{enabled:false},score:{enabled:true}},
  {speed_mode:'accelerate'},{speedMode:'oscillate'},{speed_end:1.5},{speed_start:1.01},
  {ken_burns:{enabled:false}},{ken_burns:{zoom_start:1.01}},{ken_burns:{zoom_end:1.04}},
  {ken_burns:{direction:'left'}},{ken_burns:{pan_start:[.4,.5]}},{ken_burns:{pan_end:[.6,.5]}},
  {score:{enabled:true}},{score_replacement:{enabled:true}},{replace_score:true},
  {narrationId:'replacement-stem'},{scoreId:'replacement-score'},{narration_volume:.9},
  {preserve_pitch:false},{pitch_preserve:false},{preserve_pitch:'true'},
  {text_overlays:[{text:'changed'}]},{scene_overrides:[{enabled:false}]},{scenes:{enabled:false}},{filename_prefix:'1_custom'}
 ])assert.throws(()=>check({...normalized,...controls}),/methods_recipe_01_preservation_required/);
});

test('used historical delivery definitions remain reviewable without accepting new obsolete-version uses',()=>{
 let s=ack(ack(activate(base()),reviewer));
 const e={...delivery(),version:'1.0.0'},content={methodId:'GS-METHOD-DELIVERY',version:'1.0.0',target,evidence:e};
 const id='existing-historical-delivery-use';s.methodLibrary.uses[id]={id,...content,fingerprint:methodFingerprint(content),creatorId:creator.sessionId,at:now,review:null,reviewHistory:[]};
 assert.doesNotThrow(()=>validateMethodState(s));
 assert.throws(()=>emit(s,'method_use',{methodId:'GS-METHOD-DELIVERY',target,evidence:e}),/methods_exact_version_and_target_required/);
 const checks=Array.from({length:5},(_,i)=>({criterion:i+1,result:'PASS',evidenceRef:'Historical actual criterion '+i}));
 s=emit(s,'method_review',{useId:id,fingerprint:s.methodLibrary.uses[id].fingerprint,readiness:'PASS',reviewRef:'Exact original1.0.0 review',limits:[],checks},reviewer);
 assert.equal(s.methodLibrary.uses[id].review.verified,true);assert.equal(s.methodLibrary.uses[id].version,'1.0.0');
});
