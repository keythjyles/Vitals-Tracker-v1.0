import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications, createCommunicationsStore, COMMS_PATH} from './gs-comms-store.mjs';
import {CommandError} from './gs-command.mjs';
import {INITIATIVE_SMS} from './gs-initiative.mjs';

const fixedNow = Date.parse('2026-12-10T20:00:00.000Z');
const grant = {id: 'initiative-auth-fixture-0001', rev: '1', participantId: 'levi', name: 'Participant Fixture',
 phone: '(202) 555-0123', agree: true, version: INITIATIVE_SMS.version};
function fixture() {
 let data = emptyCommunications(), revision = 1, sends = 0;
 data.contacts.keyth.phone = '+12025550199'; data.contacts.keyth.smsConsent = true;
 data.sms = {provider: 'clicksend', username: 'fixture', apiKey: 'not-a-live-key', from: '+18005551234', enabled: true};
 const store = {async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, rev) { if (rev !== String(revision)) throw new CommandError(409, 'communications_reload_required'); data = structuredClone(next); return String(++revision); },
  async update(change) { const current = await store.read(), next = await change(current.data); return next ? {data: next, rev: await store.save(next, current.rev)} : current; }};
 const options = {store, clock: () => fixedNow, authenticate: req => req.headers.actor,
  gmail: {isConfigured: async () => false}, smsProvider: () => ({async verify() {}, async send() { sends++; return {status: 'ACCEPTED', id: 'fixture-sms-' + sends}; },
   async history() { return {messages: [{direction: 'in', from: '+12025550123', to: '+18005551234', message_id: 'fixture-stop', body: 'STOP'}], hasMore: false}; }})};
 return {store, options, route: createCommunications(options).route, sends: () => sends};
}
async function invoke(route, path, body, actor = {kind: 'owner'}) {
 const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]); req.method = body === undefined ? 'GET' : 'POST'; req.headers = {actor};
 let status, value; const res = {writeHead(code) { status = code; }, end(bytes) { value = bytes; }};
 await route(req, res, new URL('/api/gs-comms' + path, 'https://gs-previewlock-api.onrender.com'));
 return {status, body: JSON.parse(value)};
}

test('participant consent requires a real unchecked-to-agreed action and exact terms; saving sends nothing', async () => {
 const f = fixture(), before = await f.store.read();
 for (const change of [{agree: false}, {agree: 'true'}, {version: 'older-terms'}, {participantId: 'someone-else'}, {phone: ''}, {name: ''}]) {
  const r = await invoke(f.route, '/initiative/authorize', {...grant, ...change}); assert.equal(r.status, 400);
  assert.deepEqual(await f.store.read(), before);
 }
 const r = await invoke(f.route, '/initiative/authorize', {...grant, at: '1900-01-01T00:00:00Z'});
 assert.equal(r.status, 200); assert.equal(r.body.readbackVerified, true); assert.equal(r.body.initiative.status, 'AUTHORIZED');
 const saved = (await f.store.read()).data, record = saved.initiative.smsAuthorizations[0];
 assert.equal(record.phone, '+12025550123'); assert.equal(record.at, new Date(fixedNow).toISOString());
 assert.equal(record.text, INITIATIVE_SMS.text); assert.deepEqual(record.scope, INITIATIVE_SMS.scope);
 assert.equal(record.source, 'participant-on-owner-browser'); assert.equal(record.identityEvidence, 'typed-name-and-checkbox-self-attestation');
 assert.deepEqual(saved.contacts.keyth, before.data.contacts.keyth); assert.deepEqual(saved.contacts.timmy, before.data.contacts.timmy);
 assert.deepEqual(saved.sms, before.data.sms); assert.deepEqual(saved.messages, []); assert.equal(f.sends(), 0);
});

test('private authorization routes reject public/worker access and stale or conflicting writes', async () => {
 const f = fixture();
 for (const actor of [null, {kind: 'worker', scopes: ['command.write']}]) {
  for (const path of ['/initiative', '/initiative/authorize']) {
   const r = await invoke(f.route, path, path.endsWith('authorize') ? grant : undefined, actor);
   assert.ok([401, 403].includes(r.status)); assert.equal(JSON.stringify(r.body).includes('202'), false);
  }
 }
 assert.equal((await invoke(f.route, '/initiative/authorize', {...grant, phone: '+12025550199'})).body.error, 'duplicate_phone');
 await invoke(f.route, '/initiative/authorize', grant);
 assert.equal((await invoke(f.route, '/initiative/authorize', {...grant, phone: '+12025550124'})).body.error, 'authorization_id_conflict');
 assert.equal((await invoke(f.route, '/initiative/authorize', {...grant, id: 'initiative-auth-fixture-0002'})).status, 409);
 assert.equal((await f.store.read()).data.initiative.smsAuthorizations.length, 1);
});

test('authorization survives restart and repeated saves without reprompting; pause and old retries cannot reenable SMS', async () => {
 const f = fixture(); await invoke(f.route, '/initiative/authorize', grant);
 const route = createCommunications(f.options).route;
 const retry = await invoke(route, '/initiative/authorize', grant); assert.equal(retry.body.idempotent, true);
 const current = await f.store.read(); assert.equal(current.data.initiative.smsAuthorizations.length, 1);
 assert.equal((await invoke(route, '/initiative/pause', {rev: current.rev, authorizationId: grant.id})).body.initiative.status, 'PAUSED');
 const replay = await invoke(route, '/initiative/authorize', grant); assert.equal(replay.body.initiative.active, false);
 const latest = await f.store.read();
 const blocked = await invoke(route, '/send', {id: 'initiative-message-blocked', rev: latest.rev, recipients: ['levi'], channels: ['sms'], text: 'Fixture'});
 assert.equal(blocked.body.error, 'recipient_sms_consent_required'); assert.equal(f.sends(), 0);
});

