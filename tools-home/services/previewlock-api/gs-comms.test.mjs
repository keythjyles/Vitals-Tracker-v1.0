import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications, createCommunicationsStore, COMMS_PATH} from './gs-comms-store.mjs';
import {CommandError} from './gs-command.mjs';
import {SmsError, createClickSend, smsSegments} from './gs-comms-clicksend.mjs';
import {createTextbelt} from './gs-comms-textbelt.mjs';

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

test('Textbelt verifies paid credits without sending and rejects the unavailable public/test keys', async () => {
 const requests = [];
 const provider = createTextbelt({apiKey: 'paid-key/fixture'}, async (url, init) => {
  requests.push({url, method: init.method}); assert.equal(init.redirect, 'error');
  return new Response(JSON.stringify({success: true, quotaRemaining: 50}));
 });
 assert.equal(await provider.verify(), true);
 assert.deepEqual(requests, [{url: 'https://textbelt.com/quota/paid-key%2Ffixture', method: 'GET'}]);
 for (const key of ['textbelt', 'textbelt_test', 'paid-key_test']) {
  await assert.rejects(createTextbelt({apiKey: key}, () => { throw Error('must not call provider'); }).verify(), /textbelt_paid_key_required/);
 }
 const rejected = createTextbelt({apiKey: 'sensitive-fixture-key'}, async () =>
  new Response(JSON.stringify({success: false, error: 'echo sensitive-fixture-key'})));
 await assert.rejects(rejected.verify(), error => error.message === 'textbelt_account_unavailable' && !error.message.includes('sensitive'));
});

test('Textbelt sends once with its documented body and preserves rejected versus uncertain outcomes', async () => {
 let calls = 0;
 const provider = createTextbelt({apiKey: 'synthetic-paid-key'}, async (url, init) => {
  calls++; assert.equal(url, 'https://textbelt.com/text'); assert.equal(init.method, 'POST');
  assert.deepEqual(JSON.parse(init.body), {phone: '+15551234567', message: 'Fixture', key: 'synthetic-paid-key', sender: 'Grill Sergeant', replyWebhookUrl: 'https://gs-previewlock-api.onrender.com/api/gs-comms/textbelt-reply', webhookData: 'stable-operation-id'});
  return new Response(JSON.stringify({success: true, textId: 123456, quotaRemaining: 49}));
 });
 assert.deepEqual(await provider.send('+15551234567', 'Fixture', 'stable-operation-id'), {provider: 'textbelt', id: '123456', status: 'ACCEPTED', repliesEnabled: true, quotaRemaining: 49});
 assert.equal(calls, 1);
 for (const result of [{success: false, error: 'No credits'}, {success: true}, {success: true, textId: true}, {success: true, textId: 'bad/id'}]) {
  const p = createTextbelt({apiKey: 'synthetic-paid-key'}, async () => new Response(JSON.stringify(result)));
  await assert.rejects(p.send('+15551234567', 'Fixture', 'stable-operation-id'), error => error instanceof SmsError && error.uncertain === (result.success !== false));
 }
 const timeout = createTextbelt({apiKey: 'synthetic-paid-key'}, async () => { throw Error('network URL and secret'); });
 await assert.rejects(timeout.send('+15551234567', 'Fixture', 'stable-operation-id'), error => error.uncertain && error.message === 'sms_delivery_unknown');
});

test('Textbelt status reads retain carrier evidence without calling SENT or SENDING delivered', async () => {
 const mapping = {DELIVERED: 'DELIVERED', SENT: 'ACCEPTED', SENDING: 'ACCEPTED', FAILED: 'FAILED', UNKNOWN: 'UNKNOWN'};
 for (const [native, status] of Object.entries(mapping)) {
  const provider = createTextbelt({apiKey: 'synthetic-paid-key'}, async (url, init) => {
   assert.equal(url, 'https://textbelt.com/status/123456'); assert.equal(init.method, 'GET');
   return new Response(JSON.stringify({status: native}));
  });
  assert.deepEqual(await provider.receipt('123456'), {message_id: '123456', status, providerStatusCode: native});
 }
});

