import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications} from './gs-comms-store.mjs';
import {communicationsIncidents, publicCommunicationsHealth, recordResponseReceipt} from './gs-comms-health.mjs';
import {CommandError} from './gs-command.mjs';
import {SmsError} from './gs-comms-clicksend.mjs';

function fixture() {
 let now = Date.now(), revision = 1, data = emptyCommunications(), smsUnknown = false, mailUnknown = false, receiptStatus = 'DELIVERED';
 const smsCalls = [], mailCalls = [], receipts = [], quotas = [];
 data.contacts.keyth = {name: 'Owner fixture', phone: '+12025550199', email: 'owner@example.invalid', smsConsent: true};
 data.contacts.levi = {name: 'Participant fixture', phone: '+12025550198', email: '', smsConsent: true};
 data.sms = {provider: 'textbelt', apiKey: 'synthetic-health-key', enabled: true};
 data.messages.push({id: 'synthetic-failed-participant-message', direction: 'outgoing', at: new Date(now - 60000).toISOString(),
  subject: 'Synthetic routine', text: 'Private fixture content.', recipients: ['levi'], channels: ['sms'],
  receipts: [{recipient: 'levi', channel: 'sms', provider: 'textbelt', id: 'synthetic-failed-native', destination: data.contacts.levi.phone, status: 'FAILED'}]});
 const store = {async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, expected) { if (expected !== String(revision)) throw new CommandError(409, 'communications_reload_required'); data = structuredClone(next); return String(++revision); },
  async update(change) { for (let n = 0; n < 3; n++) { const old = await store.read(), next = await change(old.data); if (!next) return old;
   try { return {data: next, rev: await store.save(next, old.rev)}; } catch (error) { if (error.status !== 409 || n === 2) throw error; } } }};
 const options = {store, clock: () => now, authenticate: req => req.headers.actor, env: {GS_COMMS_REPLY_INBOX: 'watch@example.invalid'},
  gmail: {isConfigured: async () => true, send: async (mail, operationId) => { mailCalls.push({mail, operationId});
   if (mailUnknown) throw Error('Synthetic uncertain transport'); return {provider: 'gmail', id: 'synthetic-mail-' + mailCalls.length, status: 'ACCEPTED'}; }},
  smsProvider: () => ({quota: async () => { quotas.push(1); return 100; }, receipt: async id => { receipts.push(id); return {message_id: id, status: receiptStatus, providerStatusCode: receiptStatus}; },
   send: async (phone, text) => { smsCalls.push({phone, text}); if (smsUnknown) throw new SmsError('sms_delivery_unknown', true);
    return {provider: 'textbelt', id: 'synthetic-owner-native-' + smsCalls.length, status: 'ACCEPTED'}; }})};
 return {store, options, smsCalls, mailCalls, receipts, quotas, peer: () => createCommunications(options), advance: ms => { now += ms; }, now: () => now,
  unknown: () => { smsUnknown = true; mailUnknown = true; }, setReceiptStatus: value => { receiptStatus = value; }, mutate: fn => store.update(d => { fn(d); return d; })};
}
async function invoke(app, path, body, actor = {kind: 'owner'}) {
 const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]); req.method = body === undefined ? 'GET' : 'POST'; req.headers = {actor};
 let status, value; const res = {writeHead(s) { status = s; }, end(b) { value = JSON.parse(b); }};
 await app.route(req, res, new URL('/api/gs-comms' + path, 'https://example.invalid')); return {status, body: value};
}

test('two service instances alert the owner and wake the existing watch once without retrying the failed participant SMS', async () => {
 const f = fixture(), first = f.peer(), second = f.peer();
 await Promise.all([first.runHealthCheck(), second.runHealthCheck()]);
 await f.peer().runHealthCheck();
 assert.equal(f.smsCalls.length, 1); assert.equal(f.smsCalls[0].phone, '+12025550199');
 assert.equal(f.mailCalls.filter(x => x.mail.to.includes('owner@example.invalid')).length, 1);
 assert.equal(f.mailCalls.filter(x => x.mail.to.includes('watch@example.invalid')).length, 1);
 assert.equal(f.quotas.length, 0);
 const {data} = await f.store.read(); assert.equal(data.health.incidents.length, 1); assert.equal(data.health.incidents[0].kind, 'SMS_FAILED');
 assert.equal(data.health.incidents[0].repairRelay.status, 'ACCEPTED'); assert.equal(data.messages.filter(m => m.recipients?.includes('levi')).length, 1);
 assert.equal(data.messages[0].receipts[0].id, 'synthetic-failed-native'); assert.equal(data.messages[0].receipts[0].status, 'FAILED');
 assert.equal(data.messages.filter(m => m.id.startsWith('comms-health-')).length, 2);
});

