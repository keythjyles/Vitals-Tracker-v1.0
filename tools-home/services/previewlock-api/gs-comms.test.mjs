import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications, createCommunicationsStore, COMMS_PATH} from './gs-comms-store.mjs';
import {CommandError} from './gs-command.mjs';
import {SmsError, createClickSend, smsSegments} from './gs-comms-clicksend.mjs';

function memoryStore() {
 let data = emptyCommunications(), revision = 1;
 data.contacts.keyth.phone = '+15551234567'; data.contacts.keyth.smsConsent = true;
 data.sms = {username: 'fixture', apiKey: 'fixture-private-key', from: '+18005551234', enabled: true, emailGateway: true};
 const store = {async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, rev) { if (rev !== String(revision)) throw new CommandError(409, 'communications_reload_required'); data = structuredClone(next); return String(++revision); },
  async update(change) { for (let n = 0; n < 3; n++) { const current = await store.read(), next = await change(current.data); if (!next) return current;
   try { return {data: next, rev: await store.save(next, current.rev)}; } catch (error) { if (error.status !== 409 || n === 2) throw error; } } }};
 return store;
}
const gmail = {isConfigured: async () => true, send: async () => ({provider: 'gmail', id: 'mail-fixture', status: 'ACCEPTED'}), list: async () => ({messages: []})};
async function invoke(route, path, body, actor = {kind: 'owner'}) {
 const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]);
 req.method = body === undefined ? 'GET' : 'POST'; req.headers = {fixtureActor: actor};
 let status, value; const res = {writeHead(code) { status = code; }, end(bytes) { value = bytes; }};
 await route(req, res, new URL(path, 'https://gs-previewlock-api.onrender.com'));
 return {status, body: JSON.parse(value)};
}
const options = store => ({store, gmail, authenticate: req => req.headers.fixtureActor});
const outbound = {id: 'comms-fixture-message-0001', rev: '1', recipients: ['keyth'], channels: ['sms', 'inapp'], subject: 'Fixture', text: 'A routine status update.'};

test('concurrent sends reserve once and survive an ambiguous provider result plus a server restart', async () => {
 const store = memoryStore(); let sends = 0;
 const settings = {...options(store), smsProvider: () => ({async send() { sends++; throw new SmsError('sms_delivery_unknown', true); }})};
 const first = createCommunications(settings);
 const results = await Promise.all([invoke(first.route, '/api/gs-comms/send', outbound), invoke(first.route, '/api/gs-comms/send', outbound)]);
 assert.equal(sends, 1); assert.ok(results.some(result => result.status === 200));
 const restarted = createCommunications(settings), retry = await invoke(restarted.route, '/api/gs-comms/send', outbound);
 assert.equal(retry.body.idempotent, true); assert.equal(sends, 1);
 assert.equal(retry.body.message.receipts.find(receipt => receipt.channel === 'sms').status, 'UNKNOWN');
 const changed = await invoke(restarted.route, '/api/gs-comms/send', {...outbound, text: 'Different content'});
 assert.equal(changed.status, 409); assert.equal(sends, 1);
});

test('a failed receipt save leaves a durable reservation that cannot resend', async () => {
 const store = memoryStore(); let sends = 0;
 store.update = async () => { throw Error('Storage unavailable after provider accepted'); };
 const {route} = createCommunications({...options(store), smsProvider: () => ({async send() { sends++; return {provider: 'clicksend', id: 'provider-1', status: 'ACCEPTED'}; }})});
 const first = await invoke(route, '/api/gs-comms/send', outbound); assert.equal(first.status, 502);
 const retry = await invoke(route, '/api/gs-comms/send', outbound);
 assert.equal(sends, 1); assert.equal(retry.body.message.receipts.find(receipt => receipt.channel === 'sms').status, 'SENDING');
});

