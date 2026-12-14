import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,startImprovement,advanceImprovement,markUncertain,reconcileEffect,recordHealth} from '../../tools/command-center/improvement/state.mjs';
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