test('uncertain owner notification and repair-relay sends survive restart without replay or recursive alerts', async () => {
 const f = fixture(); f.unknown(); await f.peer().runHealthCheck();
 const after = {sms: f.smsCalls.length, mail: f.mailCalls.length};
 for (let n = 0; n < 4; n++) { f.advance(300000); await f.peer().runHealthCheck(); }
 assert.equal(f.smsCalls.length, after.sms); assert.equal(f.mailCalls.length, after.mail);
 const {data} = await f.store.read(); assert.equal(data.health.incidents.length, 1); assert.equal(data.health.incidents[0].repairRelay.status, 'UNKNOWN');
});

test('learning a native ID does not create a second incident or duplicate notifications for the same uncertain operation', async () => {
 const f = fixture(); f.setReceiptStatus('UNKNOWN');
 await f.mutate(d => { const m = d.messages[0]; m.at = new Date(f.now() - 1000000).toISOString(); m.receipts[0].status = 'UNKNOWN'; delete m.receipts[0].id; });
 await f.peer().runHealthCheck(); const counts = {sms: f.smsCalls.length, mail: f.mailCalls.length};
 await f.mutate(d => { d.messages[0].receipts[0].id = 'newly-learned-original-native'; });
 await f.peer().runHealthCheck();
 const {data} = await f.store.read(); assert.equal(data.health.incidents.length, 1);
 assert.deepEqual(data.health.incidents[0].nativeIds, ['newly-learned-original-native']);
 assert.equal(f.smsCalls.length, counts.sms); assert.equal(f.mailCalls.length, counts.mail);
});

test('different no-ID recipients of one outgoing operation retain distinct incident identities', async () => {
 const f = fixture(); await f.mutate(d => { const m = d.messages[0]; m.at = new Date(f.now() - 1000000).toISOString();
  m.receipts = ['keyth', 'levi'].map(recipient => ({recipient, channel: 'sms', provider: 'textbelt', status: 'UNKNOWN'})); });
 await f.peer().runHealthCheck(); const {data} = await f.store.read(); assert.equal(data.health.incidents.length, 2);
 assert.equal(new Set(data.health.incidents.map(i => i.id)).size, 2); assert.deepEqual(new Set(data.health.incidents.map(i => i.recipient)), new Set(['keyth', 'levi']));
});

test('ordinary health reconciliation is bounded and rotates through pending native receipts', async () => {
 const f = fixture(); await f.mutate(d => { d.messages = Array.from({length: 5}, (_, n) => ({id: 'synthetic-pending-' + n,
  direction: 'outgoing', at: new Date(f.now()).toISOString(), receipts: [{channel: 'sms', recipient: 'keyth', provider: 'textbelt', id: 'pending-' + n, status: 'ACCEPTED'}]})); });
 await f.peer().runHealthCheck(); assert.equal(f.receipts.length, 3);
 await f.peer().runHealthCheck(); assert.equal(f.receipts.length, 5); assert.equal(f.smsCalls.length, 0); assert.equal(f.mailCalls.length, 0);
});

test('a relayed incoming SMS is not an assistant response; historical exchanges are not replayed', async () => {
 const f = fixture(); await f.mutate(d => { d.health = {enabledAt: new Date(f.now()).toISOString(), incidents: []}; d.messages = [
  {id: 'new-incoming', direction: 'incoming', source: 'sms', recipient: 'keyth', text: 'A new useful question', at: new Date(f.now()).toISOString(),
   receipts: [{purpose: 'sms_reply_relay', status: 'ACCEPTED', id: 'relay-native'}]},
  {id: 'older-incoming', direction: 'incoming', source: 'sms', recipient: 'keyth', text: 'An old question', at: new Date(f.now() - 1000).toISOString(), receipts: []}]; });
 f.advance(600001); const {data} = await f.store.read();
 const found = communicationsIncidents(data, f.now()); assert.deepEqual(found.map(i => [i.kind, i.sourceMessageId]), [['REPLY_COMPLETION_UNVERIFIED', 'new-incoming']]);
 recordResponseReceipt(data, {inboundId: 'new-incoming', provider: 'agentmail', channel: 'email', reason: 'participant-preference',
  messageId: '<synthetic-native@example.invalid>', sentAt: new Date(f.now()).toISOString()}, f.now());
 assert.equal(communicationsIncidents(data, f.now()).length, 0); assert.equal(data.messages[0].assistantResponses[0].source, 'operator-recorded-external-native-sent');
 assert.equal(data.messages[0].assistantResponses[0].status, 'RECORDED_SENT');
});

