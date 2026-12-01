import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Readable} from 'node:stream';
import {createYouTubeAccess, createYouTubeRoute, createYouTubeStore, previewYouTubeChange, YOUTUBE_SCOPE, YouTubeError} from './gs-youtube.mjs';

const CHANNEL = 'UC' + 'A'.repeat(22), OTHER = 'UC' + 'B'.repeat(22);
const clone = value => structuredClone(value);
const response = (body, status = 200, headers) => new Response(JSON.stringify(body), {status, headers});
function memory() {
 let record = null, rev = null, next = 0;
 return {async read() { return {record: clone(record), rev}; },
  async save(value, expected) { if (expected !== rev) throw new YouTubeError(409, 'youtube_storage_conflict'); record = clone(value); return rev = String(++next); }};
}
function fixture(options = {}) {
 const store = options.store || memory(), calls = []; let now = Date.parse('2026-01-01T00:00:00Z');
 const channel = {id: CHANNEL, snippet: {title: 'Fixture channel'}, contentDetails: {relatedPlaylists: {uploads: 'uploads'}}};
 const request = async (input, init) => {
  const url = new URL(input); calls.push({url, init});
  if (options.request) { const supplied = await options.request(url, init); if (supplied) return supplied; }
  if (url.hostname === 'oauth2.googleapis.com') return response({access_token: 'access-fixture', refresh_token: 'refresh-fixture', scope: YOUTUBE_SCOPE, expires_in: 3600});
  if (url.pathname.endsWith('/channels')) return response({items: [channel]});
  if (url.pathname.endsWith('/playlistItems')) return response({items: []});
  if (url.pathname.endsWith('/playlists')) return response({items: []});
  if (url.pathname.endsWith('/channelSections')) return response({items: []});
  throw Error('Unexpected fixture request');
 };
 const config = {key: 'k'.repeat(32), clientId: 'fixture-client', clientSecret: 'fixture-secret', expectedChannelId: CHANNEL,
  store, request, clock: () => now, ...options.config};
 const access = createYouTubeAccess(config);
 return {access, store, calls, config, channel, tick: milliseconds => { now += milliseconds; }};
}
async function connect(f) { const pending = await f.access.begin(); await f.access.finish({state: pending.state, cookie: pending.state, code: 'code-fixture'}); return pending; }
const rejects = (promise, code) => assert.rejects(promise, error => error instanceof YouTubeError && error.message === code);

