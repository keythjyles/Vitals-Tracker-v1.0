// GS Self Improvement State · GS-TOOL-SELF-IMPROVEMENT · R1.1
// Pure transaction helper. Persist results only with GitHub's fresh blob-SHA
// compare-and-swap. This module does not dispatch work or call any provider.
const SCHEMA='GS-Self-Improvement-State-1';
const terminal=new Set(['VERIFIED','ROLLED_BACK','CLOSED_NO_CHANGE','DEPLOYED_ACCEPTANCE_PENDING']);
export const ACCEPTANCE_COORDINATOR_ID='GS-AC-20261201T020138000Z-R7N4K2QX';
const next={OBSERVED:'REPRODUCED',REPRODUCED:'PROPOSED',PROPOSED:'INDEPENDENT_REVIEW',INDEPENDENT_REVIEW:'CANARY',CANARY:'ROLLOUT',ROLLOUT:'VERIFIED'};
const text=v=>typeof v==='string'&&Boolean(v.trim());
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const need=(ok,message)=>{if(!ok)throw Error(message);};
function edit(state,expectedRevision){
 need(state?.schema===SCHEMA&&Number.isSafeInteger(state.revision),'invalid_state');
 need(state.revision===expectedRevision,'revision_conflict');
 const s=structuredClone(state);s.revision++;return s;
}
function own(s,id,claimId,actor){
 const c=s.changes[id];need(c&&s.activeChange===id&&!terminal.has(c.stage),'inactive_change');
 need(c.claimId===claimId&&c.creatorId===actor,'claim_owner_required');return c;
}
function plan(p){
 need(p&&hash(p.beforeSha256)&&hash(p.afterSha256)&&p.beforeSha256!==p.afterSha256&&
  text(p.target)&&text(p.diffRef)&&text(p.rollbackRef)&&text(p.acceptanceRef),'exact_plan_required');
}
export function initialState(){return {schema:SCHEMA,revision:0,activeChange:null,changes:{},health:[]};}
export function startImprovement(state,{id,claimId,creatorId,authorityRef,problemRef,observedAt,leaseUntil},expectedRevision){
 const s=edit(state,expectedRevision);
 need(!s.activeChange,'active_change_must_be_reconciled');
 need(!s.changes[id]&&[id,claimId,creatorId,authorityRef,problemRef,observedAt,leaseUntil].every(text),'new_exact_change_required');
 need(Number.isFinite(Date.parse(observedAt))&&Date.parse(leaseUntil)>Date.parse(observedAt),'valid_lease_required');
 s.activeChange=id;s.changes[id]={id,claimId,creatorId,authorityRef,problemRef,observedAt,leaseUntil,stage:'OBSERVED',history:[],uncertainEffect:null};return s;
}
export function advanceImprovement(state,{id,claimId,actor,to,evidence,at},expectedRevision){
 const s=edit(state,expectedRevision),c=own(s,id,claimId,actor);
 need(!c.uncertainEffect,'uncertain_effect_must_be_reconciled');
 need(next[c.stage]===to||to==='ROLLED_BACK'||to==='CLOSED_NO_CHANGE','invalid_transition');
 need(text(at)&&Number.isFinite(Date.parse(at))&&Date.parse(at)>=Date.parse(c.observedAt),'valid_observation_time_required');
 need(evidence&&typeof evidence==='object','evidence_required');
 if(to==='REPRODUCED')need(text(evidence.reproductionRef),'reproduction_required');
 if(to==='PROPOSED'){plan(evidence);c.plan=structuredClone(evidence);}
 if(to==='CANARY'){
  const r=evidence.review,t=evidence.tests;
  need(r&&text(r.reviewerId)&&r.reviewerId!==c.creatorId&&r.sha256===c.plan.afterSha256&&r.result==='PASS'&&
   text(r.reviewRef)&&Array.isArray(r.limits)&&r.limits.length===0,'independent_exact_review_required');
  need(t&&t.result==='PASS'&&t.sha256===c.plan.afterSha256&&text(t.evidenceRef),'exact_tests_required');
  need(text(evidence.canaryTarget)&&text(evidence.effectIntentRef),'canary_intent_required');
 }
 if(to==='ROLLOUT')need(evidence.result==='PASS'&&evidence.sha256===c.plan.afterSha256&&text(evidence.readbackRef)&&text(evidence.executionRef)&&text(evidence.effectIntentRef),'actual_canary_and_rollout_intent_required');
 if(to==='VERIFIED')need(evidence.result==='PASS'&&evidence.sha256===c.plan.afterSha256&&text(evidence.readbackRef)&&text(evidence.executionRef)&&text(evidence.monitorRef),'actual_rollout_and_monitor_required');
 if(to==='ROLLED_BACK')need(c.plan&&evidence.sha256===c.plan.beforeSha256&&text(evidence.readbackRef)&&text(evidence.reason)&&text(evidence.concurrentStateCheckRef),'actual_safe_rollback_required');
 if(to==='CLOSED_NO_CHANGE')need(['OBSERVED','REPRODUCED','PROPOSED','INDEPENDENT_REVIEW'].includes(c.stage)&&
  text(evidence.reason)&&text(evidence.noEffectRef)&&text(evidence.currentStateReadbackRef),'verified_no_change_required');
 c.history.push({from:c.stage,to,at,evidence:structuredClone(evidence)});c.stage=to;
 if(terminal.has(to))s.activeChange=null;return s;
}
export function markUncertain(state,{id,claimId,actor,intentRef,reason,at},expectedRevision){
 const s=edit(state,expectedRevision),c=own(s,id,claimId,actor);
 need(['CANARY','ROLLOUT'].includes(c.stage),'effect_phase_required');
 need(!c.uncertainEffect&&[intentRef,reason,at].every(text),'uncertain_intent_required');
 c.uncertainEffect={intentRef,reason,at};return s;
}
export function reconcileEffect(state,{id,claimId,actor,intentRef,outcome,receiptRef,at},expectedRevision){
 const s=edit(state,expectedRevision),c=own(s,id,claimId,actor);
 need(c.uncertainEffect?.intentRef===intentRef&&['NO_EFFECT','EFFECT_CONFIRMED'].includes(outcome)&&text(receiptRef)&&text(at),'original_outcome_evidence_required');
 c.history.push({type:'RECONCILIATION',at,intentRef,outcome,receiptRef});c.uncertainEffect=null;return s;
}
export function recordHealth(state,entry,expectedRevision){
 const s=edit(state,expectedRevision);
 need(entry&&[entry.key,entry.actorId,entry.at,entry.evidenceRef].every(text),'actual_health_evidence_required');
 need(!s.health.some(h=>h.key===entry.key),'duplicate_health_key');
 s.health.push(structuredClone(entry));return s;
}

