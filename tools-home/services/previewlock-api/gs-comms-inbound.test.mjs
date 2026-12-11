import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {Readable} from 'node:stream';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications} from './gs-comms-store.mjs';
import {CommandError} from './gs-command.mjs';
import {GmailError} from './gs-gmail.mjs';
import {SmsError} from './gs-comms-clicksend.mjs';

const key = 'synthetic-paid-inbound-key', timestamp = '1796448000', clock = () => Number(timestamp) * 1000;
const phone = '+15552345678', parentId = 'fixture-outgoing-operation-01';
const payload = {textId: 'fixture-native-1', fromNumber: phone, text: 'Are we connected?', data: parentId};
const relay = row => row.receipts?.find(receipt => receipt.purpose === 'sms_reply_relay');
function fixture({sendMail, smsProvider, configured = true, env = {GS_COMMS_REPLY_INBOX: 'monitored@example.invalid'}} = {}) {
 let data = emptyCommunications(), revision = 1; const mailCalls = [];
 data.contacts.keyth = {name: 'Keyth', email: 'keyth@example.invalid', phone, smsConsent: true};
 data.sms = {provider: 'textbelt', apiKey: key, enabled: true, username: '', from: '', emailGateway: false};
 data.messages.push({id: parentId, direction: 'outgoing', text: 'Fixture parent', channels: ['sms'], receipts: [
  {recipient: 'keyth', channel: 'sms', provider: 'textbelt', destination: phone, status: 'ACCEPTED', id: payload.textId, repliesEnabled: true}
 ]});
 const store = {
  async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, rev) {
   if (rev !== String(revision)) throw new CommandError(409, 'communications_reload_required');
   data = structuredClone(next); return String(++revision);
  },
  async update(change) {
   for (let attempt = 0; attempt < 3; attempt++) {
    const current = await store.read(), next = await change(current.data); if (!next) return current;
    try { return {data: next, rev: await store.save(next, current.rev)}; }
    catch (error) { if (error.status !== 409 || attempt === 2) throw error; }
   }
  }
 };
 const gmail = {isConfigured: async () => configured, list: async () => ({messages: []}),
  async send(mail, operationId) {
   mailCalls.push({mail, operationId});
   return sendMail ? sendMail(mail, operationId) : {provider: 'gmail', id: 'fixture-mail-' + mailCalls.length, status: 'ACCEPTED'};
  }};
 const options = {store, gmail, env, clock, authenticate: req => req.headers.fixtureActor,
  smsProvider: smsProvider || (() => ({receipt: async id => ({message_id: id, status: 'ACCEPTED', providerStatusCode: 'SENT'})}))};
 return {store, mailCalls, env, options, ...createCommunications(options)};
}
async function invoke(route, path, {raw, input, headers = {}, actor = null} = {}) {
 const bytes = raw === undefined ? input === undefined ? undefined : Buffer.from(JSON.stringify(input)) : Buffer.from(raw);
 const req = Readable.from(bytes === undefined ? [] : [bytes]); req.method = bytes === undefined ? 'GET' : 'POST';
 req.headers = {fixtureActor: actor, 'content-type': 'application/json', ...headers};
 let status, body; const res = {writeHead(value) { status = value; }, end(value) { body = JSON.parse(value); }};
 await route(req, res, new URL(path, 'https://gs-previewlock-api.onrender.com')); return {status, body};
}
function callback(route, input = payload, {raw = JSON.stringify(input), signedRaw = raw, at = timestamp, signingKey = key, headers = {}} = {}) {
 const signature = createHmac('sha256', signingKey).update(at).update(signedRaw).digest('hex');
 return invoke(route, '/api/gs-comms/textbelt-reply', {raw,
  headers: {'x-textbelt-timestamp': at, 'x-textbelt-signature': signature, ...headers}});
}