test('missing configuration is explicit and performs no provider calls', async () => {
 const f = fixture({config: {key: undefined}});
 assert.equal((await f.access.status()).state, 'configuration_missing');
 await rejects(f.access.begin(), 'youtube_configuration_missing'); assert.equal(f.calls.length, 0);
});
test('unsafe callback origin is rejected', () => {
 for (const origin of ['http://example.test', 'https://user:pass@example.test', 'https://example.test/path', 'https://example.test/?secret=x']) {
  assert.throws(() => createYouTubeAccess({origin}), /youtube_origin_invalid/);
 }
});
test('one management grant uses PKCE, offline access and the registered callback', async () => {
 const f = fixture(), pending = await f.access.begin(), url = new URL(pending.url), data = await f.store.read();
 assert.equal(url.searchParams.get('scope'), YOUTUBE_SCOPE);
 assert.equal(url.searchParams.get('access_type'), 'offline');
 assert.equal(url.searchParams.get('include_granted_scopes'), 'false');
 assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
 assert.equal(url.searchParams.get('redirect_uri'), 'https://gs-previewlock-api.onrender.com/oauth/google/callback');
 assert.equal(data.record.pending.stateHash, createHash('sha256').update(pending.state).digest('hex'));
 assert.equal(JSON.stringify(data).includes(pending.state), false);
 assert.equal(f.calls.length, 0);
});
test('wrong browser binding, expiry and replay cannot exchange an authorization code', async () => {
 const f = fixture(), p = await f.access.begin();
 await rejects(f.access.finish({state: p.state, cookie: 'wrong', code: 'code'}), 'youtube_oauth_state_invalid');
 assert.equal(f.calls.length, 0); f.tick(600001);
 await rejects(f.access.finish({state: p.state, cookie: p.state, code: 'code'}), 'youtube_oauth_state_expired');
 assert.equal(f.calls.length, 0);
 const g = fixture(), prior = await connect(g), count = g.calls.length;
 await rejects(g.access.finish({state: prior.state, cookie: prior.state, code: 'code'}), 'youtube_oauth_state_expired');
 assert.equal(g.calls.length, count);
});
test('pending OAuth survives a process restart without storing plaintext verifier', async () => {
 const f = fixture(), p = await f.access.begin();
 const restarted = createYouTubeAccess(f.config);
 await restarted.finish({state: p.state, cookie: p.state, code: 'code'});
 const tokenCall = f.calls.find(c => c.url.hostname === 'oauth2.googleapis.com');
 const verifier = tokenCall.init.body.get('code_verifier');
 assert.equal(createHash('sha256').update(verifier).digest('base64url'), new URL(p.url).searchParams.get('code_challenge'));
 const saved = JSON.stringify(await f.store.read());
 assert.equal(saved.includes(verifier), false); assert.equal(saved.includes('refresh-fixture'), false);
});
test('wrong channel never replaces an existing verified grant', async () => {
 let wrong = false;
 const f = fixture({request: async url => wrong && url.pathname.endsWith('/channels') ? response({items: [{id: OTHER}]}) : null});
 await connect(f); const previous = (await f.store.read()).record.connection; wrong = true;
 const p = await f.access.begin();
 await rejects(f.access.finish({state: p.state, cookie: p.state, code: 'code'}), 'youtube_wrong_channel');
 assert.equal((await f.store.read()).record.connection, previous);
});
test('insufficient scope and absent offline refresh grant fail explicitly', async () => {
 for (const [tokens, expected] of [
  [{scope: 'https://www.googleapis.com/auth/youtube.readonly', refresh_token: 'x'}, 'youtube_management_scope_missing'],
  [{scope: YOUTUBE_SCOPE}, 'youtube_offline_grant_missing'],
 ]) {
  const f = fixture({request: async url => url.hostname === 'oauth2.googleapis.com' ? response({access_token: 'a', expires_in: 3600, ...tokens}) : null});
  const p = await f.access.begin(); await rejects(f.access.finish({state: p.state, cookie: p.state, code: 'code'}), expected);
 }
});
test('failed pending-state persistence cannot start consent or exchange a code', async () => {
 const f = fixture({store: {read: async () => ({record: null, rev: null}), save: async () => { throw Error('private upstream detail'); }}});
 await rejects(f.access.begin(), 'youtube_storage_write_unverified'); assert.equal(f.calls.length, 0);
});
test('CAS conflict consumes a callback at most once', async () => {
 const f = fixture(), p = await f.access.begin(), restarted = createYouTubeAccess(f.config);
 const results = await Promise.allSettled([f.access, restarted].map(access => access.finish({state: p.state, cookie: p.state, code: 'code'})));
 assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
 assert.equal(f.calls.filter(c => c.url.hostname === 'oauth2.googleapis.com').length, 1);
});
test('encrypted token tampering and wrong encryption key fail closed', async () => {
 const f = fixture(); await connect(f);
 const state = await f.store.read(); state.record.connection = (state.record.connection[0] === 'A' ? 'B' : 'A') + state.record.connection.slice(1);
 await f.store.save(state.record, state.rev);
 await rejects(f.access.status(), 'youtube_authorization_invalid');
 const g = fixture(); await connect(g);
 await rejects(createYouTubeAccess({...g.config, key: 'z'.repeat(32)}).status(), 'youtube_authorization_invalid');
});
test('refresh is reused after restart and concurrent refresh requests coalesce', async () => {
 const f = fixture(); await connect(f); f.calls.length = 0;
 const restarted = createYouTubeAccess(f.config);
 await Promise.all([restarted.inventory(), restarted.inventory()]);
 assert.equal(f.calls.filter(c => c.url.hostname === 'oauth2.googleapis.com').length, 1);
 for (const c of f.calls) assert.equal(c.init.redirect, 'error');
 assert.ok(f.calls.filter(c => c.url.hostname === 'www.googleapis.com').every(c => c.init.method === 'GET'));
 const status = await restarted.status(); assert.equal(status.liveVerified, false); assert.equal(status.requestedPermission, 'management');
 assert.equal(JSON.stringify(status).includes('refresh-fixture'), false);
});
test('rotated refresh token is durably sealed before restart', async () => {
 let refresh = false;
 const f = fixture({request: async (url, init) => {
  if (url.hostname !== 'oauth2.googleapis.com') return null;
  refresh = init.body.get('grant_type') === 'refresh_token';
  return response({access_token: 'a', refresh_token: refresh ? 'rotated-fixture' : 'original-fixture', scope: YOUTUBE_SCOPE, expires_in: 3600});
 }});
 await connect(f); await createYouTubeAccess(f.config).inventory(); assert.equal(refresh, true);
 assert.equal(JSON.stringify(await f.store.read()).includes('rotated-fixture'), false);
 const restarted = createYouTubeAccess(f.config); await restarted.inventory();
 assert.equal(f.calls.filter(c => c.url.hostname === 'oauth2.googleapis.com').at(-1).init.body.get('refresh_token'), 'rotated-fixture');
});
test('inventory exhausts pages, retains duplicate membership and marks missing video details', async () => {
 const item = (id, videoId) => ({id, etag: 'etag-' + id, contentDetails: {videoId}, snippet: {playlistId: 'list'}});
 const f = fixture({request: async url => {
  const resource = url.pathname.split('/').at(-1), q = url.searchParams;
  if (resource === 'playlistItems' && q.get('playlistId') === 'uploads') return response(q.has('pageToken') ? {items: [item('upload2', 'video2')]} : {items: [item('upload1', 'video1')], nextPageToken: 'page2'});
  if (resource === 'videos') return response({items: [{id: 'video1', snippet: {channelId: CHANNEL}, status: {privacyStatus: 'public'}}]});
  if (resource === 'playlists') return response({items: [{id: 'list', snippet: {channelId: CHANNEL}}]});
  if (resource === 'playlistItems') return response({items: [item('member1', 'video1'), item('member2', 'video1')]});
  return null;
 }});
 await connect(f); const snapshot = await f.access.inventory();
 assert.equal(snapshot.complete, false); assert.equal(snapshot.paginationExhausted, true);
 assert.deepEqual(snapshot.missingVideoIds, ['video2']);
 assert.deepEqual(snapshot.playlists[0].duplicateVideoIds, ['video1']);
 assert.equal(snapshot.playlists[0].items.length, 2);
});
test('wrong-channel inventory data and pagination cycles are rejected', async () => {
 const f = fixture({request: async url => url.pathname.endsWith('/playlists') ? response({items: [{id: 'x', snippet: {channelId: OTHER}}]}) : null});
 await connect(f); await rejects(f.access.inventory(), 'youtube_inventory_channel_mismatch');
 const g = fixture({request: async url => url.pathname.endsWith('/playlistItems') ? response({items: [], nextPageToken: 'repeat'}) : null});
 await connect(g); await rejects(g.access.inventory(), 'youtube_pagination_invalid');
});
test('provider enablement and revocation errors are actionable without leaking provider detail', async () => {
 let disabled = false;
 const f = fixture({request: async url => disabled && url.pathname.endsWith('/channels') ? response({error: {errors: [{reason: 'accessNotConfigured'}], message: 'secret-provider-message'}}, 403) : null});
 await connect(f); disabled = true; await rejects(f.access.inventory(), 'youtube_api_not_enabled');
 let revoked = false;
 const g = fixture({request: async url => revoked && url.hostname === 'oauth2.googleapis.com' ? response({error: 'invalid_grant', error_description: 'private-account-detail'}, 400) : null});
 await connect(g); revoked = true; await rejects(createYouTubeAccess(g.config).inventory(), 'youtube_consent_required');
});

