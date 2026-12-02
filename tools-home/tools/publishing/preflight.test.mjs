import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPublication, applyPublicationEvent, createPublicationRegistryClient, gitBlobSha, serializeRegistry, submissionReadiness, REGISTRY_SCHEMA, MAX_REGISTRY_BYTES} from './preflight.mjs';

const NOW = Date.parse('2026-12-02T06:00:00Z'), DAY = 86400000;
const H1 = '9fc018038a80a57dffca99090d02528f7086536f9f86d99db2802538ec2a6a9d';
const H2 = 'a'.repeat(64), H3 = 'bfc9d2c95dd251829cd0b1d9116b8fcd082e51b0698c889bc89b107e3c1dd102';
const VIDEO = 'b71ab8d55f16bcadcfd623a3676f39072082de3159e2628e726b13d2a662edbe';
const AUDIO1 = '23c49f95d91cfcb8da77ff79fdd3a1783cdfcf5decff3510fd665ba104e7650e';
const AUDIO2 = 'fac08e127f85c3f9100cfd8b14fb02244c123132ab02835b7413f6009ff0e220';
const actor = {sessionId: 'fixture-command-0001', role: '00'}, other = {sessionId: 'fixture-worker-0002', role: '01'};
const iso = at => new Date(at).toISOString();
function fixture() {
 const asset = (hashes, audio) => ({identityConfidence: 'verified', family: 'pighead', creativeVersion: audio === AUDIO1 ? 'v1' : 'v2',
  aliases: {sha256: hashes, sourceVideoIds: []}, fingerprints: {decodedFrameSequenceSha256: VIDEO, audioPcmSha256: audio}, approval: {newPublication: true}});
 return {schema: REGISTRY_SCHEMA, sequence: 0, policy: {status: 'active', sameContentWindowDays: 30, queueCheckMaxAgeMinutes: 15, reservationTtlMinutes: 15,
  ads: {status: 'ON_HOLD', totalCapUsd: 50}}, storage: {repository: 'fixture/repo', branch: 'main', path: 'registry.json'},
  accounts: {yt: {platform: 'youtube', accountId: 'channel-1', aliases: ['@fixture'], targetVerified: true},
   ig: {platform: 'instagram', accountId: 'ig-1', aliases: ['@ig_fixture', 'metricool:brand:ig'], targetVerified: true},
   yt2: {platform: 'youtube', accountId: 'channel-2', aliases: [], targetVerified: true},
   fb: {platform: 'facebook', accountId: 'unknown-fb', aliases: [], targetVerified: false}},
  assets: {prior: asset([H1, H2], AUDIO1), corrected: {...asset([H3], AUDIO2), materialChange: {predecessorContentKey: 'prior', description: 'Approved audio correction', approvalRef: 'Fixture owner exact audio approval'}}},
  publications: {}, queueChecks: Object.fromEntries([['youtube', 'channel-1'], ['youtube', 'channel-2'], ['instagram', 'ig-1']].map(([p, id]) =>
   [`${p}|${id}`, {checkedAt: iso(NOW), complete: true, source: 'Fixture complete native history and pending queue', recordIds: []}])), events: []};
}
const request = changes => ({kind: 'organic', platform: 'youtube', accountId: 'channel-1', contentKey: 'prior', assetHash: H1,
 batchId: 'fixture-batch-1', plannedAt: iso(NOW), approvalRef: 'Fixture exact creative/destination/text approval', ...changes});
const published = changes => ({kind: 'organic', platform: 'youtube', accountId: 'channel-1', contentKey: 'prior', assetHash: H1,
 status: 'PUBLISHED', nativePostId: 'native-1', publishedAt: iso(NOW - DAY), batchId: 'older-batch', ...changes});
const codes = result => result.reasons.map(reason => reason.code);
let sequence = 0;
const event = (type, fields = {}) => ({id: 'fixture-event-' + String(++sequence).padStart(8, '0'), type, ...fields});
const apply = (registry, input, who = actor, now = NOW) => applyPublicationEvent(registry, input, who, {now});
function reserve(registry, changes) { const input = event('reserve', {request: request(changes)}), result = apply(registry, input); return {...result, input, id: input.id}; }

