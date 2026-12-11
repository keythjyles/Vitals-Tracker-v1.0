import test from 'node:test';
import assert from 'node:assert/strict';
import {applyEvent,emptyLedger,handleCommand} from './gs-command.mjs';
import {PRODUCTION_STAGES,FORCES,productionFingerprint,productionView} from './gs-production.mjs';
import {applyGithubBoardRequest,HELPERS,REQUEST_ROOT,publicBoard} from './gs-command-github.mjs';
import {Readable} from 'node:stream';
const owner = {kind:'owner'};
const worker = (role, suffix = 'PROD0001', workerType = 'chat') => ({kind:'worker',sessionId:`GS-A${Number(role)}-20261206T173000000Z-${suffix}`,role,workerType,scopes:['command.read','command.write']});
const command = worker('00'), producer = worker('04'), reviewer = worker('05'), second = worker('05','PROD0002'), engineering = worker('02'), distribution = worker('03');
let sequence = 0;
const eid = () => 'production-fixture-' + String(++sequence).padStart(6,'0');
function registration(a, sessionRef = a.sessionId) { return {id:eid(),type:'register',sessionId:a.sessionId,role:a.role,workerType:a.workerType,sessionRef,label:'Production fixture'}; }
function fixture() {
 let s = emptyLedger();
 for (const a of [command,producer,reviewer,second,engineering,distribution,worker('01')]) s = applyEvent(s,registration(a),a);
 for (const [role,a] of [['04',producer],['05',reviewer],['01',worker('01')]]) s = applyEvent(s,{id:eid(),type:'assign',task:'GS-00'+role.at(-1),ownerId:a.sessionId,reason:'Synthetic existing owner'},owner);
 return s;
}
const batchId = 'production-test-batch';
const start = () => ({id:eid(),type:'production_start',batchId,authorizationRef:'Synthetic owner test authorization',brief:'Father and son stories.'});
function emit(s,type,props = {},actor = command) { return applyEvent(s,{id:eid(),type,batchId,...props},actor); }
function begun() { return applyEvent(fixture(),start(),command); }
function unit(s, i = 0) { return s.production.batches[batchId].units[i]; }
function checkpoints(s, i = 0) {
 for (const stage of PRODUCTION_STAGES) s = emit(s,'production_checkpoint',{unitId:unit(s,i).id,stage,text:'Synthetic observed stage evidence',evidence:{sourceRef:'fixture-'+stage}});
 return s;
}
function artifact(n = 1) {
 return {media:{sha256:String(n).repeat(64),url:'https://example.invalid/finished-'+n+'.mp4',bytes:12345,width:1080,height:1920,fps:25,duration:4,videoCodec:'h264',audioCodec:'aac',pixelFormat:'yuv420p',fullDecode:true},cover:{sha256:'a'.repeat(64),url:'https://example.invalid/cover.png',width:1080,height:1920},sources:[{id:'footage',sha256:'b'.repeat(64)},{id:'score',sha256:'c'.repeat(64)}],recipe:{automaticDucking:false,music:{kind:'original',sourceId:'score'},narration:{gain:.8},score:{gain:.2}},delivery:{verified:true,receiptRef:'Synthetic immutable delivery readback'},packages:Object.fromEntries(['youtube','instagram','tiktok','facebook'].map(p => [p,{title:'Call your son',description:'Make the call you have been putting off.',hashtags:['#FatherAndSon'],cta:'Send this to your son.',presentation:'Portrait scene and safe-center cover checked for '+p,pinnedComment:'What do you wish he knew?'}]))};
}
function reviewed(overrides = {}) {
 return {forces:Object.fromEntries(Object.keys(FORCES).map(name => [name,{score:9,evidence:[{start:0,end:4,observation:'Synthetic observable test evidence for '+name}]}])),coverage:{continuousPlayback:true,audioListened:true,mobileCrops:true,packaging:true},timeline:Array.from({length:4},(_,i) => ({start:i,end:i+1,observation:'Synthetic second '+i})),sendScenario:{sender:'An adult father',recipient:'His estranged adult son',reason:'To make a first attempt to reconnect.'},defects:[],readiness:'PASS',limits:[],...overrides};
}
function attach(s,i = 0,a = artifact(i+1)) { return emit(s,'production_artifact',{unitId:unit(s,i).id,artifact:a,costs:{generationUsd:0,productionSeconds:12}}); }
function inspect(s,i = 0,r = reviewed(),actor = reviewer) { return emit(s,'production_review',{unitId:unit(s,i).id,fingerprint:unit(s,i).fingerprint,review:r},actor); }