function res() { return {writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.body = body; }}; }
test('route authentication, owner-only connection and cookie CSRF guards are enforced', async () => {
 const f = fixture(); let actor = null;
 const route = createYouTubeRoute({access: f.access, authenticate: () => actor});
 const call = async (path, method = 'GET', headers = {}) => { const out = res(); await route({method, headers}, out, new URL(path, f.access.origin)); return out; };
 assert.equal((await call('/api/gs-youtube/status')).status, 401);
 actor = {kind: 'worker', scopes: ['command.read']}; assert.equal((await call('/api/gs-youtube/status')).status, 403);
 actor = {kind: 'worker', scopes: ['youtube.read']}; assert.equal((await call('/api/gs-youtube/status')).status, 200);
 assert.equal((await call('/api/gs-youtube/connect', 'POST')).status, 403);
 actor = {kind: 'owner', auth: 'cookie'}; assert.equal((await call('/api/gs-youtube/connect', 'POST')).status, 403);
 const connected = await call('/api/gs-youtube/connect', 'POST', {origin: f.access.origin, 'x-gs-command': '1'});
 assert.equal(connected.status, 200); assert.match(connected.headers['set-cookie'], /Secure; HttpOnly; SameSite=Lax/);
 assert.equal((await call('/api/gs-youtube/connect')).status, 405);
 assert.equal((await call('/api/gs-youtube/inventory', 'DELETE')).status, 405);
 assert.equal(await route({method: 'GET', headers: {}}, res(), new URL('/api/unrelated', f.access.origin)), false);
});
test('callback namespaces preserve other Google flows and never return credentials', async () => {
 const f = fixture(), p = await f.access.begin(), route = createYouTubeRoute({access: f.access, authenticate: () => null});
 assert.equal(await route({method: 'GET', headers: {}}, res(), new URL('/oauth/google/callback?state=gs-command.other', f.access.origin)), false);
 const out = res(), u = new URL('/oauth/google/callback', f.access.origin); u.searchParams.set('state', p.state); u.searchParams.set('code', 'code');
 await route({method: 'GET', headers: {cookie: '__Host-gs-youtube-state=' + p.state}}, out, u);
 assert.equal(out.status, 303); assert.equal(out.headers.location, '/command/?youtube=connected');
 assert.equal(out.body, undefined);
 assert.match(out.headers['set-cookie'], /Max-Age=0/);
});