test('verified reencoding aliases and caption/file-name changes do not evade the unchanged-creative window', () => {
 const r = fixture(); r.publications.old = published();
 const report = inspectPublication(r, request({assetHash: H2, caption: 'A fresh caption', filename: 'renamed-final.mp4'}), {now: NOW});
 assert.equal(report.allowed, false); assert.ok(codes(report).includes('SAME_CONTENT_COOLDOWN')); assert.equal(report.request.contentKey, 'prior');
 assert.equal(report.request.caption, undefined); assert.equal(report.request.captionHash.length, 64);
});
test('same batch may crosspost once to each different target, while publisher aliases resolve the same account', () => {
 const r = fixture(); r.publications.old = published({batchId: 'fixture-batch-1'});
 assert.equal(inspectPublication(r, request({platform: 'instagram', accountId: '@ig_fixture'}), {now: NOW}).allowed, true);
 assert.equal(inspectPublication(r, request({accountId: 'channel-2'}), {now: NOW}).allowed, true);
 assert.ok(codes(inspectPublication(r, request({accountId: '@fixture'}), {now: NOW})).includes('BATCH_TARGET_ALREADY_USED'));
 r.publications.ig = published({platform: 'instagram', accountId: 'ig-1'});
 assert.ok(codes(inspectPublication(r, request({platform: 'instagram', accountId: 'metricool:brand:ig'}), {now: NOW})).includes('SAME_CONTENT_COOLDOWN'));
});
test('cooldown uses a strict30-day boundary and includes already-planned future copies', () => {
 const r = fixture(); r.publications.old = published({publishedAt: iso(NOW - 30 * DAY)});
 assert.equal(inspectPublication(r, request(), {now: NOW}).allowed, true);
 r.publications.old.publishedAt = iso(NOW - 30 * DAY + 1);
 assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('SAME_CONTENT_COOLDOWN'));
 r.publications.old = published({status: 'PLANNED', plannedAt: iso(NOW + 10 * DAY), publishedAt: null});
 assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('SAME_CONTENT_COOLDOWN'));
});
test('reusing a batch does not become a second same-target submission after cooldown', () => {
 const r = fixture(); r.publications.old = published({publishedAt: iso(NOW - 90 * DAY), batchId: 'fixture-batch-1'});
 assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('BATCH_TARGET_ALREADY_USED'));
});
test('a new hash or newly named content key is not proof of new creative identity', () => {
 const r = fixture();
 assert.ok(codes(inspectPublication(r, request({assetHash: 'f'.repeat(64)}), {now: NOW})).includes('ASSET_HASH_UNREGISTERED'));
 assert.ok(codes(inspectPublication(r, request({contentKey: 'invented-new-cut'}), {now: NOW})).includes('CONTENT_KEY_HASH_MISMATCH'));
 r.assets.prior.identityReviewRequired = true; r.assets.prior.possibleSameCreativeAs = ['something-old'];
 assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('CREATIVE_IDENTITY_REVIEW_REQUIRED'));
});
test('identical pictures with a real approved audio revision remain different creative versions in the same family', () => {
 const r = fixture(); r.publications.old = published();
 assert.equal(r.assets.prior.fingerprints.decodedFrameSequenceSha256, r.assets.corrected.fingerprints.decodedFrameSequenceSha256);
 assert.notEqual(r.assets.prior.fingerprints.audioPcmSha256, r.assets.corrected.fingerprints.audioPcmSha256);
 assert.equal(inspectPublication(r, request({contentKey: 'corrected', assetHash: H3}), {now: NOW}).allowed, true);
});
test('UNKNOWN and SUBMITTING never time out into permission to resend', () => {
 for (const status of ['UNKNOWN', 'SUBMITTING']) {
  const r = fixture(); r.publications.old = published({status, submittedAt: iso(NOW - 90 * DAY), plannedAt: iso(NOW - 90 * DAY), expiresAt: iso(NOW - 80 * DAY)});
  assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('SUBMISSION_OUTCOME_UNRESOLVED'));
 }
});
test('only an unused reservation expires; begin-submission must still own an unexpired exact request', () => {
 const first = reserve(fixture()), record = first.registry.publications[first.id];
 assert.ok(codes(inspectPublication(first.registry, request(), {now: NOW})).includes('CONTENT_ALREADY_RESERVED'));
 const begin = event('begin_submission', {publicationId: first.id, requestFingerprint: record.requestFingerprint});
 assert.throws(() => apply(first.registry, begin, other), /RESERVATION_NOT_AVAILABLE/);
 assert.throws(() => apply(first.registry, {...begin, requestFingerprint: 'changed'}), /RESERVATION_CONTENT_MISMATCH/);
 assert.throws(() => apply(first.registry, begin, actor, NOW + 15 * 60000), /RESERVATION_NOT_AVAILABLE/);
 const later = structuredClone(first.registry); later.queueChecks['youtube|channel-1'].checkedAt = iso(NOW + 15 * 60000 + 1);
 assert.equal(inspectPublication(later, request({plannedAt: iso(NOW + 15 * 60000 + 1)}), {now: NOW + 15 * 60000 + 1}).allowed, true);
});
test('partial, absent, stale and future-dated queue checks are not safe negative evidence', () => {
 for (const modify of [r => { delete r.queueChecks['youtube|channel-1']; }, r => { r.queueChecks['youtube|channel-1'].complete = false; },
  r => { r.queueChecks['youtube|channel-1'].checkedAt = iso(NOW - 15 * 60000 - 1); }, r => { r.queueChecks['youtube|channel-1'].checkedAt = iso(NOW + 1); }]) {
  const r = fixture(); modify(r); assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('FRESH_COMPLETE_QUEUE_AND_HISTORY_CHECK_REQUIRED'));
 }
 const r = fixture(); assert.ok(codes(inspectPublication(r, request({platform: 'facebook', accountId: 'unknown-fb'}), {now: NOW})).includes('ACCOUNT_ID_UNRESOLVED'));
});
test('unresolved recent identities and unknown publication times block rather than disappear from history', () => {
 const r = fixture(); r.assets.unknown = {identityConfidence: 'source_identity_only', aliases: {sha256: []}};
 r.publications.unknown = published({contentKey: 'unknown'});
 assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('UNRESOLVED_RECENT_IDENTITY'));
 r.publications.unknown = published({publishedAt: null});
 assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('PUBLICATION_TIME_UNRESOLVED'));
});
test('exact existing owner queue exceptions are preserved and flagged, never reused for a new post', () => {
 const r = fixture(); r.publications.legacy = published({status: 'PLANNED', plannedAt: iso(NOW + DAY), existingOwnerQueueException: {approved: true, authorizationRef: 'Existing owner entry'}});
 const preserved = inspectPublication(r, request({kind: 'existing_queue', existingPublicationId: 'legacy'}), {now: NOW});
 assert.equal(preserved.preserveExisting, true); assert.equal(preserved.newSubmission, false); assert.equal(preserved.allowed, false);
 assert.ok(codes(inspectPublication(r, request(), {now: NOW})).includes('SAME_CONTENT_COOLDOWN'));
 r.publications.legacy.platform = 'facebook'; r.publications.legacy.accountId = 'unknown-fb';
 assert.equal(inspectPublication(r, request({kind: 'existing_queue', platform: 'facebook', accountId: 'unknown-fb', existingPublicationId: 'legacy'}), {now: NOW}).preserveExisting, true);
});
function memory(registry, options = {}) {
 let content = serializeRegistry(registry), sha = gitBlobSha(content), calls = 0; const versions = new Map([[sha, content]]);
 return {read: async () => ({content, sha}), readVersion: async id => ({content: versions.get(id), sha: id}),
  compareAndSwap: async input => {
   await Promise.resolve(); calls++;
   if (input.expectedSha !== sha) throw Object.assign(Error('conflict'), {code: 'REGISTRY_CAS_CONFLICT'});
   if (options.reject) throw Error('response lost without a commit');
   content = input.content; sha = gitBlobSha(content); versions.set(sha, content);
   if (options.loseResponse) throw Error('response lost after commit');
   return {sha};
  }, get calls() { return calls; }, value: () => JSON.parse(content)};
}
test('real blob-SHA CAS races permit one same-creative target reservation, not two', async () => {
 const store = memory(fixture()), client = () => createPublicationRegistryClient({...store, clock: () => NOW});
 const inputs = [event('reserve', {request: request()}), event('reserve', {request: request()})];
 const results = await Promise.allSettled(inputs.map(input => client().commit(input, actor)));
 assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
 assert.equal(Object.keys(store.value().publications).length, 1); assert.equal(store.value().events.length, 1);
});
test('CAS conflict retry allows one cross-platform copy in a shared batch', async () => {
 const store = memory(fixture()), client = () => createPublicationRegistryClient({...store, clock: () => NOW});
 const results = await Promise.all([client().commit(event('reserve', {request: request()}), actor),
  client().commit(event('reserve', {request: request({platform: 'instagram', accountId: '@ig_fixture'})}), other)]);
 assert.ok(results.every(result => result.persisted && result.readbackVerified)); assert.equal(Object.keys(store.value().publications).length, 2);
});
test('lost registry-save response reconciles only the same exact event; unverified saves cannot authorize submission', async () => {
 const store = memory(fixture(), {loseResponse: true}), input = event('reserve', {request: request()});
 const result = await createPublicationRegistryClient({...store, clock: () => NOW}).commit(input, actor);
 assert.equal(result.saveResponseReconciled, true); assert.equal(store.calls, 1);
 const rejected = memory(fixture(), {reject: true});
 await assert.rejects(createPublicationRegistryClient({...rejected, clock: () => NOW}).commit(input, actor), /REGISTRY_SAVE_UNKNOWN/);
 assert.equal(Object.keys(rejected.value().publications).length, 0);
 const damaged = memory(fixture());
 await assert.rejects(createPublicationRegistryClient({...damaged, clock: () => NOW, readVersion: async () => ({content: '{}', sha: 'incorrect'})}).commit(input, actor), /REGISTRY_SAVE_UNKNOWN/);
});
test('event IDs are immutable across retries and bound to actor and exact proposal', () => {
 const r = fixture(), input = event('reserve', {request: request()}), saved = apply(r, input);
 assert.equal(apply(saved.registry, input).idempotent, true);
 assert.throws(() => apply(saved.registry, input, other), /EVENT_ID_CONFLICT/);
 assert.throws(() => apply(saved.registry, {...input, request: request({caption: 'changed'})}), /EVENT_ID_CONFLICT/);
});
test('attempt intent is durable before posting, and unknown outcome needs identity-bound native reconciliation', () => {
 const first = reserve(fixture()), record = first.registry.publications[first.id];
 const submitting = apply(first.registry, event('begin_submission', {publicationId: first.id, requestFingerprint: record.requestFingerprint}));
 assert.equal(submitting.registry.publications[first.id].status, 'SUBMITTING');
 const unknown = apply(submitting.registry, event('outcome', {publicationId: first.id, status: 'UNKNOWN', evidence: {source: 'Fixture timeout', observedAt: iso(NOW)}}));
 assert.throws(() => apply(unknown.registry, event('cancel_reservation', {publicationId: first.id})), /ATTEMPTED_SUBMISSION_CANNOT_BE_CANCELLED_LOCALLY/);
 assert.throws(() => apply(unknown.registry, event('reconcile', {publicationId: first.id, status: 'FAILED', definitiveNoSubmission: true,
  evidence: {source: 'Only absent from stale analytics', observedAt: iso(NOW)}})), /ABSENCE_DOES_NOT_AUTHORIZE_RESEND/);
 const proof = {source: 'Actual fixture native post', observedAt: iso(NOW), matchedContentKey: 'prior', platform: 'youtube', accountId: '@fixture'};
 const result = apply(unknown.registry, event('reconcile', {publicationId: first.id, status: 'PUBLISHED', nativePostId: 'actual-post', publishedAt: iso(NOW), evidence: proof}));
 assert.equal(result.registry.publications[first.id].status, 'PUBLISHED');
 assert.ok(codes(inspectPublication(result.registry, request({batchId: 'new-batch'}), {now: NOW})).includes('SAME_CONTENT_COOLDOWN'));
 assert.throws(() => apply(unknown.registry, event('reconcile', {publicationId: first.id, status: 'PUBLISHED', nativePostId: 'wrong-post', publishedAt: iso(NOW), evidence: {...proof, matchedContentKey: 'corrected'}})), /NATIVE_RECONCILIATION_IDENTITY_REQUIRED/);
});
test('commander can activate the internal organic policy while the independent paid hold stays in force', () => {
 const r = fixture(); r.policy.status = 'proposed';
 assert.equal(inspectPublication(r, request(), {now: NOW}).decision, 'REVIEW');
 assert.throws(() => reserve(r), /PREFLIGHT_BLOCKED/);
 const input = event('activate_policy', {authorizationRef: 'Owner delegated implementation; commander selects internal30-day default'});
 assert.throws(() => apply(r, input, other), /COMMAND_DIRECTION_REQUIRED/);
 const active = apply(r, input).registry; assert.equal(inspectPublication(active, request(), {now: NOW}).allowed, true); assert.equal(active.policy.ads.status, 'ON_HOLD');
});
function adFixture() {
 const r = fixture(); r.policy.ads = {...r.policy.ads, status: 'ACTIVE', launchApprovalRef: 'Fixture exact launch approval', presentationAcceptanceRef: 'Fixture presentation accepted'};
 r.publications.organic = published(); return r;
}
const boost = changes => request({kind: 'boost_existing', nativePostId: 'native-1', spendCapUsd: 25, ...changes});
test('boosting an existing post does not create an organic duplicate, but ad hold blocks launch', () => {
 const r = adFixture(); assert.equal(inspectPublication(r, boost(), {now: NOW}).allowed, true);
 r.policy.ads.status = 'ON_HOLD'; const report = inspectPublication(r, boost(), {now: NOW});
 assert.ok(codes(report).includes('ADS_ON_HOLD')); assert.equal(report.policy.organicCooldownApplied, false); assert.ok(!codes(report).includes('SAME_CONTENT_COOLDOWN'));
});
test('live30cap/5spent plus25 is blocked; verified ended5 plus25 may fit the aggregate50cap', () => {
 const r = adFixture(); r.publications.campaign = published({kind: 'boost_existing', spendCapUsd: 30, actualSpendUsd: 5, nativePostId: 'native-1'});
 assert.ok(codes(inspectPublication(r, boost(), {now: NOW})).includes('AD_TOTAL_CAP_EXCEEDED'));
 r.publications.campaign.campaignEndedConfirmed = true;
 assert.ok(codes(inspectPublication(r, boost(), {now: NOW})).includes('AD_TOTAL_CAP_EXCEEDED'));
 r.publications.campaign.terminationEvidence = {source: 'Actual fixture campaign terminal status', observedAt: iso(NOW), verified: true, canSpendMore: false};
 assert.equal(inspectPublication(r, boost(), {now: NOW}).allowed, true);
 r.publications.campaign.status = 'UNKNOWN'; r.publications.campaign.campaignEndedConfirmed = false;
 assert.ok(codes(inspectPublication(r, boost(), {now: NOW})).includes('AD_TOTAL_CAP_EXCEEDED'));
});
test('the total ad cap is shared across platforms, not reset per account', () => {
 const r = adFixture(); r.publications.campaign = published({kind: 'boost_existing', spendCapUsd: 30, platform: 'instagram', accountId: 'ig-1'});
 assert.ok(codes(inspectPublication(r, boost(), {now: NOW})).includes('AD_TOTAL_CAP_EXCEEDED'));
});
test('verified rendition enrollment keeps identity, and matching video-plus-audio cannot be renamed into a new creative', () => {
 const r = fixture(), rendition = apply(r, event('register_rendition', {contentKey: 'prior', assetHash: 'e'.repeat(64), verificationRef: 'Actual fixture rendition comparison'})).registry;
 rendition.publications.old = published(); assert.ok(codes(inspectPublication(rendition, request({assetHash: 'e'.repeat(64)}), {now: NOW})).includes('SAME_CONTENT_COOLDOWN'));
 const duplicate = {...r.assets.prior, aliases: {sha256: ['f'.repeat(64)], sourceVideoIds: []}};
 assert.throws(() => apply(r, event('register_asset', {contentKey: 'fresh-name', asset: duplicate, verificationRef: 'Same actual frames/audio'})), /RENDITION_MUST_KEEP_CONTENT_IDENTITY/);
 const changed = {...duplicate, fingerprints: {...duplicate.fingerprints, audioPcmSha256: 'd'.repeat(64)}, materialChange: {predecessorContentKey: 'prior', description: 'Actual new approved audio', approvalRef: 'Fixture exact creative approval'}};
 assert.equal(apply(r, event('register_asset', {contentKey: 'actual-new-version', asset: changed, verificationRef: 'Actual fixture media review'})).registry.assets['actual-new-version'].identityConfidence, 'verified');
});