test('Textbelt preserves bounded private rejection reasons without echoing secrets or authorizing uncertain retries', async () => {
 const key = 'private/fixture-key', phone = '+15551234567', text = 'Private fixture message';
 const reason = 'Sending URLs requires whitelisted permissions. https://textbelt.com/whitelist?key=' + encodeURIComponent(key) +
  ' key=' + key + ' phone=' + phone + ' text=' + text + ' contact=fixture@example.invalid\n' + 'x'.repeat(500);
 for (const status of [200, 400, 429, 503, 408]) {
  let calls = 0;
  const provider = createTextbelt({apiKey: key}, async () => { calls++; return new Response(JSON.stringify({success: false, error: reason}), {status}); });
  await assert.rejects(provider.send(phone, text, 'stable-rejection-diagnostics'), error => {
   assert.equal(error.uncertain, status === 503 || status === 408);
   assert.equal(error.providerHttpStatus, status);
   assert.equal(error.providerReasonCode, 'textbelt_url_permission_required');
   assert.ok(error.providerReason.length <= 300); assert.match(error.providerReason, /whitelisted permissions/);
   for (const secret of [key, encodeURIComponent(key), phone, text, 'fixture@example.invalid', 'https://']) assert.ok(!error.providerReason.includes(secret));
   assert.ok(!/[\r\n]/.test(error.providerReason)); return true;
  });
  assert.equal(calls, 1);
 }
 for (const status of [200, 400]) {
  const provider = createTextbelt({apiKey: key}, async () => new Response(JSON.stringify({success: false, textId: '123456', error: 'Conflicting provider result'}), {status}));
  await assert.rejects(provider.send(phone, text, 'stable-conflicting-response'), error => error.uncertain && error.message === 'sms_delivery_unknown');
 }
 for (const body of ['not JSON', 'null', '{}']) {
  const provider = createTextbelt({apiKey: key}, async () => new Response(body, {status: 400}));
  await assert.rejects(provider.send(phone, text, 'stable-malformed-response'), error => error.uncertain && error.message === 'sms_delivery_unknown');
 }
 const unknown = createTextbelt({apiKey: key}, async () => new Response(JSON.stringify({success: false, error: 'A different reason'})));
 await assert.rejects(unknown.send(phone, text, 'stable-uncategorized-reject'), error => error.providerReason === 'A different reason' && !error.providerReasonCode);
 const overlapping = 'A ' + key + ' message to ' + phone;
 const echo = createTextbelt({apiKey: key}, async () => new Response(JSON.stringify({success: false, error: 'Rejected body: ' + overlapping})));
 await assert.rejects(echo.send(phone, overlapping, 'stable-overlapping-redaction'), error => error.providerReason === 'Rejected body: [redacted]');
});

test('Textbelt rejection diagnostics persist in the private receipt and repeated operation IDs never send again', async () => {
 const store = memoryStore(), current = await store.read();
 current.data.sms.provider = 'textbelt'; const rev = await store.save(current.data, current.rev); let calls = 0;
 const {route} = createCommunications({...options(store), request: async () => {
  calls++; return new Response(JSON.stringify({success: false, error: 'Sending URLs requires whitelisted permissions. key=fixture-private-key'}));
 }});
 const payload = {...outbound, id: 'textbelt-rejected-receipt-0001', rev, channels: ['sms']};
 const sent = await invoke(route, '/api/gs-comms/send', payload); assert.equal(sent.status, 200);
 const receipt = sent.body.message.receipts[0]; assert.equal(receipt.status, 'REJECTED'); assert.equal(receipt.id, undefined);
 assert.equal(receipt.providerReasonCode, 'textbelt_url_permission_required'); assert.equal(receipt.providerHttpStatus, 200);
 assert.ok(!receipt.providerReason.includes('fixture-private-key'));
 const read = await invoke(createCommunications({...options(store)}).route, '/api/gs-comms');
 assert.deepEqual(read.body.messages[0].receipts[0], receipt);
 await invoke(route, '/api/gs-comms/send', payload); assert.equal(calls, 1);
});

test('provider changes require a matching new key and cannot forward a saved secret to the other provider', async () => {
 const store = memoryStore(), verified = [];
 const {route} = createCommunications({...options(store), smsProvider: sms => ({verify: async () => verified.push(structuredClone(sms))})});
 let current = await store.read();
 const body = {rev: current.rev, contacts: current.data.contacts, sms: {provider: 'textbelt', enabled: true}};
 const blocked = await invoke(route, '/api/gs-comms/settings', body);
 assert.equal(blocked.status, 400); assert.equal(blocked.body.error, 'new_account_key_required'); assert.deepEqual(verified, []);
 assert.equal((await store.read()).data.sms.apiKey, 'fixture-private-key');
 const gateway = await invoke(route, '/api/gs-comms/settings', {...body, sms: {...body.sms, apiKey: 'new-paid-fixture', emailGateway: true}});
 assert.equal(gateway.body.error, 'email_to_sms_requires_clicksend'); assert.deepEqual(verified, []);
 const saved = await invoke(route, '/api/gs-comms/settings', {...body, sms: {...body.sms, apiKey: 'new-paid-fixture'}});
 assert.equal(saved.status, 200); assert.equal(verified.length, 1);
 assert.deepEqual(verified[0], {provider: 'textbelt', username: '', apiKey: 'new-paid-fixture', from: ''});
 const view = await invoke(route, '/api/gs-comms');
 assert.equal(view.body.sms.provider, 'textbelt'); assert.equal(view.body.sms.credentialsSaved, true);
 assert.equal(JSON.stringify(view.body).includes('new-paid-fixture'), false);
 current = await store.read();
 const reverse = await invoke(route, '/api/gs-comms/settings', {rev: current.rev, contacts: current.data.contacts,
  sms: {provider: 'clicksend', username: 'fixture', from: '+18005551234', enabled: true}});
 assert.equal(reverse.body.error, 'new_account_key_required'); assert.equal(verified.length, 1);
});