test('production switch creates exactly five durable support units and preserves all numbered owners',() => {
 const old = fixture(),event = start(),s = applyEvent(old,event,command),b = s.production.batches[batchId];
 assert.equal(b.units.length,5); assert.equal(new Set(b.units.map(u => u.id)).size,5);
 assert.ok(b.units.every(u => u.producerRole === '04' && u.ownerId === producer.sessionId && u.reviewerId === reviewer.sessionId));
 assert.deepEqual(s.tasks,old.tasks); assert.deepEqual(b.budget,{generationUsd:0}); assert.equal(b.brief,event.brief);
 assert.equal(applyEvent(s,event,command),s);
 assert.throws(() => applyEvent(s,{...event,id:eid()},command),/production_batch_exists/);
 assert.throws(() => applyEvent(old,{...start(),units:[{id:'unit-one',title:'Only one',producerRole:'04'}]},command),/production_exactly_five_required/);
 assert.throws(() => applyEvent(old,start(),producer),/production_coordinator_required/);
 assert.throws(() => applyEvent(old,{...start(),budget:{generationUsd:1}},command),/production_new_spending_not_authorized/);
});

test('enabled existing analytics identity can be the default review support without task transfer',() => {
 const helper = worker('05','PROD0003','scheduled');
 let s = fixture(); s = applyEvent(s,registration(helper,HELPERS.analytics.id),helper); s = applyEvent(s,start(),command);
 assert.equal(unit(s).reviewerId,helper.sessionId); assert.equal(unit(s).reviewerOwnerId,reviewer.sessionId);
 assert.equal(s.tasks['GS-005'].ownerId,reviewer.sessionId);
});

test('all five exact finished packages must pass; partial or merely exported batches cannot complete',() => {
 let s = begun();
 for (let i=0;i<5;i++) { s = checkpoints(s,i); s = attach(s,i); if (i<4) s = inspect(s,i); }
 assert.equal(s.production.batches[batchId].status,'IN_PRODUCTION'); assert.equal(s.production.batches[batchId].postableCount,4);
 s = inspect(s,4); assert.equal(s.production.batches[batchId].status,'POSTABLE'); assert.equal(s.production.batches[batchId].postableCount,5);
 assert.equal(unit(s).review.weightedScore,90); assert.equal(s.production.batches[batchId].costPerPostable,0);
 assert.equal(productionView(s).work.length,0);
});

test('self review, impersonated reviewer and arbitrary unbound registered reviewer cannot pass',() => {
 let s = attach(checkpoints(begun()));
 assert.throws(() => inspect(s,0,reviewed(),command),/production_assigned_reviewer_required/);
 assert.throws(() => inspect(s,0,reviewed(),second),/production_assigned_reviewer_required/);
 assert.throws(() => emit(s,'production_review',{unitId:unit(s).id,fingerprint:unit(s).fingerprint,reviewerId:second.sessionId,review:reviewed()},reviewer),/production_assigned_reviewer_required/);
 assert.throws(() => emit(s,'production_reviewer',{unitId:unit(s).id,reviewerId:command.sessionId,reason:'Creator should inspect own cut'}),/production_independent_reviewer_required/);
 s = emit(s,'production_reviewer',{unitId:unit(s).id,reviewerId:second.sessionId,reason:'Independent temporary support reviewer'});
 assert.equal(inspect(s,0,reviewed(),second).production.batches[batchId].units[0].status,'POSTABLE');
});

test('actual creator identity cannot review even if previously assigned as reviewer',() => {
 let s = begun(); s = emit(s,'production_reviewer',{unitId:unit(s).id,reviewerId:command.sessionId,reason:'Assigned before creator is known'});
 s = attach(checkpoints(s));
 assert.throws(() => inspect(s,0,reviewed(),command),/production_independent_reviewer_required/);
});

