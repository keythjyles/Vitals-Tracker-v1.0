import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createYouTubeExecutor, YouTubeExecutionError, youTubeResultMatches} from './gs-youtube-executor.mjs';
import {createYouTubeAccess, createYouTubeRoute, previewYouTubeChange, YOUTUBE_SCOPE, YouTubeError} from './gs-youtube.mjs';

const CHANNEL = 'UC' + 'A'.repeat(22), owner = {kind: 'owner', auth: 'bearer'};
const clone = value => structuredClone(value);
const snapshot = () => ({complete: true, paginationExhausted: true, channelId: CHANNEL, channel: {id: CHANNEL}, retrievedAt: '2026-01-01T00:00:00Z',
 videos: [{id: 'video1', etag: 'v1', snippet: {channelId: CHANNEL}, status: {privacyStatus: 'public', embeddable: false, license: 'creativeCommon', uploadStatus: 'processed'}},
  {id: 'video2', etag: 'v2', snippet: {channelId: CHANNEL}, status: {privacyStatus: 'private'}}],
 playlists: [{id: 'list', snippet: {channelId: CHANNEL}, items: [{id: 'member1', etag: 'm1', contentDetails: {videoId: 'video1'}}]}]});
function memory() {
 let current = {record: null, rev: null}, sequence = 0;
 const versions = new Map();
 return {async read(selector) { return clone(selector?.startsWith('rev:') ? versions.get(selector.slice(4)) : current); },
  async save(record, expected) {
   if (expected !== current.rev) throw new YouTubeError(409, 'youtube_storage_conflict');
   current = {record: clone(record), rev: 'r' + ++sequence}; versions.set(current.rev, clone(current)); return current.rev;
  }};
}
function fixture(options = {}) {
 let data = snapshot(), now = Date.parse('2026-01-01T00:00:00Z'); const store = options.store || memory(), writes = [];
 const apply = plan => {
  if (plan.type === 'video.visibility') { data.videos[0].status = clone(plan.after); data.videos[0].etag = 'v-new'; }
  else if (plan.type === 'playlist.remove') data.playlists[0].items = data.playlists[0].items.filter(item => item.id !== plan.target.itemId);
  else data.playlists[0].items.splice(plan.target.position, 0, {id: 'new-member', etag: 'new-etag', contentDetails: {videoId: plan.target.videoId}});
 };
 const config = {channelId: CHANNEL, store, inventory: async () => clone(data), preview: previewYouTubeChange,
  clock: () => now, mutate: async plan => { writes.push(clone(plan)); if (options.mutate) return options.mutate(plan, apply);
   apply(plan); return plan.type === 'playlist.add' ? {id: 'new-member', httpStatus: 200} : {httpStatus: 200}; }};
 const access = createYouTubeExecutor(config);
 const authorize = async (change = {type: 'video.visibility', videoId: 'video1', privacyStatus: 'unlisted'}, id = 'fixture-operation-001') => {
  const plan = previewYouTubeChange(data, change);
  await access.authorize({operationId: id, plan, planHash: plan.planHash, ownerConfirmed: true, authorizationRef: 'Owner reviewed exact fixture'}, owner);
  return {operationId: id, planHash: plan.planHash};
 };
 return {access, config, store, writes, authorize, get data() { return data; }, set data(value) { data = value; }, tick(ms) { now += ms; }};
}
const rejects = (promise, code) => assert.rejects(promise, error => error.message === code);