test('legacy journals default to ClickSend while Textbelt sync checks only its own retained native IDs', async () => {
 const store = memoryStore();
 const legacy = await invoke(createCommunications(options(store)).route, '/api/gs-comms');
 assert.equal(legacy.body.sms.provider, 'clicksend');
 let current = await store.read();
 current.data.sms = {provider: 'textbelt', apiKey: 'paid-fixture', username: '', from: '', enabled: true, emailGateway: false};
 current.data.messages.push({id: 'old-clicksend-message', receipts: [{recipient: 'keyth', channel: 'sms', destination: '+15551234567',
  provider: 'clicksend', id: 'old-native-id', status: 'ACCEPTED'}]});
 await store.save(current.data, current.rev);
 let sends = 0, reads = 0, native = 'UNKNOWN';
 const {route} = createCommunications({...options(store), smsProvider: sms => {
  assert.equal(sms.provider, 'textbelt');
  return {send: async () => { sends++; return {provider: 'textbelt', id: '123456', status: 'ACCEPTED'}; },
   history: () => { throw Error('Textbelt must not fetch history'); },
   receipt: async id => { reads++; assert.equal(id, '123456'); return {message_id: id, status: native, providerStatusCode: native}; }};
 }});
 current = await store.read();
 const send = await invoke(route, '/api/gs-comms/send', {...outbound, rev: current.rev}); assert.equal(send.status, 200);
 const sync = await invoke(route, '/api/gs-comms/sync', {});
 assert.equal(sync.body.sms.repliesConnected, true); assert.equal(sync.body.sms.receiptsChecked, 1);
 current = await store.read();
 let receipt = current.data.messages[1].receipts.find(item => item.channel === 'sms');
 assert.equal(receipt.status, 'UNKNOWN'); assert.equal(receipt.provider, 'textbelt'); assert.equal(receipt.id, '123456');
 assert.equal(current.data.messages[0].receipts[0].status, 'ACCEPTED');
 native = 'DELIVERED'; await invoke(route, '/api/gs-comms/sync', {});
 current = await store.read(); receipt = current.data.messages[1].receipts.find(item => item.channel === 'sms');
 assert.equal(receipt.status, 'DELIVERED'); assert.equal(receipt.providerStatusCode, 'DELIVERED');
 await invoke(route, '/api/gs-comms/send', {...outbound, rev: current.rev}); assert.equal(sends, 1);
 const before = reads; await invoke(route, '/api/gs-comms/clicksend', {body: 'untrusted'}, null); assert.equal(reads, before);
 const smtp = await invoke(route, '/api/gs-comms/send', {...outbound, id: 'smtp-must-not-use-textbelt', channels: ['smtp'], rev: current.rev});
 assert.equal(smtp.status, 409); assert.equal(smtp.body.error, 'email_to_sms_not_enabled');
});

test('Textbelt send timeout retains its provider namespace and cannot resend after restart', async () => {
 const store = memoryStore(); let current = await store.read(), sends = 0;
 current.data.sms = {provider: 'textbelt', apiKey: 'paid-fixture', username: '', from: '', enabled: true, emailGateway: false};
 await store.save(current.data, current.rev); current = await store.read();
 const settings = {...options(store), smsProvider: () => ({send: async () => { sends++; throw new SmsError('sms_delivery_unknown', true); }})};
 const first = await invoke(createCommunications(settings).route, '/api/gs-comms/send', {...outbound, rev: current.rev});
 const receipt = first.body.message.receipts.find(item => item.channel === 'sms');
 assert.equal(receipt.provider, 'textbelt'); assert.equal(receipt.status, 'UNKNOWN');
 const replay = await invoke(createCommunications(settings).route, '/api/gs-comms/send', {...outbound, rev: current.rev});
 assert.equal(replay.body.idempotent, true); assert.equal(sends, 1);
});