test('Textbelt requires the exact signed raw JSON and a current timestamp before saving or relaying', async () => {
 const f = fixture();
 for (const options of [
  {raw: JSON.stringify({...payload, text: 'Changed after signing'}), signedRaw: JSON.stringify(payload)},
  {headers: {'x-textbelt-signature': 'bad'}}, {headers: {'x-textbelt-timestamp': ''}},
  {at: String(Number(timestamp) - 901)}, {at: String(Number(timestamp) + 901)}, {signingKey: 'wrong-fixture-key'}
 ]) assert.equal((await callback(f.route, payload, options)).status, 401);
 assert.equal((await callback(f.route, payload, {headers: {'content-type': 'text/plain'}})).status, 415);
 assert.equal((await callback(f.route, payload, {raw: 'x'.repeat(24001)})).status, 413);
 assert.equal((await f.store.read()).data.messages.length, 1); assert.equal(f.mailCalls.length, 0);
 const pretty = JSON.stringify(payload, null, 2); assert.equal((await callback(f.route, payload, {raw: pretty})).status, 200);
 assert.equal(f.mailCalls.length, 1);
});

test('only a current Textbelt key and an exact saved caller/parent binding can import a reply', async () => {
 for (const change of [data => { data.sms.apiKey = ''; }, data => { data.sms.provider = 'clicksend'; }]) {
  const f = fixture(), current = await f.store.read(); change(current.data); await f.store.save(current.data, current.rev);
  assert.equal((await callback(f.route)).status, 401); assert.equal(f.mailCalls.length, 0);
 }
 for (const input of [{...payload, fromNumber: '+15552345679'}, {...payload, textId: 'unrecognized-native'}, {...payload, data: 'wrong-parent-operation'}]) {
  const f = fixture(); assert.equal((await callback(f.route, input)).status, 403); assert.equal(f.mailCalls.length, 0);
 }
 for (const change of [data => { data.messages[0].receipts[0].repliesEnabled = false; }, data => { data.messages[0].receipts[0].provider = 'clicksend'; }]) {
  const f = fixture(), current = await f.store.read(); change(current.data); await f.store.save(current.data, current.rev);
  assert.equal((await callback(f.route)).status, 403); assert.equal(f.mailCalls.length, 0);
 }
});

test('concurrent/re-signed callbacks save one private reply and one monitored-email relay', async () => {
 const f = fixture(); const results = await Promise.all([callback(f.route), callback(f.route, payload, {at: String(Number(timestamp) + 1)})]);
 assert.ok(results.every(result => result.status === 200)); assert.deepEqual(results[0].body, {accepted: true});
 await callback(f.route, payload, {at: String(Number(timestamp) + 2)});
 const saved = await f.store.read(), incoming = saved.data.messages.filter(message => message.direction === 'incoming');
 assert.equal(incoming.length, 1); assert.equal(incoming[0].instructionAuthority, false); assert.equal(f.mailCalls.length, 1);
 assert.equal(relay(incoming[0]).status, 'ACCEPTED');
 const {mail, operationId} = f.mailCalls[0]; assert.deepEqual(mail.to, ['monitored@example.invalid']);
 assert.match(mail.subject, /^\[GS SMS\] textbelt-reply-/); assert.match(mail.text, /^GS-SMS-Relay-1\n/);
 assert.ok(mail.text.includes(payload.text)); assert.ok(mail.text.includes('Reply email: keyth@example.invalid'));
 assert.equal(mail.text.includes(phone), false); assert.equal(mail.text.includes(key), false); assert.ok(operationId);
 const view = await invoke(f.route, '/api/gs-comms', {actor: {kind: 'owner'}});
 assert.equal(view.body.sms.repliesConnected, true); assert.equal(view.body.replyRouting.relayConfigured, true);
 assert.equal(JSON.stringify(view.body).includes(key), false);
});