test('an incoming message during startup provider checks remains in the monitoring epoch', async () => {
 const f = fixture(), boot = f.now(), original = f.options.smsProvider; let first = true;
 await f.mutate(d => { d.messages[0].receipts[0].status = 'ACCEPTED'; });
 f.options.smsProvider = settings => { const provider = original(settings); return {...provider, receipt: async id => {
  if (first) { first = false; f.advance(1000); await f.mutate(d => { d.messages.push({id: 'during-startup', direction: 'incoming', source: 'sms', recipient: 'keyth',
   text: 'This arrived while the first check ran.', at: new Date(f.now()).toISOString(), receipts: [{purpose: 'sms_reply_relay', status: 'ACCEPTED', id: 'startup-relay'}]}); }); f.advance(1000); }
  return provider.receipt(id);
 }}; };
 const app = f.peer(); await app.runHealthCheck();
 assert.equal((await f.store.read()).data.health.enabledAt, new Date(boot).toISOString());
 f.advance(600001); await app.runHealthCheck();
 assert.equal((await f.store.read()).data.health.incidents.some(i => i.kind === 'REPLY_COMPLETION_UNVERIFIED' && i.sourceMessageId === 'during-startup'), true);
});

test('external reply receipts require owner access, a real incoming binding, source and a valid email exception', async () => {
 const f = fixture(), app = f.peer(); await f.mutate(d => { d.messages.push({id: 'incoming-binding', direction: 'incoming', source: 'sms', recipient: 'keyth', text: 'Hello', at: new Date(f.now() - 1000).toISOString(), receipts: []}); });
 const payload = {inboundId: 'incoming-binding', provider: 'agentmail', channel: 'email', reason: 'sms-unavailable', messageId: '<external-native@example.invalid>', sentAt: new Date(f.now()).toISOString()};
 assert.equal((await invoke(app, '/reply-receipt', payload, null)).status, 401);
 assert.equal((await invoke(app, '/reply-receipt', payload, {kind: 'worker'})).status, 403);
 assert.equal((await invoke(app, '/reply-receipt', {...payload, reason: ''})).status, 400);
 assert.equal((await invoke(app, '/reply-receipt', {...payload, channel: 'sms'})).status, 400);
 assert.equal((await invoke(app, '/reply-receipt', {...payload, inboundId: 'not-real'})).status, 400);
 assert.equal((await invoke(app, '/reply-receipt', payload)).status, 200);
 assert.equal((await invoke(app, '/reply-receipt', payload)).status, 200);
 assert.equal((await f.store.read()).data.messages.at(-1).assistantResponses.length, 1);
});

test('a recorded actual response resolves its stalled-reply incident without erasing an unrelated failed SMS', async () => {
 const f = fixture(), app = f.peer(); await app.runHealthCheck();
 await f.mutate(d => { d.messages.push({id: 'synthetic-new-question', direction: 'incoming', source: 'sms', recipient: 'keyth', text: 'Please email that detail.',
  at: new Date(f.now()).toISOString(), receipts: [{purpose: 'sms_reply_relay', status: 'ACCEPTED', id: 'synthetic-relay'}]}); });
 f.advance(600001); await app.runHealthCheck();
 assert.equal((await f.store.read()).data.health.incidents.find(i => i.kind === 'REPLY_COMPLETION_UNVERIFIED').status, 'OPEN');
 const saved = await invoke(app, '/reply-receipt', {inboundId: 'synthetic-new-question', provider: 'agentmail', channel: 'email', reason: 'participant-preference',
  messageId: '<synthetic-real-sent@example.invalid>', sentAt: new Date(f.now()).toISOString()}); assert.equal(saved.status, 200);
 await app.runHealthCheck(); const {data} = await f.store.read();
 assert.equal(data.health.incidents.find(i => i.kind === 'REPLY_COMPLETION_UNVERIFIED').status, 'RESOLVED');
 assert.equal(data.health.incidents.find(i => i.kind === 'SMS_FAILED').status, 'OPEN');
});