test('disabled API callback consumes pending state, preserves prior grant and redirects without one-time data', async () => {
 let disabled = false;
 const f = fixture({request: async url => disabled && url.pathname.endsWith('/channels') ? response({error: {
  errors: [{reason: 'accessNotConfigured'}], message: 'private-provider-detail'}}, 403) : null});
 await connect(f); const previous = (await f.store.read()).record.connection;
 disabled = true; const p = await f.access.begin(), route = createYouTubeRoute({access: f.access, authenticate: () => null});
 const out = res(), url = new URL('/oauth/google/callback', f.access.origin);
 url.searchParams.set('state', p.state); url.searchParams.set('code', 'one-time-private-code');
 await route({method: 'GET', headers: {cookie: '__Host-gs-youtube-state=' + p.state}}, out, url);
 assert.equal(out.status, 303); assert.equal(out.headers.location, '/command/?youtube=youtube_api_not_enabled');
 assert.equal((await f.store.read()).record.pending, null);
 assert.equal((await f.store.read()).record.connection, previous);
 assert.match(out.headers['set-cookie'], /Max-Age=0/);
 const rendered = JSON.stringify(out);
 for (const secret of [p.state, 'one-time-private-code', 'private-provider-detail', 'access-fixture', 'refresh-fixture']) assert.equal(rendered.includes(secret), false);
 const count = f.calls.length;
 await rejects(f.access.finish({state: p.state, cookie: p.state, code: 'one-time-private-code'}), 'youtube_oauth_state_expired');
 assert.equal(f.calls.length, count);
});

test('callback redirects allowlist classifications and conceal unexpected error text', async () => {
 for (const [error, expected] of [
  [new YouTubeError(403, 'youtube_wrong_channel'), 'youtube_wrong_channel'],
  [new YouTubeError(403, 'youtube_management_scope_missing'), 'youtube_management_scope_missing'],
  [new YouTubeError(400, 'youtube_oauth_state_expired'), 'youtube_oauth_state_expired'],
  [new YouTubeError(502, 'youtube_storage_write_unverified'), 'youtube_storage_write_unverified'],
  [new YouTubeError(502, 'sensitive-unexpected-provider-text'), 'youtube_authorization_failed'],
  [Error('private-token-details'), 'youtube_authorization_failed'],
 ]) {
  const route = createYouTubeRoute({access: {finish: async () => {throw error;}}, authenticate: () => null});
  const out = res();
  await route({method: 'GET', headers: {}}, out, new URL('https://example.test/oauth/google/callback?state=gs-youtube.private&code=private-code'));
  assert.equal(out.status, 303); assert.equal(out.headers.location, '/command/?youtube=' + expected);
  assert.equal(out.body, undefined); assert.match(out.headers['set-cookie'], /Max-Age=0/);
  for (const secret of ['sensitive-unexpected-provider-text', 'private-token-details', 'gs-youtube.private', 'private-code']) assert.equal(JSON.stringify(out).includes(secret), false);
 }
});