test('the same reply text after an intervening reply remains a new conversation turn', async () => {
 const f = fixture();
 for (const text of ['Yes', 'Tell me more', 'Yes']) assert.equal((await callback(f.route, {...payload, text})).status, 200);
 const incoming = (await f.store.read()).data.messages.filter(message => message.direction === 'incoming');
 assert.deepEqual(incoming.map(message => message.text), ['Yes', 'Tell me more', 'Yes']);
 assert.equal(new Set(incoming.map(message => message.id)).size, 3); assert.equal(f.mailCalls.length, 3);
});

for (const outcome of ['accepted', 'uncertain', 'conflicting']) test('an early signed reply survives the late ' + outcome + ' send callback', async () => {
 let started, finish, sends = 0;
 const begun = new Promise(resolve => { started = resolve; }), held = new Promise(resolve => { finish = resolve; });
 const f = fixture({smsProvider: () => ({async send() {
  sends++; started(); await held;
  if (outcome === 'uncertain') throw new SmsError('sms_delivery_unknown', true);
  return {provider: 'textbelt', id: outcome === 'conflicting' ? 'different-native' : payload.textId, status: 'ACCEPTED', repliesEnabled: true};
 }})});
 const current = await f.store.read(); current.data.messages = []; await f.store.save(current.data, current.rev);
 const outgoing = {id: parentId, rev: '2', recipients: ['keyth'], channels: ['sms'], subject: 'Fixture', text: 'Parent'};
 const sending = invoke(f.route, '/api/gs-comms/send', {input: outgoing, actor: {kind: 'owner'}}); await begun;
 assert.equal((await callback(f.route)).status, 200); finish(); const response = await sending;
 assert.equal(response.status, 200); assert.equal(sends, 1); assert.equal(f.mailCalls.length, 1);
 const saved = await f.store.read(), parent = saved.data.messages.find(message => message.id === parentId), receipt = parent.receipts[0];
 assert.equal(saved.data.messages.length, 2); assert.equal(receipt.id, payload.textId); assert.equal(receipt.status, 'ACCEPTED'); assert.ok(receipt.replyObservedAt);
 assert.equal(Boolean(receipt.receiptConflict), outcome === 'conflicting'); assert.deepEqual(response.body.message, parent);
});

test('STOP revokes texting consent without an automatic SMS reply', async () => {
 let sends = 0; const f = fixture({smsProvider: () => ({send: async () => { sends++; }})});
 assert.equal((await callback(f.route, {...payload, text: ' STOP '})).status, 200);
 assert.equal((await f.store.read()).data.contacts.keyth.smsConsent, false); assert.equal(sends, 0);
});

test('storage failure before import or relay reservation cannot send a notification', async () => {
 const f = fixture(); f.store.update = async () => { throw Error('Storage unavailable'); };
 assert.equal((await callback(f.route)).status, 502); assert.equal(f.mailCalls.length, 0);
 const g = fixture(), save = g.store.save; let failClaim = true;
 g.store.save = async (data, rev) => {
  if (failClaim && data.messages.some(message => relay(message)?.status === 'SENDING')) throw Error('Reservation unavailable');
  return save(data, rev);
 };
 assert.equal((await callback(g.route)).status, 200); assert.equal(g.mailCalls.length, 0);
 assert.equal(relay((await g.store.read()).data.messages[1]).status, 'QUEUED');
 failClaim = false; await invoke(g.route, '/api/gs-comms/sync', {input: {}, actor: {kind: 'owner'}});
 assert.equal(g.mailCalls.length, 1); assert.equal(relay((await g.store.read()).data.messages[1]).status, 'ACCEPTED');
});