test('only exact authenticated owner authorization creates an operation; raw approval flags do not execute', async () => {
 const f = fixture(), plan = previewYouTubeChange(f.data, {type: 'video.visibility', videoId: 'video1', privacyStatus: 'unlisted'});
 const input = {operationId: 'fixture-operation-001', plan, planHash: plan.planHash, ownerConfirmed: true, authorizationRef: 'Exact fixture approval'};
 await rejects(f.access.authorize(input, {kind: 'worker', scopes: ['youtube.read', 'command.manage']}), 'youtube_owner_authorization_required');
 await rejects(f.access.authorize({...input, ownerConfirmed: false}, owner), 'youtube_exact_authorization_required');
 await rejects(f.access.authorize({...input, plan: {...plan, after: {privacyStatus: 'private'}}}, owner), 'youtube_plan_invalid');
 await rejects(f.access.authorize({...input, planHash: 'wrong'}, owner), 'youtube_authorized_plan_mismatch');
 await rejects(f.access.execute({operationId: input.operationId, approved: true}, owner), 'youtube_operation_not_found');
 assert.equal(f.writes.length, 0); assert.equal((await f.store.read()).record, null);
});
test('timestamp-only refresh executes the exact originally approved hash and verifies actual final state', async () => {
 const f = fixture(), input = await f.authorize();
 f.data.retrievedAt = '2026-01-01T00:01:00Z';
 const fresh = previewYouTubeChange(f.data, {type: 'video.visibility', videoId: 'video1', privacyStatus: 'unlisted'});
 assert.notEqual(fresh.planHash, input.planHash);
 const result = await f.access.execute(input, owner);
 assert.equal(result.operation.status, 'COMPLETED'); assert.equal(result.operation.independentlyVerified, true);
 assert.equal(result.readbackVerified, true); assert.equal(result.operation.plan.planHash, input.planHash); assert.equal(f.writes.length, 1);
 assert.equal((await f.store.read()).record.activeOperationId, null);
 const repeated = await f.access.execute(input, owner); assert.equal(repeated.idempotent, true); assert.equal(f.writes.length, 1);
});
test('current ETag, metadata and playlist order drift block the request before any provider mutation', async () => {
 for (const change of ['etag', 'status', 'order']) {
  const f = fixture(), input = await f.authorize(change === 'order' ? {type: 'playlist.add', playlistId: 'list', videoId: 'video2'} : undefined);
  if (change === 'etag') f.data.videos[0].etag = 'changed';
  if (change === 'status') f.data.videos[0].status.embeddable = true;
  if (change === 'order') f.data.playlists[0].items.push({id: 'external', etag: 'e', contentDetails: {videoId: 'video2'}});
  await rejects(f.access.execute(input, owner), 'youtube_plan_state_changed'); assert.equal(f.writes.length, 0);
 }
});
test('unchanged visibility plans persist NOOP and never consume a provider write', async () => {
 const f = fixture(), input = await f.authorize({type: 'video.visibility', videoId: 'video1', privacyStatus: 'public'});
 const result = await f.access.execute(input, owner);
 assert.equal(result.operation.status, 'NOOP'); assert.equal(result.operation.independentlyVerified, true); assert.equal(f.writes.length, 0);
});
test('expired authorizations and mismatched execution hashes do not send a request', async () => {
 const f = fixture(), input = await f.authorize();
 await rejects(f.access.execute({...input, planHash: 'another'}, owner), 'youtube_authorized_plan_mismatch');
 await rejects(f.access.execute({operationId: input.operationId}, owner), 'youtube_authorized_plan_mismatch');
 f.tick(900000); await rejects(f.access.execute(input, owner), 'youtube_authorization_expired'); assert.equal(f.writes.length, 0);
});
test('authorization expiring during awaited inventory cannot reserve or dispatch a write', async () => {
 const f = fixture(), input = await f.authorize(); f.tick(899999);
 const access = createYouTubeExecutor({...f.config, inventory: async () => { f.tick(2); return f.config.inventory(); }});
 await rejects(access.execute(input, owner), 'youtube_authorization_expired');
 assert.equal(f.writes.length, 0); assert.equal((await f.store.read()).record.activeOperationId, null);
});
test('authorization expiring during reservation persistence releases only the unsent operation', async () => {
 const backing = memory(); let f;
 const store = {...backing, save: async (record, rev) => {
  const saved = await backing.save(record, rev);
  if (Object.values(record.operations).some(op => op.status === 'MUTATING')) f.tick(2);
  return saved;
 }};
 f = fixture({store}); const input = await f.authorize(); f.tick(899999);
 const result = await f.access.execute(input, owner);
 assert.equal(f.writes.length, 0); assert.equal(result.operation.status, 'REJECTED');
 assert.equal(result.operation.error, 'youtube_authorization_expired'); assert.equal((await backing.read()).record.activeOperationId, null);
});
test('a slow reservation save cannot start a write after its bounded dispatch preparation window', async () => {
 const backing = memory(); let f;
 const store = {...backing, save: async (record, rev) => {
  const saved = await backing.save(record, rev);
  if (Object.values(record.operations).some(op => op.status === 'MUTATING')) f.tick(30001);
  return saved;
 }};
 f = fixture({store}); const input = await f.authorize();
 const result = await f.access.execute(input, owner);
 assert.equal(result.operation.status, 'REJECTED'); assert.equal(result.operation.error, 'youtube_dispatch_window_expired'); assert.equal(f.writes.length, 0);
});
test('reconciliation cannot release a live provider request or discard its eventual receipt', async () => {
 let release, entered; const gate = new Promise(resolve => { release = resolve; }), dispatched = new Promise(resolve => { entered = resolve; });
 const f = fixture({mutate: async (plan, apply) => { apply(plan); entered(); await gate; return {httpStatus: 200, id: 'new-member'}; }});
 const input = await f.authorize({type: 'playlist.add', playlistId: 'list', videoId: 'video2'});
 const running = f.access.execute(input, owner); await dispatched;
 try {
  const reconciliation = await createYouTubeExecutor(f.config).reconcile(input, owner);
  assert.equal(reconciliation.inFlight, true); assert.equal(reconciliation.operation.status, 'MUTATING');
  assert.equal((await f.store.read()).record.activeOperationId, input.operationId);
  const other = await f.authorize(undefined, 'fixture-operation-002');
  await rejects(f.access.execute(other, owner), 'youtube_execution_in_progress');
 } finally { release(); }
 const result = await running;
 assert.equal(result.operation.status, 'COMPLETED'); assert.equal(result.operation.providerReceipt.id, 'new-member');
 assert.equal(f.writes.length, 1);
});
test('durable reservation allows at most one provider call across concurrent executors and restarts', async () => {
 const f = fixture(), input = await f.authorize(), second = createYouTubeExecutor(f.config);
 const results = await Promise.allSettled([f.access.execute(input, owner), second.execute(input, owner)]);
 assert.equal(results.filter(result => result.status === 'fulfilled').length, 1); assert.equal(f.writes.length, 1);
 const afterRestart = await createYouTubeExecutor(f.config).execute(input, owner);
 assert.equal(afterRestart.operation.status, 'COMPLETED'); assert.equal(f.writes.length, 1);
});
test('lost provider response is not replayed; independent reconciliation can confirm an applied change', async () => {
 const f = fixture({mutate: async (plan, apply) => { apply(plan); throw Error('private-provider-token'); }}), input = await f.authorize();
 const result = await f.access.execute(input, owner);
 assert.equal(result.operation.status, 'UNKNOWN'); assert.equal(JSON.stringify(result).includes('private-provider-token'), false);
 const restarted = createYouTubeExecutor(f.config), repeated = await restarted.execute(input, owner);
 assert.equal(repeated.reconciliationRequired, true); assert.equal(f.writes.length, 1);
 const reconciled = await restarted.reconcile(input, owner);
 assert.equal(reconciled.operation.status, 'COMPLETED'); assert.equal(reconciled.operation.reconciliation, 'intended_state_observed');
 assert.equal(f.writes.length, 1); assert.equal((await f.store.read()).record.activeOperationId, null);
});
test('observing unchanged or diverged state after uncertainty never permits a blind replay or a new operation', async () => {
 const f = fixture({mutate: async () => { throw Error('timeout'); }}), input = await f.authorize();
 await f.access.execute(input, owner);
 const other = await f.authorize(undefined, 'fixture-operation-002');
 const read = await f.access.reconcile(input, owner);
 assert.equal(read.operation.status, 'UNKNOWN'); assert.equal(read.operation.reconciliation, 'before_state_observed_no_replay');
 await rejects(f.access.execute(other, owner), 'youtube_execution_in_progress');
 f.data.videos[0].status.embeddable = true;
 const diverged = await f.access.reconcile(input, owner);
 assert.equal(diverged.operation.reconciliation, 'state_diverged_no_replay'); assert.equal(f.writes.length, 1);
});
test('successful provider result with failed receipt persistence is recovered by read-only reconciliation', async () => {
 const backing = memory(); let failReceipt = true;
 const store = {...backing, save: async (record, rev) => {
  if (failReceipt && Object.values(record.operations).some(op => op.status === 'VERIFYING')) throw Error('private-storage-failure');
  return backing.save(record, rev);
 }};
 const f = fixture({store}), input = await f.authorize();
 await assert.rejects(f.access.execute(input, owner));
 assert.equal((await backing.read()).record.operations[input.operationId].status, 'MUTATING'); assert.equal(f.writes.length, 1);
 failReceipt = false;
 const deferred = await createYouTubeExecutor(f.config).reconcile(input, owner);
 assert.equal(deferred.inFlight, true); assert.equal(deferred.operation.status, 'MUTATING');
 f.tick(60001);
 const result = await createYouTubeExecutor(f.config).reconcile(input, owner);
 assert.equal(result.operation.status, 'COMPLETED'); assert.equal(f.writes.length, 1);
});
test('late actual receipts are retained without clearing a newer channel reservation', async () => {
 const backing = memory(); let intercept = false, first, second;
 const store = {...backing, read: async selector => {
  if (intercept && !selector) {
   intercept = false; const state = await backing.read();
   state.record.operations[first.operationId].status = 'COMPLETED';
   state.record.operations[first.operationId].independentlyVerified = true;
   state.record.operations[second.operationId].status = 'MUTATING'; state.record.activeOperationId = second.operationId;
   await backing.save(state.record, state.rev);
  }
  return backing.read(selector);
 }};
 const f = fixture({store, mutate: async (plan, apply) => { apply(plan); intercept = true; return {httpStatus: 200, id: 'actual-late-response'}; }});
 first = await f.authorize(); second = await f.authorize(undefined, 'fixture-operation-002');
 const result = await f.access.execute(first, owner);
 assert.equal(result.operation.status, 'COMPLETED'); assert.equal(result.operation.providerReceipt.id, 'actual-late-response');
 assert.equal((await backing.read()).record.activeOperationId, second.operationId); assert.equal(f.writes.length, 1);
});
test('a missing saved-revision readback prevents the only provider call', async () => {
 const backing = memory(); let corrupt = false;
 const store = {...backing, read: async selector => corrupt && selector ? {record: null, rev: 'wrong'} : backing.read(selector)};
 const f = fixture({store}), input = await f.authorize(); corrupt = true;
 await rejects(f.access.execute(input, owner), 'youtube_operation_write_unverified'); assert.equal(f.writes.length, 0);
});
test('known provider rejection persists a terminal receipt and never retries that authorization', async () => {
 const f = fixture({mutate: async () => { throw new YouTubeExecutionError(409, 'youtube_provider_state_changed'); }}), input = await f.authorize();
 const result = await f.access.execute(input, owner);
 assert.equal(result.operation.status, 'REJECTED'); assert.equal((await f.store.read()).record.activeOperationId, null);
 await f.access.execute(input, owner); assert.equal(f.writes.length, 1);
});
test('a provider acceptance without the exact independent result is UNKNOWN, not a completed cleanup', async () => {
 const f = fixture({mutate: async () => ({httpStatus: 200, id: 'video1'})}), input = await f.authorize();
 const result = await f.access.execute(input, owner);
 assert.equal(result.operation.status, 'UNKNOWN'); assert.equal(result.operation.independentlyVerified, false);
 assert.equal(result.operation.error, 'youtube_result_not_verified'); assert.equal(result.operation.providerReceipt.id, 'video1');
 assert.equal((await f.store.read()).record.activeOperationId, input.operationId); assert.equal(f.writes.length, 1);
});
test('different operation IDs cannot race around the durable channel reservation', async () => {
 const f = fixture(), first = await f.authorize(), second = await f.authorize(undefined, 'fixture-operation-002');
 await Promise.allSettled([f.access.execute(first, owner), createYouTubeExecutor(f.config).execute(second, owner)]);
 assert.equal(f.writes.length, 1);
});
test('playlist insert and remove verify complete exact order, not a video-presence flag', async () => {
 const f = fixture(), added = await f.authorize({type: 'playlist.add', playlistId: 'list', videoId: 'video2', position: 0});
 const result = await f.access.execute(added, owner);
 assert.equal(result.operation.status, 'COMPLETED'); assert.equal(f.data.playlists[0].items[0].id, 'new-member');
 assert.equal(youTubeResultMatches(f.data, result.operation.plan, {id: 'a-different-member'}), false);
 f.data.playlists[0].items.reverse(); assert.equal(youTubeResultMatches(f.data, result.operation.plan), false); f.data.playlists[0].items.reverse();
 const removed = await f.authorize({type: 'playlist.remove', playlistId: 'list', itemId: 'new-member'}, 'fixture-operation-002');
 assert.equal((await f.access.execute(removed, owner)).operation.status, 'COMPLETED'); assert.equal(f.data.playlists[0].items.length, 1);
});