test('preview HTTP route rejects wrong origins, invalid JSON and oversized inputs before reading inventory', async () => {
 const f = fixture(); let calls = 0, actor = {kind: 'owner', auth: 'cookie'};
 const access = {...f.access, preview: async input => { calls++; return {requiresApproval: true, executionImplemented: false, input}; }};
 const route = createYouTubeRoute({access, authenticate: () => actor});
 async function call(body, headers = {}) {
  const req = Readable.from([body]); req.method = 'POST'; req.headers = headers;
  const out = res(); await route(req, out, new URL('/api/gs-youtube/preview', access.origin)); return out;
 }
 const headers = {origin: access.origin, 'x-gs-command': '1', 'content-type': 'application/json'};
 assert.equal((await call('{}', {...headers, origin: 'https://foreign.example'})).status, 403);
 assert.equal((await call('broken', headers)).status, 400);
 assert.equal((await call('x'.repeat(16385), headers)).status, 413);
 assert.equal((await call('{}', {...headers, 'content-type': 'text/plain'})).status, 415);
 assert.equal(calls, 0);
 actor = {kind: 'worker', auth: 'bearer', scopes: ['youtube.read']};
 const out = await call('{"type":"playlist.add"}', {'content-type': 'application/json'});
 assert.equal(out.status, 200); assert.equal(JSON.parse(out.body).executionImplemented, false); assert.equal(calls, 1);
});

const snapshot = () => ({complete: true, paginationExhausted: true, channelId: CHANNEL, channel: {id: CHANNEL}, retrievedAt: '2026-01-01T00:00:00Z',
 videos: [{id: 'video1', etag: 'v1', snippet: {channelId: CHANNEL}, status: {privacyStatus: 'public', embeddable: false, license: 'creativeCommon'}},
  {id: 'video2', etag: 'v2', snippet: {channelId: CHANNEL}, status: {privacyStatus: 'private'}}],
 playlists: [{id: 'list', snippet: {channelId: CHANNEL}, items: [{id: 'member1', etag: 'm1', contentDetails: {videoId: 'video1'}}]}]});
test('change previews preserve unrelated video status and expose exact playlist changes', () => {
 const data = snapshot(), original = clone(data);
 const visibility = previewYouTubeChange(data, {type: 'video.visibility', videoId: 'video1', privacyStatus: 'unlisted'});
 assert.deepEqual(visibility.after, {privacyStatus: 'unlisted', embeddable: false, license: 'creativeCommon'});
 assert.equal(visibility.requiresApproval, true); assert.equal(visibility.executionImplemented, false);
 assert.equal(visibility.planHash.length, 64); assert.deepEqual(data, original);
 const add = previewYouTubeChange(data, {type: 'playlist.add', playlistId: 'list', videoId: 'video2', position: 0});
 assert.equal(add.after[0].videoId, 'video2'); assert.equal(add.after[1].itemId, 'member1');
 const remove = previewYouTubeChange(data, {type: 'playlist.remove', playlistId: 'list', itemId: 'member1'});
 assert.equal(remove.after.length, 0); assert.equal(remove.target.videoId, 'video1');
});
test('previews reject incomplete snapshots, foreign assets, duplicates and scheduled visibility changes', () => {
 assert.throws(() => previewYouTubeChange({...snapshot(), complete: false}, {}), /snapshot_incomplete/);
 assert.throws(() => previewYouTubeChange(snapshot(), {type: 'playlist.add', playlistId: 'list', videoId: 'video1'}), /already_in_playlist/);
 assert.throws(() => previewYouTubeChange(snapshot(), {type: 'playlist.add', playlistId: 'foreign', videoId: 'video2'}), /not_owned/);
 assert.throws(() => previewYouTubeChange(snapshot(), {type: 'video.visibility', videoId: 'foreign', privacyStatus: 'public'}), /not_owned/);
 const data = snapshot(); data.videos[0].status.publishAt = '2027-01-01T00:00:00Z';
 assert.throws(() => previewYouTubeChange(data, {type: 'video.visibility', videoId: 'video1', privacyStatus: 'public'}), /explicit_plan/);
});