for (const failure of ['mail-timeout', 'receipt-save']) test(failure + ' retains the reservation across callbacks, sync and restart without replay', async () => {
 const f = fixture({sendMail: async () => {
  if (failure === 'mail-timeout') throw new GmailError(502, 'gmail_delivery_unknown', true);
  return {provider: 'gmail', id: 'accepted-native-email', status: 'ACCEPTED'};
 }});
 if (failure === 'receipt-save') {
  const save = f.store.save;
  f.store.save = async (data, rev) => {
   if (data.messages.some(message => relay(message)?.status === 'ACCEPTED')) throw Error('Receipt save unavailable');
   return save(data, rev);
  };
 }
 assert.equal((await callback(f.route)).status, 200);
 const status = relay((await f.store.read()).data.messages[1]).status;
 assert.equal(status, failure === 'mail-timeout' ? 'UNKNOWN' : 'SENDING');
 await callback(f.route); const restarted = createCommunications(f.options);
 await callback(restarted.route); await invoke(restarted.route, '/api/gs-comms/sync', {input: {}, actor: {kind: 'owner'}});
 assert.equal(f.mailCalls.length, 1); assert.equal(relay((await f.store.read()).data.messages[1]).status, status);
});

test('missing relay configuration preserves queued intake until owner sync can dispatch it', async () => {
 const f = fixture({env: {}}); assert.equal((await callback(f.route)).status, 200); assert.equal(f.mailCalls.length, 0);
 assert.equal(relay((await f.store.read()).data.messages[1]).status, 'QUEUED');
 f.env.GS_COMMS_REPLY_INBOX = 'monitored@example.invalid';
 await invoke(f.route, '/api/gs-comms/sync', {input: {}, actor: {kind: 'owner'}}); assert.equal(f.mailCalls.length, 1);
});

test('new verified Timmy replies reach the same monitored inbox once with their own household scope', async () => {
 const f = fixture(), current = await f.store.read(), timmyPhone = '+15552345679';
 current.data.contacts.timmy = {name: 'Timmy', email: 'timmy@example.invalid', phone: timmyPhone, smsConsent: true};
 current.data.messages[0].receipts[0].recipient = 'timmy'; current.data.messages[0].receipts[0].destination = timmyPhone;
 await f.store.save(current.data, current.rev);
 const input = {...payload, fromNumber: timmyPhone}; assert.equal((await callback(f.route, input)).status, 200);
 await callback(f.route, input); await invoke(f.route, '/api/gs-comms/sync', {input: {}, actor: {kind: 'owner'}});
 const incoming = (await f.store.read()).data.messages.filter(message => message.direction === 'incoming');
 assert.equal(incoming.length, 1); assert.equal(incoming[0].recipient, 'timmy');
 assert.equal(incoming[0].instructionAuthority, false); assert.equal(incoming[0].monitorStatus, undefined);
 assert.equal(relay(incoming[0]).status, 'ACCEPTED'); assert.equal(f.mailCalls.length, 1);
 const {mail} = f.mailCalls[0]; assert.deepEqual(mail.to, ['monitored@example.invalid']);
 assert.match(mail.text, /Contact: timmy\nName: Timmy\nReply email: timmy@example.invalid/);
 assert.match(mail.text, /Broader private answers require the existing authenticated recipient-only delivery route/);
 assert.equal(mail.text.includes(phone), false); assert.equal(mail.text.includes(timmyPhone), false);
 assert.equal(mail.text.includes('Initiative participant correspondence'), false);
});

test('Timmy intake still requires the provider signature and exact current phone/parent binding', async () => {
 for (const kind of ['signature', 'phone', 'parent', 'native', 'shared-phone']) {
  const f = fixture(), current = await f.store.read(), timmyPhone = '+15552345679';
  current.data.contacts.timmy = {name: 'Timmy', email: 'timmy@example.invalid', phone: timmyPhone, smsConsent: true};
  current.data.messages[0].receipts[0].recipient = 'timmy'; current.data.messages[0].receipts[0].destination = timmyPhone;
  if (kind === 'shared-phone') current.data.contacts.keyth.phone = timmyPhone;
  await f.store.save(current.data, current.rev);
  const input = {...payload, fromNumber: kind === 'phone' ? phone : timmyPhone,
   ...(kind === 'parent' ? {data: 'wrong-parent'} : {}), ...(kind === 'native' ? {textId: 'wrong-native'} : {})};
  const result = await callback(f.route, input, kind === 'signature' ? {signingKey: 'wrong-fixture-key'} : {});
  assert.equal(result.status, kind === 'signature' ? 401 : 403);
  assert.equal(f.mailCalls.length, 0); assert.equal((await f.store.read()).data.messages.length, 1);
 }
});