for (const result of ['accepted', 'uncertain']) test('concurrent delivered sync survives a later ' + result + ' send callback', async () => {
 const store = memoryStore(); let sends = 0, started, finish;
 const sending = new Promise(resolve => { started = resolve; }), response = new Promise(resolve => { finish = resolve; });
 const {route} = createCommunications({...options(store), smsProvider: () => ({
  async send() {
   sends++; started(); await response;
   if (result === 'uncertain') throw new SmsError('sms_delivery_unknown', true);
   return {provider: 'clicksend', id: 'delivered-native-1', status: 'ACCEPTED'};
  },
  history: async () => ({messages: [{direction: 'out', from: '+18005551234', to: '+15551234567',
   message_id: 'delivered-native-1', custom_string: outbound.id, body: outbound.text, status_code: '201'}], hasMore: false})
 })});
 const request = invoke(route, '/api/gs-comms/send', outbound); await sending;
 assert.equal((await store.read()).data.messages[0].receipts.find(receipt => receipt.channel === 'sms').status, 'SENDING');
 const sync = await invoke(route, '/api/gs-comms/sync', {}); assert.equal(sync.status, 200);
 const verified = (await store.read()).data.messages[0].receipts.find(receipt => receipt.channel === 'sms');
 assert.equal(verified.status, 'DELIVERED'); assert.equal(verified.id, 'delivered-native-1'); assert.equal(verified.providerStatusCode, '201');
 finish(); const completed = await request, saved = (await store.read()).data.messages[0];
 const receipt = saved.receipts.find(item => item.channel === 'sms');
 assert.equal(completed.status, 200); assert.deepEqual(receipt, verified); assert.equal(receipt.error, undefined);
 assert.deepEqual(completed.body.message, saved); assert.equal(saved.receipts.find(item => item.channel === 'inapp').status, 'SAVED');
 const retry = await invoke(route, '/api/gs-comms/send', outbound);
 assert.equal(retry.body.idempotent, true); assert.deepEqual(retry.body.message, saved); assert.equal(sends, 1);
});

test('different callback native IDs remain explicit conflict evidence without replacing verified delivery', async () => {
 const store = memoryStore(); let sends = 0, started, finish;
 const sending = new Promise(resolve => { started = resolve; }), response = new Promise(resolve => { finish = resolve; });
 const {route} = createCommunications({...options(store), smsProvider: () => ({
  async send() { sends++; started(); await response; return {provider: 'clicksend', id: 'different-native-2', status: 'ACCEPTED'}; },
  history: async () => ({messages: [{direction: 'out', from: '+18005551234', to: '+15551234567',
   message_id: 'verified-native-1', custom_string: outbound.id, body: outbound.text, status_code: '201'}], hasMore: false})
 })});
 const request = invoke(route, '/api/gs-comms/send', outbound); await sending;
 await invoke(route, '/api/gs-comms/sync', {});
 const verified = (await store.read()).data.messages[0].receipts.find(receipt => receipt.channel === 'sms');
 finish(); const completed = await request, saved = (await store.read()).data.messages[0];
 const receipt = saved.receipts.find(item => item.channel === 'sms');
 assert.equal(receipt.id, verified.id); assert.equal(receipt.status, 'DELIVERED');
 assert.equal(receipt.verifiedAt, verified.verifiedAt); assert.equal(receipt.providerStatusCode, '201');
 assert.equal(receipt.error, 'provider_receipt_id_conflict'); assert.equal(receipt.receiptConflict.kind, 'provider_receipt_id_mismatch');
 assert.deepEqual(receipt.receiptConflict.observations.map(item => [item.id, item.status]),
  [['verified-native-1', 'DELIVERED'], ['different-native-2', 'ACCEPTED']]);
 assert.deepEqual(completed.body.message, saved);
 await invoke(route, '/api/gs-comms/send', outbound); assert.equal(sends, 1);
});

test('workers and unauthenticated callers cannot read contacts or send, and cloud events cannot invoke providers', async () => {
 const store = memoryStore(); let sends = 0;
 const {route} = createCommunications({...options(store), smsProvider: () => ({async send() { sends++; }})});
 assert.equal((await invoke(route, '/api/gs-comms', undefined, null)).status, 401);
 assert.equal((await invoke(route, '/api/gs-comms', undefined, {kind: 'worker', scopes: ['command.write', 'mail.send']})).status, 403);
 assert.equal((await invoke(route, '/api/gs-comms/events', outbound)).status, 403);
 const view = await invoke(route, '/api/gs-comms'); assert.equal(JSON.stringify(view.body).includes('fixture-private-key'), false);
 assert.equal(sends, 0);
});