// A proven rollout may release only its mutation lease while separately owned
// delivery/access/adoption acceptance remains visibly NOT VERIFIED. This does
// not move, clear or authorize retry of an uncertain code/provider effect.
export function deferAcceptance(state,{id,claimId,actor,code,blockers,handoff,at},expectedRevision){
 const s=edit(state,expectedRevision),c=own(s,id,claimId,actor);
 need(c.stage==='ROLLOUT'&&!c.uncertainEffect,'known_rollout_required');
 need(code?.result==='PASS'&&code.sha256===c.plan.afterSha256&&text(code.deployedVersion)&&
  text(code.readbackRef)&&text(code.executionRef)&&text(code.independentReviewRef)&&
  text(code.reviewerId)&&code.reviewerId!==c.creatorId,'independent_known_rollout_required');
 const kinds=new Set(['OWNER_REPORT_DELIVERY','NATIVE_PROJECT_ACCESS','SCHEDULED_ADOPTION']);
 need(Array.isArray(blockers)&&blockers.length>0&&new Set(blockers.map(b=>b.ref)).size===blockers.length&&
  blockers.every(b=>text(b.ref)&&kinds.has(b.kind)&&hash(b.artifactSha256)&&hash(b.ledgerSha256)&&
   text(b.originalIntentRef)&&text(b.ledgerRef)&&text(b.unmetCheck)&&['UNKNOWN','BLOCKED','UNOBSERVED'].includes(b.state)&&
   b.outsideRolloutScope===true),'exact_outside_acceptance_required');
 need(handoff?.fromActor===c.creatorId&&handoff.toActor===ACCEPTANCE_COORDINATOR_ID&&
  handoff.scope==='ACCEPTANCE_RECONCILIATION_ONLY'&&handoff.readbackVerified===true&&
  [handoff.sourceEventId,handoff.receiptRef,handoff.authorityRef,at].every(text),'verified_acceptance_handoff_required');
 c.history.push({from:c.stage,to:'DEPLOYED_ACCEPTANCE_PENDING',at,code:structuredClone(code)});
 c.stage='DEPLOYED_ACCEPTANCE_PENDING';c.endToEndVerified=false;
 c.pendingAcceptance={blockers:structuredClone(blockers),handoff:structuredClone(handoff),revoked:false,code:structuredClone(code)};
 s.activeChange=null;return s;
}
export function revokeAcceptanceHandoff(state,{id,actor,receiptRef,at},expectedRevision){
 const s=edit(state,expectedRevision),c=s.changes[id];
 need(c?.stage==='DEPLOYED_ACCEPTANCE_PENDING'&&c.creatorId===actor&&text(receiptRef)&&text(at),'creator_revocation_required');
 c.pendingAcceptance.revoked=true;c.history.push({type:'ACCEPTANCE_HANDOFF_REVOKED',actor,receiptRef,at});return s;
}
export function finishAcceptance(state,{id,claimId,actor,evidence,at},expectedRevision){
 const s=edit(state,expectedRevision),c=s.changes[id],p=c?.pendingAcceptance;
 need(c?.stage==='DEPLOYED_ACCEPTANCE_PENDING'&&c.claimId===claimId,'pending_acceptance_required');
 need(actor===c.creatorId||(p.revoked===false&&actor===p.handoff.toActor),'acceptance_actor_required');
 need(evidence?.sha256===c.plan.afterSha256&&evidence.deployedVersion===p.code.deployedVersion&&text(at),'original_version_acceptance_required');
 const rows=evidence.resolutions;
 need(Array.isArray(rows)&&rows.length===p.blockers.length&&new Set(rows.map(r=>r.ref)).size===rows.length&&
  p.blockers.every(b=>rows.some(r=>r.ref===b.ref&&r.artifactSha256===b.artifactSha256&&
   r.originalIntentRef===b.originalIntentRef&&r.result==='PASS'&&text(r.actualReceiptRef)&&
   text(r.newMethodUseId)&&hash(r.newMethodFingerprint)&&text(r.independentReviewRef)&&
   text(r.reviewerId)&&r.reviewerId!==c.creatorId&&r.reviewerId!==actor)), 'all_original_acceptance_evidence_required');
 c.history.push({from:c.stage,to:'VERIFIED',actor,at,evidence:structuredClone(evidence)});
 c.stage='VERIFIED';c.endToEndVerified=true;c.pendingAcceptance.resolutions=structuredClone(rows);
 // Another change may now own the global mutation lease. Never clear it here.
 return s;
}