test('historical Timmy app-only and untagged queued rows are not retroactively forwarded', async () => {
 const f = fixture(), current = await f.store.read();
 current.data.messages.push({id: 'historical-timmy-reply', direction: 'incoming', source: 'sms', recipient: 'timmy',
  text: 'Historical app-only reply', monitorStatus: 'recipient_monitor_not_configured',
  replyContact: {name: 'Timmy', email: 'timmy@example.invalid'}, receipts: [
   {recipient: 'assistant', channel: 'email', purpose: 'sms_reply_relay', status: 'QUEUED', operationId: 'historical-timmy-relay'}
  ]});
 current.data.messages.push({...structuredClone(current.data.messages[1]), id: 'untagged-timmy-reply', monitorStatus: undefined,
  receipts: [{recipient: 'assistant', channel: 'email', purpose: 'sms_reply_relay', status: 'QUEUED', operationId: 'untagged-timmy-relay'}]});
 await f.store.save(current.data, current.rev);
 await invoke(f.route, '/api/gs-comms/sync', {input: {}, actor: {kind: 'owner'}});
 const saved = await f.store.read(); assert.equal(f.mailCalls.length, 0);
 assert.equal(relay(saved.data.messages[1]).status, 'QUEUED'); assert.equal(relay(saved.data.messages[2]).status, 'QUEUED');
 assert.equal(saved.data.messages[1].replyMonitorPolicy, undefined);
});

test('Timmy STOP revokes consent and the existing relay cannot send an automatic SMS', async () => {
 let sends = 0;
 const f = fixture({smsProvider: () => ({send: async () => { sends++; }})}), current = await f.store.read(), timmyPhone = '+15552345679';
 current.data.contacts.timmy = {name: 'Timmy', email: 'timmy@example.invalid', phone: timmyPhone, smsConsent: true};
 current.data.messages[0].receipts[0].recipient = 'timmy'; current.data.messages[0].receipts[0].destination = timmyPhone;
 await f.store.save(current.data, current.rev);
 assert.equal((await callback(f.route, {...payload, fromNumber: timmyPhone, text: 'STOP'})).status, 200);
 assert.equal((await f.store.read()).data.contacts.timmy.smsConsent, false);
 assert.equal(sends, 0); assert.equal(f.mailCalls.length, 1);
});

test('another saved contact stays app-only and cannot gain relay through a queued row', async () => {
 const f = fixture(), current = await f.store.read(), otherPhone = '+15552345679';
 current.data.contacts.other = {name: 'Other', email: 'other@example.invalid', phone: otherPhone, smsConsent: true};
 current.data.messages[0].receipts[0].recipient = 'other'; current.data.messages[0].receipts[0].destination = otherPhone;
 await f.store.save(current.data, current.rev);
 const input = {...payload, fromNumber: otherPhone}; assert.equal((await callback(f.route, input)).status, 200);
 let saved = await f.store.read(), message = saved.data.messages[1];
 assert.equal(message.monitorStatus, 'recipient_monitor_not_configured'); assert.equal(relay(message), undefined);
 message.receipts.push({recipient: 'assistant', channel: 'email', purpose: 'sms_reply_relay', status: 'QUEUED', operationId: 'legacy-other-contact'});
 await f.store.save(saved.data, saved.rev);
 await callback(f.route, input); await invoke(f.route, '/api/gs-comms/sync', {input: {}, actor: {kind: 'owner'}});
 saved = await f.store.read(); assert.equal(f.mailCalls.length, 0); assert.equal(relay(saved.data.messages[1]).status, 'QUEUED');
});
