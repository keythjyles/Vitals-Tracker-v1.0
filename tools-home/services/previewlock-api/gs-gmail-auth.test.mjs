import test from 'node:test';
import assert from 'node:assert/strict';
import {createGsMailboxAuth, GMAIL_SCOPES} from './gs-gmail-auth.mjs';
import {createGsGmail, GS_MAILBOX} from './gs-gmail.mjs';
const env = {PREVIEWLOCK_SETUP_KEY: 'fixture-server-key', GOOGLE_OAUTH_CLIENT_ID: 'fixture-client', GOOGLE_OAUTH_CLIENT_SECRET: 'fixture-secret',
 GOOGLE_DRIVE_REFRESH_TOKEN: 'fixture-drive-grant-never-used'};
function response() { return {status: null, headers: {}, body: '', writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.body = body || ''; }}; }
function fixture() {
 let current = null, serial = 0, email = GS_MAILBOX, scopes = GMAIL_SCOPES.join(' '), refreshToken = 'fixture-mail-refresh', writes = 0, resets = 0, profileResponse = null;
 const files = new Map(), calls = [], exchanges = [];
 const request = async (url, options) => {
  calls.push(url);
  if (url.includes('oauth2.googleapis.com/token')) {
   exchanges.push(Object.fromEntries(options.body));
   return Response.json({access_token: 'fixture-mail-access', refresh_token: refreshToken, scope: scopes, expires_in: 3600});
  }
  if (url.endsWith('/profile')) return profileResponse ? profileResponse() : Response.json({emailAddress: email});
  if (url.includes('create_folder_v2')) return Response.json({id: 'fixture-folder'});
  const arg = JSON.parse(options.headers['dropbox-api-arg']);
  if (url.includes('/download')) {
   const rev = arg.path.startsWith('rev:') ? arg.path.slice(4) : current;
   if (!files.has(rev)) return Response.json({error: {'.tag': 'path', path: {'.tag': 'not_found'}}}, {status: 409});
   return new Response(files.get(rev), {headers: {'dropbox-api-result': JSON.stringify({rev})}});
  }
  if ((arg.mode['.tag'] === 'add' && current !== null) || (arg.mode['.tag'] === 'update' && arg.mode.update !== current)) return Response.json({error: 'fixture-conflict'}, {status: 409});
  current = 'r' + ++serial; writes++; files.set(current, options.body);
  return Response.json({rev: current, size: Buffer.byteLength(options.body), path_lower: arg.path.toLowerCase()});
 };
 const settings = {env, request, getToken: async () => 'fixture-dropbox-token', authenticate: () => ({kind: 'owner'}),
  gmail: {isConfigured: async () => false, reset() { resets++; }}};
 const create = overrides => createGsMailboxAuth({...settings, ...overrides});
 const auth = create();
 async function start(instance = auth, headers = {}) {
  const res = response(); await instance.route({method: 'GET', headers}, res, new URL('https://fixture.test/oauth/gs-gmail/start'));
  return res;
 }
 async function callback(started, instance = auth, cookie = started.headers['set-cookie']?.split(';')[0]) {
  const res = response(), state = new URL(started.headers.location).searchParams.get('state');
  await instance.route({method: 'GET', headers: {cookie}}, res, new URL('https://fixture.test/oauth/google/callback?state=' + state + '&code=fixture-code'));
  return res;
 }
 return {request, calls, exchanges, files, auth, create, start, callback, get writes() { return writes; }, get resets() { return resets; },
  set email(value) { email = value; }, set scopes(value) { scopes = value; }, set refreshToken(value) { refreshToken = value; },
  set profileResponse(value) { profileResponse = value; }};
}
test('owner Gmail grant uses minimal scopes, PKCE and existing callback; encrypted private persistence survives restart', async () => {
 const f = fixture(), start = await f.start();
 assert.equal(start.status, 302);
 const query = new URL(start.headers.location).searchParams;
 assert.equal(query.get('scope'), GMAIL_SCOPES.join(' ')); assert.equal(query.get('access_type'), 'offline');
 assert.equal(query.get('redirect_uri'), 'https://gs-previewlock-api.onrender.com/oauth/google/callback');
 assert.equal(query.get('login_hint'), GS_MAILBOX); assert.equal(query.get('code_challenge_method'), 'S256');
 assert.match(start.headers['set-cookie'], /Secure; HttpOnly; SameSite=Lax/);
 const completed = await f.callback(start);
 assert.equal(completed.headers.location, '/command/?mail=connected'); assert.equal(f.writes, 1); assert.equal(f.resets, 1);
 assert.ok(f.exchanges[0].code_verifier);
 assert.doesNotMatch([...f.files.values()].join(''), /fixture-mail-refresh|fixture-secret|fixture-drive-grant/);
 assert.doesNotMatch(completed.body, /fixture-mail-access|fixture-mail-refresh|fixture-secret/);
 assert.deepEqual(await f.create().credentials(), {clientId: 'fixture-client', clientSecret: 'fixture-secret', refreshToken: 'fixture-mail-refresh'});
 assert.equal(f.calls.filter(url => /messages\/send/.test(url)).length, 0);
});
test('Gmail authorization rejects wrong account, broad/missing scopes and missing offline access before storing any grant', async () => {
 for (const configure of [
  f => { f.email = 'kjiles71@gmail.com'; },
  f => { f.scopes = GMAIL_SCOPES[1]; },
  f => { f.scopes = GMAIL_SCOPES.join(' ') + ' https://www.googleapis.com/auth/drive'; },
  f => { f.refreshToken = ''; }
 ]) {
  const f = fixture(); configure(f);
  const done = await f.callback(await f.start());
  assert.notEqual(done.headers.location, '/command/?mail=connected'); assert.equal(f.writes, 0);
 }
});
test('only an authenticated owner may begin a Gmail grant or inspect connection state; no state cookie can be forged', async () => {
 const f = fixture(), anonymous = f.create({authenticate: () => null}), worker = f.create({authenticate: () => ({kind: 'worker'})});
 assert.equal((await f.start(anonymous)).status, 401); assert.equal(f.calls.length, 0);
 const state = response(); await worker.route({method: 'GET', headers: {}}, state, new URL('https://fixture.test/api/gs-mail/connection'));
 assert.equal(state.status, 403); assert.equal(f.calls.length, 0);
 const started = await f.start();
 const rejected = await f.callback(started, f.auth, started.headers['set-cookie'].split(';')[0] + 'x');
 assert.notEqual(rejected.headers.location, '/command/?mail=connected'); assert.equal(f.writes, 0);
 const expired = f.create({clock: () => Date.now() + 700000});
 assert.notEqual((await f.callback(started, expired)).headers.location, '/command/?mail=connected'); assert.equal(f.writes, 0);
});
test('concurrent Gmail authorizations cannot overwrite one another; encrypted grants reject changed keys and client identities', async () => {
 const f = fixture(), first = await f.start(), second = await f.start();
 assert.equal((await f.callback(first)).headers.location, '/command/?mail=connected');
 assert.notEqual((await f.callback(second)).headers.location, '/command/?mail=connected'); assert.equal(f.writes, 1);
 await assert.rejects(f.create({env: {...env, PREVIEWLOCK_SETUP_KEY: 'different-fixture-key'}}).credentials(), /grant_unavailable/);
 await assert.rejects(f.create({env: {...env, GOOGLE_OAUTH_CLIENT_ID: 'different-fixture-client'}}).credentials(), /grant_invalid/);
});
test('mail connector refreshes only the isolated persisted Gmail grant and never exposes it to the browser', async () => {
 const f = fixture(); await f.callback(await f.start());
 const authAfterRestart = f.create(), mailbox = createGsGmail(env, f.request, authAfterRestart.credentials);
 assert.equal(await mailbox.isConfigured(), true);
 assert.equal((await mailbox.profile()).emailAddress, GS_MAILBOX);
 const refresh = f.exchanges.find(x => x.grant_type === 'refresh_token');
 assert.equal(refresh.refresh_token, 'fixture-mail-refresh'); assert.equal(refresh.client_secret, 'fixture-secret');
 assert.ok(f.exchanges.every(x => x.refresh_token !== 'fixture-drive-grant-never-used'));
 const status = response();
 const check = f.create({gmail: mailbox});
 await check.route({method: 'GET', headers: {}}, status, new URL('https://fixture.test/api/gs-mail/connection'));
 assert.equal(JSON.parse(status.body).accountVerified, true);
 assert.doesNotMatch(status.body, /fixture-mail-refresh|fixture-secret|fixture-mail-access/);
});
test('Gmail grant does not report connected when independent readback fails', async () => {
 const f = fixture(), broken = f.create({request: async (url, options) => {
  if (url.includes('/download') && JSON.parse(options.headers['dropbox-api-arg']).path.startsWith('rev:')) return new Response('wrong bytes');
  return f.request(url, options);
 }});
 const done = await f.callback(await f.start(broken), broken);
 assert.notEqual(done.headers.location, '/command/?mail=connected');
 assert.equal(f.resets, 0);
});
test('API activation, access denial and upstream failure are distinguished without saving or leaking credentials', async () => {
 for (const [status, reason, expected] of [[403, 'SERVICE_DISABLED', 'gmail-api-disabled'], [403, 'accessNotConfigured', 'gmail-api-disabled'],
  [403, 'insufficientPermissions', 'gmail-api-denied'], [401, 'authError', 'gmail-access-rejected'], [503, '', 'gmail-api-unavailable']]) {
  const f = fixture();
  f.profileResponse = () => Response.json({error: {message: 'fixture-private-provider-detail', errors: [{reason}],
   details: [{reason, metadata: {secret: 'fixture-private-metadata'}}]}}, {status});
  const done = await f.callback(await f.start());
  assert.equal(done.headers.location, '/command/?mail=' + expected);
  assert.equal(f.writes, 0); assert.equal(f.resets, 0); assert.equal(await f.auth.credentials(), null);
  assert.doesNotMatch(JSON.stringify(done), /fixture-private|fixture-mail-refresh|fixture-mail-access/);
 }
});
