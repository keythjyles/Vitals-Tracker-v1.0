import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {Readable} from 'node:stream';
import {createHouseholdReplies, ownsNewReply, REPLY_MODEL, MONTHLY_MICRO_USD, REQUEST_RESERVE_MICRO_USD} from './gs-household-replies.mjs';
import {createTextbeltInbound} from './gs-comms-inbound.mjs';
import {createCommunications} from './gs-comms.mjs';

// Independent boundary regressions use only a serialized memory store and fake
// providers. No fixture key is a credential and no external request is made.
const now = Date.parse('2026-12-19T18:00:00Z');
const phone = '+15555550001', key = 'independent-fixture-only';
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return {promise, resolve}; };
const base = () => ({schema: 1, contacts: {
 keyth: {name: 'Fixture', phone, smsConsent: true},
 timmy: {name: 'Fixture 2', phone: '+15555550002', smsConsent: true}
}, sms: {provider: 'textbelt', enabled: true, apiKey: key}, messages: [],
 householdReplies: {schema: 1, version: 1, enabled: true, months: {}, operations: {}}});
function memory(initial, hook = () => {}) {
 let data = structuredClone(initial), rev = 1, queue = Promise.resolve();
 const store = {
  async read() { await queue; await hook(data); return {data: structuredClone(data), rev: String(rev)}; },
  update(fn) { const job = queue.then(async () => { const next = await fn(structuredClone(data));
   if (next) { data = next; rev++; } return {data: structuredClone(data), rev: String(rev)};
  }); queue = job.catch(() => {}); return job; },
  async save(next, expected) { await queue; assert.equal(expected, String(rev)); data = structuredClone(next); return String(++rev); }
 }; return store;
}
const modelMetadata = {ok: true, status: 200, json: async () => ({name: 'models/' + REPLY_MODEL,
 inputTokenLimit: 1048576, outputTokenLimit: 65536, supportedGenerationMethods: ['generateContent']})};
const modelOutput = {ok: true, status: 200, json: async () => ({modelVersion: REPLY_MODEL,
 candidates: [{finishReason: 'STOP', content: {parts: [{text: 'I am here to listen.'}]}}],
 usageMetadata: {promptTokenCount: 100, candidatesTokenCount: 10}})};
const incoming = (at = now, id = 'independent-incoming-message-0001') => ({id, direction: 'incoming', source: 'sms',
 provider: 'textbelt', recipient: 'keyth', hostedReply: true, text: 'Can we talk?', at: new Date(at).toISOString(), receipts: []});
function generated(at = now) {
 const data = base(), message = incoming(at); data.messages.push(message);
 data.householdReplies.operations[message.id] = {kind: 'reply', status: 'GENERATED', recipient: 'keyth',
  phone, configVersion: 1, text: 'Fixture reply - KeythChat'};
 return data;
}

test('signed PAUSE, LESS and LATER stop subsequent hosted ownership for each ordinary household contact', async () => {
 for (const recipient of ['keyth', 'timmy']) for (const text of ['PAUSE', 'LESS', 'LATER']) {
  const data = base(), parent = 'independent-parent-message-0001', destination = data.contacts[recipient].phone;
  data.messages.push({id: parent, direction: 'outgoing', recipients: [recipient], text: 'Synthetic parent',
   at: new Date(now).toISOString(), receipts: [{channel: 'sms', provider: 'textbelt', recipient, destination,
    id: '123456', repliesEnabled: true, status: 'DELIVERED'}]});
  const store = memory(data), adapter = createTextbeltInbound({store, gmail: {isConfigured: async () => false}, clock: () => now, env: {}});
  const raw = Buffer.from(JSON.stringify({textId: '123456', fromNumber: destination, text, data: parent}));
  const timestamp = String(now / 1000), req = Readable.from([raw]);
  req.headers = {'x-textbelt-timestamp': timestamp, 'x-textbelt-signature': createHmac('sha256', key).update(timestamp).update(raw).digest('hex'), 'content-type': 'application/json'};
  await adapter.receive(req);
  const saved = (await store.read()).data;
  assert.equal(ownsNewReply(saved, recipient, 'Hello again'), false);
  assert.equal(saved.householdReplies.pausedRecipients[recipient].reason, text);
  assert.equal(saved.householdReplies.enabled, true);
 }
});

test('restart never sends generated replies that are expired, undated or future dated', async () => {
 for (const date of [now - 3 * 86400000, now + 60000, null]) {
  const data = generated(date ?? now); if (date === null) data.messages[0].at = 'not-a-date';
  const store = memory(data); let dispatches = 0;
  const engine = createHouseholdReplies({store, dispatch: async () => { dispatches++; }, clock: () => now,
   env: {}, request: async () => { throw Error('No model request permitted'); }});
  await engine.tick();
  assert.equal(dispatches, 0);
  assert.equal((await store.read()).data.householdReplies.operations[data.messages[0].id].status, 'CANCELLED_BEFORE_SEND');
 }
});