test('key-only save verifies and locks sanitized state without reading or changing contact drafts or sending', async () => {
 const store = memoryStore(), before = await store.read(); let verifies = 0, sends = 0;
 const {route} = createCommunications({...options(store), smsProvider: config => ({
  async verify() { verifies++; assert.equal(config.provider, 'textbelt'); assert.equal(config.apiKey, 'paid-fixture-key'); },
  async send() { sends++; }
 })});
 const result = await invoke(route, '/api/gs-comms/key', {rev: before.rev, provider: 'textbelt', apiKey: 'paid-fixture-key', replace: true,
  contacts: {keyth: {phone: 'invalid contact draft'}}});
 assert.equal(result.status, 200); assert.equal(result.body.saved, true); assert.equal(result.body.sms.enabled, true);
 assert.equal(result.body.sms.credentialsSaved, true); assert.ok(result.body.sms.verifiedAt);
 assert.equal(JSON.stringify(result.body).includes('paid-fixture-key'), false); assert.equal(verifies, 1); assert.equal(sends, 0);
 const saved = await store.read(); assert.deepEqual(saved.data.contacts, before.data.contacts); assert.deepEqual(saved.data.messages, before.data.messages);
 const keyView = await invoke(createCommunications(options(store)).route, '/api/gs-comms/key');
 assert.deepEqual(Object.keys(keyView.body).sort(), ['rev', 'sms']); assert.equal(keyView.body.sms.credentialsSaved, true);
 assert.equal(JSON.stringify(keyView.body).includes('paid-fixture-key'), false); assert.equal(keyView.body.sms.verifiedAt, result.body.sms.verifiedAt);
});

test('key access is owner-only and replacement requires an explicit unlocked request', async () => {
 const store = memoryStore(); let verifies = 0;
 const {route} = createCommunications({...options(store), smsProvider: () => ({async verify() { verifies++; }})});
 const replacement = {rev: '1', provider: 'textbelt', apiKey: 'replacement-fixture'};
 for (const [actor, code] of [[null, 401], [{kind: 'worker', scopes: ['command.write', 'mail.send']}, 403]]) {
  assert.equal((await invoke(route, '/api/gs-comms/key', undefined, actor)).status, code);
  assert.equal((await invoke(route, '/api/gs-comms/key', {...replacement, replace: true}, actor)).status, code);
 }
 const guarded = await invoke(route, '/api/gs-comms/key', replacement);
 assert.equal(guarded.status, 409); assert.equal(guarded.body.error, 'key_replace_required');
 assert.equal(verifies, 0); assert.equal((await store.read()).data.sms.apiKey, 'fixture-private-key');
});

test('failed or stale key verification retains the saved key and concurrent messages', async () => {
 const store = memoryStore(), before = await store.read();
 let reject = true;
 const {route} = createCommunications({...options(store), smsProvider: () => ({async verify() {
  if (reject) throw new SmsError('textbelt_account_unavailable');
  await store.update(data => { data.messages.push({id: 'concurrent-message', text: 'Preserve this saved message'}); return data; });
 }})});
 const replacement = {rev: '1', provider: 'textbelt', apiKey: 'replacement-fixture', replace: true};
 const denied = await invoke(route, '/api/gs-comms/key', replacement);
 assert.notEqual(denied.status, 200); assert.deepEqual(await store.read(), before);
 reject = false;
 const stale = await invoke(route, '/api/gs-comms/key', replacement);
 assert.equal(stale.status, 409); assert.equal(stale.body.error, 'communications_reload_required');
 const saved = await store.read(); assert.equal(saved.data.sms.apiKey, before.data.sms.apiKey);
 assert.deepEqual(saved.data.contacts, before.data.contacts); assert.equal(saved.data.messages[0].id, 'concurrent-message');
});

test('contact display numbers normalize safely and errors identify the exact recipient field', async () => {
 const store = memoryStore(), {route} = createCommunications(options(store));
 const {data} = await store.read(), sms = {...data.sms}; delete sms.apiKey;
 const contacts = structuredClone(data.contacts); contacts.keyth.phone = '(555) 234-5678'; contacts.timmy = {email: '', phone: '', smsConsent: false};
 let result = await invoke(route, '/api/gs-comms/settings', {rev: '1', contacts, sms}); assert.equal(result.status, 200);
 assert.equal((await store.read()).data.contacts.keyth.phone, '+15552345678');
 contacts.timmy.phone = 'Call 555-234-5678';
 result = await invoke(route, '/api/gs-comms/settings', {rev: '2', contacts, sms}); assert.equal(result.body.error, 'timmy_phone_invalid');
 contacts.timmy.phone = ''; contacts.keyth.email = 'not-an-email';
 result = await invoke(route, '/api/gs-comms/settings', {rev: '2', contacts, sms}); assert.equal(result.body.error, 'keyth_email_invalid');
 assert.equal((await store.read()).data.sms.apiKey, data.sms.apiKey);
});
