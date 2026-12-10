import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {applyEvent, emptyLedger, createCommandStore, handleCommand, COMMAND_PATH, readJson, commandView} from './gs-command.mjs';
import {principal, createCommandAuth} from './gs-command-auth.mjs';
const owner = {kind: 'owner'};
const id = (n, suffix = 'ABCDEFGH') => 'GS-A' + n + '-20261130T160000000Z-' + suffix;
const worker = (n = 3, suffix, workerType = 'chat') => ({kind: 'worker', sessionId: id(n, suffix), role: String(n).padStart(2, '0'), workerType,
 scopes: ['command.read', 'command.write', 'mail.read', ...(workerType === 'chat' ? ['mail.send'] : [])]});
const a = worker(), b = worker(3, 'ABCDEFGI'), helper = worker(3, 'ABCDEFGJ', 'scheduled');
const register = actor => ({id: 'register-' + actor.sessionId, type: 'register', sessionId: actor.sessionId, role: actor.role, workerType: actor.workerType,
 sessionRef: 'fixture-' + actor.sessionId, label: 'Synthetic session'});
function registered(...actors) { return actors.reduce((state, actor) => applyEvent(state, register(actor), actor), emptyLedger()); }
const assigned = (...actors) => applyEvent(registered(...actors), {id: 'assignment-fixture-01', type: 'assign', task: 'GS-003', ownerId: actors[0].sessionId, reason: 'Fixture assignment'}, owner);
function response() { return {status: null, headers: {}, body: '', writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.body = body || ''; }}; }
function request(method = 'GET', body, headers = {}) { const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]); req.method = method; req.headers = headers; return req; }
function dropbox() {
 const files = new Map(); let current = null, sequence = 0, uploads = 0;
 const reply = (value, status = 200, headers = {}) => new Response(JSON.stringify(value), {status, headers});
 const missing = () => reply({error: {'.tag': 'path', path: {'.tag': 'not_found'}}}, 409);
 const fetcher = async (url, options) => {
  assert.equal(options.headers.authorization, 'Bearer fixture-dropbox');
  if (url.includes('create_folder')) return reply({id: 'folder'});
  const arg = JSON.parse(options.headers['dropbox-api-arg']);
  if (url.includes('/download')) {
   const rev = arg.path.startsWith('rev:') ? arg.path.slice(4) : current;
   if (!files.has(rev)) return missing();
   return new Response(files.get(rev), {headers: {'dropbox-api-result': JSON.stringify({rev})}});
  }
  assert.equal(arg.path, COMMAND_PATH);
  if ((arg.mode['.tag'] === 'add' && current !== null) || (arg.mode['.tag'] === 'update' && arg.mode.update !== current)) return reply({error: 'conflict'}, 409);
  current = 'rev' + ++sequence; files.set(current, options.body); uploads++;
  return reply({rev: current, size: Buffer.byteLength(options.body), path_lower: COMMAND_PATH.toLowerCase()});
 };
 return {fetcher, files, get uploads() { return uploads; }};
}
test('bearer access binds immutable session, role, type and exact scopes; ambiguous/broad keys fail closed', () => {
 const key = 'fixture-worker-credential-00000000001', hash = createHash('sha256').update(key).digest('hex');
 const entry = {tokenHash: hash, sessionId: a.sessionId, role: '03', workerType: 'chat', scopes: ['command.read']};
 const env = {GS_COMMAND_WORKERS_JSON: JSON.stringify([entry])};
 assert.equal(principal('Bearer ' + key, env).sessionId, a.sessionId);
 assert.equal(principal('Bearer ' + key, {}), null);
 assert.equal(principal('Bearer ' + key, {GS_COMMAND_WORKER_03_TOKEN: key}), null);
 assert.equal(principal('Bearer ' + key, {...env, PREVIEWLOCK_SETUP_KEY: key}), null);
 assert.equal(principal('Bearer ' + key, {...env, GS_COMMAND_OWNER_TOKEN: key}), null);
 assert.equal(principal('Bearer ' + key, {GS_COMMAND_WORKERS_JSON: JSON.stringify([entry, entry])}), null);
 assert.equal(principal('Bearer ' + key, {GS_COMMAND_WORKERS_JSON: JSON.stringify([{...entry, workerType: 'scheduled', scopes: ['mail.send']}])}), null);
 assert.equal(principal('Bearer ' + key, {GS_COMMAND_WORKERS_JSON: '{invalid'}), null);
 assert.deepEqual(principal('Bearer ' + key, {GS_COMMAND_WORKERS_JSON: JSON.stringify([{...entry, scopes: ['youtube.read']}])}).scopes, ['youtube.read']);
 assert.equal(principal('Bearer ' + key, {GS_COMMAND_WORKERS_JSON: JSON.stringify([{...entry, scopes: ['youtube.write']}])}), null);
});
test('same-role chats, scheduled and implementation sessions remain distinct; identity cannot be edited or forged', () => {
 let state = registered(a, b, helper);
 assert.equal(Object.keys(state.sessions).length, 3);
 assert.throws(() => applyEvent(state, register(a), b), /event_id_conflict/);
 assert.throws(() => applyEvent(state, {...register(a), id: 'new-registration-0001', role: '04'}, a), /identity_mismatch/);
 assert.throws(() => applyEvent(state, {...register(b), id: 'new-registration-0002', sessionRef: state.sessions[a.sessionId].sessionRef}, b), /immutable_identity/);
 assert.throws(() => applyEvent(state, {...register(helper), id: 'new-registration-0003', sessionId: id(3, 'ABCDEFGK'), sessionRef: state.sessions[a.sessionId].sessionRef}, owner), /invalid_provenance/);
 assert.equal(applyEvent(state, Object.fromEntries(Object.entries(register(a)).reverse()), a), state);
});
test('task ownership requires authorization or a release acknowledged by its recipient', () => {
 let state = assigned(a, b, helper);
 const transfer = {id: 'fixture-transfer-0001', type: 'assign', task: 'GS-003', ownerId: b.sessionId, reason: 'Transfer'};
 assert.throws(() => applyEvent(state, transfer, b), /assignment_denied/);
 assert.throws(() => applyEvent(state, transfer, owner), /invalid_transfer_authorization/);
 assert.throws(() => applyEvent(state, {...transfer, ownerId: helper.sessionId}, owner), /support_only_worker/);
 const handoff = {id: 'fixture-handoff-00001', type: 'handoff', task: 'GS-003', toSessionId: b.sessionId, text: 'Release for continued work'};
 state = applyEvent(state, handoff, a);
 assert.throws(() => applyEvent(state, transfer, b), /assignment_denied/);
 assert.throws(() => applyEvent(state, {id: 'fixture-acknowledge-1', type: 'acknowledge', messageId: handoff.id, text: 'Wrong recipient'}, helper), /not_message_recipient/);
 state = applyEvent(state, {id: 'fixture-acknowledge-2', type: 'acknowledge', messageId: handoff.id, text: 'Handoff accepted'}, b);
 state = applyEvent(state, transfer, b);
 assert.equal(state.tasks['GS-003'].ownerId, b.sessionId);
 assert.equal(state.tasks['GS-003'].history.length, 2);
 assert.equal(state.handoffs[handoff.id].from, a.sessionId);
 assert.throws(() => applyEvent(state, {id: 'fixture-checkin-00001', type: 'checkin', task: 'GS-003', status: 'ACTIVE', text: 'Old owner', nextAction: 'Work'}, a), /not_task_owner/);
});
test('support workers cannot acquire ownership; check-ins preserve actual state, next action and old identities', () => {
 let state = assigned(a, helper);
 const checkin = {id: 'fixture-support-00001', type: 'checkin', task: 'GS-003', status: 'PAUSED', text: 'Support checkpoint', nextAction: 'Wait for next pass'};
 assert.throws(() => applyEvent(state, checkin, helper), /support_only_worker/);
 state = applyEvent(state, {...checkin, supportOnly: true}, helper);
 assert.equal(state.tasks['GS-003'].ownerId, a.sessionId);
 state = applyEvent(state, {id: 'fixture-retire-000001', type: 'retire', sessionId: helper.sessionId, reason: 'Fixture retired'}, helper);
 assert.equal(state.sessions[helper.sessionId].status, 'RETIRED');
 assert.throws(() => applyEvent(state, {...checkin, id: 'fixture-support-00002', supportOnly: true}, helper), /retired_session/);
 assert.throws(() => applyEvent(state, {id: 'fixture-retire-000002', type: 'retire', sessionId: a.sessionId, reason: 'Still owns work'}, owner), /owned_tasks_require_handoff/);
});
test('an old acknowledged release cannot transfer a later assignment of the same task', () => {
 let state = assigned(a, b);
 state = applyEvent(state, {id: 'fixture-handoff-stale', type: 'handoff', task: 'GS-003', toSessionId: b.sessionId, text: 'Old release'}, a);
 state = applyEvent(state, {id: 'fixture-ack-stale-001', type: 'acknowledge', messageId: 'fixture-handoff-stale', text: 'Acknowledged'}, b);
 state = applyEvent(state, {id: 'fixture-reassign-001', type: 'assign', task: 'GS-003', ownerId: a.sessionId, reason: 'Owner reconfirmed after old release'}, owner);
 assert.throws(() => applyEvent(state, {id: 'fixture-old-transfer', type: 'assign', task: 'GS-003', ownerId: b.sessionId, reason: 'Stale release'}, b), /assignment_denied/);
});
test('worker view does not reveal another role mailbox or private message', () => {
 const state = registered(a);
 state.mail.fixture = {mail: {role: '04'}};
 state.events.push({id: 'fixture-mail-0000001', actor: 'owner', at: '', input: {type: 'mail_authorize', operationId: 'fixture'}},
  {id: 'fixture-private-0001', actor: 'owner', at: '', input: {type: 'message', text: 'Private', privateTo: b.sessionId}});
 const view = commandView(state, a);
 assert.equal(Object.keys(view.mail).length, 0); assert.equal(view.events.length, 1);
 assert.equal(state.events.length, 3);
});
test('private Dropbox revisions survive store recreation; exact readback and competing writes are enforced', async () => {
 const db = dropbox(), create = () => createCommandStore(async () => 'fixture-dropbox', db.fetcher);
 const first = await create().read();
 assert.equal(first.rev, null);
 const state = registered(a), rev = await create().save(state, null);
 assert.deepEqual(await create().read(), {ledger: state, rev});
 const next = applyEvent(state, {id: 'fixture-message-00001', type: 'message', text: 'Durable checkpoint'}, a);
 const outcomes = await Promise.allSettled([create().save(next, rev), create().save(next, rev)]);
 assert.equal(outcomes.filter(x => x.status === 'fulfilled').length, 1);
 assert.equal(outcomes.find(x => x.status === 'rejected').reason.message, 'reload_required');
 assert.equal((await create().read()).ledger.events.at(-1).input.text, 'Durable checkpoint');
});
test('storage errors and malformed/legacy ledgers are never treated as an empty new board', async () => {
 for (const [status, value] of [[503, {error: 'not_found'}], [409, {error: 'not_found'}], [200, {schema: 1}]]) {
  const store = createCommandStore(async () => 'fixture-dropbox', async () => new Response(JSON.stringify(value), {status}));
  await assert.rejects(store.read(), /storage/);
 }
 const db = dropbox(), broken = async (url, options) => url.includes('/download') && JSON.parse(options.headers['dropbox-api-arg']).path.startsWith('rev:') ? new Response('wrong bytes') : db.fetcher(url, options);
 await assert.rejects(createCommandStore(async () => 'fixture-dropbox', broken).save(registered(a), null), /readback_failed/);
});
test('HTTP denies unauthorized requests before storage, rejects stale revisions, and retries the same event idempotently', async () => {
 let reads = 0, saves = 0, state = registered(a), rev = 'r1';
 const store = {async read() { reads++; return {ledger: structuredClone(state), rev}; }, async save(next, expected) { saves++; assert.equal(expected, rev); state = structuredClone(next); return rev = 'r2'; }};
 const run = async (actor, body, method = 'POST') => { const res = response(); await handleCommand(request(method, body), res, new URL('https://fixture.test/api/gs-command'), null, {authenticate: () => actor, store}); return res; };
 assert.equal((await run(null, {})).status, 401); assert.equal(reads, 0);
 const event = {id: 'fixture-route-event1', type: 'message', text: 'Saved once'};
 assert.equal((await run(a, {event, rev: 'stale'})).status, 409); assert.equal(saves, 0);
 assert.equal((await run(a, {event, rev: 'r1'})).status, 200);
 const retry = await run(a, {event, rev: 'r1'});
 assert.equal(retry.status, 200); assert.equal(JSON.parse(retry.body).idempotent, true); assert.equal(saves, 1);
 assert.equal((await run(a, {event: {...event, text: 'Different'}, rev: 'r2'})).status, 409);
 store.save = async () => { throw Error('fixture storage failure'); };
 const failed = await run(a, {event: {...event, id: 'fixture-route-event2'}, rev: 'r2'});
 assert.equal(failed.status, 502); assert.equal(JSON.parse(failed.body).persisted, undefined);
});
test('chunked UTF-8 JSON remains intact and oversized requests fail before mutation', async () => {
 const bytes = Buffer.from(JSON.stringify({text: 'é🐔'}));
 const req = Readable.from(Array.from(bytes, byte => Buffer.from([byte])));
 assert.deepEqual(await readJson(req), {text: 'é🐔'});
 await assert.rejects(readJson(Readable.from([Buffer.alloc(100)]), 20), /too_large/);
});
test('owner Google login uses an HttpOnly session, verified account, state cookie, PKCE, and CSRF checks', async () => {
 let email = 'other@example.test', verified = true, now = 1796054400000;
 const env = {PREVIEWLOCK_SETUP_KEY: 'fixture-signing-key', GOOGLE_OAUTH_CLIENT_ID: 'fixture-client', GOOGLE_OAUTH_CLIENT_SECRET: 'fixture-secret'};
 const auth = createCommandAuth({env, clock: () => now, request: async (url, options) => {
  if (url.includes('/token')) { assert.ok(options.body.get('code_verifier')); return Response.json({access_token: 'fixture-oauth'}); }
  return Response.json({email, email_verified: verified});
 }});
 const start = response(); await auth.route(request(), start, new URL('https://fixture.test/oauth/gs-command/start'));
 assert.match(start.headers['set-cookie'], /HttpOnly/); assert.match(start.headers.location, /code_challenge_method=S256/);
 const state = new URL(start.headers.location).searchParams.get('state'), cookie = start.headers['set-cookie'].split(';')[0];
 const callback = async headers => { const res = response(); await auth.route(request('GET', undefined, headers), res, new URL('https://fixture.test/oauth/google/callback?code=fixture&state=' + state)); return res; };
 assert.match((await callback({})).headers.location, /expired/);
 assert.match((await callback({cookie})).headers.location, /wrong-account/);
 email = 'kjiles71@gmail.com'; verified = false; assert.match((await callback({cookie})).headers.location, /wrong-account/);
 verified = true; const success = await callback({cookie});
 assert.equal(success.headers.location, '/command/');
 const ownerCookie = success.headers['set-cookie'][1].split(';')[0];
 assert.equal(auth.authenticate(request('GET', undefined, {cookie: ownerCookie})).kind, 'owner');
 assert.equal(auth.authenticate(request('GET', undefined, {cookie: ownerCookie + 'x'})), null);
 assert.equal(auth.authenticate(request('POST', undefined, {cookie: ownerCookie})), null);
 assert.equal(auth.authenticate(request('POST', undefined, {cookie: ownerCookie, origin: 'https://evil.test', 'x-gs-command': '1'})), null);
 assert.equal(auth.authenticate(request('POST', undefined, {cookie: ownerCookie, origin: 'https://gs-previewlock-api.onrender.com', 'x-gs-command': '1'})).kind, 'owner');
 assert.equal(auth.authenticate(request('GET', undefined, {cookie: ownerCookie, authorization: 'Bearer invalid'})), null);
 assert.equal(createCommandAuth({env,clock:()=>now}).authenticate(request('GET', undefined, {cookie: ownerCookie})).kind, 'owner');
 now += 8 * 86400000; assert.equal(auth.authenticate(request('GET', undefined, {cookie: ownerCookie})), null);
 assert.doesNotMatch(success.body, /fixture-secret|fixture-oauth/);
});
