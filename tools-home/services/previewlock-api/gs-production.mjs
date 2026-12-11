// Production orchestration shares Command's durable CAS ledger and identities.
// No provider calls, credentials, timers, publication or paid generation occur here.
import {createHash} from 'node:crypto';
import {methodsEnforced, validateProductionMethods} from './gs-methods.mjs';

export const PRODUCTION_EVENTS = Object.freeze(['production_start', 'production_checkpoint', 'production_artifact', 'production_reviewer', 'production_review', 'production_bottleneck', 'production_metrics']);
export const PRODUCTION_STAGES = Object.freeze(['research', 'script', 'assets', 'method', 'narration_visuals', 'assembly_mix', 'graphics', 'packaging']);
export const FORCES = Object.freeze({Stop: .25, Gap: .20, Momentum: .20, Feeling: .20, Reach: .15});
export const PLATFORMS = Object.freeze(['youtube', 'instagram', 'tiktok', 'facebook']);
const idPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{5,99}$/;
const hashPattern = /^[a-f0-9]{64}$/;
const obj = v => v && typeof v === 'object' && !Array.isArray(v);
const canonical = v => Array.isArray(v) ? '[' + v.map(canonical).join(',') + ']' : obj(v) ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}' : JSON.stringify(v);
export const productionFingerprint = value => createHash('sha256').update(canonical(value)).digest('hex');
export class ProductionError extends Error { constructor(status, code) { super(code); this.status = status; } }
const fail = (status, code) => { throw new ProductionError(status, code); };
function text(v, name, max = 3000) { if (typeof v !== 'string' || !v.trim() || v.length > max) fail(400, 'production_invalid_' + name); return v; }
function bounded(v, name, limit = 14000) { if (!obj(v) || !Object.keys(v).length || Buffer.byteLength(JSON.stringify(v)) > limit) fail(400, 'production_invalid_' + name); return structuredClone(v); }
function ref(v, name) { text(v, name, 2000); if (!/^https:\/\//.test(v)) fail(400, 'production_invalid_' + name); return v; }
function number(v, name, min = 0, max = Number.MAX_SAFE_INTEGER) { if (!Number.isFinite(v) || v < min || v > max) fail(400, 'production_invalid_' + name); return v; }
function session(state, id) { const s = state.sessions[id]; if (!s || s.status === 'RETIRED') fail(403, 'production_registered_identity_required'); return s; }
function coordinator(actor) { return actor.kind === 'owner' || (actor.role === '00' && ['chat', 'implementation'].includes(actor.workerType)); }
function mustCoordinate(actor) { if (!coordinator(actor)) fail(403, 'production_coordinator_required'); }
function who(actor) { return actor.kind === 'owner' ? 'owner' : actor.sessionId; }
function permit(actor, unit, stage) {
 if (coordinator(actor) || actor.role === unit.producerRole || (actor.role === '02' && ['method', 'assembly_mix', 'graphics'].includes(stage)) || (actor.role === '03' && stage === 'packaging')) return;
 fail(403, 'production_role_denied');
}
function evidence(items, duration, maximum = 30) {
 if (!Array.isArray(items) || !items.length || items.length > maximum) fail(400, 'production_observable_evidence_required');
 return items.map(v => { if (!obj(v)) fail(400, 'production_observable_evidence_required'); number(v.start, 'evidence_start', 0, duration); number(v.end, 'evidence_end', v.start, duration); text(v.observation, 'observation', 1600); return {start:v.start,end:v.end,observation:v.observation}; });
}
function artifact(value) {
 const a = bounded(value, 'artifact', 20000), m = a.media;
 if (!obj(m) || !hashPattern.test(m.sha256 || '')) fail(400, 'production_invalid_media_hash');
 ref(m.url, 'media_url'); number(m.bytes, 'media_bytes', 1); number(m.width, 'width', 360, 4096); number(m.height, 'height', 640, 8192); number(m.fps, 'fps', 20, 60); number(m.duration, 'duration', 1, 180);
 if (!Number.isInteger(m.bytes) || !Number.isInteger(m.width) || !Number.isInteger(m.height) || m.width % 2 || m.height % 2 || Math.abs(m.width / m.height - 9 / 16) > .001 || m.videoCodec !== 'h264' || m.audioCodec !== 'aac' || m.pixelFormat !== 'yuv420p' || m.fullDecode !== true) fail(400, 'production_incompatible_media');
 if (!obj(a.cover) || !hashPattern.test(a.cover.sha256 || '')) fail(400, 'production_invalid_cover');
 ref(a.cover.url, 'cover_url'); number(a.cover.width, 'cover_width', 320); number(a.cover.height, 'cover_height', 320);
 if (!obj(a.packages) || Object.keys(a.packages).length !== PLATFORMS.length) fail(400, 'production_complete_packages_required');
 for (const platform of PLATFORMS) {
  const p = a.packages[platform]; if (!obj(p)) fail(400, 'production_complete_packages_required');
  text(p.title, 'title', 100); text(p.description, 'description', 2200); text(p.cta, 'cta', 300);
  if (!Array.isArray(p.hashtags) || p.hashtags.length < 1 || p.hashtags.length > 12 || p.hashtags.some(t => typeof t !== 'string' || !/^#[\p{L}\p{N}_]+$/u.test(t))) fail(400, 'production_invalid_hashtags');
  text(p.presentation, 'platform_presentation', 1600);
  if (p.pinnedComment !== undefined) text(p.pinnedComment, 'pinned_comment', 500);
 }
 if (!Array.isArray(a.sources) || !a.sources.length || a.sources.length > 40 || a.sources.some(s => !obj(s) || !hashPattern.test(s.sha256 || '') || typeof s.id !== 'string' || !s.id.trim())) fail(400, 'production_source_provenance_required');
 if (!obj(a.recipe) || a.recipe.automaticDucking !== false || !obj(a.recipe.music) || a.recipe.music.kind !== 'original' || !a.sources.some(s => s.id === a.recipe.music.sourceId)) fail(400, 'production_source_bound_mix_required');
 if (!obj(a.delivery) || a.delivery.verified !== true) fail(400, 'production_verified_delivery_required');
 text(a.delivery.receiptRef, 'delivery_receipt', 2000);
 return a;
}
function costs(value = {}) {
 const result = {generationUsd: 0, generationCredits: null, workUsage: null, productionSeconds: null, ...bounded({...value}, 'costs')};
 number(result.generationUsd, 'generation_usd');
 for (const key of ['generationCredits', 'workUsage', 'productionSeconds']) if (result[key] !== null) number(result[key], key);
 if (Object.keys(result).some(k => !['generationUsd', 'generationCredits', 'workUsage', 'productionSeconds', 'sourceRef'].includes(k))) fail(400, 'production_invalid_costs');
 if (result.sourceRef !== undefined) text(result.sourceRef, 'cost_source', 2000);
 return result;
}
function review(value, duration) {
 const r = bounded(value, 'review', 18000);
 if (!['PASS', 'FIX'].includes(r.readiness) || !obj(r.forces) || !obj(r.coverage) || !obj(r.sendScenario)) fail(400, 'production_invalid_review');
 let score = 0;
 for (const [name, weight] of Object.entries(FORCES)) { const f = r.forces[name]; if (!obj(f)) fail(400, 'production_five_forces_required'); number(f.score, 'force_score', 0, 10); f.evidence = evidence(f.evidence, duration); score += f.score * weight * 10; }
 if (Object.keys(r.forces).length !== 5) fail(400, 'production_five_forces_required');
 for (const key of ['continuousPlayback', 'audioListened', 'mobileCrops', 'packaging']) if (typeof r.coverage[key] !== 'boolean') fail(400, 'production_review_coverage_required');
 r.timeline = evidence(r.timeline, duration, 180);
 let end = 0;
 for (const part of r.timeline) { if (Math.abs(part.start - end) > .005 || part.end <= part.start || part.end - part.start > 1.005) fail(400, 'production_second_by_second_review_required'); end = part.end; }
 if (Math.abs(end - duration) > .005) fail(400, 'production_second_by_second_review_required');
 for (const key of ['sender', 'recipient', 'reason']) text(r.sendScenario[key], 'send_' + key, 1200);
 if (!Array.isArray(r.defects) || r.defects.length > 30) fail(400, 'production_defects_required');
 for (const d of r.defects) { if (!obj(d) || !['minor', 'material'].includes(d.severity) || typeof d.resolved !== 'boolean') fail(400, 'production_invalid_defect'); text(d.id, 'defect_id', 100); number(d.start, 'defect_start', 0, duration); number(d.end, 'defect_end', d.start, duration); text(d.issue, 'defect_issue', 1500); text(d.fix, 'defect_fix', 1500); if (d.resolved) text(d.verificationRef, 'defect_verification', 2000); }
 if (!Array.isArray(r.limits) || r.limits.length > 20 || r.limits.some(v => typeof v !== 'string' || v.length > 1000)) fail(400, 'production_review_limits_required');
 const weightedScore = Math.round(score * 100) / 100;
 const passed = r.readiness === 'PASS' && weightedScore >= 85 && Object.values(r.forces).every(f => f.score >= 7) && Object.values(r.coverage).every(v => v === true) && !r.defects.some(d => d.severity === 'material' && !d.resolved);
 return {...r, weightedScore, passed};
}
function status(batch) {
 for (const u of batch.units) {
  const latest = new Map();
  for (const b of batch.bottlenecks) if (b.unitId === u.id) { latest.delete(b.key); latest.set(b.key, b); }
  u.blockers = [...latest.values()].filter(b => b.status === 'OPEN').map(b => ({reason:b.problem,nextAction:b.nextAction,key:b.key,stage:b.stage}));
  u.blocker = u.blockers.at(-1) || null;
  const complete = PRODUCTION_STAGES.every(s => u.checkpoints[s]);
  u.status = u.blocker ? 'BLOCKED' : u.artifact && u.review?.passed && u.review.fingerprint === u.fingerprint && complete ? 'POSTABLE' : u.review && !u.review.passed ? 'CORRECTIONS' : u.artifact ? 'AWAITING_REVIEW' : Object.keys(u.checkpoints).length ? 'IN_PRODUCTION' : 'QUEUED';
  u.nextAction = u.blocker?.nextAction || (u.status === 'POSTABLE' ? 'Distribution package ready; publication uses existing scoped permissions.' : u.status === 'CORRECTIONS' ? 'Resolve the independent review defects and submit the corrected exact version.' : PRODUCTION_STAGES.find(s => !u.checkpoints[s]) || (!u.artifact ? 'Save and register the finished artifact and complete distribution package.' : 'Assigned independent reviewer inspects the exact artifact and package.'));
 }
 batch.status = batch.units.every(u => u.status === 'POSTABLE') ? 'POSTABLE' : batch.units.every(u => u.status === 'BLOCKED') ? 'BLOCKED' : 'IN_PRODUCTION';
 batch.postableCount = batch.units.filter(u => u.status === 'POSTABLE').length;
 batch.knownGenerationUsd = batch.units.reduce((n, u) => n + (u.costs?.generationUsd || 0), 0);
 batch.costPerPostable = batch.postableCount ? batch.knownGenerationUsd / batch.postableCount : null;
 batch.costBasis = 'Known generation cash only; unmeasured Work usage and labor are not zero.';
}
export function validateProductionState(production) {
 if (production === undefined) return;
 if (production?.schema !== 'GS-Production-1' || !obj(production.batches) || Object.keys(production.batches).length > 100) fail(502, 'production_invalid_storage');
 for (const [key, b] of Object.entries(production.batches)) {
  if (!idPattern.test(key) || b.id !== key || !Array.isArray(b.units) || b.units.length !== 5 || new Set(b.units.map(u => u.id)).size !== 5 || !Array.isArray(b.bottlenecks)) fail(502, 'production_invalid_storage');
 }
}
export function applyProductionEvent(state, event, actor, now) {
 if (!PRODUCTION_EVENTS.includes(event.type)) fail(400, 'production_invalid_event');
 if (actor.kind !== 'owner') session(state, actor.sessionId);
 if (!idPattern.test(event.batchId || '')) fail(400, 'production_invalid_batch_id');
 state.production ||= {schema:'GS-Production-1', batches:{}};
 let batch = state.production.batches[event.batchId];
 if (event.type === 'production_start') {
  mustCoordinate(actor); text(event.authorizationRef, 'authorization', 3000);
  if (batch) fail(409, 'production_batch_exists');
  if (Object.keys(state.production.batches).length >= 100) fail(409, 'production_batch_capacity');
  if (event.budget && (event.budget.generationUsd !== 0 || Object.keys(event.budget).length !== 1)) fail(403, 'production_new_spending_not_authorized');
  if (event.brief !== undefined && (typeof event.brief !== 'string' || event.brief.length > 3000)) fail(400, 'production_invalid_brief');
  const specs = event.units || Array.from({length:5}, (_, i) => ({id:event.batchId + '-' + (i + 1), title:'Production ' + (i + 1), producerRole:'04'}));
  if (!Array.isArray(specs) || specs.length !== 5 || new Set(specs.map(u => u.id)).size !== 5) fail(400, 'production_exactly_five_required');
  const units = specs.map(u => {
   if (!idPattern.test(u.id || '') || !['01', '04'].includes(u.producerRole)) fail(400, 'production_invalid_unit');
   const task = state.tasks['GS-00' + u.producerRole.at(-1)], ownerId = task?.ownerId;
   if (!ownerId || session(state, ownerId).role !== u.producerRole) fail(409, 'production_existing_owner_required');
   const reviewHelper = Object.values(state.sessions).find(s => s.workerType === 'scheduled' && s.role === '05' && s.sessionRef === 'Automation_b88fcf6b34388191a53721a624c7ea7b' && s.status !== 'RETIRED');
   const reviewerId = u.reviewerId || reviewHelper?.id || state.tasks['GS-005']?.ownerId;
   session(state, reviewerId);
   if (reviewerId === ownerId) fail(400, 'production_independent_reviewer_required');
   return {id:u.id,title:text(u.title, 'unit_title', 200),ownerId,producerRole:u.producerRole,reviewerId,reviewerOwnerId:state.tasks['GS-005']?.ownerId || null,creatorId:null,checkpoints:{},artifact:null,review:null,reviewHistory:[],costs:{generationUsd:0,generationCredits:null,workUsage:null,productionSeconds:null},metrics:[],blocker:null,status:'QUEUED'};
  });
  batch = state.production.batches[event.batchId] = {id:event.batchId,createdAt:now,createdBy:who(actor),authorizationRef:event.authorizationRef,brief:event.brief || '',budget:{generationUsd:0},units,bottlenecks:[],updatedAt:now};
 } else {
  if (!batch) fail(409, 'production_unknown_batch');
  const unit = batch.units.find(u => u.id === event.unitId);
  if (!unit && event.type !== 'production_bottleneck') fail(409, 'production_unknown_unit');
  if (!unit && event.unitId !== undefined) fail(409, 'production_unknown_unit');
  if (event.type === 'production_reviewer') {
   mustCoordinate(actor); session(state, event.reviewerId); text(event.reason, 'reviewer_reason', 2000);
   if (event.reviewerId === unit.creatorId || event.reviewerId === unit.ownerId) fail(400, 'production_independent_reviewer_required');
   if (unit.review) unit.reviewHistory.push(unit.review);
   unit.reviewerId = event.reviewerId; unit.review = null;
  } else if (event.type === 'production_checkpoint') {
   if (!PRODUCTION_STAGES.includes(event.stage)) fail(400, 'production_invalid_stage');
   permit(actor, unit, event.stage); text(event.text, 'checkpoint', 3000);
   unit.checkpoints[event.stage] = {at:now,actor:who(actor),text:event.text,evidence:bounded(event.evidence, 'checkpoint_evidence', 8000)};
   if (unit.review) { unit.reviewHistory.push(unit.review); unit.review = null; }
  } else if (event.type === 'production_artifact') {
   permit(actor, unit, 'artifact');
   const a = artifact(event.artifact), c = costs(event.costs || {generationUsd:0});
   const methodVersions = methodsEnforced(state) ? validateProductionMethods(a,now) : null;
   if (batch.units.some(u => u.id !== unit.id && u.artifact?.media.sha256 === a.media.sha256)) fail(409, 'production_distinct_finished_units_required');
   if (batch.units.reduce((n, u) => n + (u.id === unit.id ? c.generationUsd : u.costs.generationUsd), 0) > batch.budget.generationUsd) fail(403, 'production_budget_exceeded');
   const fingerprint = productionFingerprint(a);
   if (unit.review && (fingerprint !== unit.fingerprint || unit.creatorId !== who(actor))) { unit.reviewHistory.push(unit.review); unit.review = null; }
   Object.assign(unit,{artifact:a,fingerprint,creatorId:who(actor),costs:c,artifactAt:now,...(methodVersions?{methodVersions}:{})});
  } else if (event.type === 'production_review') {
   if (who(actor) !== unit.reviewerId || (event.reviewerId !== undefined && event.reviewerId !== who(actor))) fail(403, 'production_assigned_reviewer_required');
   if (!unit.artifact || unit.creatorId === who(actor)) fail(403, 'production_independent_reviewer_required');
   if (event.fingerprint !== unit.fingerprint) fail(409, 'production_review_version_changed');
   if (methodsEnforced(state) && event.review?.readiness === 'PASS') {
    validateProductionMethods(unit.artifact,now);
    const checks=event.review.methodChecks;
    if (!checks || Object.keys(unit.artifact.methods).some(id=>checks[id]?.version!==unit.artifact.methods[id].version || checks[id]?.checked!==true || typeof checks[id]?.evidenceRef!=='string' || !checks[id].evidenceRef.trim())) fail(400,'methods_independent_production_checks_required');
   }
   const result = review(event.review, unit.artifact.media.duration);
   if (unit.review) unit.reviewHistory.push(unit.review);
   unit.review = {...result,reviewerId:who(actor),fingerprint:unit.fingerprint,at:now};
  } else if (event.type === 'production_metrics') {
   if (!coordinator(actor) && !['03','05'].includes(actor.role)) fail(403, 'production_measurement_role_required');
   if (!PLATFORMS.includes(event.platform)) fail(400, 'production_invalid_platform');
   const m = bounded(event.snapshot, 'metrics', 5000); text(m.sourceRef, 'metrics_source', 2000); if (!Number.isFinite(Date.parse(m.observedAt))) fail(400, 'production_invalid_metrics_time');
   if (m.nativeId !== undefined && m.nativeId !== null) text(m.nativeId, 'metric_native_id', 300);
   for (const key of ['publishedAt','firstObservedAt']) if (m[key] !== undefined && m[key] !== null && (!Number.isFinite(Date.parse(m[key])) || Date.parse(m[key]) > Date.parse(m.observedAt))) fail(400, 'production_invalid_metrics_time');
   const keys = ['views','averageWatchSeconds','replays','shares','saves','newFollowers'];
   for (const key of keys) if (m[key] !== null && m[key] !== undefined) number(m[key], 'metric_' + key);
   for (const key of ['firstSecondRetention','threeSecondRetention','completionRate']) if (m[key] !== null && m[key] !== undefined) number(m[key], 'metric_' + key, 0, 1);
   const metricKeys = [...keys,'firstSecondRetention','threeSecondRetention','completionRate'];
   if (metricKeys.some(key => m[key] !== null && m[key] !== undefined) && !m.nativeId) fail(400, 'production_measured_native_id_required');
   const values = Object.fromEntries(metricKeys.map(key => [key,m[key] ?? null]));
   const availability = Object.fromEntries(metricKeys.map(key => [key,values[key] === null ? {status:'UNAVAILABLE',reason:typeof m.unavailable?.[key] === 'string' ? m.unavailable[key].slice(0,1000) : 'Not measured in this snapshot.'} : {status:'MEASURED'}]));
   const time = m.publishedAt || m.firstObservedAt;
   unit.metrics.push({...m,...values,nativeId:m.nativeId || null,publishedAt:m.publishedAt || null,availability,platform:event.platform,at:now,actor:who(actor),ageBasis:m.publishedAt ? 'ACTUAL_PUBLICATION_TIME' : m.firstObservedAt ? 'OBSERVED_AGE_LOWER_BOUND' : 'UNAVAILABLE',measuredAgeSeconds:time ? (Date.parse(m.observedAt) - Date.parse(time)) / 1000 : null,sharesPerThousand:m.views > 0 && Number.isFinite(m.shares) ? m.shares * 1000 / m.views : null,savesPerThousand:m.views > 0 && Number.isFinite(m.saves) ? m.saves * 1000 / m.views : null,followerConversion:m.views > 0 && Number.isFinite(m.newFollowers) ? m.newFollowers / m.views : null,costPerAcquiredFollower:m.newFollowers > 0 ? unit.costs.generationUsd / m.newFollowers : null,costBasis:'Known generation cash only; Work/labor unmeasured unless recorded separately.'});
  } else if (event.type === 'production_bottleneck') {
   if (!coordinator(actor) && actor.role !== '02' && (!unit || actor.role !== unit.producerRole)) fail(403, 'production_role_denied');
   text(event.key, 'bottleneck_key', 100); text(event.problem || event.reason, 'bottleneck_problem', 2000); text(event.nextAction, 'bottleneck_action', 2000); text(event.measurement, 'bottleneck_measurement', 2000);
   if (!['OPEN','RESOLVED'].includes(event.status)) fail(400, 'production_invalid_bottleneck_status');
   if (event.status === 'RESOLVED') text(event.verificationRef, 'bottleneck_verification', 2000);
   const previous = batch.bottlenecks.filter(b => b.key === event.key && b.unitId === (unit?.id || null));
   if (event.status === 'RESOLVED' && !previous.length) fail(409, 'production_unknown_bottleneck');
   const attempts = event.attempts ?? previous.length + 1; number(attempts, 'bottleneck_attempts', 1, 1000); if (!Number.isInteger(attempts)) fail(400, 'production_invalid_bottleneck_attempts');
   for (const key of ['category','toolRef','resolution']) if (event[key] !== undefined) text(event[key], 'bottleneck_' + key, 2000);
   const stage = event.stage || previous.at(-1)?.stage || (unit ? PRODUCTION_STAGES.find(s => !unit.checkpoints[s]) || 'review' : null);
   if (stage !== null && ![...PRODUCTION_STAGES,'artifact','review'].includes(stage)) fail(400, 'production_invalid_stage');
   batch.bottlenecks.push({key:event.key,unitId:unit?.id || null,stage,category:event.category || 'other',attempts,problem:event.problem || event.reason,measurement:event.measurement,nextAction:event.nextAction,toolRef:event.toolRef || null,resolution:event.resolution || null,status:event.status,verificationRef:event.verificationRef || null,actor:who(actor),at:now,occurrence:previous.length + 1,deterministicMethodRequired:attempts > 1 && ['timing','typography','audio','position','thumbnail'].includes(event.category)});
  }
  batch.updatedAt = now;
 }
 status(batch); validateProductionState(state.production);
 return state;
}
export function productionView(state) {
 if (!state.production) return {schema:'GS-Production-1',batches:{},work:[],standards:{forces:FORCES,minimumWeightedScore:85,minimumForceScore:7,automaticDucking:false}};
 const production = structuredClone(state.production), work = [];
 for(const b of Object.values(production.batches))for(const u of b.units){
  if(u.artifact?.methods)u.artifact.methods=Object.fromEntries(Object.entries(u.artifact.methods).map(([id,e])=>[id,{version:e.version,targetSha256:e.targetSha256,applicable:e.applicable!==false}]));
  for(const c of Object.values(u.checkpoints || {}))if(c.evidence?.methods)c.evidence.methods='Recorded; full evidence is available through the authenticated ledger.';
 }
 for (const b of Object.values(production.batches)) for (const u of b.units) if (u.status !== 'POSTABLE') work.push({batchId:b.id,unitId:u.id,status:u.status,stage:PRODUCTION_STAGES.find(s => !u.checkpoints[s]) || (u.artifact ? 'review' : 'artifact'),ownerId:u.ownerId,producerRole:u.producerRole,reviewerId:u.reviewerId,creatorId:u.creatorId,nextAction:u.nextAction,blocker:u.blocker});
 return {...production,work,standards:{forces:FORCES,minimumWeightedScore:85,minimumForceScore:7,automaticDucking:false}};
}

