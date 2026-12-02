import test from 'node:test';
import assert from 'node:assert/strict';
import {applyPublicationEvent, inspectPublication, publicationReviewFingerprint, publicationTimeBounds, REGISTRY_SCHEMA} from './preflight.mjs';

const NOW = Date.parse('2026-12-02T06:00:00Z'), DAY = 86400000, HOUR = 3600000;
const iso = value => new Date(value).toISOString(), A = 'a'.repeat(64), B = 'b'.repeat(64);
const actor = {sessionId: 'fixture-command-review', role: '00'};
let count = 0;
function fixture() {
 return {schema: REGISTRY_SCHEMA, sequence: 0, policy: {status: 'active', sameContentWindowDays: 30, ads: {status: 'ON_HOLD', totalCapUsd: 50}},
  accounts: {ig: {platform: 'instagram', accountId: 'fixture-ig', targetVerified: true}},
  assets: {legacy: {identityConfidence: 'source_identity_only', aliases: {sha256: []}},
   candidate: {identityConfidence: 'verified', aliases: {sha256: [A]}, creativeVersion: 'corrected-audio'},
   other: {identityConfidence: 'verified', aliases: {sha256: [B]}, creativeVersion: 'other'}},
  publications: {legacy: {kind: 'organic', platform: 'instagram', accountId: 'fixture-ig', contentKey: 'legacy', status: 'OBSERVED_PUBLISHED',
   nativePostId: 'legacy-native-1', publishedAt: null, sourceTime: {raw: '20261129184330', timezone: null}}},
  queueChecks: {'instagram|fixture-ig': {complete: true, checkedAt: iso(NOW), source: 'Fixture complete current native and publisher history/queues'}}, events: []};
}
const request = changes => ({platform: 'instagram', accountId: 'fixture-ig', assetHash: A, contentKey: 'candidate', batchId: 'fixture-review-batch',
 approvalRef: 'Fixture exact approved source and target', plannedAt: iso(NOW), ...changes});
const inspect = (r, changes) => inspectPublication(r, request(changes), {now: NOW});
const codes = r => inspect(r).reasons.map(x => x.code);
const event = fields => ({id: 'fixture-history-review-' + String(++count).padStart(4, '0'), type: 'review_history', ...fields});
const apply = (r, input) => applyPublicationEvent(r, input, actor, {now: NOW}).registry;
function timeEvent(r, center = Date.parse('2026-11-29T18:43:30Z'), padding = 24 * HOUR) {
 return event({evidence: {source: 'Fixture metric definition and retained raw row', observedAt: iso(NOW), verificationRef: 'fixture-evidence#raw-row',
  method: 'source_timestamp_bounds', providerDefinitionRef: 'fixture-provider-metric-definition'}, records: [{publicationId: 'legacy',
  recordFingerprint: publicationReviewFingerprint(r.publications.legacy), finding: 'TIME_BOUNDED', evidenceRef: 'fixture-evidence#legacy',
  publishedAtBounds: {earliest: iso(center - padding), latest: iso(center + padding)}}]});
}
function mediaEvent(r) {
 return event({contentKey: 'candidate', assetHash: A, evidence: {source: 'Fixture actual native AV comparison', observedAt: iso(NOW),
  verificationRef: 'fixture-comparison-manifest', method: 'media_comparison'}, records: [{publicationId: 'legacy',
  recordFingerprint: publicationReviewFingerprint(r.publications.legacy), finding: 'NOT_SAME_CREATIVE', evidenceRef: 'fixture-comparison#legacy',
  nativePostId: 'legacy-native-1', comparisonRef: 'fixture-native-video-and-audio-comparison', videoCompared: true, audioCompared: true}]});
}