const response = (data, status = 200) => new Response(JSON.stringify(data), {status});
function providerFixture(options = {}) {
 const data = snapshot(), calls = [], store = options.store || memory(), operationStore = memory();
 const channel = {...data.channel, contentDetails: {relatedPlaylists: {uploads: 'uploads'}}};
 const request = async (input, init) => {
  const url = new URL(input); calls.push({url, init});
  if (url.hostname === 'oauth2.googleapis.com') return response({access_token: 'access-secret', refresh_token: 'refresh-secret', scope: YOUTUBE_SCOPE, expires_in: 3600});
  const resource = url.pathname.split('/').at(-1);
  if (init.method === 'GET' && options.onRead) await options.onRead(resource);
  if (init.method !== 'GET') {
   if (options.mutate) return options.mutate(url, init, data);
   if (init.method === 'PUT') { const body = JSON.parse(init.body); data.videos[0].status = {...data.videos[0].status, ...body.status}; return response({id: body.id, etag: 'new'}); }
   if (init.method === 'POST') { const {snippet} = JSON.parse(init.body); data.playlists[0].items.splice(snippet.position, 0, {id: 'inserted', etag: 'inserted-etag', contentDetails: {videoId: snippet.resourceId.videoId}}); return response({id: 'inserted', snippet}); }
   data.playlists[0].items = data.playlists[0].items.filter(item => item.id !== url.searchParams.get('id')); return new Response(null, {status: 204});
  }
  if (resource === 'channels') return response({items: [channel]});
  if (resource === 'videos') return response({items: data.videos});
  if (resource === 'playlists') return response({items: data.playlists.map(({items, ...list}) => list)});
  if (resource === 'channelSections') return response({items: []});
  if (resource === 'playlistItems') return response({items: url.searchParams.get('playlistId') === 'uploads' ? data.videos.map(v => ({id: 'upload-' + v.id, contentDetails: {videoId: v.id}})) : data.playlists[0].items});
  throw Error('Unexpected fixture');
 };
 const config = {key: 'k'.repeat(32), clientId: 'fixture', clientSecret: 'fixture-secret', expectedChannelId: CHANNEL, store, operationStore, request, ...options.config};
 const access = createYouTubeAccess(config);
 return {access, data, calls, config};
}
test('the actual HTTP adapter rechecks approval and dispatch deadlines after an awaited token-store read', async () => {
 for (const [start, delay, expected] of [[899999, 2, 'youtube_authorization_expired'], [0, 30001, 'youtube_dispatch_window_expired']]) {
 let now = Date.parse('2026-01-01T00:00:00Z'), enabled = false, advanceNextGrantRead = false; const backing = memory();
 const f = providerFixture({config: {clock: () => now}, store: {...backing, read: async selector => {
  if (advanceNextGrantRead) { advanceNextGrantRead = false; now += delay; } return backing.read(selector);
 }}, onRead: async resource => { if (enabled && resource === 'channelSections') advanceNextGrantRead = true; }});
 const pending = await f.access.begin(); await f.access.finish({state: pending.state, cookie: pending.state, code: 'fixture'});
 const plan = await f.access.preview({type: 'video.visibility', videoId: 'video1', privacyStatus: 'unlisted'});
 const input = {operationId: 'adapter-expiry-operation', planHash: plan.planHash};
 await f.access.authorize({...input, plan, ownerConfirmed: true, authorizationRef: 'Exact fixture'}, owner);
 now += start; enabled = true;
 const result = await f.access.execute(input, owner);
 assert.equal(result.operation.status, 'REJECTED'); assert.equal(result.operation.error, expected);
 assert.equal(f.calls.filter(call => call.url.hostname === 'www.googleapis.com' && call.init.method !== 'GET').length, 0);
 }
});
test('real access adapter sends only allowlisted exact requests, preserves writable video fields and validates independent state', async () => {
 const f = providerFixture(), pending = await f.access.begin(); await f.access.finish({state: pending.state, cookie: pending.state, code: 'fixture'});
 f.data.videos[0].status.publicStatsViewable = false; f.data.videos[0].status.selfDeclaredMadeForKids = false; f.data.videos[0].status.containsSyntheticMedia = true;
 for (const [index, change] of [
  {type: 'video.visibility', videoId: 'video1', privacyStatus: 'unlisted'},
  {type: 'playlist.add', playlistId: 'list', videoId: 'video2', position: 0},
  {type: 'playlist.remove', playlistId: 'list', itemId: 'inserted'},
 ].entries()) {
  const plan = await f.access.preview(change), input = {operationId: 'adapter-operation-00' + index, planHash: plan.planHash};
  await f.access.authorize({...input, plan, ownerConfirmed: true, authorizationRef: 'Exact fixture'}, owner);
  assert.equal((await f.access.execute(input, owner)).operation.status, 'COMPLETED');
 }
 const writes = f.calls.filter(call => call.url.hostname === 'www.googleapis.com' && call.init.method !== 'GET');
 assert.deepEqual(writes.map(call => call.init.method), ['PUT', 'POST', 'DELETE']);
 const body = JSON.parse(writes[0].init.body);
 assert.deepEqual(body, {id: 'video1', status: {privacyStatus: 'unlisted', embeddable: false, license: 'creativeCommon', publicStatsViewable: false, selfDeclaredMadeForKids: false, containsSyntheticMedia: true}});
 assert.equal(writes[0].init.headers['if-match'], 'v1'); assert.equal(writes[2].init.headers['if-match'], 'inserted-etag');
 assert.equal(writes[1].url.searchParams.get('part'), 'snippet'); assert.equal(writes[2].url.searchParams.get('id'), 'inserted');
 assert.ok(writes.every(call => call.init.redirect === 'error'));
 const receipt = await f.access.operation('adapter-operation-000', owner);
 assert.equal(JSON.stringify(receipt).includes('access-secret'), false); assert.equal(JSON.stringify(receipt).includes('refresh-secret'), false);
});
test('HTTP 5xx and malformed acceptance bodies remain uncertain without leaking provider details or replaying', async () => {
 for (const mutate of [async () => response({error: {message: 'private-provider-token'}}, 503),
  async () => new Response('not-json', {status: 200})]) {
  const f = providerFixture({mutate}), pending = await f.access.begin();
  await f.access.finish({state: pending.state, cookie: pending.state, code: 'fixture'});
  const plan = await f.access.preview({type: 'video.visibility', videoId: 'video1', privacyStatus: 'unlisted'});
  const input = {operationId: 'adapter-operation-unknown', planHash: plan.planHash};
  await f.access.authorize({...input, plan, ownerConfirmed: true, authorizationRef: 'Exact fixture'}, owner);
  const result = await f.access.execute(input, owner); assert.equal(result.operation.status, 'UNKNOWN');
  assert.equal(JSON.stringify(result).includes('private-provider-token'), false);
  await createYouTubeAccess(f.config).execute(input, owner);
  assert.equal(f.calls.filter(call => call.url.hostname === 'www.googleapis.com' && call.init.method !== 'GET').length, 1);
 }
});
test('mutation routes require owner and CSRF binding before parsing an exact authorization', async () => {
 let actor = null, calls = 0;
 const access = {origin: 'https://example.test', authorize: async () => { calls++; return {operation: {status: 'AUTHORIZED'}}; }};
 const route = createYouTubeRoute({access, authenticate: () => actor});
 const call = async (path, method = 'POST', body = '{}', headers = {}) => {
  const req = Readable.from([body]); req.method = method; req.headers = headers;
  const res = {writeHead(status) { this.status = status; }, end(body) { this.body = body; }};
  await route(req, res, new URL(path, access.origin)); return res;
 };
 assert.equal((await call('/api/gs-youtube/execute')).status, 401);
 actor = {kind: 'worker', auth: 'bearer', scopes: ['youtube.read']}; assert.equal((await call('/api/gs-youtube/authorize')).status, 403);
 actor = {kind: 'owner', auth: 'cookie'}; assert.equal((await call('/api/gs-youtube/authorize')).status, 403);
 const headers = {origin: access.origin, 'x-gs-command': '1', 'content-type': 'application/json'};
 assert.equal((await call('/api/gs-youtube/authorize', 'POST', '{}', {...headers, origin: 'https://foreign.test'})).status, 403);
 assert.equal((await call('/api/gs-youtube/authorize', 'POST', '{}', {...headers, 'content-type': 'text/plain'})).status, 415);
 assert.equal((await call('/api/gs-youtube/authorize', 'POST', 'bad', headers)).status, 400);
 assert.equal((await call('/api/gs-youtube/authorize', 'POST', 'x'.repeat(65537), headers)).status, 413);
 assert.equal((await call('/api/gs-youtube/authorize', 'GET', '', headers)).status, 405);
 assert.equal(calls, 0); assert.equal((await call('/api/gs-youtube/authorize', 'POST', '{}', headers)).status, 200); assert.equal(calls, 1);
});