test('score thresholds save actionable failing reviews rather than dropping review evidence',() => {
 let s = attach(checkpoints(begun())),r = reviewed(); r.forces.Stop.score = 6;
 s = inspect(s,0,r); assert.equal(unit(s).review.weightedScore,82.5); assert.equal(unit(s).review.passed,false); assert.equal(unit(s).status,'CORRECTIONS');
 r = reviewed(); for (const f of Object.values(r.forces)) f.score = 8.4;
 s = inspect(s,0,r); assert.equal(unit(s).review.weightedScore,84); assert.equal(unit(s).review.passed,false);
 r = reviewed(); r.forces.Stop.score=6; for (const [k,v] of Object.entries(r.forces)) if (k!=='Stop') v.score=10;
 s = inspect(s,0,r); assert.equal(unit(s).review.weightedScore,90); assert.equal(unit(s).review.passed,false);
});

test('unresolved material defects and honestly unobserved audio remain saved failed reviews',() => {
 let s = attach(checkpoints(begun()));
 const defect={id:'jump-01',severity:'material',start:2,end:2.2,issue:'Visible hand seam',fix:'Use clean source frames',resolved:false};
 s = inspect(s,0,reviewed({defects:[defect],readiness:'FIX'})); assert.equal(unit(s).status,'CORRECTIONS'); assert.equal(unit(s).review.defects[0].issue,'Visible hand seam');
 s = inspect(s,0,reviewed({coverage:{continuousPlayback:true,audioListened:false,mobileCrops:true,packaging:true},limits:['Audio not exposed to this observer.']}));
 assert.equal(unit(s).review.passed,false); assert.equal(unit(s).review.limits[0],'Audio not exposed to this observer.');
});

test('unsupported numbers, missing full timeline and unverified corrections fail validation',() => {
 const s = attach(checkpoints(begun()));
 let r = reviewed(); r.forces.Gap.evidence=[]; assert.throws(() => inspect(s,0,r),/production_observable_evidence_required/);
 r = reviewed(); r.timeline[1].start=1.2; assert.throws(() => inspect(s,0,r),/production_second_by_second_review_required/);
 r = reviewed(); r.timeline=[{start:0,end:4,observation:'Only a summary'}]; assert.throws(() => inspect(s,0,r),/production_second_by_second_review_required/);
 r = reviewed(); r.defects=[{id:'fixed',severity:'material',start:0,end:1,issue:'Issue',fix:'Fix',resolved:true}]; assert.throws(() => inspect(s,0,r),/production_invalid_defect_verification/);
});

test('every frame/cover/description/source/mix change invalidates exact review and stale review fails',() => {
 const ready = inspect(attach(checkpoints(begun()))),fingerprint = unit(ready).fingerprint;
 for (const modify of [a=>a.media.sha256='d'.repeat(64),a=>a.cover.sha256='e'.repeat(64),a=>a.packages.instagram.description+=' New.',a=>a.sources[0].sha256='f'.repeat(64),a=>a.recipe.narration.gain=.9]) {
  const a=structuredClone(unit(ready).artifact);modify(a);const s=attach(ready,0,a);
  assert.notEqual(unit(s).fingerprint,fingerprint); assert.equal(unit(s).review,null); assert.equal(unit(s).reviewHistory.length,1); assert.notEqual(unit(s).status,'POSTABLE');
  assert.throws(() => emit(s,'production_review',{unitId:unit(s).id,fingerprint,review:reviewed()},reviewer),/production_review_version_changed/);
 }
 assert.equal(unit(attach(ready,0,unit(ready).artifact)).review.passed,true);
});

test('technical, original-score, source-bound mix, actual delivery and complete metadata gates are mandatory',() => {
 const s=begun();
 for (const [modify,error] of [[a=>a.media.fullDecode=false,/production_incompatible_media/],[a=>a.media.width=1920,/production_incompatible_media/],[a=>delete a.packages.facebook,/production_complete_packages_required/],[a=>a.recipe.automaticDucking=true,/production_source_bound_mix_required/],[a=>a.recipe.music.kind='stock',/production_source_bound_mix_required/],[a=>a.recipe.music.sourceId='missing',/production_source_bound_mix_required/],[a=>a.delivery.verified=false,/production_verified_delivery_required/],[a=>a.packages.youtube.hashtags=[],/production_invalid_hashtags/]]) {
  const a=artifact();modify(a); assert.throws(() => attach(s,0,a),error);
 }
 assert.throws(() => emit(s,'production_artifact',{unitId:unit(s).id,artifact:artifact(),costs:{generationUsd:.01}}),/production_budget_exceeded/);
 const first=attach(s);assert.throws(() => attach(first,1,artifact()),/production_distinct_finished_units_required/);
});