test('old raw timestamps age out only using their entire conservative interval, without changing seed identity or inventing UTC', () => {
 const r = fixture(); r.publications.legacy.sourceTime.raw = '20261001000000';
 assert.ok(codes(r).includes('UNRESOLVED_RECENT_IDENTITY'));
 const before = structuredClone(r.publications.legacy), reviewed = apply(r, timeEvent(r, Date.parse('2026-10-01T00:00:00Z')));
 assert.equal(inspect(reviewed).allowed, true); assert.deepEqual(reviewed.publications.legacy, before);
 assert.equal(reviewed.assets.legacy.identityConfidence, 'source_identity_only'); assert.equal(reviewed.publications.legacy.publishedAt, null);
 assert.equal(publicationTimeBounds(reviewed, 'legacy').latest, Date.parse('2026-10-02T00:00:00Z'));
});
test('a timezone interval overlapping the30-day boundary stays blocking; a guessed exact UTC timestamp is rejected', () => {
 const r = fixture(); r.publications.legacy.sourceTime.raw = '20261101200000';
 const center = Date.parse('2026-11-01T20:00:00Z');
 assert.ok(codes(apply(r, timeEvent(r, center))).includes('UNRESOLVED_RECENT_IDENTITY'));
 assert.throws(() => apply(r, timeEvent(r, center, 0)), /HISTORY_REVIEW_TIME_UNCERTAINTY_REQUIRED/);
 r.publications.legacy.sourceTime.raw = '20260230000000';
 assert.throws(() => apply(r, timeEvent(r, center)), /HISTORY_REVIEW_TIME_UNCERTAINTY_REQUIRED/);
});
test('exact native timestamp needs the actual native record binding and positive evidence reference', () => {
 const r = fixture(), input = timeEvent(r); input.evidence.method = 'native_timestamp';
 const item = input.records[0]; item.publishedAtBounds.latest = item.publishedAtBounds.earliest;
 assert.throws(() => apply(r, input), /HISTORY_REVIEW_NATIVE_TIMESTAMP_REQUIRED/);
 Object.assign(item, {nativePostId: 'legacy-native-1', nativeTimestampRef: 'fixture-native-post-exact-timestamp'});
 const reviewed = apply(r, input);
 assert.equal(publicationTimeBounds(reviewed, 'legacy').earliest, Date.parse(item.publishedAtBounds.earliest));
 assert.equal(reviewed.historyReviews[input.id].records[0].nativeTimestampRef, item.nativeTimestampRef);
});
test('an actual per-record negative match permits only that requested creative and retains the unknown legacy identity', () => {
 const r = fixture(), reviewed = apply(r, mediaEvent(r));
 assert.equal(inspect(reviewed).allowed, true);
 const stored = Object.values(reviewed.historyReviews)[0].records[0];
 assert.equal(stored.nativePostId, 'legacy-native-1'); assert.equal(stored.videoCompared, true); assert.equal(stored.audioCompared, true);
 assert.ok(inspect(reviewed).warnings.some(x => x.code === 'LEGACY_RECORD_NEGATIVE_MATCH_REVIEWED'));
 assert.equal(inspect(reviewed, {contentKey: 'other', assetHash: B}).allowed, false);
 assert.deepEqual(reviewed.publications, r.publications); assert.deepEqual(reviewed.assets, r.assets);
 const changedRecord = structuredClone(reviewed); changedRecord.publications.legacy.nativePostId = 'different-native';
 assert.ok(codes(changedRecord).includes('UNRESOLVED_RECENT_IDENTITY'));
 const changedCreative = structuredClone(reviewed); changedCreative.assets.candidate.creativeVersion = 'new-unreviewed-version';
 assert.ok(codes(changedCreative).includes('UNRESOLVED_RECENT_IDENTITY'));
});
test('titles, one-sided media checks and stale record fingerprints never create negative-match exceptions', () => {
 const r = fixture(), title = mediaEvent(r); title.evidence.method = 'title_only';
 assert.throws(() => apply(r, title), /HISTORY_REVIEW_METHOD_UNSUPPORTED/);
 const videoOnly = mediaEvent(r); videoOnly.records[0].audioCompared = false;
 assert.throws(() => apply(r, videoOnly), /HISTORY_REVIEW_MEDIA_COMPARISON_REQUIRED/);
 const stale = mediaEvent(r); r.publications.legacy.sourceTime.raw = '20261130184330';
 assert.throws(() => apply(r, stale), /HISTORY_REVIEW_RECORD_CHANGED/);
});
test('UNKNOWN, SUBMITTING, RESERVED and PLANNED cannot be aged out or negatively reviewed', () => {
 for (const status of ['UNKNOWN', 'SUBMITTING', 'RESERVED', 'PLANNED']) {
  const r = fixture(); r.publications.legacy.status = status;
  assert.throws(() => apply(r, mediaEvent(r)), /HISTORY_REVIEW_HISTORICAL_RECORD_REQUIRED/);
  assert.throws(() => apply(r, timeEvent(r)), /HISTORY_REVIEW_HISTORICAL_RECORD_REQUIRED/);
  const reviewed = apply(fixture(), mediaEvent(fixture())); reviewed.publications.legacy.status = status;
  assert.equal(inspect(reviewed).allowed, false);
 }
});
test('a negative review cannot override a known same-creative publication or its uncertain provider outcome', () => {
 const r = fixture(); r.publications.legacy.contentKey = 'candidate';
 assert.throws(() => apply(r, mediaEvent(r)), /HISTORY_REVIEW_CANNOT_OVERRIDE_KNOWN_CREATIVE/);
 r.publications.legacy.status = 'UNKNOWN'; r.publications.legacy.plannedAt = iso(NOW - 90 * DAY);
 assert.ok(codes(r).includes('SUBMISSION_OUTCOME_UNRESOLVED'));
});
test('availability exclusion requires an actual material-creation bound and exhaustive account-bound native evidence', () => {
 const r = apply(fixture(), timeEvent(fixture())), input = mediaEvent(r);
 input.evidence = {...input.evidence, method: 'material_availability_and_native_window', creativeAvailableNotBefore: '2026-12-01T00:00:00Z',
  materialCreationEvidenceRef: 'Fixture actual approved audio first-production receipt, not approval date', firstMaterialVersionVerified: true,
  nativeWindow: {from: '2026-12-01T00:00:00Z', to: iso(NOW), platform: 'instagram', accountId: 'fixture-ig', contentKey: 'candidate',
   complete: true, exhausted: true, allPostTypes: true, noMatchingCreative: true}};
 assert.equal(inspect(apply(r, input)).allowed, true);
 for (const mutate of [e => {delete e.materialCreationEvidenceRef;}, e => {e.firstMaterialVersionVerified = false;},
  e => {e.nativeWindow.exhausted = false;}, e => {e.nativeWindow.accountId = 'another-account';}, e => {e.creativeAvailableNotBefore = '2027-01-01T00:00:00Z';}]) {
  const broken = structuredClone(input); mutate(broken.evidence);
  assert.throws(() => apply(r, broken), /HISTORY_REVIEW_BOUNDED_NATIVE_EVIDENCE_REQUIRED/);
 }
 assert.throws(() => apply(fixture(), {...input, records: [mediaEvent(fixture()).records[0]]}), /HISTORY_REVIEW_BOUNDED_NATIVE_EVIDENCE_REQUIRED/);
});
test('review batches fail atomically, remain command-attributed and do not bypass fresh queue or ad holds', () => {
 const r = fixture(), input = mediaEvent(r);
 input.records.push({...input.records[0], publicationId: 'missing'});
 assert.throws(() => apply(r, input), /HISTORY_REVIEW_HISTORICAL_RECORD_REQUIRED/); assert.equal(r.historyReviews, undefined); assert.equal(r.sequence, 0);
 assert.throws(() => applyPublicationEvent(r, mediaEvent(r), {sessionId: 'fixture-other-agent', role: '03'}, {now: NOW}), /COMMAND_DIRECTION_REQUIRED/);
 const reviewed = apply(r, mediaEvent(r)); reviewed.queueChecks['instagram|fixture-ig'].complete = false;
 assert.ok(codes(reviewed).includes('FRESH_COMPLETE_QUEUE_AND_HISTORY_CHECK_REQUIRED')); assert.equal(reviewed.policy.ads.status, 'ON_HOLD');
});
