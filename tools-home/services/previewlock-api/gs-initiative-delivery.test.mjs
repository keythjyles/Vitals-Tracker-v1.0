import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications} from './gs-comms-store.mjs';
import {CommandError} from './gs-command.mjs';
import {SmsError} from './gs-comms-clicksend.mjs';

function fixture(mode = 'accepted') {
 let now = Date.parse('2026-12-10T20:00:00Z'), revision = 1, data = emptyCommunications(), sends = 0, quota = 100;
 data.contacts.keyth = {name: 'Owner Fixture', phone: '+12025550199', email: '', smsConsent: true};
 data.sms = {provider: 'textbelt', apiKey: 'fixture-secret-not-live', enabled: true};
 const store = {async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, rev) { if (rev !== String(revision)) throw new CommandError(409, 'communications_reload_required'); data = structuredClone(next); return String(++revision); },
  async update(change) { for (let n = 0; n < 3; n++) { const c = await store.read(), next = await change(c.data); if (!next) return c;
   try { return {data: next, rev: await store.save(next, c.rev)}; } catch (e) { if (e.status !== 409 || n === 2) throw e; } } }};
 const options = {store, clock: () => now, authenticate: req => req.headers.actor,
  gmail: {isConfigured: async () => false}, smsProvider: () => ({quota: async () => quota,
   async send(phone) {
    assert.equal(phone, '+12025550199'); sends++;
    if (mode === 'unknown') throw new SmsError('sms_delivery_unknown', true);
    if (mode === 'rejected') throw new SmsError('textbelt_send_rejected');
    return {provider: 'textbelt', id: 'fixture-text-' + sends, status: 'ACCEPTED', quotaRemaining: --quota};
   }, receipt: async id => ({message_id: id, status: mode === 'unknown' ? 'UNKNOWN' : 'DELIVERED', providerStatusCode: mode === 'unknown' ? 'UNKNOWN' : 'DELIVERED'})})};
 return {store, options, route: createCommunications(options).route, sends: () => sends, advance: ms => { now += ms; }, setMode: x => { mode = x; }, quota: x => { quota = x; }};
}
async function call(route, path, body, actor = {kind: 'owner'}) {
 const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]); req.method = body === undefined ? 'GET' : 'POST'; req.headers = {actor};
 let status, bytes; const res = {writeHead(code) { status = code; }, end(value) { bytes = value; }};
 await route(req, res, new URL('/api/gs-comms' + path, 'https://gs-previewlock-api.onrender.com'));
 return {status, body: JSON.parse(bytes)};
}
const create = {action: 'create', id: 'initiative-task-owner-fixture', runtime: 'work', testOnly: true, recipients: ['keyth'],
 dueAt: '2026-12-10T19:59:00Z', subject: 'Owner-only fixture', text: 'KeythChat test fixture.'};
const command = (action, runtime = 'work', extra = {}) => ({action, id: create.id, runtime, ...extra});

test('a missed Work claim is taken over by Gemini once; both runtimes reconcile the same saved result after restart', async () => {
 const f = fixture();
 assert.equal((await call(f.route, '/initiative/tasks', create)).status, 200);
 const a = await call(f.route, '/initiative/tasks', command('claim', 'work', {leaseSeconds: 15}));
 assert.equal(a.body.tasks[0].status, 'CLAIMED'); assert.equal(f.sends(), 0);
 assert.equal((await call(f.route, '/initiative/tasks', command('claim', 'gemini'))).status, 409);
 f.advance(16000);
 const restart = createCommunications(f.options).route;
 assert.equal((await call(restart, '/initiative/tasks')).body.tasks[0].status, 'MISSED');
 const b = await call(restart, '/initiative/tasks', command('claim', 'gemini'));
 assert.equal(b.body.tasks[0].handovers.length, 1); assert.equal(b.body.tasks[0].handovers[0].from, 'work');
 assert.equal((await call(f.route, '/initiative/tasks', command('deliver', 'work', {claimId: a.body.task.lease.id}))).status, 409);
 const sent = await call(restart, '/initiative/tasks', command('deliver', 'gemini', {claimId: b.body.task.lease.id}));
 assert.equal(sent.body.tasks[0].status, 'ACCEPTED'); assert.equal(f.sends(), 1);
 await call(f.route, '/initiative/tasks', command('deliver', 'work', {claimId: a.body.task.lease.id})); assert.equal(f.sends(), 1);
 const checked = await call(restart, '/initiative/tasks', command('reconcile', 'work'));
 assert.equal(checked.body.tasks[0].status, 'DELIVERED'); assert.equal(f.sends(), 1);
 assert.equal((await f.store.read()).data.messages.length, 1);
});

test('an ambiguous provider result cannot be taken over or replayed by either runtime', async () => {
 const f = fixture('unknown'); await call(f.route, '/initiative/tasks', create);
 const claim = await call(f.route, '/initiative/tasks', command('claim'));
 await call(f.route, '/initiative/tasks', command('deliver', 'work', {claimId: claim.body.task.lease.id}));
 f.advance(3600000);
 assert.equal((await call(f.route, '/initiative/tasks')).body.tasks[0].status, 'UNCERTAIN');
 assert.equal((await call(f.route, '/initiative/tasks', command('claim', 'gemini'))).status, 409);
 await call(f.route, '/initiative/tasks', command('deliver', 'gemini')); assert.equal(f.sends(), 1);
 assert.equal((await f.store.read()).data.initiative.deliveryTasks[0].attempt, 1);
});