test('native reply recording cannot borrow another contact, channel or unsent outcome', () => {
 const now = Date.now(), data = {messages: [{id: 'source', direction: 'incoming', source: 'sms', recipient: 'keyth', text: 'Hello', at: new Date(now - 1000).toISOString()},
  {id: 'native-reply', direction: 'outgoing', at: new Date(now).toISOString(), receipts: [{recipient: 'timmy', channel: 'sms', id: 'native-id', status: 'ACCEPTED'}]}]};
 const input = {inboundId: 'source', provider: 'gs-comms', channel: 'sms', messageId: 'native-reply'};
 assert.throws(() => recordResponseReceipt(data, input, now), /actual_matching_reply_not_sent/);
 data.messages[1].receipts[0].recipient = 'keyth'; data.messages[1].receipts[0].status = 'UNKNOWN';
 assert.throws(() => recordResponseReceipt(data, input, now), /actual_matching_reply_not_sent/);
 data.messages[1].receipts[0].status = 'ACCEPTED'; assert.equal(recordResponseReceipt(data, input, now), true);
 assert.equal(data.messages[0].assistantResponses[0].source, 'native-communications-receipt');
});

test('public health exposes no private records and does not restart for a recipient carrier failure', () => {
 const now = Date.now(), time = new Date(now).toISOString(), health = {createdAt: time, startedAt: time, completedAt: time, storageFailureSince: null, error: null, openIncidents: 1,
  privatePhone: '+12025550199', apiKey: 'must-not-escape', messages: ['private content']};
 let view = publicCommunicationsHealth(health, {household: {running: false, privateToken: 'must-not-escape'}}, now); assert.equal(view.httpStatus, 200); assert.equal(view.body.status, 'degraded');
 assert.equal(JSON.stringify(view).includes('must-not-escape'), false); assert.equal(JSON.stringify(view).includes('+12025550199'), false);
 view = publicCommunicationsHealth({...health, startedAt: new Date(now - 600001).toISOString()}, {}, now); assert.equal(view.httpStatus, 503);
 view = publicCommunicationsHealth({...health, storageFailureSince: new Date(now - 300001).toISOString()}, {}, now); assert.equal(view.httpStatus, 503);
 view = publicCommunicationsHealth({...health, startedAt: null, completedAt: null}, {}, now); assert.equal(view.body.status, 'starting');
});

test('required household failures alert once per durable episode, survive restart and become truthful top-level health', async () => {
 const f = fixture(), beginning = new Date(f.now()).toISOString(); let runner = {failed: true, running: false, failureSince: beginning, startedAt: beginning, completedAt: beginning};
 f.options.requiredRunnerStatus = () => runner;
 await f.peer().runHealthCheck(); const counts = {sms: f.smsCalls.length, mail: f.mailCalls.length};
 assert.equal((await f.store.read()).data.health.incidents.filter(i => i.kind === 'HOUSEHOLD_CHECK_FAILED' && i.status === 'OPEN').length, 1);
 const health = {createdAt: beginning, startedAt: beginning, completedAt: beginning, error: null, openIncidents: 0};
 let view = publicCommunicationsHealth(health, {household: runner}, f.now());
 assert.equal(view.body.status, 'degraded'); assert.equal(view.body.error, 'household_check_unavailable'); assert.equal(view.httpStatus, 200);
 f.advance(600001); const later = new Date(f.now()).toISOString();
 view = publicCommunicationsHealth({...health, startedAt: later, completedAt: later}, {household: runner}, f.now()); assert.equal(view.httpStatus, 503);
 runner = {...runner, failureSince: later, startedAt: later, completedAt: later}; await f.peer().runHealthCheck();
 assert.equal((await f.store.read()).data.health.incidents.filter(i => i.kind === 'HOUSEHOLD_CHECK_FAILED').length, 1);
 assert.equal(f.smsCalls.length, counts.sms); assert.equal(f.mailCalls.length, counts.mail);
 f.advance(1000); runner = {failed: false, running: false, failureSince: null, startedAt: new Date(f.now()).toISOString(), completedAt: new Date(f.now()).toISOString()};
 await f.peer().runHealthCheck();
 assert.equal((await f.store.read()).data.health.incidents.find(i => i.kind === 'HOUSEHOLD_CHECK_FAILED').status, 'RESOLVED');
});