test('stage evidence is required, roles are bounded and a late changed checkpoint invalidates review',() => {
 let s=begun();
 assert.throws(() => emit(s,'production_checkpoint',{unitId:unit(s).id,stage:'script',text:'Claim only',evidence:{}}),/production_invalid_checkpoint_evidence/);
 assert.throws(() => emit(s,'production_checkpoint',{unitId:unit(s).id,stage:'script',text:'Wrong role',evidence:{proof:'script'}},distribution),/production_role_denied/);
 s=inspect(attach(checkpoints(s)));s=emit(s,'production_checkpoint',{unitId:unit(s).id,stage:'script',text:'Updated hook',evidence:{proof:'revised-script'}});
 assert.equal(unit(s).review,null);assert.equal(unit(s).status,'AWAITING_REVIEW');
});

test('bottleneck escalation parks only affected work, records repeated waste and requires verified resolution',() => {
 let s=begun(),event={unitId:unit(s).id,key:'caption-timing',category:'timing',attempts:2,problem:'Repeated renders used to guess cue time',measurement:'Two full renders; exact cue still unknown',nextAction:'Use frame counter once',stage:'graphics',status:'OPEN',toolRef:'Overlay Studio R2'};
 s=emit(s,'production_bottleneck',event,engineering);
 assert.equal(unit(s).status,'BLOCKED'); assert.equal(unit(s,1).status,'QUEUED'); assert.equal(s.production.batches[batchId].bottlenecks[0].deterministicMethodRequired,true);
 s=emit(s,'production_checkpoint',{unitId:unit(s).id,stage:'research',text:'Independent work',evidence:{proof:'audience'}});assert.equal(unit(s).status,'BLOCKED');
 assert.throws(() => emit(s,'production_bottleneck',{...event,status:'RESOLVED'},engineering),/production_invalid_bottleneck_verification/);
 s=emit(s,'production_bottleneck',{...event,status:'RESOLVED',resolution:'Measured source cue at frame 25',verificationRef:'fixture exact frame receipt'},engineering);
 assert.notEqual(unit(s).status,'BLOCKED');assert.equal(s.production.batches[batchId].bottlenecks.length,2);
});

test('open bottlenecks survive same-stage checkpoints, replacement artifacts and reviews until every key is explicitly resolved',() => {
 let s=inspect(attach(checkpoints(begun())));
 const a={unitId:unit(s).id,key:'caption-timing',category:'timing',problem:'Caption cue is unverified',measurement:'Cue differs from narration',nextAction:'Measure and verify exact cue',stage:'graphics',status:'OPEN'};
 s=emit(s,'production_bottleneck',a,engineering);assert.equal(unit(s).status,'BLOCKED');
 s=emit(s,'production_checkpoint',{unitId:unit(s).id,stage:'graphics',text:'New caption export created',evidence:{proof:'new export'}});
 assert.equal(unit(s).status,'BLOCKED');assert.equal(unit(s).blocker.key,a.key);
 s=attach(s,0,artifact(6));assert.equal(unit(s).status,'BLOCKED');assert.equal(unit(s).blocker.key,a.key);
 s=inspect(s);assert.equal(unit(s).review.passed,true);assert.equal(unit(s).status,'BLOCKED');
 const b={...a,key:'score-resolution',category:'audio',stage:'assembly_mix',problem:'Score ending cut',measurement:'Ending click missing',nextAction:'Restore complete ending'};
 s=emit(s,'production_bottleneck',b,engineering);assert.equal(unit(s).blockers.length,2);
 s=emit(s,'production_bottleneck',{...a,status:'RESOLVED',verificationRef:'Exact caption playback checked'},engineering);
 assert.equal(unit(s).status,'BLOCKED');assert.equal(unit(s).blocker.key,b.key);assert.equal(unit(s).blockers.length,1);
 assert.throws(()=>emit(s,'production_bottleneck',{...b,status:'RESOLVED'},engineering),/production_invalid_bottleneck_verification/);
 s=emit(s,'production_bottleneck',{...b,status:'RESOLVED',verificationRef:'Complete ending listened to on exact current hash'},engineering);
 assert.equal(unit(s).status,'POSTABLE');assert.equal(unit(s).blocker,null);assert.deepEqual(unit(s).blockers,[]);
 assert.throws(()=>emit(s,'production_bottleneck',{...b,key:'never-opened',status:'RESOLVED',verificationRef:'Unbound claim'},engineering),/production_unknown_bottleneck/);
});