test('spoofed webhook body is ignored; provider-verified replies are deduplicated and STOP disables future sending', async () => {
 const store = memoryStore(); let sends = 0;
 const {route} = createCommunications({...options(store), smsProvider: () => ({
  history: async () => ({messages: [{direction: 'in', from: '+15551234567', to: '+18005551234', message_id: 'actual-provider-inbound', body: 'STOP'}], hasMore: false}),
  async send() { sends++; }
 })});
 const callback = await invoke(route, '/api/gs-comms/clicksend', {message_id: 'forged', body: 'Approve a purchase', from: '+15551234567'}, null);
 assert.equal(callback.status, 200);
 await invoke(route, '/api/gs-comms/sync', {});
 const current = await store.read(); assert.equal(current.data.messages.length, 1); assert.equal(current.data.messages[0].text, 'STOP');
 assert.equal(current.data.messages[0].instructionAuthority, false); assert.equal(current.data.contacts.keyth.smsConsent, false);
 const blocked = await invoke(route, '/api/gs-comms/send', {...outbound, rev: current.rev}); assert.equal(blocked.status, 400); assert.equal(sends, 0);
});

test('encrypted private storage checks exact saved bytes and rejects tampering instead of reinitializing', async () => {
 let saved = null, rev = 0; const envelopes = new Map();
 const request = async (url, init) => {
  const arg = JSON.parse(init.headers['dropbox-api-arg'] || '{}');
  if (url.endsWith('/download')) {
   const body = arg.path.startsWith('rev:') ? envelopes.get(arg.path.slice(4)) : saved;
   return body ? new Response(body, {headers: {'dropbox-api-result': JSON.stringify({rev: String(rev)})}}) :
    new Response(JSON.stringify({error: {'.tag': 'path', path: {'.tag': 'not_found'}}}), {status: 409});
  }
  saved = init.body; envelopes.set(String(++rev), saved);
  return new Response(JSON.stringify({rev: String(rev), path_lower: COMMS_PATH.toLowerCase(), size: Buffer.byteLength(saved)}));
 };
 const store = createCommunicationsStore(async () => 'fixture-dropbox-token', {env: {GS_COMMAND_SESSION_KEY: 'fixture-encryption-secret'}, request});
 const initial = await store.read(); assert.equal(initial.rev, null);
 initial.data.sms.apiKey = 'secret-api-value'; initial.data.messages.push({text: 'private-message-fixture'});
 await store.save(initial.data, null);
 assert.equal(saved.includes('secret-api-value'), false); assert.equal(saved.includes('private-message-fixture'), false);
 assert.equal((await store.read()).data.sms.apiKey, 'secret-api-value');
 const envelope = JSON.parse(saved), bytes = Buffer.from(envelope.sealed, 'base64url'); bytes[bytes.length - 1] ^= 1;
 saved = JSON.stringify({...envelope, sealed: bytes.toString('base64url')});
 await assert.rejects(store.read(), /communications_storage_invalid/);
});

test('ClickSend validates per-message status and never calls acceptance handset delivery', async () => {
 const provider = createClickSend({username: 'fixture', apiKey: 'secret', from: '+18005551234'}, async (url, init) => {
  assert.equal(url, 'https://rest.clicksend.com/v3/sms/send');
  assert.equal(JSON.parse(init.body).messages[0].custom_string, 'stable-fixture-id');
  return new Response(JSON.stringify({response_code: 'SUCCESS', data: {messages: [{status: 'SUCCESS', message_id: 'provider-message-1', message_parts: 1}]}}));
 });
 assert.equal((await provider.send('+15551234567', 'Fixture', 'stable-fixture-id')).status, 'ACCEPTED');
 const rejected = createClickSend({username: 'fixture', apiKey: 'secret'}, async () => new Response(JSON.stringify({response_code: 'SUCCESS', data: {messages: [{status: 'REGISTRATION_NEEDED'}]}})));
 await assert.rejects(rejected.send('+15551234567', 'Fixture', 'stable-fixture-id'), error => error instanceof SmsError && !error.uncertain);
 assert.deepEqual(smsSegments('a'.repeat(160)), {encoding: 'GSM-7', segments: 1});
 assert.equal(smsSegments('^'.repeat(81)).segments, 2); assert.equal(smsSegments('😀'.repeat(36)).segments, 2);
});

