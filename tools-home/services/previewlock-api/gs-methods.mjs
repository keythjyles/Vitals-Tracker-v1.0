// GS Methods uses Command's existing identities, CAS store and writer channel.
// Records attest observed evidence; this module does not invoke a provider.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

export const METHODS_CATALOG = JSON.parse(readFileSync(new URL('../../tools/command-center/methods/catalog.json', import.meta.url), 'utf8'));
export const METHODS_VERSION = METHODS_CATALOG.version;
export const METHODS_HASH = createHash('sha256').update(JSON.stringify(METHODS_CATALOG)).digest('hex');
export const METHOD_EVENTS = Object.freeze(['methods_activate', 'methods_acknowledge', 'method_use', 'method_review']);
const definitions = new Map(METHODS_CATALOG.methods.map(m => [m.id, m]));
// Used definitions remain immutable: historical uses are reviewed against the
// criteria/version they actually recorded, while new uses need current versions.
const historicalCatalog = JSON.parse(readFileSync(new URL('../../tools/command-center/methods/versions/catalog-1.0.0.json', import.meta.url), 'utf8'));
const historicalDefinitions = new Map(historicalCatalog.methods.map(m => [m.id + ':' + m.version, m]));
const exactDefinition = (id, version) => definitions.get(id)?.version === version ? definitions.get(id) : historicalDefinitions.get(id + ':' + version);
const mediaKinds = new Set(['video','cover','narration','audio']);
// Only the explicitly media-family criterion in delivery 1.1.0 can be N/A
// for inspected non-media. The server validates attestations, not file bytes.
const nonMediaFormats = new Map([
 ['application/pdf', ['pdf']], ['text/plain', ['txt']],
 ['text/markdown', ['md']], ['application/json', ['json']],
 ['text/csv', ['csv']], ['text/javascript', ['js','mjs','cjs']],
 ['text/x-python', ['py']], ['text/html', ['html']]
]);
const obj = v => v && typeof v === 'object' && !Array.isArray(v);
const hash = v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const nonempty = (v, max = 2000) => typeof v === 'string' && Boolean(v.trim()) && v.length <= max;
const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']' : obj(v) ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}' : JSON.stringify(v);
export const methodFingerprint = v => createHash('sha256').update(stable(v)).digest('hex');
export class MethodsError extends Error { constructor(code, status = 400) { super(code); this.status = status; } }
const need = (ok, code, status) => { if (!ok) throw new MethodsError(code, status); };
const reference = v => nonempty(v) && /^https:\/\//.test(v);
const timestamp = v => typeof v === 'string' && Number.isFinite(Date.parse(v));
function bounded(v) { need(obj(v) && Buffer.byteLength(JSON.stringify(v)) <= 16000, 'methods_invalid_evidence'); return structuredClone(v); }
function inspectedNonMediaDelivery(use) {
 const {target:t,evidence:e}=use, n=e.nonMediaInspection, d=e.downloadTest;
 if(use.methodId!=='GS-METHOD-DELIVERY' || use.version!=='1.1.0' || !['document','code','script'].includes(t.kind))return false;
 const extensions=nonMediaFormats.get(n?.mimeType);
 return obj(n) && n.kind===t.kind && n.sha256===t.sha256 &&
  nonempty(n.inspectionRef) && timestamp(n.observedAt) && Date.parse(n.observedAt)<=Date.parse(use.at) &&
  safeFilename(t.name) && extensions?.includes(t.name.split('.').at(-1).toLowerCase()) &&
  Number.isSafeInteger(t.bytes) && t.bytes>0 && e.targetBytes===t.bytes && e.outputName===t.name &&
  reference(e.downloadUrl) && e.downloadUrl===t.url && obj(d) && d.url===t.url &&
  ['provider-download','browser-attachment','recipient-download'].includes(d.surface) &&
  nonempty(e.recipientRole,300) && d.accountRole===e.recipientRole && e.downloadAllowed===true && nonempty(e.downloadPermissionRef) &&
  d.result==='PASS' && d.complete===true && d.bytes===t.bytes && d.sha256===t.sha256 &&
  timestamp(d.observedAt) && Date.parse(d.observedAt)<=Date.parse(use.at) && nonempty(d.evidenceRef) &&
  obj(e.physicalAndroid) && ['UNOBSERVED','PASS'].includes(e.physicalAndroid.status) &&
  (e.physicalAndroid.status!=='PASS'||nonempty(e.physicalAndroid.evidenceRef)) &&
  nonempty(e.providerFileId,300) && nonempty(e.providerFolderId,300) && nonempty(e.deliveryReceiptRef);
}
const methodState = state => state.methodLibrary ||= {schema:'GS-Methods-State-1', policy:null, acknowledgments:{}, uses:{}};
export function methodsEnforced(state) { return state.methodLibrary?.policy?.enabled === true; }
export function currentMethodContext() { return {libraryVersion:METHODS_VERSION, catalogSha256:METHODS_HASH}; }
export function validateMethodState(state) {
 if (state.methodLibrary === undefined) return;
 const m = state.methodLibrary;
 need(m?.schema === 'GS-Methods-State-1' && obj(m.acknowledgments) && obj(m.uses), 'methods_invalid_storage', 502);
 need(m.policy === null || (obj(m.policy) && m.policy.enabled === true && nonempty(m.policy.authorizationRef)), 'methods_invalid_storage', 502);
 for (const [id, a] of Object.entries(m.acknowledgments)) need(state.sessions[id] && a.sessionId === id && nonempty(a.libraryVersion) && hash(a.catalogSha256) && timestamp(a.at), 'methods_invalid_storage', 502);
 for (const [id, u] of Object.entries(m.uses)) need(u.id === id && state.sessions[u.creatorId] && exactDefinition(u.methodId,u.version) && hash(u.fingerprint) && hash(u.target?.sha256), 'methods_invalid_storage', 502);
}
export function acknowledgeMethods(state, context, actor, now) {
 need(actor.kind === 'worker' && state.sessions[actor.sessionId], 'methods_registered_identity_required', 403);
 need(obj(context) && context.libraryVersion === METHODS_VERSION && context.catalogSha256 === METHODS_HASH && Object.keys(context).every(k => ['libraryVersion','catalogSha256'].includes(k)), 'methods_current_catalog_required', 409);
 methodState(state).acknowledgments[actor.sessionId] = {...currentMethodContext(), sessionId:actor.sessionId, at:now};
}
export function requireMethods(state, actor) {
 if (!methodsEnforced(state) || actor.kind === 'owner') return;
 const a = state.methodLibrary.acknowledgments[actor.sessionId];
 need(a?.catalogSha256 === METHODS_HASH && a?.libraryVersion === METHODS_VERSION, 'methods_acknowledgment_required_read_current_library', 409);
}
const safeFilename = v => nonempty(v,255) && !/[\\/\u0000-\u001f]/.test(v) && v !== '.' && v !== '..';
const safeRelativePath = v => nonempty(v,1000) && !v.startsWith('/') && !v.includes('\\') && v.split('/').every(safeFilename);
function validateMediaDelivery(e,target,now) {
 const f=e.productionFamily,t=e.downloadTest;
 need(safeFilename(target.name) && Number.isSafeInteger(target.bytes) && target.bytes>0,'methods_exact_media_filename_and_size_required');
 need(obj(f) && nonempty(f.id,200) && safeFilename(f.rootFilename) && hash(f.rootSha256) && safeRelativePath(f.relativePath) && nonempty(f.folderId,300), 'methods_permanent_family_required');
 const inFamily=e.providerFolderId===f.folderId || (Array.isArray(e.providerAncestorFolderIds) && e.providerAncestorFolderIds.includes(f.folderId) && nonempty(e.familyAncestryRef));
 need(nonempty(e.providerFileId,300) && nonempty(e.providerFolderId,300) && inFamily && e.activeFolderVerified===true && e.trashed===false && nonempty(e.trashEvidenceRef) && timestamp(e.trashObservedAt) && Date.parse(e.trashObservedAt)<=Date.parse(now), 'methods_active_nontrash_provider_object_required');
 need(nonempty(e.recipientRole,300) && e.downloadAllowed===true && nonempty(e.downloadPermissionRef), 'methods_recipient_download_permission_required');
 need(reference(e.downloadUrl) && e.destination===e.downloadUrl && obj(t) && t.url===e.downloadUrl && ['provider-download','browser-attachment','recipient-download'].includes(t.surface) && nonempty(t.accountRole,300) && t.accountRole===e.recipientRole && t.result==='PASS' && t.complete===true && Number.isSafeInteger(target.bytes) && target.bytes>0 && t.bytes===target.bytes && t.sha256===target.sha256 && timestamp(t.observedAt) && Date.parse(t.observedAt)<=Date.parse(now) && nonempty(t.evidenceRef), 'methods_actual_download_route_required');
 need(obj(e.physicalAndroid) && ['UNOBSERVED','PASS'].includes(e.physicalAndroid.status) && (e.physicalAndroid.status!=='PASS'||nonempty(e.physicalAndroid.evidenceRef)) && nonempty(e.deliveryReceiptRef), 'methods_download_limits_and_preserved_receipt_required');
 if(target.name!==undefined)need(f.relativePath.split('/').at(-1)===target.name,'methods_family_filename_binding_required');
 if(target.kind==='video')need(typeof e.isDerivative==='boolean' && e.isDerivative===(target.sha256!==f.rootSha256),'methods_video_derivative_identity_required');
}
function protectedRecipe01(r) {
 const optional=(value,expected)=>value===undefined||stable(value)===stable(expected);
 const emptyArray=value=>value===undefined||(Array.isArray(value)&&value.length===0);
 const kb=r.ken_burns,score=r.score,replacement=r.score_replacement;
 // Omitted controls retain the renderer's defaults. Oscillation amplitude,
 // period, and chunk controls are inert in constant mode; normalized saved
 // recipes legitimately contain them and must remain replayable.
 return r.trim_start_frames===7 && r.trim_end_frames===7 && r.speed===1.04 && r.zoom_end===1.03 &&
  optional(r.speed_mode,'constant') && optional(r.speedMode,'constant') &&
  optional(r.speed_start,1.04) && optional(r.speed_end,1.04) &&
  optional(r.preserve_pitch,true) && optional(r.pitch_preserve,true) &&
  (kb===undefined||(obj(kb) && optional(kb.enabled,true) && optional(kb.zoom_start,1) && optional(kb.zoom_end,1.03) && optional(kb.direction,'center') && optional(kb.pan_start,[.5,.5]) && optional(kb.pan_end,[.5,.5]))) &&
  (score===undefined||(obj(score)&&optional(score.enabled,false))) &&
  (replacement===undefined||replacement===false||(obj(replacement)&&optional(replacement.enabled,false))) &&
  !r.replace_score && !r.narrationId && !r.scoreId && !r.narration && !r.narration_path && !r.score_path &&
  optional(r.narration_volume,1) && optional(r.filename_prefix,'1') &&
  emptyArray(r.text_overlays) && emptyArray(r.scenes) && emptyArray(r.scene_overrides);
}
function validateDerivative(e,target) {
 const l=e.lineage,r=e.recipe;
 need(target.kind==='video' && e.productionSha256===target.sha256 && obj(l) && nonempty(l.familyId,200) && safeFilename(l.rootFilename) && hash(l.rootSha256) && safeFilename(l.parentFilename) && hash(l.parentSha256) && l.outputSha256===target.sha256 && safeFilename(l.outputFilename) && l.outputFilename===target.name && Number.isInteger(l.recipeNumber) && l.recipeNumber>0 && obj(r) && r.number===l.recipeNumber && l.recipeSha256===methodFingerprint(r), 'methods_exact_derivative_lineage_required');
 const rootStem=l.rootFilename.replace(/\.[^.]+$/,''),parentStem=l.parentFilename.replace(/\.[^.]+$/,'');
 need(typeof l.branch==='boolean' && safeRelativePath(l.relativePath) && l.outputFilename===`${l.recipeNumber}_${l.branch?parentStem:rootStem}.mp4` && l.outputFilename.endsWith('_'+rootStem+'.mp4'), 'methods_numeric_family_naming_required');
 if(l.branch)need(nonempty(l.branchAuthorizationRef) && l.parentSha256!==l.rootSha256 && l.relativePath==='branches/'+l.outputFilename,'methods_explicit_actual_branch_required');
 else need(l.parentFilename===l.rootFilename && l.parentSha256===l.rootSha256 && l.relativePath===l.outputFilename,'methods_direct_immutable_original_required');
 need(e.originalUnchanged===true && nonempty(e.originalReadbackRef) && e.comparisonParentSha256===l.parentSha256 && nonempty(e.familyReceiptRef) && nonempty(e.independentReviewRef),'methods_exact_parent_and_preservation_evidence_required');
 if(l.recipeNumber===1){const q=e.recipeVerification;need(!l.branch && protectedRecipe01(r) && obj(q) && q.allScenes===true && q.broll===true && q.pitchPreserved===true && q.metadataClean===true && q.runtimeChanged===true && nonempty(q.evidenceRef),'methods_recipe_01_preservation_required');}
}
export function validateMethodEvidence(methodId, value, target, now) {
 const d = definitions.get(methodId); need(d, 'methods_unknown_method');
 const e = bounded(value);
 need(e.version === d.version && e.targetSha256 === target.sha256 && timestamp(e.observedAt) && Date.parse(e.observedAt) <= Date.parse(now), 'methods_exact_version_and_target_required');
 if (e.applicable === false) {
  need(methodId === 'GS-METHOD-NARRATION' && target.kind==='video' && e.noSpokenNarration===true && e.productionSha256===target.sha256 && nonempty(e.reason) && nonempty(e.applicabilityRef), 'methods_not_applicable_requires_evidence');
  return e;
 }
 if (methodId === 'GS-METHOD-DELIVERY') {
  need(reference(e.destination) && e.destination===target.url && (target.bytes===undefined || e.targetBytes===target.bytes) && (target.name===undefined || e.outputName===target.name) && nonempty(e.providerReceiptRef) && nonempty(e.readbackRef) && ['DELIVERED','SCHEDULED','PUBLISHED'].includes(e.outcome), 'methods_delivery_receipt_and_readback_required');
  if (e.outcome !== 'DELIVERED') need(nonempty(e.nativeId) && reference(e.nativeUrl) && nonempty(e.nativeReadbackRef), 'methods_native_outcome_evidence_required');
  if(mediaKinds.has(target.kind))validateMediaDelivery(e,target,now);
 } else if (methodId === 'GS-METHOD-THUMBNAIL') {
  need(e.portrait === true && Number.isInteger(e.width) && Number.isInteger(e.height) && e.width >= 360 && e.height >= 640 && Math.abs(e.width / e.height - 9/16) < .001, 'methods_portrait_master_required');
  need(Number.isInteger(e.phoneWidth) && e.phoneWidth >= 180 && e.phoneWidth <= 430 && nonempty(e.phonePreviewRef), 'methods_phone_readability_evidence_required');
  need(Array.isArray(e.crops) && e.crops.length > 0 && e.crops.length <= 16, 'methods_crop_evidence_required');
  const keys = new Set();
  for (const c of e.crops) {
   need(obj(c) && nonempty(c.platform,40) && nonempty(c.shape,80) && nonempty(c.previewRef) && c.readable === true && c.textInside === true, 'methods_readable_crop_required');
   const key = c.platform + ':' + c.shape; need(!keys.has(key), 'methods_duplicate_crop'); keys.add(key);
  }
 } else if(methodId==='GS-METHOD-DERIVATIVE') {
  validateDerivative(e,target);
 } else {
  need(['video','narration','audio'].includes(target.kind), 'methods_narration_subject_required');
  need(e.productionSha256===target.sha256,'methods_narration_production_binding_required');
  need((nonempty(e.voiceId,300) || (e.voiceId===null && nonempty(e.voiceUnavailableReason))) && (nonempty(e.modelId,300) || (e.modelId===null && nonempty(e.modelUnavailableReason))), 'methods_actual_voice_identity_or_reason_required');
  need((obj(e.settings) && Object.keys(e.settings).length>0) || (e.settings===null && nonempty(e.settingsUnavailableReason)), 'methods_actual_voice_settings_required');
  if(obj(e.settings))need(Object.keys(e.settings).length<=64 && Object.entries(e.settings).every(([k,v])=>!/(password|secret|token|credential|api.?key)/i.test(k) && (v===null || typeof v==='boolean' || (typeof v==='number' && Number.isFinite(v)) || (typeof v==='string' && v.length<=300))), 'methods_settings_values_only');
  need(nonempty(e.generationRef) || (e.generationRef === null && nonempty(e.generationUnavailableReason)), 'methods_generation_reference_or_reason_required');
  need(nonempty(e.scriptEqualityRef) && Array.isArray(e.assets) && e.assets.length === 5, 'methods_complete_narration_package_required');
  for (const role of d.evidence.assetRoles) {
   const matches = e.assets.filter(a => a.role === role);
   need(matches.length === 1 && hash(matches[0].sha256) && reference(matches[0].url) && Number.isInteger(matches[0].bytes) && matches[0].bytes > 0 && nonempty(matches[0].readbackRef), 'methods_exact_narration_asset_required');
  }
  if(target.kind!=='video')need(e.assets.find(a=>a.role==='audio').sha256===target.sha256,'methods_narration_audio_target_required');
 }
 return e;
}
export function requireCompletionUses(state, actor, ids, completedWork) {
 if (!methodsEnforced(state) || actor.kind === 'owner') return;
 need(obj(completedWork) && nonempty(completedWork.id,200) && hash(completedWork.sha256) && ['DELIVERED','SCHEDULED','PUBLISHED'].includes(completedWork.outcome), 'methods_exact_completion_target_required',409);
 need(Array.isArray(ids) && ids.length > 0 && ids.length <= 20 && new Set(ids).size === ids.length, 'methods_verified_completion_uses_required',409);
 const uses = ids.map(id=>state.methodLibrary.uses[id]);
 need(uses.every(u=>u?.review?.verified === true), 'methods_verified_completion_uses_required',409);
 const delivery = uses.find(u=>u.methodId==='GS-METHOD-DELIVERY' && u.target.id===completedWork.id && u.target.sha256===completedWork.sha256 && u.evidence.outcome===completedWork.outcome);
 need(delivery,'methods_matching_completion_delivery_required',409);
 need(delivery.creatorId===actor.sessionId || delivery.review.reviewerId===actor.sessionId,'methods_completion_participant_required',403);
 const needed = delivery.target.kind==='video' ? ['GS-METHOD-THUMBNAIL','GS-METHOD-NARRATION'] : delivery.target.kind==='cover' ? ['GS-METHOD-THUMBNAIL'] : delivery.target.kind==='narration' ? ['GS-METHOD-NARRATION'] : [];
 if(delivery.evidence.isDerivative===true)needed.push('GS-METHOD-DERIVATIVE');
 for(const id of needed){
  const relation=delivery.evidence.related?.[id], use=uses.find(u=>u.id===relation?.useId);
  need(use && use.methodId===id && use.target.id===delivery.target.id && use.target.sha256===relation.sha256 && use.evidence.productionSha256===delivery.target.sha256, 'methods_exact_related_completion_use_required',409);
  if(id==='GS-METHOD-THUMBNAIL')need(use.evidence.applicable!==false,'methods_video_thumbnail_cannot_be_omitted',409);
  if(id==='GS-METHOD-NARRATION' && use.evidence.applicable===false)need(delivery.evidence.noSpokenNarration===true,'methods_narration_absence_must_match_delivery',409);
  if(id==='GS-METHOD-DERIVATIVE')need(use.evidence.lineage.familyId===delivery.evidence.productionFamily?.id && use.evidence.lineage.rootSha256===delivery.evidence.productionFamily?.rootSha256 && use.evidence.lineage.relativePath===delivery.evidence.productionFamily?.relativePath,'methods_derivative_delivery_family_binding_required',409);
 }
}
export function validateProductionMethods(a, now) {
 const needed=['GS-METHOD-DELIVERY','GS-METHOD-THUMBNAIL','GS-METHOD-NARRATION'];
 if(a.methods?.['GS-METHOD-DELIVERY']?.isDerivative===true || a.derivative===true || a.lineage || a.recipe?.derivative)needed.push('GS-METHOD-DERIVATIVE');
 need(obj(a.methods) && Object.keys(a.methods).length===needed.length && needed.every(id=>obj(a.methods[id])), 'methods_production_evidence_required');
 const delivery = validateMethodEvidence('GS-METHOD-DELIVERY', a.methods['GS-METHOD-DELIVERY'], {...a.media,kind:'video'}, now);
 need(delivery.outcome === 'DELIVERED' && delivery.destination === a.media.url && nonempty(delivery.coverReadbackRef) && delivery.coverSha256 === a.cover.sha256 && nonempty(delivery.packageReadbackRef), 'methods_complete_package_delivery_required');
 const thumbnail = validateMethodEvidence('GS-METHOD-THUMBNAIL', a.methods['GS-METHOD-THUMBNAIL'], {...a.cover,kind:'cover'}, now);
 need(thumbnail.applicable !== false && thumbnail.width === a.cover.width && thumbnail.height === a.cover.height && thumbnail.productionSha256===a.media.sha256, 'methods_production_portrait_cover_required');
 for (const p of Object.keys(a.packages)) need(thumbnail.crops.some(c => c.platform === p), 'methods_each_platform_crop_required');
 const narration = validateMethodEvidence('GS-METHOD-NARRATION', a.methods['GS-METHOD-NARRATION'], {...a.media,kind:'video'}, now);
 if (narration.applicable === false) need(a.recipe.narration === null, 'methods_narration_absence_must_match_recipe');
 else need(obj(a.recipe.narration), 'methods_narration_recipe_required');
 if(needed.includes('GS-METHOD-DERIVATIVE')){
  const derivative=validateMethodEvidence('GS-METHOD-DERIVATIVE',a.methods['GS-METHOD-DERIVATIVE'],{...a.media,kind:'video'},now);
  need(delivery.isDerivative===true && derivative.lineage.familyId===delivery.productionFamily.id && derivative.lineage.rootSha256===delivery.productionFamily.rootSha256 && derivative.lineage.relativePath===delivery.productionFamily.relativePath,'methods_derivative_delivery_family_binding_required');
 }
 return Object.fromEntries(needed.map(id => [id,definitions.get(id).version]));
}
export function applyMethodEvent(state, event, actor, now) {
 const who = actor.kind === 'owner' ? 'owner' : actor.sessionId;
 if (event.type === 'methods_activate') {
  need(actor.kind === 'owner' || (actor.role === '00' && ['chat','implementation'].includes(actor.workerType)), 'methods_activation_coordinator_required', 403);
  need(nonempty(event.authorizationRef) && event.libraryVersion === METHODS_VERSION && event.catalogSha256 === METHODS_HASH, 'methods_activation_scope_required');
  const m = methodState(state); m.policy = {enabled:true,...currentMethodContext(),authorizationRef:event.authorizationRef,activatedBy:who,activatedAt:now};
  return;
 }
 if (event.type === 'methods_acknowledge') { acknowledgeMethods(state,event.methodContext,actor,now); return; }
 need(actor.kind === 'worker', 'methods_registered_identity_required', 403); requireMethods(state,actor);
 const m = methodState(state);
 if (event.type === 'method_use') {
  need(Object.keys(m.uses).length < 10000, 'methods_record_capacity',409);
  need(!m.uses[event.id] && obj(event.target) && nonempty(event.target.id,200) && ['code','document','script','video','cover','narration','audio','other'].includes(event.target.kind) && nonempty(event.target.name,300) && Number.isInteger(event.target.bytes) && event.target.bytes>0 && hash(event.target.sha256) && reference(event.target.url), 'methods_invalid_target');
  const target = {id:event.target.id,kind:event.target.kind,name:event.target.name,bytes:event.target.bytes,sha256:event.target.sha256,url:event.target.url};
  const evidence = validateMethodEvidence(event.methodId,event.evidence,target,now);
  const content = {methodId:event.methodId,version:evidence.version,target,evidence};
  m.uses[event.id] = {id:event.id,...content,fingerprint:methodFingerprint(content),creatorId:who,at:now,review:null,reviewHistory:[]};
 } else if (event.type === 'method_review') {
  const use = m.uses[event.useId]; need(use, 'methods_unknown_use', 409);
  need(use.creatorId !== who, 'methods_independent_reviewer_required', 403);
  need(event.fingerprint === use.fingerprint, 'methods_review_version_changed', 409);
  need(['PASS','FIX'].includes(event.readiness) && nonempty(event.reviewRef) && Array.isArray(event.limits) && event.limits.length <= 20 && event.limits.every(x=>nonempty(x,1000)), 'methods_review_evidence_required');
  const criteria = exactDefinition(use.methodId,use.version)?.acceptance;
  need(criteria,'methods_historical_definition_required',409);
  need(Array.isArray(event.checks) && event.checks.length === criteria.length && new Set(event.checks.map(c=>c.criterion)).size === criteria.length && event.checks.every(c=>obj(c) && Number.isInteger(c.criterion) && c.criterion>=1 && c.criterion<=criteria.length && ['PASS','FIX','UNOBSERVED','NOT_APPLICABLE'].includes(c.result) && nonempty(c.evidenceRef)), 'methods_review_all_criteria_required');
  const verified = event.readiness === 'PASS' && event.limits.length === 0 && event.checks.every(c=>
   c.result===(use.evidence.applicable===false?'NOT_APPLICABLE':'PASS') ||
   (c.criterion===6 && c.result==='NOT_APPLICABLE' && inspectedNonMediaDelivery(use)));
  if(use.review)(use.reviewHistory ||= []).push(use.review);
  use.review = {reviewerId:who,at:now,fingerprint:use.fingerprint,readiness:event.readiness,reviewRef:event.reviewRef,checks:structuredClone(event.checks),limits:structuredClone(event.limits),verified};
 } else throw new MethodsError('methods_invalid_event');
}
export function methodsView(state) {
 const m = state.methodLibrary, a = m?.acknowledgments || {};
 const sessions = Object.values(state.sessions).filter(s=>!['RETIRED','DUPLICATE/CONFLICT'].includes(s.status)).map(s=>({sessionId:s.id,label:s.label,workerType:s.workerType,role:s.role,lastCheckin:s.lastCheckin || null,acknowledgedAt:a[s.id]?.at || null,current:a[s.id]?.catalogSha256===METHODS_HASH && a[s.id]?.libraryVersion===METHODS_VERSION}));
 const uses = Object.values(m?.uses || {}).map(u=>({id:u.id,methodId:u.methodId,version:u.version,targetId:u.target.id,targetSha256:u.target.sha256,creatorId:u.creatorId,at:u.at,fingerprint:u.fingerprint,status:u.review?.verified?(u.evidence.applicable===false?'NOT_APPLICABLE':'VERIFIED'):u.review?'CORRECTIONS':'AWAITING_REVIEW',reviewerId:u.review?.reviewerId || null,reviewedAt:u.review?.at || null}));
 let productionUses=0; for(const b of Object.values(state.production?.batches || {}))for(const u of b.units)if(u.artifact?.methods)productionUses++;
 return {schema:'GS-Methods-View-1',...currentMethodContext(),catalog:METHODS_CATALOG,policy:m?.policy || {enabled:false},sessions,uses,counts:{registered:sessions.length,acknowledged:sessions.filter(s=>s.current).length,pending:sessions.filter(s=>!s.current).length,recordedUses:uses.length,verifiedUses:uses.filter(u=>u.status==='VERIFIED').length,productionArtifactsWithEvidence:productionUses},limits:['Acknowledgment is the agent’s recorded attestation of reading, not independently verified execution.','Configured worker prompts and dormant conversations are not proof of a run.','Method evidence is checked for identity and completeness; actual visual/audio quality requires independent observation.']};
}