test('Dropbox store uses guarded writes, readback verification and safe errors', async () => {
 let body = null, rev = null, conflict = false; const calls = [];
 const request = async (url, init) => {
  calls.push({url, init}); assert.equal(init.redirect, 'error');
  if (url.endsWith('/download')) return body === null ? response({error: {'.tag': 'path', path: {'.tag': 'not_found'}}}, 409) : new Response(body, {headers: {'dropbox-api-result': JSON.stringify({rev, path_lower: '/grill sergeant/youtube connection.json', size: Buffer.byteLength(body)})}});
  if (conflict) return response({}, 409);
  const args = JSON.parse(init.headers['Dropbox-API-Arg']);
  if (rev) assert.deepEqual(args.mode, {'.tag': 'update', update: rev}); else assert.equal(args.mode, 'add');
  assert.equal(args.autorename, false); assert.equal(args.strict_conflict, true);
  body = init.body; rev = 'rev' + calls.length; return response({rev, path_lower: '/grill sergeant/youtube connection.json', size: Buffer.byteLength(body)});
 };
 const store = createYouTubeStore(async () => 'dropbox-fixture-token', request);
 assert.deepEqual(await store.read(), {record: null, rev: null});
 const saved = await store.save({schema: 1}, null); assert.equal((await store.read()).rev, saved);
 assert.equal(JSON.parse(calls.find(c => c.url.endsWith('/download') && JSON.parse(c.init.headers['Dropbox-API-Arg']).path.startsWith('rev:')).init.headers['Dropbox-API-Arg']).path, 'rev:' + saved);
 await store.save({schema: 1, next: true}, saved);
 conflict = true; await rejects(store.save({}, rev), 'youtube_storage_conflict');
 const failed = createYouTubeStore(async () => { throw Error('secret-token'); }, request);
 await rejects(failed.read(), 'youtube_storage_unavailable');
});

test('missing or unrelated granted scopes cannot retain a management connection', async () => {
 for (const scope of [undefined, YOUTUBE_SCOPE + ' https://www.googleapis.com/auth/drive']) {
  const f = fixture({request: async url => url.hostname === 'oauth2.googleapis.com' ? response({access_token: 'a', refresh_token: 'r', expires_in: 3600, ...(scope ? {scope} : {})}) : null});
  const pending = await f.access.begin();
  await rejects(f.access.finish({state: pending.state, cookie: pending.state, code: 'code'}), scope ? 'youtube_unexpected_scope' : 'youtube_management_scope_missing');
  assert.equal((await f.store.read()).record.connection, null);
 }
});

test('Dropbox receipts and independent revision bytes must match the exact grant path', async () => {
 const path = '/grill sergeant/youtube connection.json';
 for (const mode of ['path', 'size', 'revision', 'bytes']) {
  let body;
  const request = async (url, init) => {
   if (url.endsWith('/upload')) { body = init.body; return response({rev: 'saved', size: Buffer.byteLength(body), path_lower: mode === 'path' ? '/different.json' : path}); }
   const arg = JSON.parse(init.headers['Dropbox-API-Arg']); assert.equal(arg.path, 'rev:saved');
   return new Response(mode === 'bytes' ? '{"different":true}' : body, {headers: {'dropbox-api-result': JSON.stringify({rev: mode === 'revision' ? 'other' : 'saved', path_lower: path, size: mode === 'size' ? 1 : Buffer.byteLength(body)})}});
  };
  const store = createYouTubeStore(async () => 'fixture', request);
  await assert.rejects(store.save({schema: 1}, null), error => error instanceof YouTubeError && /youtube_storage_/.test(error.message));
 }
});