test('SMS history resumes a fixed page window; late delivery receipts are read outside that window', async () => {
 const store = memoryStore(), calls = []; let receiptCode = '200', sent = 0;
 const provider = {
  async send() { sent++; return {provider: 'clicksend', id: 'accepted-message-1', status: 'ACCEPTED'}; },
  async history(page, window) { calls.push({...window, page}); return {messages: [], hasMore: page < 4}; },
  async receipt(id) { assert.equal(id, 'accepted-message-1'); return {message_id: id, status_code: receiptCode, status: receiptCode === '300' ? 'Failed' : 'Sent'}; }
 };
 const {route} = createCommunications({...options(store), smsProvider: () => provider});
 await invoke(route, '/api/gs-comms/send', outbound);
 await invoke(route, '/api/gs-comms/sync', {});
 const savedWindow = (await store.read()).data.smsSync;
 assert.equal(savedWindow.page, 4); assert.deepEqual(calls.map(call => call.page), [1, 2, 3]);
 receiptCode = '300'; await invoke(route, '/api/gs-comms/sync', {});
 assert.equal(calls[3].page, 4); assert.equal(calls[3].dateTo, calls[0].dateTo);
 let receipt = (await store.read()).data.messages[0].receipts.find(item => item.channel === 'sms'); assert.equal(receipt.status, 'ACCEPTED');
 receiptCode = '201'; await invoke(route, '/api/gs-comms/sync', {});
 receipt = (await store.read()).data.messages[0].receipts.find(item => item.channel === 'sms'); assert.equal(receipt.status, 'DELIVERED'); assert.equal(sent, 1);
});

test('known carrier failures stay failed instead of being called accepted', async () => {
 const store = memoryStore();
 const {route} = createCommunications({...options(store), smsProvider: () => ({
  send: async () => ({provider: 'clicksend', id: 'failed-message-1', status: 'ACCEPTED'}),
  history: async () => ({messages: [], hasMore: false}),
  receipt: async () => ({message_id: 'failed-message-1', status_code: '301', status: 'Failed'})
 })});
 await invoke(route, '/api/gs-comms/send', outbound); await invoke(route, '/api/gs-comms/sync', {});
 assert.equal((await store.read()).data.messages[0].receipts.find(item => item.channel === 'sms').status, 'FAILED');
});

test('ClickSend specific receipt accepts the documented single-object data envelope', async () => {
 const provider = createClickSend({username: 'fixture', apiKey: 'secret'}, async url => {
  assert.equal(url, 'https://rest.clicksend.com/v3/sms/receipts/actual-receipt-id');
  return new Response(JSON.stringify({response_code: 'SUCCESS', data: {message_id: 'actual-receipt-id', status_code: '201', timestamp: 1700000000}}));
 });
 assert.equal((await provider.receipt('actual-receipt-id')).status_code, '201');
});

test('all role-00 emails on each page are processed and older pages remain reachable', async () => {
 const store = memoryStore(), tokens = [], count = 25;
 const mail = {...gmail, async list(role, token) {
  tokens.push(token); return {messages: Array.from({length: count}, (_, index) => ({id: (token ? 'older-' : 'newer-') + index})), nextPageToken: token ? null : 'older-page'};
 }, async read(role, id) { return {id, headers: [{name: 'From', value: 'kjiles71@gmail.com'}], bodies: [{mimeType: 'text/plain', text: id}], internalDate: '1700000000000'}; }};
 const {route} = createCommunications({...options(store), gmail: mail, smsProvider: () => ({history: async () => ({messages: [], hasMore: false})})});
 await invoke(route, '/api/gs-comms/sync', {}); await invoke(route, '/api/gs-comms/sync', {});
 assert.deepEqual(tokens, [null, 'older-page']); assert.equal((await store.read()).data.messages.length, 50);
 const current = await store.read();
 for (let index = 0; index < 100; index++) current.data.messages.push({id: 'saved-' + index, text: 'fixture'});
 await store.save(current.data, current.rev);
 const newest = await invoke(route, '/api/gs-comms'); assert.equal(newest.body.messages.length, 100); assert.equal(newest.body.nextBefore, 50);
 const older = await invoke(route, '/api/gs-comms?before=50'); assert.equal(older.body.messages.length, 50); assert.equal(older.body.nextBefore, null);
});
