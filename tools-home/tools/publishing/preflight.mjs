import {createHash} from 'node:crypto';

export const REGISTRY_SCHEMA = 'GS-Publication-Registry-1';
export const REGISTRY_PATH = 'tools-home/tools/publishing/registry.json';
export const MAX_REGISTRY_BYTES = 1024 * 1024;
const day = 86400000, minute = 60000;
const hashPattern = /^[a-f0-9]{64}$/;
const idPattern = /^[A-Za-z0-9_-]{16,100}$/;
const knownStatuses = new Set(['OBSERVED_PUBLISHED', 'PLANNED', 'RESERVED', 'SUBMITTING', 'UNKNOWN', 'PUBLISHED', 'FAILED', 'CANCELLED', 'PRIVATE']);
const uncertain = new Set(['SUBMITTING', 'UNKNOWN']);
const stable = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item) ?
 Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const hash = value => createHash('sha256').update(typeof value === 'string' ? value : stable(value)).digest('hex');
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const text = (value, max = 2000) => typeof value === 'string' && value.trim() && value.length <= max;
const time = value => typeof value === 'string' && /(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;

export class PublicationError extends Error {
 constructor(code, details = null) { super(code); this.name = 'PublicationError'; this.code = code; this.details = details; }
}
const fail = (code, details) => { throw new PublicationError(code, details); };
const issue = (code, details = {}) => ({code, ...details});
const nowTime = value => { const parsed = value === undefined ? Date.now() : typeof value === 'number' ? value : time(value);
 if (!Number.isFinite(parsed)) fail('INVALID_CURRENT_TIME'); return parsed; };

export function validateRegistry(registry) {
 if (!plain(registry) || registry.schema !== REGISTRY_SCHEMA || !Number.isInteger(registry.sequence) || registry.sequence < 0 ||
     !plain(registry.policy) || !plain(registry.assets) || !plain(registry.accounts) || !plain(registry.publications) ||
     registry.events !== undefined && !Array.isArray(registry.events)) fail('REGISTRY_INVALID');
 const window = registry.policy.sameContentWindowDays;
 if (!Number.isInteger(window) || window < 1 || window > 365) fail('POLICY_WINDOW_INVALID');
 for (const [field, fallback, maximum] of [['queueCheckMaxAgeMinutes', 15, 60], ['reservationTtlMinutes', 15, 60]]) {
  const value = registry.policy[field] ?? fallback;
  if (!Number.isInteger(value) || value < 1 || value > maximum) fail('POLICY_TIME_LIMIT_INVALID', {field});
 }
 for (const [id, record] of Object.entries(registry.publications)) {
  if (!plain(record) || !knownStatuses.has(record.status) || !text(record.platform, 40) || !text(record.accountId, 200)) fail('PUBLICATION_RECORD_INVALID', {id});
 }
 return registry;
}

export function resolveAccount(registry, platform, accountId) {
 const candidates = Object.entries(registry.accounts).filter(([, account]) => account.platform === platform &&
  (account.accountId === accountId || account.aliases?.includes(accountId)));
 if (candidates.length !== 1) return {error: issue(candidates.length ? 'ACCOUNT_ID_AMBIGUOUS' : 'ACCOUNT_ID_UNRESOLVED')};
 const [accountKey, account] = candidates[0];
 if (account.targetVerified !== true) return {error: issue('ACCOUNT_ID_UNRESOLVED', {accountKey})};
 return {accountKey, platform, accountId: account.accountId, account};
}

function normalizeRequest(input, at) {
 if (!plain(input) || !text(input.platform, 40) || !text(input.accountId, 200)) fail('PUBLICATION_REQUEST_INVALID');
 const kind = input.kind || 'organic';
 if (!['organic', 'boost_existing', 'existing_queue'].includes(kind)) fail('PUBLICATION_KIND_UNSUPPORTED');
 const plannedAt = input.plannedAt || new Date(at).toISOString();
 if (time(plannedAt) === null) fail('PLANNED_TIME_INVALID');
 const request = {kind, platform: input.platform.toLowerCase(), accountId: input.accountId,
  contentKey: input.contentKey || null, assetHash: input.assetHash || null, batchId: input.batchId || null,
  plannedAt: new Date(time(plannedAt)).toISOString(), approvalRef: input.approvalRef || null};
 if (input.caption !== undefined) {
  if (typeof input.caption !== 'string' || input.caption.length > 50000) fail('CAPTION_INVALID');
  request.captionHash = hash(input.caption);
  if (input.captionHash && input.captionHash !== request.captionHash) fail('CAPTION_HASH_MISMATCH');
 } else if (input.captionHash) {
  if (!hashPattern.test(input.captionHash)) fail('CAPTION_HASH_INVALID'); request.captionHash = input.captionHash;
 }
 if (kind === 'boost_existing') { request.nativePostId = input.nativePostId || null; request.spendCapUsd = input.spendCapUsd; }
 if (kind === 'existing_queue') request.existingPublicationId = input.existingPublicationId;
 return request;
}

function identity(registry, request, reasons) {
 let key = request.contentKey, asset;
 if (request.kind === 'organic') {
  if (!hashPattern.test(request.assetHash || '')) { reasons.push(issue('VERIFIED_ASSET_HASH_REQUIRED')); return null; }
  const matches = Object.entries(registry.assets).filter(([, value]) => value.aliases?.sha256?.includes(request.assetHash));
  if (matches.length !== 1) { reasons.push(issue(matches.length ? 'ASSET_IDENTITY_AMBIGUOUS' : 'ASSET_HASH_UNREGISTERED')); return null; }
  if (key && key !== matches[0][0]) { reasons.push(issue('CONTENT_KEY_HASH_MISMATCH', {canonicalContentKey: matches[0][0]})); return null; }
  [key, asset] = matches[0];
 } else asset = key && Object.hasOwn(registry.assets, key) ? registry.assets[key] : null;
 if (!asset) { reasons.push(issue('CONTENT_IDENTITY_UNRESOLVED')); return null; }
 if (asset.identityConfidence !== 'verified') reasons.push(issue('CONTENT_IDENTITY_UNVERIFIED', {contentKey: key}));
 if (asset.identityReviewRequired === true || asset.possibleSameCreativeAs?.length && !text(asset.identityReviewResolutionRef)) {
  reasons.push(issue('CREATIVE_IDENTITY_REVIEW_REQUIRED', {contentKey: key, possibleSameCreativeAs: asset.possibleSameCreativeAs || []}));
 }
 if (request.kind === 'organic' && asset.approval?.newPublication === false) reasons.push(issue('CREATIVE_NOT_APPROVED_FOR_NEW_PUBLICATION', {contentKey: key}));
 return {contentKey: key, asset};
}

function sameTarget(registry, record, target) {
 if (record.platform !== target.platform) return false;
 const account = resolveAccount(registry, record.platform, record.accountId);
 return !account.error && account.accountId === target.accountId;
}
function activeReservation(record, at) {
 return record.status === 'RESERVED' && (time(record.expiresAt) === null || time(record.expiresAt) > at);
}
function recordTime(record) {
 return ['PLANNED', 'RESERVED', 'SUBMITTING', 'UNKNOWN'].includes(record.status) ? time(record.plannedAt) : time(record.publishedAt);
}
export const publicationReviewFingerprint = record => hash(record);
export const creativeReviewFingerprint = (contentKey, asset) => hash({contentKey, creativeVersion: asset.creativeVersion || null,
 fingerprints: asset.fingerprints || null, sha256: [...(asset.aliases?.sha256 || [])].sort()});
const historical = record => (record.kind || 'organic') === 'organic' && ['OBSERVED_PUBLISHED', 'PUBLISHED', 'PRIVATE'].includes(record.status) && text(record.nativePostId, 200);
function applicableReviews(registry, publicationId, record) {
 const fingerprint = publicationReviewFingerprint(record);
 return Object.values(registry.historyReviews || {}).filter(review => review.schema === 'GS-History-Review-1' && review.verified === true)
  .flatMap(review => (review.records || [])
  .filter(item => item.publicationId === publicationId && item.recordFingerprint === fingerprint).map(item => ({review, item})));
}
export function publicationTimeBounds(registry, publicationId) {
 const record = registry.publications[publicationId]; if (!record) return null;
 const exact = recordTime(record); if (exact !== null) return {earliest: exact, latest: exact};
 if (!historical(record)) return null;
 const reviews = applicableReviews(registry, publicationId, record).filter(({item}) => item.finding === 'TIME_BOUNDED').reverse();
 const value = reviews[0]?.item.publishedAtBounds;
 return value && time(value.earliest) !== null && time(value.latest) !== null ? {earliest: time(value.earliest), latest: time(value.latest)} : null;
}
function negativeCreativeReview(registry, publicationId, record, contentKey, asset) {
 if (!historical(record) || !asset || record.contentKey === contentKey || registry.assets[record.contentKey]?.identityConfidence === 'verified') return null;
 return applicableReviews(registry, publicationId, record).find(({review, item}) => item.finding === 'NOT_SAME_CREATIVE' &&
  review.contentKey === contentKey && review.creativeFingerprint === creativeReviewFingerprint(contentKey, asset));
}
function historyRelevant(registry, publicationId, record, requestAt, window, at) {
 if (['FAILED', 'CANCELLED'].includes(record.status)) return false;
 if (record.status === 'RESERVED' && !activeReservation(record, at)) return false;
 if (uncertain.has(record.status) || activeReservation(record, at)) return true;
 const bounds = publicationTimeBounds(registry, publicationId);
 return bounds === null || bounds.latest > requestAt - window && bounds.earliest < requestAt + window;
}
function committedAdSpend(record, at) {
 if (['FAILED', 'CANCELLED'].includes(record.status) || record.status === 'RESERVED' && !activeReservation(record, at)) return 0;
 const proof = record.terminationEvidence;
 const ended = record.campaignEndedConfirmed === true && proof?.canSpendMore === false && proof?.verified === true &&
  text(proof.source) && time(proof.observedAt) !== null;
 // A partial spend observation cannot release the remaining live campaign cap.
 // Use actual spend only after positive proof that no further spend is possible.
 if (ended && Number.isFinite(record.actualSpendUsd) && record.actualSpendUsd >= 0) return record.actualSpendUsd;
 return Number.isFinite(record.spendCapUsd) && record.spendCapUsd > 0 ? record.spendCapUsd : Number.POSITIVE_INFINITY;
}

export function inspectPublication(registry, input, options = {}) {
 validateRegistry(registry);
 const at = nowTime(options.now), request = normalizeRequest(input, at), reasons = [], warnings = [];
 const target = resolveAccount(registry, request.platform, request.accountId);
 if (target.error) reasons.push(target.error);
 const canonical = identity(registry, request, reasons);
 if (!text(request.approvalRef)) reasons.push(issue('EXACT_PUBLICATION_APPROVAL_REQUIRED'));
 if (!text(request.batchId, 100)) reasons.push(issue('BATCH_ID_REQUIRED'));
 if (time(request.plannedAt) < at - 5 * minute) reasons.push(issue('NEW_PUBLICATION_TIME_PASSED'));
 const records = Object.entries(registry.publications).filter(([id, record]) => id !== options.ignorePublicationId &&
  !target.error && sameTarget(registry, record, target));
 if (request.kind === 'existing_queue') {
  const record = registry.publications[request.existingPublicationId];
  const same = !!record && record.platform === request.platform && (record.accountId === request.accountId || !target.error && sameTarget(registry, record, target));
  const preserve = same && record.status === 'PLANNED' &&
   record.existingOwnerQueueException?.approved === true;
  return {decision: preserve ? 'PRESERVE_EXISTING' : 'BLOCK', allowed: false, newSubmission: false, preserveExisting: preserve,
   request, target: target.error ? null : {platform: target.platform, accountId: target.accountId},
   reasons: preserve ? [issue('EXISTING_OWNER_QUEUE_EXCEPTION', {publicationId: request.existingPublicationId})] : [issue('EXISTING_QUEUE_RECORD_UNVERIFIED')],
   warnings: target.error ? [target.error] : warnings};
 }
 if (registry.policy.status !== 'active') reasons.push(issue('POLICY_NOT_ACTIVE'));
 if (request.kind === 'boost_existing') {
  const ads = registry.policy.ads || {};
  if (ads.status !== 'ACTIVE' || !text(ads.launchApprovalRef) || !text(ads.presentationAcceptanceRef)) reasons.push(issue('ADS_ON_HOLD'));
  if (!Number.isFinite(request.spendCapUsd) || request.spendCapUsd <= 0) reasons.push(issue('AD_SPEND_CAP_REQUIRED'));
  const existing = records.find(([, record]) => (record.kind || 'organic') === 'organic' && record.contentKey === canonical?.contentKey &&
   record.nativePostId === request.nativePostId && ['PUBLISHED', 'OBSERVED_PUBLISHED'].includes(record.status));
  if (!existing || !text(request.nativePostId, 200)) reasons.push(issue('EXISTING_POST_UNVERIFIED'));
  const committed = Object.entries(registry.publications).filter(([id, record]) => id !== options.ignorePublicationId && record.kind === 'boost_existing')
   .reduce((total, [, record]) => total + committedAdSpend(record, at), 0);
  if (!Number.isFinite(ads.totalCapUsd) || ads.totalCapUsd <= 0 || committed + request.spendCapUsd > ads.totalCapUsd) {
   reasons.push(issue('AD_TOTAL_CAP_EXCEEDED', {totalCapUsd: ads.totalCapUsd ?? null, committedUsd: Number.isFinite(committed) ? committed : null}));
  }
 } else {
  const key = !target.error && `${target.platform}|${target.accountId}`, check = key && registry.queueChecks?.[key];
  const maxAge = (registry.policy.queueCheckMaxAgeMinutes ?? 15) * minute, checkedAt = time(check?.checkedAt);
  if (!check || check.complete !== true || checkedAt === null || checkedAt > at || at - checkedAt > maxAge || !text(check.source)) {
   reasons.push(issue('FRESH_COMPLETE_QUEUE_AND_HISTORY_CHECK_REQUIRED', {accountKey: key || null}));
  }
  const window = registry.policy.sameContentWindowDays * day, desiredAt = time(request.plannedAt);
  for (const [id, record] of records) {
   if ((record.kind || 'organic') !== 'organic') continue;
   const unused = ['FAILED', 'CANCELLED'].includes(record.status) || record.status === 'RESERVED' && !activeReservation(record, at);
   if (!unused && !uncertain.has(record.status) && !activeReservation(record, at) && record.contentKey === canonical?.contentKey && record.batchId && record.batchId === request.batchId) {
    reasons.push(issue('BATCH_TARGET_ALREADY_USED', {publicationId: id})); continue;
   }
   if (!historyRelevant(registry, id, record, desiredAt, window, at)) continue;
   const known = record.contentKey && registry.assets[record.contentKey]?.identityConfidence === 'verified' && record.identityConfidence !== 'unverified';
   if (!known) {
    const negative = negativeCreativeReview(registry, id, record, canonical?.contentKey, canonical?.asset);
    if (negative) { warnings.push(issue('LEGACY_RECORD_NEGATIVE_MATCH_REVIEWED', {publicationId: id, reviewId: negative.review.id})); continue; }
    reasons.push(issue('UNRESOLVED_RECENT_IDENTITY', {publicationId: id})); continue;
   }
   if (record.contentKey !== canonical?.contentKey) continue;
   if (record.existingOwnerQueueException?.approved) warnings.push(issue('EXISTING_OWNER_QUEUE_EXCEPTION_PRESERVED', {publicationId: id}));
   if (uncertain.has(record.status)) reasons.push(issue('SUBMISSION_OUTCOME_UNRESOLVED', {publicationId: id}));
   else if (activeReservation(record, at)) reasons.push(issue('CONTENT_ALREADY_RESERVED', {publicationId: id, expiresAt: record.expiresAt || null}));
   else {
    const bounds = publicationTimeBounds(registry, id);
    reasons.push(issue(bounds === null ? 'PUBLICATION_TIME_UNRESOLVED' : 'SAME_CONTENT_COOLDOWN', {publicationId: id,
     eligibleAfter: bounds === null ? null : new Date(bounds.latest + window).toISOString()}));
   }
  }
 }
 const eligibleIfActivated = reasons.every(reason => reason.code === 'POLICY_NOT_ACTIVE');
 const allowed = reasons.length === 0 && options.review !== true;
 return {decision: options.review === true && eligibleIfActivated ? 'REVIEW' : allowed ? 'ALLOW' : reasons.length && eligibleIfActivated ? 'REVIEW' : 'BLOCK', allowed,
  reviewOnly: options.review === true, eligibleIfActivated,
  newSubmission: true, request: {...request, ...(canonical ? {contentKey: canonical.contentKey} : {}), ...(!target.error ? {accountId: target.accountId} : {})},
  target: target.error ? null : {platform: target.platform, accountId: target.accountId}, reasons, warnings,
  policy: {sameContentWindowDays: registry.policy.sameContentWindowDays, status: registry.policy.status, organicCooldownApplied: request.kind === 'organic', adsStatus: registry.policy.ads?.status || 'ON_HOLD'}};
}

function actorId(actor) { if (!plain(actor) || !text(actor.sessionId, 100)) fail('ACTOR_ID_REQUIRED'); return actor.sessionId; }
function command(actor) { actorId(actor); if (actor.role !== '00') fail('COMMAND_DIRECTION_REQUIRED'); }
function evidence(value) { if (!plain(value) || !text(value.source) || time(value.observedAt) === null) fail('NATIVE_RECONCILIATION_EVIDENCE_REQUIRED'); return structuredClone(value); }
function floatingTimestamp(raw) {
 if (typeof raw !== 'string' || !/^\d{14}$/.test(raw)) return null;
 const parts = [raw.slice(0,4), raw.slice(4,6), raw.slice(6,8), raw.slice(8,10), raw.slice(10,12), raw.slice(12,14)].map(Number);
 const parsed = Date.UTC(parts[0], parts[1]-1, parts[2], parts[3], parts[4], parts[5]);
 return new Date(parsed).toISOString().replace(/[-:TZ]/g, '').slice(0,14) === raw ? parsed : null;
}
function reviewHistory(next, event, actor, at) {
 command(actor); const proof = evidence(event.evidence);
 if (time(proof.observedAt) > at || !text(proof.verificationRef) || !Array.isArray(event.records) || !event.records.length || event.records.length > 200) fail('HISTORY_REVIEW_EVIDENCE_REQUIRED');
 const methods = ['source_timestamp_bounds', 'native_timestamp', 'media_comparison', 'material_availability_and_native_window'];
 if (!methods.includes(proof.method)) fail('HISTORY_REVIEW_METHOD_UNSUPPORTED');
 const negative = ['media_comparison', 'material_availability_and_native_window'].includes(proof.method);
 let creativeFingerprint = null;
 if (negative) {
  const asset = next.assets[event.contentKey];
  if (!asset || asset.identityConfidence !== 'verified' || !hashPattern.test(event.assetHash || '') || !asset.aliases?.sha256?.includes(event.assetHash)) fail('HISTORY_REVIEW_VERIFIED_CREATIVE_REQUIRED');
  creativeFingerprint = creativeReviewFingerprint(event.contentKey, asset);
 }
 const seen = new Set(), records = [];
 for (const input of event.records) {
  const record = next.publications[input.publicationId];
  if (!record || !historical(record) || seen.has(input.publicationId)) fail('HISTORY_REVIEW_HISTORICAL_RECORD_REQUIRED');
  seen.add(input.publicationId);
  if (input.recordFingerprint !== publicationReviewFingerprint(record) || !text(input.evidenceRef)) fail('HISTORY_REVIEW_RECORD_CHANGED');
  const item = {publicationId: input.publicationId, recordFingerprint: input.recordFingerprint, finding: input.finding, evidenceRef: input.evidenceRef};
  if (!negative) {
   const lower = time(input.publishedAtBounds?.earliest), upper = time(input.publishedAtBounds?.latest);
   if (input.finding !== 'TIME_BOUNDED' || lower === null || upper === null || lower > upper) fail('HISTORY_REVIEW_TIME_BOUNDS_INVALID');
   if (proof.method === 'source_timestamp_bounds') {
    const center = floatingTimestamp(record.sourceTime?.raw);
    if (center === null || !text(proof.providerDefinitionRef) || lower > center - 14 * 60 * minute || upper < center + 14 * 60 * minute) fail('HISTORY_REVIEW_TIME_UNCERTAINTY_REQUIRED');
   } else {
    if (input.nativePostId !== record.nativePostId || lower !== upper || upper > at || !text(input.nativeTimestampRef)) fail('HISTORY_REVIEW_NATIVE_TIMESTAMP_REQUIRED');
    Object.assign(item, {nativePostId: input.nativePostId, nativeTimestampRef: input.nativeTimestampRef});
   }
   const exact = time(record.publishedAt);
   if (exact !== null && (exact < lower || exact > upper)) fail('HISTORY_REVIEW_CONTRADICTS_NATIVE_TIME');
   item.publishedAtBounds = {earliest: new Date(lower).toISOString(), latest: new Date(upper).toISOString()};
  } else {
   if (input.finding !== 'NOT_SAME_CREATIVE' || record.contentKey === event.contentKey || next.assets[record.contentKey]?.identityConfidence === 'verified') fail('HISTORY_REVIEW_CANNOT_OVERRIDE_KNOWN_CREATIVE');
   if (proof.method === 'media_comparison') {
    if (input.nativePostId !== record.nativePostId || !text(input.comparisonRef) || input.videoCompared !== true || input.audioCompared !== true) fail('HISTORY_REVIEW_MEDIA_COMPARISON_REQUIRED');
    Object.assign(item, {nativePostId: input.nativePostId, comparisonRef: input.comparisonRef, videoCompared: true, audioCompared: true});
   } else {
    const start = time(proof.creativeAvailableNotBefore), coverage = proof.nativeWindow;
    const target = resolveAccount(next, coverage?.platform, coverage?.accountId), bounds = publicationTimeBounds(next, input.publicationId);
    if (start === null || start > time(proof.observedAt) || !text(proof.materialCreationEvidenceRef) || proof.firstMaterialVersionVerified !== true || !bounds || target.error ||
        target.platform !== record.platform || target.accountId !== record.accountId || coverage.contentKey !== event.contentKey ||
        coverage.complete !== true || coverage.exhausted !== true || coverage.allPostTypes !== true || coverage.noMatchingCreative !== true ||
        time(coverage.from) === null || time(coverage.to) === null || time(coverage.from) > start || time(coverage.to) < time(proof.observedAt) ||
        !(bounds.latest < start || bounds.earliest >= time(coverage.from) && bounds.latest <= Math.min(time(coverage.to), time(proof.observedAt)))) fail('HISTORY_REVIEW_BOUNDED_NATIVE_EVIDENCE_REQUIRED');
   }
  }
  records.push(item);
 }
 next.historyReviews ||= {}; next.historyReviews[event.id] = {schema: 'GS-History-Review-1', id: event.id, verified: true,
  actorId: actorId(actor), reviewedAt: new Date(at).toISOString(), evidence: proof, records,
  ...(negative ? {contentKey: event.contentKey, assetHash: event.assetHash, creativeFingerprint} : {})};
}
function assetCollision(registry, contentKey, asset) {
 for (const [key, existing] of Object.entries(registry.assets)) {
  if (key === contentKey) continue;
  if (asset.aliases?.sha256?.some(value => existing.aliases?.sha256?.includes(value))) fail('ASSET_ALIAS_ALREADY_REGISTERED', {contentKey: key});
  const a = asset.fingerprints, b = existing.fingerprints;
  if (a?.decodedFrameSequenceSha256 && a.audioPcmSha256 && a.decodedFrameSequenceSha256 === b?.decodedFrameSequenceSha256 && a.audioPcmSha256 === b?.audioPcmSha256) {
   fail('RENDITION_MUST_KEEP_CONTENT_IDENTITY', {contentKey: key});
  }
 }
}

export function applyPublicationEvent(registry, event, actor, options = {}) {
 validateRegistry(registry); const at = nowTime(options.now), who = actorId(actor);
 if (!plain(event) || !idPattern.test(event.id || '') || !text(event.type, 40)) fail('EVENT_INVALID');
 const fingerprint = hash(event), previous = (registry.events || []).find(item => item.id === event.id);
 if (previous) {
  if (previous.fingerprint !== fingerprint || previous.actorId !== who) fail('EVENT_ID_CONFLICT');
  return {registry, receipt: previous, idempotent: true};
 }
 if (options.expectedSequence !== undefined && options.expectedSequence !== registry.sequence) fail('REGISTRY_SEQUENCE_CONFLICT');
 const next = structuredClone(registry), now = new Date(at).toISOString(); let publicationId = null;
 const recordFor = () => { const record = next.publications[event.publicationId]; if (!record) fail('PUBLICATION_NOT_FOUND'); return record; };
 if (event.type === 'activate_policy') {
  command(actor); if (!text(event.authorizationRef)) fail('ACTIVATION_DIRECTION_REQUIRED');
  Object.assign(next.policy, {status: 'active', activatedAt: now, activatedBy: who, authorizationRef: event.authorizationRef});
 } else if (event.type === 'review_history') {
  reviewHistory(next, event, actor, at);
 } else if (event.type === 'queue_check') {
  const target = resolveAccount(next, event.platform, event.accountId); if (target.error) fail(target.error.code);
  if (typeof event.complete !== 'boolean') fail('QUEUE_COVERAGE_REQUIRED');
  const proof = evidence(event.evidence);
  if (time(proof.observedAt) > at || at - time(proof.observedAt) > (next.policy.queueCheckMaxAgeMinutes ?? 15) * minute) fail('QUEUE_CHECK_STALE');
  if (!Array.isArray(event.recordIds) || event.recordIds.some(id => !next.publications[id] || !sameTarget(next, next.publications[id], target))) fail('QUEUE_RECORD_IDS_INVALID');
  next.queueChecks ||= {}; next.queueChecks[`${target.platform}|${target.accountId}`] = {checkedAt: proof.observedAt,
   complete: event.complete, source: proof.source, recordIds: [...event.recordIds], evidence: proof, checkedBy: who};
 } else if (event.type === 'register_asset') {
  command(actor); const asset = event.asset;
  if (!text(event.contentKey, 200) || !plain(asset) || asset.identityConfidence !== 'verified' || !text(event.verificationRef) ||
      !Array.isArray(asset.aliases?.sha256) || !asset.aliases.sha256.length || asset.aliases.sha256.some(value => !hashPattern.test(value))) fail('VERIFIED_ASSET_REGISTRATION_REQUIRED');
  if (Object.hasOwn(next.assets, event.contentKey)) fail('ASSET_ALREADY_REGISTERED');
  if (asset.identityReviewRequired === true || asset.possibleSameCreativeAs?.length && !text(asset.identityReviewResolutionRef)) fail('CREATIVE_IDENTITY_REVIEW_REQUIRED');
  assetCollision(next, event.contentKey, asset);
  if (asset.materialChange?.predecessorContentKey && (!next.assets[asset.materialChange.predecessorContentKey] ||
      !text(asset.materialChange.description) || !text(asset.materialChange.approvalRef))) fail('MATERIAL_CHANGE_REVIEW_REQUIRED');
  next.assets[event.contentKey] = {...structuredClone(asset), registeredAt: now, registeredBy: who, verificationRef: event.verificationRef};
 } else if (event.type === 'register_rendition') {
  command(actor); const asset = next.assets[event.contentKey];
  if (!asset || asset.identityConfidence !== 'verified' || !hashPattern.test(event.assetHash || '') || !text(event.verificationRef)) fail('VERIFIED_RENDITION_REQUIRED');
  const candidate = structuredClone(asset); candidate.aliases.sha256 = [...new Set([...candidate.aliases.sha256, event.assetHash])];
  assetCollision(next, event.contentKey, candidate); Object.assign(asset, candidate);
  asset.renditionEvidence ||= []; asset.renditionEvidence.push({sha256: event.assetHash, verificationRef: event.verificationRef, at: now, actorId: who});
 } else if (event.type === 'reserve') {
  const report = inspectPublication(next, event.request, {now: at});
  if (!report.allowed || !report.newSubmission) fail('PREFLIGHT_BLOCKED', report);
  const request = report.request, ttl = (next.policy.reservationTtlMinutes ?? 15) * minute;
  if (!Number.isFinite(ttl) || ttl < minute || ttl > 60 * minute) fail('RESERVATION_TTL_INVALID');
  publicationId = event.id;
  next.publications[publicationId] = {...request, status: 'RESERVED', identityConfidence: 'verified', reservedAt: now,
   expiresAt: new Date(at + ttl).toISOString(), reservedBy: who, requestFingerprint: hash(request), receipt: {state: 'reserved', source: 'registry_preflight', observedAt: now}};
 } else if (event.type === 'begin_submission') {
  const record = recordFor(); publicationId = event.publicationId;
  if (record.reservedBy !== who || record.status !== 'RESERVED' || time(record.expiresAt) === null || time(record.expiresAt) <= at) fail('RESERVATION_NOT_AVAILABLE');
  if (event.requestFingerprint !== record.requestFingerprint) fail('RESERVATION_CONTENT_MISMATCH');
  const report = inspectPublication(next, record, {now: at, ignorePublicationId: publicationId});
  if (!report.allowed) fail('PREFLIGHT_BLOCKED', report);
  Object.assign(record, {status: 'SUBMITTING', submittedAt: now, submissionEventId: event.id});
 } else if (['outcome', 'reconcile'].includes(event.type)) {
  const record = recordFor(); publicationId = event.publicationId;
  if (event.type === 'outcome' && (record.reservedBy !== who || !record.submissionEventId ||
      !['SUBMITTING', 'UNKNOWN', 'PLANNED', 'PUBLISHED', 'FAILED'].includes(record.status))) fail('SUBMISSION_RESULT_DENIED');
  if (event.type === 'reconcile' && !['SUBMITTING', 'UNKNOWN', 'PLANNED', 'PUBLISHED', 'OBSERVED_PUBLISHED'].includes(record.status)) fail('RECONCILIATION_NOT_APPLICABLE');
  if (!['PLANNED', 'PUBLISHED', 'FAILED', 'UNKNOWN'].includes(event.status)) fail('OUTCOME_STATUS_INVALID');
  // A reconciler may have read native state before the original provider call
  // returns. Keep the actual late response without erasing that earlier proof.
  if (record.receipt) { record.observations ||= []; record.observations.push({eventId: event.id, priorStatus: record.status, receipt: structuredClone(record.receipt)}); }
  if (event.type === 'outcome' && ['PLANNED', 'PUBLISHED', 'FAILED'].includes(record.status)) {
   const proof = evidence(event.evidence); record.observations ||= [];
   record.observations.push({eventId: event.id, source: 'late_original_provider_outcome', status: event.status,
    nativePostId: event.nativePostId || null, publishedAt: event.publishedAt || null, receipt: proof});
   if (record.status === 'FAILED' && event.status !== 'FAILED' || record.status === 'PUBLISHED' && event.status === 'PUBLISHED' &&
       event.nativePostId && event.nativePostId !== record.nativePostId) {
    record.status = 'UNKNOWN'; record.providerOutcomeConflict = true;
   } else if (record.status === 'PLANNED' && event.status === 'PUBLISHED') {
    if (!text(event.nativePostId, 200) || time(event.publishedAt) === null) fail('ACTUAL_PUBLICATION_TIME_REQUIRED');
    Object.assign(record, {status: 'PUBLISHED', nativePostId: event.nativePostId, publishedAt: new Date(time(event.publishedAt)).toISOString(), receipt: proof});
   }
  } else if (event.status === 'UNKNOWN') Object.assign(record, {status: 'UNKNOWN', receipt: evidence(event.evidence), reconciledAt: event.type === 'reconcile' ? now : null});
  else {
   const proof = evidence(event.evidence);
   if (event.type === 'reconcile' && ['PLANNED', 'PUBLISHED'].includes(event.status)) {
    const observedTarget = resolveAccount(next, proof.platform, proof.accountId);
    if (proof.matchedContentKey !== record.contentKey || observedTarget.error || observedTarget.platform !== record.platform ||
        observedTarget.accountId !== record.accountId) fail('NATIVE_RECONCILIATION_IDENTITY_REQUIRED');
   }
   if (event.status === 'FAILED' && (event.definitiveNoSubmission !== true ||
       !['provider_rejected_before_acceptance', 'provider_job_terminal_no_publication'].includes(proof.disposition))) fail('ABSENCE_DOES_NOT_AUTHORIZE_RESEND');
   if (event.status === 'FAILED' && record.kind === 'boost_existing' && ['PLANNED', 'PUBLISHED'].includes(record.status)) fail('VERIFIED_CAMPAIGN_TERMINATION_REQUIRED');
   if (['PLANNED', 'PUBLISHED'].includes(event.status) && !text(event.nativePostId, 200)) fail('NATIVE_POST_ID_REQUIRED');
   if (event.status === 'PUBLISHED' && time(event.publishedAt) === null) fail('ACTUAL_PUBLICATION_TIME_REQUIRED');
   if (event.status === 'PLANNED' && time(event.plannedAt || record.plannedAt) === null) fail('PLANNED_TIME_INVALID');
   Object.assign(record, {status: event.status, nativePostId: event.nativePostId || record.nativePostId || null,
    nativeUrl: event.nativeUrl || record.nativeUrl || null, receipt: proof, reconciledAt: event.type === 'reconcile' ? now : null});
   if (event.status === 'PUBLISHED') record.publishedAt = new Date(time(event.publishedAt)).toISOString();
   if (event.status === 'PLANNED' && event.plannedAt) record.plannedAt = new Date(time(event.plannedAt)).toISOString();
   if (event.actualSpendUsd !== undefined) {
    if (record.kind !== 'boost_existing' || !Number.isFinite(event.actualSpendUsd) || event.actualSpendUsd < 0) fail('ACTUAL_SPEND_INVALID');
    record.actualSpendUsd = event.actualSpendUsd;
    if (event.actualSpendUsd > record.spendCapUsd) record.spendCapBreach = true;
   }
   if (event.campaignEndedConfirmed === true) {
    const ended = evidence(event.terminationEvidence);
    if (record.kind !== 'boost_existing' || ended.canSpendMore !== false || ended.verified !== true) fail('VERIFIED_CAMPAIGN_TERMINATION_REQUIRED');
    record.campaignEndedConfirmed = true; record.terminationEvidence = ended;
   }
  }
 } else if (event.type === 'cancel_reservation') {
  const record = recordFor(); publicationId = event.publicationId;
  if (record.reservedBy !== who || record.status !== 'RESERVED') fail('ATTEMPTED_SUBMISSION_CANNOT_BE_CANCELLED_LOCALLY');
  Object.assign(record, {status: 'CANCELLED', cancelledAt: now});
 } else if (event.type === 'activate_ads') {
  command(actor);
  if (!text(event.presentationAcceptanceRef) || !text(event.launchApprovalRef) || !text(event.authorizationRef)) fail('EXACT_AD_LAUNCH_APPROVAL_REQUIRED');
  next.policy.ads = {...next.policy.ads, status: 'ACTIVE', presentationAcceptanceRef: event.presentationAcceptanceRef,
   launchApprovalRef: event.launchApprovalRef, authorizationRef: event.authorizationRef, activatedAt: now, activatedBy: who};
 } else fail('EVENT_TYPE_UNSUPPORTED');
 next.sequence++; next.updatedAt = now; next.events ||= [];
 const receipt = {id: event.id, type: event.type, actorId: who, fingerprint, sequence: next.sequence, at: now, ...(publicationId ? {publicationId} : {})};
 next.events.push(receipt); return {registry: next, receipt, idempotent: false};
}

export function serializeRegistry(registry) {
 const content = JSON.stringify(registry) + '\n', bytes = Buffer.byteLength(content);
 if (bytes > MAX_REGISTRY_BYTES) fail('REGISTRY_STORAGE_LIMIT', {bytes, maximumBytes: MAX_REGISTRY_BYTES,
  nextAction: 'Stop new submissions; preserve the current registry and pending outcomes. Command must expand durable storage before retrying. Never drop history to fit.'});
 return content;
}
export const gitBlobSha = content => createHash('sha1').update('blob ' + Buffer.byteLength(content) + '\0').update(content).digest('hex');

// Call again immediately before the one provider dispatch. Persistence is not a
// license to resend an already-observed begin event after a restart or timeout.
export function submissionReadiness(registry, publicationId, actor, options = {}) {
 validateRegistry(registry); const at = nowTime(options.now), record = registry.publications[publicationId];
 if (!record || record.status !== 'SUBMITTING' || record.reservedBy !== actorId(actor) ||
     time(record.expiresAt) === null || time(record.expiresAt) <= at) return {dispatchReady: false, reason: 'SUBMISSION_DISPATCH_NOT_AVAILABLE'};
 const report = inspectPublication(registry, record, {now: at, ignorePublicationId: publicationId});
 return {dispatchReady: report.allowed, ...(report.allowed ? {} : {reason: 'PREFLIGHT_BLOCKED', report}),
  publicationId, requestFingerprint: record.requestFingerprint, dispatchBy: record.expiresAt};
}

// Adapter contract: read() => {content,sha}; compareAndSwap({expectedSha,content,
// message}) => {sha}; readVersion(sha) returns that exact immutable Git blob.
// Connect these callbacks to the existing GitHub app; no token or provider SDK is
// embedded here. This protects registry commits, not unrelated external clients.
export function createPublicationRegistryClient({read, compareAndSwap, readVersion, clock = Date.now, maxConflicts = 3} = {}) {
 if (!read || !compareAndSwap || !readVersion || !Number.isInteger(maxConflicts) || maxConflicts < 0 || maxConflicts > 5) fail('REGISTRY_ADAPTER_INVALID');
 const decode = value => {
  if (!value || typeof value.content !== 'string' || value.sha !== gitBlobSha(value.content)) fail('REGISTRY_BLOB_UNVERIFIED');
  let registry; try { registry = JSON.parse(value.content); } catch { fail('REGISTRY_JSON_INVALID'); }
  validateRegistry(registry); return {registry, sha: value.sha};
 };
 const finish = (result, event, actor) => ({...result,
  ...(event.type === 'begin_submission' && result.idempotent !== true ? submissionReadiness(result.registry, event.publicationId, actor, {now: clock()}) : {dispatchReady: false})});
 async function commit(event, actor) {
  for (let attempt = 0; attempt <= maxConflicts; attempt++) {
   const initial = decode(await read()), applied = applyPublicationEvent(initial.registry, event, actor, {now: clock(), expectedSequence: initial.registry.sequence});
   if (applied.idempotent) return finish({...applied, sha: initial.sha, persisted: true, readbackVerified: true}, event, actor);
   const content = serializeRegistry(applied.registry); let saved;
   try { saved = await compareAndSwap({expectedSha: initial.sha, content, message: `Record publication ${event.type} ${event.id} [skip render]`}); }
   catch (error) {
    if ((error.code === 'REGISTRY_CAS_CONFLICT' || error.status === 409) && attempt < maxConflicts) continue;
    // A lost commit response is reconciled once by the exact same event ID. Do
    // not dispatch a provider call based on an unverified save or a fresh ID.
    let latest; try { latest = decode(await read()); } catch { fail('REGISTRY_SAVE_UNKNOWN', {eventId: event.id}); }
    const receipt = latest.registry.events?.find(item => item.id === event.id);
    if (!receipt || receipt.actorId !== actorId(actor) || receipt.fingerprint !== hash(event)) fail('REGISTRY_SAVE_UNKNOWN', {eventId: event.id});
    return finish({registry: latest.registry, receipt, sha: latest.sha, persisted: true, readbackVerified: true, saveResponseReconciled: true}, event, actor);
   }
   if (saved?.sha !== gitBlobSha(content)) fail('REGISTRY_SAVE_UNKNOWN', {eventId: event.id});
   let checked; try { checked = decode(await readVersion(saved.sha)); } catch { fail('REGISTRY_SAVE_UNKNOWN', {eventId: event.id}); }
   if (checked.sha !== saved.sha || stable(checked.registry) !== stable(applied.registry)) fail('REGISTRY_SAVE_UNKNOWN', {eventId: event.id});
   return finish({...applied, sha: saved.sha, persisted: true, readbackVerified: true}, event, actor);
  }
  fail('REGISTRY_CONFLICT_RELOAD_REQUIRED');
 }
 return {commit, async inspect(request, options = {}) { const state = decode(await read()); return {...inspectPublication(state.registry, request, {now: clock(), ...options}), sha: state.sha}; }};
}