test('analytics stores unavailable metrics as null and distinguishes observed age from native publication',() => {
 let s=begun();
 s=emit(s,'production_metrics',{unitId:unit(s).id,platform:'instagram',snapshot:{sourceRef:'Exact provider response',observedAt:'2026-12-06T18:00:00Z',nativeId:'123',firstObservedAt:'2026-12-06T17:00:00Z',views:1000,shares:20,saves:10,newFollowers:5}},reviewer);
 let m=unit(s).metrics[0];assert.equal(m.firstSecondRetention,null);assert.equal(m.availability.firstSecondRetention.status,'UNAVAILABLE');assert.equal(m.sharesPerThousand,20);assert.equal(m.followerConversion,.005);assert.equal(m.measuredAgeSeconds,3600);assert.equal(m.ageBasis,'OBSERVED_AGE_LOWER_BOUND');assert.equal(m.publishedAt,null);
 s=emit(s,'production_metrics',{unitId:unit(s).id,platform:'youtube',snapshot:{sourceRef:'Native response',observedAt:'2026-12-06T18:00:00Z',publishedAt:'2026-12-06T16:00:00Z',nativeId:'abc',views:0,firstSecondRetention:.75,threeSecondRetention:.5}},reviewer);
 m=unit(s).metrics[1];assert.equal(m.ageBasis,'ACTUAL_PUBLICATION_TIME');assert.equal(m.sharesPerThousand,null);assert.equal(m.firstSecondRetention,.75);
 assert.throws(() => emit(s,'production_metrics',{unitId:unit(s).id,platform:'youtube',snapshot:{sourceRef:'Native response',observedAt:'2026-12-06T18:00:00Z',firstSecondRetention:1.1}},reviewer),/production_invalid_metric_firstSecondRetention/);
 assert.throws(() => emit(s,'production_metrics',{unitId:unit(s).id,platform:'youtube',snapshot:{sourceRef:'No native identity',observedAt:'2026-12-06T18:00:00Z',views:100}},reviewer),/production_measured_native_id_required/);
});

test('GitHub helpers retain support scope, own transport identity and cannot create batches',() => {
 const helper=worker('04','PROD0004','scheduled');let s=begun();
 s=applyEvent(s,registration(helper,HELPERS.turkey.id),helper);
 const e={id:eid(),type:'production_checkpoint',batchId,unitId:unit(s).id,stage:'research',text:'Actual helper support',evidence:{proof:'source'},supportOnly:true};
 const source={actorId:'251250579',commit:'b'.repeat(40),runId:'123',path:REQUEST_ROOT+'turkey/'+e.id+'.json'};
 const req={schema:'GS-Command-Request-1',sessionId:helper.sessionId,automationId:HELPERS.turkey.id,event:e};
 const next=applyGithubBoardRequest(s,req,source).next;assert.equal(unit(next).checkpoints.research.actor,helper.sessionId);assert.equal(next.tasks['GS-004'].ownerId,producer.sessionId);
 assert.throws(() => applyGithubBoardRequest(s,{...req,event:{...e,supportOnly:false}},source),/support_only_worker/);
 assert.throws(() => applyGithubBoardRequest(s,{...req,event:{...e,type:'production_start'}},source),/support_only_worker/);
});

test('existing HTTP CAS path persists production and public projection exposes actionable queue',async () => {
 let stored=fixture(),rev='one',saved=0;
 const store={read:async()=>({ledger:stored,rev}),save:async(s,old)=>{assert.equal(old,rev);stored=s;rev='two';saved++;return rev;}};
 const event=start(),req=Readable.from([JSON.stringify({rev:'one',event})]);req.method='POST';req.headers={};
 let status,body;const res={writeHead:s=>status=s,end:s=>body=JSON.parse(s)};
 await handleCommand(req,res,new URL('https://local/api/gs-command'),()=>{}, {authenticate:()=>owner,store});
 assert.equal(status,200);assert.equal(body.persisted,true);assert.equal(saved,1);
 const p=publicBoard(stored,rev).production;assert.equal(p.work.length,5);assert.ok(p.work.every(w=>w.stage==='research'&&w.ownerId===producer.sessionId));
 assert.equal(p.standards.minimumWeightedScore,85);assert.equal(productionFingerprint(unit(stored).artifact),productionFingerprint(null));
});