test('covered messages use saved consent without new approval fields; incoming STOP defeats old consent retries', async () => {
 const f = fixture(); await invoke(f.route, '/initiative/authorize', grant);
 for (const id of ['initiative-message-first', 'initiative-message-second']) {
  const current = await f.store.read();
  const r = await invoke(f.route, '/send', {id, rev: current.rev, recipients: ['levi'], channels: ['sms'], text: 'Fixture encouragement'});
  assert.equal(r.status, 200);
 }
 assert.equal(f.sends(), 2);
 await invoke(f.route, '/sync', {});
 assert.equal((await invoke(f.route, '/initiative')).body.initiative.status, 'PAUSED');
 await invoke(f.route, '/initiative/authorize', grant);
 assert.equal((await invoke(f.route, '/initiative')).body.initiative.active, false);
 const current = await f.store.read();
 await invoke(f.route, '/send', {id: 'initiative-message-after-stop', rev: current.rev, recipients: ['levi'], channels: ['sms'], text: 'Fixture'});
 assert.equal(f.sends(), 2);
});

test('a forged contact boolean is insufficient and ordinary settings cannot replace a participant authorization', async () => {
 const f = fixture(); await invoke(f.route, '/initiative/authorize', grant);
 let current = await f.store.read(); const before = structuredClone(current.data.contacts.levi);
 const updated = await invoke(f.route, '/settings', {rev: current.rev, contacts: {...current.data.contacts, levi: {...before, phone: '+12025550124'}}, sms: {...current.data.sms}});
 assert.equal(updated.status, 200); assert.deepEqual((await f.store.read()).data.contacts.levi, before);
 current = await f.store.read(); current.data.contacts.levi.phone = '+12025550124'; await f.store.save(current.data, current.rev);
 current = await f.store.read();
 const r = await invoke(f.route, '/send', {id: 'initiative-forged-destination', rev: current.rev, recipients: ['levi'], channels: ['sms'], text: 'Fixture'});
 assert.equal(r.body.error, 'recipient_sms_consent_required'); assert.equal(f.sends(), 0);
});

test('exact consent is retained encrypted with verified bytes and loads after a storage-instance restart', async () => {
 let sealed, rev = 0; const versions = new Map();
 const request = async (url, init) => {
  const arg = JSON.parse(init.headers['dropbox-api-arg']);
  if (url.endsWith('/download')) {
   const body = arg.path.startsWith('rev:') ? versions.get(arg.path.slice(4)) : sealed;
   return body ? new Response(body, {headers: {'dropbox-api-result': JSON.stringify({rev: String(rev)})}}) :
    new Response(JSON.stringify({error: {'.tag': 'path', path: {'.tag': 'not_found'}}}), {status: 409});
  }
  sealed = init.body; versions.set(String(++rev), sealed);
  return new Response(JSON.stringify({rev: String(rev), path_lower: COMMS_PATH.toLowerCase(), size: Buffer.byteLength(sealed)}));
 };
 const config = {env: {GS_COMMAND_SESSION_KEY: 'fixture-only-secret'}, request};
 const store = createCommunicationsStore(async () => 'fixture-only-token', config);
 const route = createCommunications({store, clock: () => fixedNow, authenticate: req => req.headers.actor}).route;
 assert.equal((await invoke(route, '/initiative/authorize', {...grant, rev: null})).status, 200);
 assert.equal(sealed.includes('Participant Fixture'), false); assert.equal(sealed.includes('+12025550123'), false);
 const restarted = createCommunicationsStore(async () => 'fixture-only-token', config);
 const record = (await restarted.read()).data.initiative.smsAuthorizations[0];
 assert.equal(record.text, INITIATIVE_SMS.text); assert.equal(record.id, grant.id); assert.equal(record.phone, '+12025550123');
});


test('a pause after durable reservation blocks the pending provider dispatch', async () => {
 const f = fixture(); await invoke(f.route, '/initiative/authorize', grant);
 const originalSave = f.store.save;
 f.store.save = async (next, rev) => {
  const savedRev = await originalSave(next, rev);
  if (next.messages.some(item => item.id === 'initiative-pause-in-flight' && item.receipts.some(receipt => receipt.status === 'SENDING'))) {
   const current = await f.store.read(); current.data.contacts.levi.smsConsent = false;
   await originalSave(current.data, current.rev);
  }
  return savedRev;
 };
 const current = await f.store.read();
 const r = await invoke(f.route, '/send', {id: 'initiative-pause-in-flight', rev: current.rev, recipients: ['levi'], channels: ['sms'], text: 'Fixture'});
 assert.equal(r.status, 200); assert.equal(r.body.message.receipts[0].status, 'REJECTED');
 assert.equal(f.sends(), 0); assert.equal((await f.store.read()).data.contacts.levi.smsConsent, false);
});


test('owner-reported participant approval is recorded honestly without impersonating a participant click', async () => {
 const f = fixture();
 const r = await invoke(f.route, '/initiative/authorize', {...grant, approvalSource: 'owner-reported-participant-approval', approvalReference: 'Synthetic owner reports participant approved'});
 assert.equal(r.status, 200); const a = r.body.initiative.authorization;
 assert.equal(a.source, 'owner-reported-participant-approval'); assert.equal(a.identityEvidence, 'owner-report-of-participant-approval');
 assert.equal(a.reportedBy, 'Keyth'); assert.equal(a.approvalReference, 'Synthetic owner reports participant approved'); assert.equal(f.sends(), 0);
});
