import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,startImprovement,advanceImprovement,markUncertain,reconcileEffect,recordHealth,deferAcceptance,finishAcceptance,revokeAcceptanceHandoff,ACCEPTANCE_COORDINATOR_ID} from '../../tools/command-center/improvement/state.mjs';
const a={id:'test-repair',claimId:'test-claim',creatorId:'creator',authorityRef:'Synthetic owner direction',problemRef:'Synthetic failure',observedAt:'2026-12-14T10:00:00Z',leaseUntil:'2026-12-14T10:20:00Z'};
const p={target:'Synthetic existing target',beforeSha256:'a'.repeat(64),afterSha256:'b'.repeat(64),diffRef:'Synthetic diff',rollbackRef:'Synthetic saved baseline',acceptanceRef:'Synthetic acceptance'};
const step=(s,to,evidence={})=>advanceImprovement(s,{id:a.id,claimId:a.claimId,actor:a.creatorId,to,evidence,at:'2026-12-14T11:00:00Z'},s.revision);
function proposed(){let s=startImprovement(initialState(),a,0);s=step(s,'REPRODUCED',{reproductionRef:'Synthetic actual failure'});s=step(s,'PROPOSED',p);return step(s,'INDEPENDENT_REVIEW');}
const review=()=>({review:{reviewerId:'independent',sha256:p.afterSha256,result:'PASS',reviewRef:'Synthetic review',limits:[]},tests:{result:'PASS',sha256:p.afterSha256,evidenceRef:'Synthetic test execution'},canaryTarget:'Synthetic isolated candidate',effectIntentRef:'Synthetic pre-mutation checkpoint'});
test('single global repair survives expired leases and blocks competing or stale mutations',()=>{
 const s=proposed();assert.throws(()=>startImprovement(s,{...a,id:'different',observedAt:'2026-12-15T10:00:00Z',leaseUntil:'2026-12-15T10:20:00Z'},s.revision),/active_change/);
 assert.throws(()=>advanceImprovement(s,{id:a.id,claimId:a.claimId,actor:'other',to:'CANARY',evidence:review()},s.revision),/claim_owner/);
 assert.throws(()=>recordHealth(s,{key:'x',actorId:'other',at:a.observedAt,evidenceRef:'Synthetic read'},s.revision-1),/revision_conflict/);
 assert.throws(()=>step(s,'VERIFIED',{}),/invalid_transition/);
 assert.equal(s.stage,undefined);assert.equal(s.changes[a.id].plan.afterSha256,p.afterSha256);
});
test('canary requires actual independent exact-hash review and passing exact tests',()=>{
 const s=proposed();
 for(const mutate of [r=>r.review.reviewerId='creator',r=>r.review.sha256=p.beforeSha256,r=>r.review.result='FIX',r=>r.review.limits.push('Uninspected exact output'),r=>r.tests.result='FAIL',r=>delete r.effectIntentRef]){
  const r=review();mutate(r);assert.throws(()=>step(s,'CANARY',r),/required/);
 }
 const n=step(s,'CANARY',review());assert.equal(n.changes[a.id].stage,'CANARY');assert.equal(s.changes[a.id].stage,'INDEPENDENT_REVIEW');
});
test('unknown provider effects remain barriers across runs while independent health reads continue',()=>{
 let s=step(proposed(),'CANARY',review());s=markUncertain(s,{id:a.id,claimId:a.claimId,actor:'creator',intentRef:'original-intent',reason:'Synthetic timeout',at:a.observedAt},s.revision);
 assert.throws(()=>step(s,'ROLLOUT',{result:'PASS'}),/uncertain_effect/);
 s=recordHealth(s,{key:'actual-hour',actorId:'other',at:a.observedAt,evidenceRef:'Synthetic observed health'},s.revision);assert.equal(s.health.length,1);
 assert.throws(()=>recordHealth(s,s.health[0],s.revision),/duplicate_health/);
 assert.throws(()=>reconcileEffect(s,{id:a.id,claimId:a.claimId,actor:'creator',intentRef:'new-intent',outcome:'NO_EFFECT',receiptRef:'Synthetic',at:a.observedAt},s.revision),/original_outcome/);
 s=reconcileEffect(s,{id:a.id,claimId:a.claimId,actor:'creator',intentRef:'original-intent',outcome:'EFFECT_CONFIRMED',receiptRef:'Synthetic exact receipt',at:a.observedAt},s.revision);
 s=step(s,'ROLLOUT',{result:'PASS',sha256:p.afterSha256,readbackRef:'Synthetic canary',executionRef:'Synthetic actual run',effectIntentRef:'Synthetic rollout intent'});
 assert.throws(()=>step(s,'VERIFIED',{result:'PASS',sha256:p.afterSha256,readbackRef:'Synthetic'}),/actual_rollout/);
 s=step(s,'VERIFIED',{result:'PASS',sha256:p.afterSha256,readbackRef:'Synthetic rollout',executionRef:'Synthetic actual run',monitorRef:'Synthetic follow-up'});assert.equal(s.activeChange,null);
});
test('rollback requires real baseline readback and concurrent-destination check',()=>{
 const s=proposed();assert.throws(()=>step(s,'ROLLED_BACK',{sha256:p.beforeSha256,readbackRef:'Synthetic',reason:'Failed canary'}),/actual_safe_rollback/);
 const n=step(s,'ROLLED_BACK',{sha256:p.beforeSha256,readbackRef:'Synthetic actual baseline',reason:'Failed canary',concurrentStateCheckRef:'Synthetic expected destination unchanged'});assert.equal(n.activeChange,null);assert.equal(s.activeChange,a.id);
});
test('disproven or stopped observations close truthfully before effects, without inventing a rollback plan',()=>{
 const s=startImprovement(initialState(),a,0);
 assert.throws(()=>step(s,'CLOSED_NO_CHANGE',{reason:'Disproven'}),/verified_no_change/);
 let n=step(s,'CLOSED_NO_CHANGE',{reason:'Independent source proves no defect',noEffectRef:'Synthetic no mutation evidence',currentStateReadbackRef:'Synthetic unchanged baseline'});
 assert.equal(n.activeChange,null);assert.equal(n.changes[a.id].stage,'CLOSED_NO_CHANGE');assert.equal(n.changes[a.id].plan,undefined);
 n=step(proposed(),'CANARY',review());
 assert.throws(()=>step(n,'CLOSED_NO_CHANGE',{reason:'Stop',noEffectRef:'Claim',currentStateReadbackRef:'Claim'}),/verified_no_change/);
});
function rolled(){return step(step(proposed(),'CANARY',review()),'ROLLOUT',{result:'PASS',sha256:p.afterSha256,readbackRef:'Synthetic exact canary',executionRef:'Synthetic execution',effectIntentRef:'Synthetic rollout intent'});}
function deferredProps(){return {id:a.id,claimId:a.claimId,actor:'creator',at:a.observedAt,code:{result:'PASS',sha256:p.afterSha256,deployedVersion:'synthetic-exact-deploy',readbackRef:'Synthetic actual destination',executionRef:'Synthetic actual execution',independentReviewRef:'Synthetic exact independent code review',reviewerId:'independent'},blockers:[{ref:'outside-mail',kind:'OWNER_REPORT_DELIVERY',artifactSha256:'c'.repeat(64),ledgerSha256:'d'.repeat(64),originalIntentRef:'original-mail-intent',ledgerRef:'Synthetic durable mail ledger',unmetCheck:'Original delivery criterion5',state:'UNKNOWN',outsideRolloutScope:true}],handoff:{fromActor:'creator',toActor:ACCEPTANCE_COORDINATOR_ID,scope:'ACCEPTANCE_RECONCILIATION_ONLY',readbackVerified:true,sourceEventId:'Synthetic own signed message',receiptRef:'Synthetic verified own board receipt',authorityRef:'Synthetic existing commander authorization'}};}
function acceptance(){return {sha256:p.afterSha256,deployedVersion:'synthetic-exact-deploy',resolutions:[{ref:'outside-mail',artifactSha256:'c'.repeat(64),originalIntentRef:'original-mail-intent',result:'PASS',actualReceiptRef:'Synthetic actual original receipt',newMethodUseId:'new-exact-evidence-use',newMethodFingerprint:'e'.repeat(64),independentReviewRef:'Synthetic independent new evidence review',reviewerId:'independent'}]};}
test('known rollout releases only its mutation lease while outside acceptance remains NOT VERIFIED',()=>{
 const before=rolled(),props=deferredProps(),s=deferAcceptance(before,props,before.revision);
 assert.equal(s.activeChange,null);assert.equal(s.changes[a.id].stage,'DEPLOYED_ACCEPTANCE_PENDING');assert.equal(s.changes[a.id].endToEndVerified,false);
 assert.deepEqual(s.changes[a.id].pendingAcceptance.blockers,props.blockers);assert.equal(s.changes[a.id].creatorId,'creator');
 assert.equal(before.activeChange,a.id);assert.equal(before.changes[a.id].stage,'ROLLOUT');
});
test('pending closure rejects unknown code effects, vague barriers, forged handoff and stale revision',()=>{
 const s=rolled();for(const mutate of [v=>v.actor='other',v=>v.code.result='UNKNOWN',v=>v.code.sha256=p.beforeSha256,v=>v.code.reviewerId='creator',v=>v.blockers=[],v=>v.blockers[0].kind='NATIVE_PROJECT_ACCESS',v=>v.blockers[0].kind='SCHEDULED_ADOPTION',v=>v.blockers[0].outsideRolloutScope=false,v=>v.blockers[0].ledgerSha256='unknown',v=>v.handoff.fromActor='forged',v=>v.handoff.toActor='new-worker',v=>v.handoff.readbackVerified=false]){
  const v=deferredProps();mutate(v);assert.throws(()=>deferAcceptance(s,v,s.revision),/required/);
 }
 assert.throws(()=>deferAcceptance(s,deferredProps(),s.revision-1),/revision_conflict/);
 const unknown=markUncertain(s,{id:a.id,claimId:a.claimId,actor:'creator',intentRef:'original-code-intent',reason:'Unknown deploy',at:a.observedAt},s.revision);
 assert.throws(()=>deferAcceptance(unknown,deferredProps(),unknown.revision),/known_rollout/);
});
test('accepting an old exact version preserves a newer active change and original unknown evidence',()=>{
 let s=rolled();s=deferAcceptance(s,deferredProps(),s.revision);
 s=startImprovement(s,{...a,id:'second',claimId:'second-claim'},s.revision);
 const e=acceptance(),args={id:a.id,claimId:a.claimId,actor:ACCEPTANCE_COORDINATOR_ID,evidence:e,at:a.observedAt};
 for(const mutate of [x=>x.actor='other',x=>x.evidence.deployedVersion='newer-deploy',x=>x.evidence.resolutions=[],x=>x.evidence.resolutions[0].originalIntentRef='replacement-intent',x=>x.evidence.resolutions[0].artifactSha256=p.afterSha256,x=>x.evidence.resolutions[0].reviewerId=ACCEPTANCE_COORDINATOR_ID]){
  const bad=structuredClone(args);mutate(bad);assert.throws(()=>finishAcceptance(s,bad,s.revision),/required/);
 }
 const n=finishAcceptance(s,args,s.revision);assert.equal(n.activeChange,'second');assert.equal(n.changes[a.id].stage,'VERIFIED');
 assert.equal(n.changes[a.id].pendingAcceptance.blockers[0].state,'UNKNOWN');assert.equal(n.changes[a.id].pendingAcceptance.blockers[0].originalIntentRef,'original-mail-intent');
 assert.equal(s.changes[a.id].stage,'DEPLOYED_ACCEPTANCE_PENDING');
 const revoked=revokeAcceptanceHandoff(s,{id:a.id,actor:'creator',receiptRef:'Synthetic own revocation receipt',at:a.observedAt},s.revision);
 assert.throws(()=>finishAcceptance(revoked,args,revoked.revision),/acceptance_actor/);
 assert.equal(revoked.activeChange,'second');
});