test('pause after reply reservation is enforced by the original SMS dispatcher before a provider send', async () => {
 let paused = false, providerCalls = 0;
 const store = memory(generated(), data => {
  if (!paused && Object.values(data.householdReplies.operations).some(o => o.status === 'SMS_SENDING')) {
   paused = true; data.householdReplies.enabled = false; data.householdReplies.version++;
  }
 });
 const communications = createCommunications({store, getToken: async () => '', authenticate: () => null,
  gmail: {isConfigured: async () => false}, clock: () => now, env: {},
  request: async () => { throw Error('No HTTP calls permitted'); },
  smsProvider: () => ({send: async () => { providerCalls++; return {provider: 'textbelt', id: 'fixture-native', status: 'ACCEPTED'}; }})});
 await communications.runReplyCheck();
 assert.equal(paused, true); assert.equal(providerCalls, 0);
 assert.equal((await store.read()).data.messages.filter(m => m.direction === 'outgoing').length, 0);
});

test('pause after the outgoing SMS row is durable is checked again immediately before the provider call', async () => {
 let paused = false, providerCalls = 0;
 const store = memory(generated(), data => {
  if (!paused && data.messages.some(m => m.direction === 'outgoing' && m.id.startsWith('household-reply-'))) {
   paused = true; data.householdReplies.enabled = false; data.householdReplies.version++;
  }
 });
 const communications = createCommunications({store, getToken: async () => '', authenticate: () => null,
  gmail: {isConfigured: async () => false}, clock: () => now, env: {},
  request: async () => { throw Error('No HTTP calls permitted'); },
  smsProvider: () => ({send: async () => { providerCalls++; return {provider: 'textbelt', id: 'fixture-native', status: 'ACCEPTED'}; }})});
 await communications.runReplyCheck();
 const saved = (await store.read()).data, outgoing = saved.messages.find(m => m.direction === 'outgoing');
 assert.equal(paused, true); assert.equal(providerCalls, 0); assert(outgoing);
 assert.equal(outgoing.receipts[0].status, 'REJECTED');
 assert.equal(outgoing.receipts[0].error, 'household_reply_paused_or_expired');
 assert.equal(saved.messages[0].assistantResponses, undefined);
});

test('overlapping runtimes cannot hand an active hosted generation to the Work reply route', async () => {
 const data = base(); data.messages.push(incoming()); const store = memory(data);
 const bPreflight = deferred(), releaseB = deferred(), aModel = deferred(), releaseA = deferred();
 let modelCalls = 0, dispatches = 0;
 const options = {store, dispatch: async () => { dispatches++; }, clock: () => now,
  env: {GEMINI_API_KEY: 'synthetic-only', GEMINI_ENABLED: 'true'}};
 const a = createHouseholdReplies({...options, request: async url => {
  if (!url.endsWith(':generateContent')) return modelMetadata;
  modelCalls++; aModel.resolve(); await releaseA.promise; return modelOutput;
 }});
 const b = createHouseholdReplies({...options, request: async url => {
  assert(!url.endsWith(':generateContent'), 'Second runtime must not make a model request');
  bPreflight.resolve(); await releaseB.promise; return modelMetadata;
 }});
 const second = b.tick(); await bPreflight.promise; const first = a.tick(); await aModel.promise;
 releaseB.resolve(); await second;
 const during = (await store.read()).data;
 assert.equal(during.householdReplies.operations[data.messages[0].id].status, 'MODEL_SENDING');
 assert.equal(during.messages[0].receipts.some(r => r.purpose === 'sms_reply_relay'), false);
 releaseA.resolve(); await first; assert.equal(modelCalls, 1); assert.equal(dispatches, 1);
});

test('two runtimes cannot reserve beyond the remaining monthly household budget', async () => {
 const data = base(); data.messages.push(incoming(), incoming(now, 'independent-incoming-message-0002'));
 data.householdReplies.months['2026-12'] = {spentMicroUsd: MONTHLY_MICRO_USD - REQUEST_RESERVE_MICRO_USD, reservedMicroUsd: 0};
 const store = memory(data), started = deferred(), release = deferred(); let modelCalls = 0;
 const options = {store, dispatch: async () => {}, clock: () => now, env: {GEMINI_API_KEY: 'synthetic-only', GEMINI_ENABLED: 'true'},
  request: async url => { if (!url.endsWith(':generateContent')) return modelMetadata;
   modelCalls++; started.resolve(); await release.promise; return modelOutput; }};
 const first = createHouseholdReplies(options).tick(); await started.promise;
 await createHouseholdReplies(options).tick();
 const held = (await store.read()).data.householdReplies.months['2026-12'];
 assert.equal(modelCalls, 1); assert.equal(held.spentMicroUsd + held.reservedMicroUsd, MONTHLY_MICRO_USD);
 release.resolve(); await first;
 const settled = (await store.read()).data.householdReplies.months['2026-12'];
 assert(settled.spentMicroUsd + settled.reservedMicroUsd <= MONTHLY_MICRO_USD); assert.equal(modelCalls, 1);
});

test('saved enabled configuration remains visible before the first post-restart tick', async () => {
 const engine = createHouseholdReplies({store: memory(base()), dispatch: async () => {}, clock: () => now, env: {}});
 assert.equal((await engine.view()).enabled, true);
});