test('review mode cannot grant a reservation even when the active policy would allow the request', () => {
 const report = inspectPublication(fixture(), request(), {now: NOW, review: true});
 assert.equal(report.decision, 'REVIEW'); assert.equal(report.allowed, false); assert.equal(report.eligibleIfActivated, true);
 const r = fixture(); r.policy.queueCheckMaxAgeMinutes = 'invalid';
 assert.throws(() => inspectPublication(r, request(), {now: NOW}), /POLICY_TIME_LIMIT_INVALID/);
});
test('durable begin replay never reauthorizes dispatch and time crossing during save closes the dispatch gate', async () => {
 const first = reserve(fixture()), record = first.registry.publications[first.id];
 const begin = event('begin_submission', {publicationId: first.id, requestFingerprint: record.requestFingerprint});
 let content = serializeRegistry(first.registry), clock = NOW;
 const versions = new Map([[gitBlobSha(content), content]]);
 const client = createPublicationRegistryClient({clock: () => clock,
  read: async () => ({content, sha: gitBlobSha(content)}),
  compareAndSwap: async ({content: next}) => { content = next; versions.set(gitBlobSha(next), next); return {sha: gitBlobSha(next)}; },
  readVersion: async sha => ({sha, content: versions.get(sha)})});
 const saved = await client.commit(begin, actor); assert.equal(saved.dispatchReady, true);
 const replay = await client.commit(begin, actor); assert.equal(replay.idempotent, true); assert.equal(replay.dispatchReady, false);
 clock = NOW + 15 * 60000;
 assert.equal(submissionReadiness(saved.registry, first.id, actor, {now: clock}).dispatchReady, false);
 const second = reserve(fixture()); content = serializeRegistry(second.registry); versions.set(gitBlobSha(content), content); clock = NOW;
 const slow = createPublicationRegistryClient({clock: () => clock,
  read: async () => ({content, sha: gitBlobSha(content)}),
  compareAndSwap: async ({content: next}) => {content = next; versions.set(gitBlobSha(next), next); clock += 15 * 60000; return {sha: gitBlobSha(next)};},
  readVersion: async sha => ({sha, content: versions.get(sha)})});
 const late = await slow.commit(event('begin_submission', {publicationId: second.id, requestFingerprint: second.registry.publications[second.id].requestFingerprint}), actor);
 assert.equal(late.persisted, true); assert.equal(late.dispatchReady, false); assert.equal(late.registry.publications[second.id].status, 'SUBMITTING');
});
test('interleaved native reconciliation cannot discard the actual late provider receipt', () => {
 for (const status of ['UNKNOWN', 'PUBLISHED', 'FAILED']) {
  const first = reserve(fixture()), record = first.registry.publications[first.id];
  const submitting = apply(first.registry, event('begin_submission', {publicationId: first.id, requestFingerprint: record.requestFingerprint})).registry;
  const proof = {source: 'Independent native reconciliation', observedAt: iso(NOW), matchedContentKey: 'prior', platform: 'youtube', accountId: 'channel-1',
   ...(status === 'FAILED' ? {disposition: 'provider_job_terminal_no_publication'} : {})};
  const reconciled = apply(submitting, event('reconcile', {publicationId: first.id, status, evidence: proof, nativePostId: 'actual-post',
   publishedAt: iso(NOW), definitiveNoSubmission: status === 'FAILED'})).registry;
  const actual = {source: 'Actual delayed provider success receipt', observedAt: iso(NOW), requestId: 'real-response-1'};
  const final = apply(reconciled, event('outcome', {publicationId: first.id, status: 'PUBLISHED', nativePostId: 'actual-post', publishedAt: iso(NOW), evidence: actual})).registry;
  const saved = final.publications[first.id];
  assert.ok(saved.receipt.source === actual.source || saved.observations.some(item => item.receipt.source === actual.source));
  assert.ok(saved.observations.some(item => item.receipt.source === proof.source));
  assert.equal(saved.status, status === 'FAILED' ? 'UNKNOWN' : 'PUBLISHED');
  if (status === 'FAILED') assert.ok(codes(inspectPublication(final, request(), {now: NOW})).includes('SUBMISSION_OUTCOME_UNRESOLVED'));
 }
});
test('compact writes retain values and the byte ceiling rejects a candidate before remote CAS', async () => {
 const r = fixture(), content = serializeRegistry(r); assert.deepEqual(JSON.parse(content), r); assert.equal(content.split('\n').length, 2);
 const padding = MAX_REGISTRY_BYTES - Buffer.byteLength(JSON.stringify(r)) - 80; r.storage.padding = 'x'.repeat(padding);
 const initial = JSON.stringify(r) + '\n'; assert.ok(Buffer.byteLength(initial) < MAX_REGISTRY_BYTES);
 let saves = 0;
 const client = createPublicationRegistryClient({clock: () => NOW, read: async () => ({content: initial, sha: gitBlobSha(initial)}),
  compareAndSwap: async () => {saves++;}, readVersion: async () => {throw Error('must not read');}});
 await assert.rejects(client.commit(event('activate_policy', {authorizationRef: 'Fixture activation appends durable receipt'}), actor),
  error => error.code === 'REGISTRY_STORAGE_LIMIT' && error.details.maximumBytes === MAX_REGISTRY_BYTES && /Never drop history/.test(error.details.nextAction));
 assert.equal(saves, 0); assert.equal(r.sequence, 0);
});