test('definite unsent rejection may be retried with a recorded new attempt; accepted sends are never retried', async () => {
 const f = fixture('rejected'); await call(f.route, '/initiative/tasks', create);
 const a = await call(f.route, '/initiative/tasks', command('claim'));
 await call(f.route, '/initiative/tasks', command('deliver', 'work', {claimId: a.body.task.lease.id}));
 const before = (await f.store.read()).data.initiative.deliveryTasks[0].messageId;
 const b = await call(f.route, '/initiative/tasks', command('claim', 'gemini'));
 assert.equal(b.body.task.attempt, 2); assert.notEqual(b.body.task.messageId, before);
 f.setMode('accepted'); await call(f.route, '/initiative/tasks', command('deliver', 'gemini', {claimId: b.body.task.lease.id}));
 assert.equal((await call(f.route, '/initiative/tasks', command('claim'))).status, 409); assert.equal(f.sends(), 2);
});

test('test tasks cannot target the participant; private tasks and balances remain owner-only', async () => {
 const f = fixture();
 assert.equal((await call(f.route, '/initiative/tasks', {...create, recipients: ['levi']})).body.error, 'tests_use_owner_only');
 assert.equal(f.sends(), 0);
 for (const actor of [null, {kind: 'worker', scopes: ['command.write']}]) for (const path of ['/initiative/tasks', '/credits']) {
  const r = await call(f.route, path, undefined, actor); assert.ok([401, 403].includes(r.status));
  assert.equal(JSON.stringify(r.body).includes('fixture-secret'), false);
 }
 await call(f.route, '/initiative/tasks', create);
 assert.equal((await call(f.route, '/initiative/tasks', {...create, text: 'Changed'})).status, 409);
 await call(f.route, '/initiative/tasks', command('cancel'));
 assert.equal((await call(f.route, '/initiative/tasks', command('claim', 'gemini'))).status, 409);
});

test('credits use actual provider quota and send evidence, preserve uncertainty and invalidate on key change', async () => {
 const f = fixture();
 const unknown = await call(f.route, '/credits'); assert.equal(unknown.body.credits.remaining, null);
 const first = await call(f.route, '/credits/refresh', {}); assert.equal(first.body.credits.remaining, 100);
 assert.equal(JSON.stringify(first.body).includes('fixture-secret'), false); assert.equal(f.sends(), 0);
 await call(f.route, '/initiative/tasks', create); const claim = await call(f.route, '/initiative/tasks', command('claim'));
 await call(f.route, '/initiative/tasks', command('deliver', 'work', {claimId: claim.body.task.lease.id}));
 const second = await call(f.route, '/credits'); assert.equal(second.body.credits.remaining, 99); assert.equal(second.body.credits.usage.recordedAcceptedSms, 1);
 await call(f.route, '/initiative/tasks', command('deliver', 'gemini'));
 assert.equal((await call(f.route, '/credits')).body.credits.remaining, 99); assert.equal(f.sends(), 1);
 f.quota(20); const low = await call(f.route, '/credits/refresh', {}); assert.equal(low.body.credits.low, true);
 const current = await f.store.read(); current.data.sms.apiKey = 'different-fixture-key'; await f.store.save(current.data, current.rev);
 assert.equal((await call(f.route, '/credits')).body.credits.remaining, null);
});

test('multi-recipient sending records the last provider balance rather than the first', async () => {
 const f = fixture(); let quota = 100, sends = 0;
 const current = await f.store.read(); current.data.contacts.timmy = {name: 'Fixture Two', phone: '+12025550198', email: '', smsConsent: true};
 await f.store.save(current.data, current.rev);
 const route = createCommunications({...f.options, smsProvider: () => ({async send() { sends++; return {provider: 'textbelt', id: 'multi-' + sends, status: 'ACCEPTED', quotaRemaining: --quota}; }})}).route;
 const latest = await f.store.read();
 const sent = await call(route, '/send', {id: 'fixture-multi-balance-message', rev: latest.rev, recipients: ['keyth', 'timmy'], channels: ['sms'], text: 'Synthetic multi-recipient fixture'});
 assert.equal(sent.status, 200); assert.equal(sends, 2);
 const balance = await call(route, '/credits'); assert.equal(balance.body.credits.remaining, 98);
 assert.equal(balance.body.credits.usage.recordedAcceptedSms, 2);
});

test('older quota evidence cannot overwrite newer evidence while genuine newer refills can increase balance', async () => {
 const {observeCredits, creditsView} = await import('./gs-sms-credits.mjs'); const data = emptyCommunications();
 data.sms = {provider: 'textbelt', apiKey: 'fixture-only-key'};
 observeCredits(data, 49, 'fixture', '2026-12-10T20:01:00Z');
 observeCredits(data, 50, 'older-fixture', '2026-12-10T20:00:00Z');
 assert.equal(creditsView(data).remaining, 49); assert.equal(creditsView(data).observedAt, '2026-12-10T20:01:00Z');
 observeCredits(data, 749, 'newer-refill-fixture', '2026-12-10T20:02:00Z');
 assert.equal(creditsView(data).remaining, 749); assert.equal(data.smsCredits.observations.length, 3);
});

test('oversize SMS tasks are rejected before storage or any worker claim', async () => {
 const f = fixture(); const r = await call(f.route, '/initiative/tasks', {...create, text: 'x'.repeat(500)});
 assert.equal(r.body.error, 'delivery_sms_too_long'); assert.equal((await f.store.read()).data.initiative, undefined); assert.equal(f.sends(), 0);
});
