import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications} from './gs-comms-store.mjs';
import {authorizeInitiative, INITIATIVE_SMS} from './gs-initiative.mjs';
import {INITIATIVE_SERVICE_RUNTIME} from './gs-initiative-delivery.mjs';
import {createPerformanceScheduler} from './gs-performance-collectors.mjs';
import {CommandError} from './gs-command.mjs';

function fixture() {
 let now = Date.parse('2026-12-16T16:00:00Z'), revision = 1, data = emptyCommunications(), afterSave = null;
 const sends = [];
 data.contacts.keyth = {name: 'Owner fixture', phone: '+12025550199', email: '', smsConsent: true};
 data.contacts.timmy = {name: 'Other household fixture', phone: '+12025550197', email: '', smsConsent: true};
 data.sms = {provider: 'textbelt', apiKey: 'synthetic-routine-key-not-live', enabled: true};
 authorizeInitiative(data, {id: 'fixture-routine-approval-01', participantId: 'levi', name: 'Participant fixture', agree: true, version: INITIATIVE_SMS.version}, '+12025550198', '2026-12-10T20:00:00Z');
 data.initiative.profiles = {levi: {id: 'levi', goals: [], logs: [], network: [], acknowledgments: [], operations: [], routine: {enabled: true, version: 1, time: '10:00', timezone: 'America/Chicago', startsOn: '2026-12-11'}}};
 data.messages.push({id: 'fixture-introduction-message', direction: 'outgoing', subject: 'Initiative introduction', at: '2026-12-11T20:14:12Z', receipts: [{recipient: 'levi', channel: 'sms', id: 'fixture-intro-native', status: 'DELIVERED'}]});
 const store = {async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, rev) { if (String(revision) !== rev) throw new CommandError(409, 'communications_reload_required'); data = structuredClone(next); revision++; if (afterSave) afterSave(data); return String(revision); },
  async update(change) { for (let n = 0; n < 3; n++) { const current = await store.read(), next = await change(current.data); if (!next) return current; try { return {data: next, rev: await store.save(next, current.rev)}; } catch (e) { if (e.status !== 409 || n === 2) throw e; } } }};
 const options = {store, clock: () => now, env: {}, authenticate: req => req.headers.actor,
  gmail: {isConfigured: async () => true},
  smsProvider: () => ({send: async (phone, text) => { sends.push({phone, text}); return {provider: 'textbelt', id: 'fixture-native-' + sends.length, status: 'ACCEPTED'}; }})};
 let app = createCommunications(options);
 return {store, sends, get app() { return app; }, restart: () => { app = createCommunications(options); }, setTime: value => { now = Date.parse(value); }, advance: ms => { now += ms; }, afterSave: fn => { afterSave = fn; },
  mutate: async fn => store.update(d => { fn(d); return d; })};
}
async function call(f, path, body) {
 const req = Readable.from([Buffer.from(JSON.stringify(body))]); req.method = 'POST'; req.headers = {actor: {kind: 'owner'}};
 let status, value; const res = {writeHead(c) { status = c; }, end(b) { value = JSON.parse(b); }};
 await f.app.route(req, res, new URL('/api/gs-comms/initiative/' + path, 'https://example.invalid')); return {status, body: value};
}

test('automatic due contact survives service restart and repeated ticks without duplicate or invented progress', async () => {
 const f = fixture();
 await Promise.all([f.app.runDueInitiative(), f.app.runDueInitiative(), f.app.runDueInitiative()]);
 f.restart(); await f.app.runDueInitiative();
 assert.equal(f.sends.length, 1); assert.equal(f.sends[0].phone, '+12025550198');
 const {data} = await f.store.read(), task = data.initiative.deliveryTasks[0];
 assert.equal(task.id, 'initiative-daily-levi-2026-12-16');
 assert.equal(task.createdBy, INITIATIVE_SERVICE_RUNTIME); assert.equal(task.lease.runtime, INITIATIVE_SERVICE_RUNTIME); assert.equal(task.lastRun.runtime, INITIATIVE_SERVICE_RUNTIME);
 assert.equal(task.subject, 'Initiative daily check-in');
 assert.deepEqual(data.initiative.profiles.levi.logs, []); assert.deepEqual(data.initiative.profiles.levi.goals, []);
 assert.equal(data.initiative.profiles.grace, undefined); assert.equal(data.messages.filter(m => m.subject === 'Initiative introduction').length, 1);
});

test('Chicago due boundaries, next-day start and daylight-saving changes govern actual provider calls', async t => {
 for (const [iso, expected] of [['2026-12-16T15:59:59Z', 0], ['2026-12-16T16:00:00Z', 1], ['2026-12-17T01:59:59Z', 1], ['2026-12-17T02:00:00Z', 0], ['2026-12-10T16:00:00Z', 0], ['2027-03-14T14:59:59Z', 0], ['2027-03-14T15:00:00Z', 1], ['2027-11-07T15:59:59Z', 0], ['2027-11-07T16:00:00Z', 1]]) {
  await t.test(iso, async () => { const f = fixture(); f.setTime(iso); await f.app.runDueInitiative(); assert.equal(f.sends.length, expected); });
 }
});

test('saved pause, revoked permission, changed phone and disabled transport cannot dispatch', async t => {
 for (const mutate of [d => { d.initiative.profiles.levi.routine.enabled = false; }, d => { d.contacts.levi.smsConsent = false; }, d => { d.contacts.levi.phone = '+12025550196'; }, d => { d.sms.enabled = false; }]) {
  await t.test(String(mutate), async () => { const f = fixture(); await f.mutate(mutate); await f.app.runDueInitiative(); assert.equal(f.sends.length, 0); });
 }
});

test('pause or contact change during the durable send reservation still prevents the provider call', async t => {
 for (const mutate of [d => { d.initiative.profiles.levi.routine.enabled = false; }, d => { d.contacts.levi.phone = '+12025550196'; }]) {
  await t.test(String(mutate), async () => { const f = fixture(); f.afterSave(d => { if (d.messages.some(m => m.receipts?.some(r => r.status === 'SENDING'))) mutate(d); }); await f.app.runDueInitiative(); assert.equal(f.sends.length, 0); });
 }
});

test('accepted, uncertain, failed and conflicting receipts are never automatically retried', async t => {
 for (const status of ['ACCEPTED', 'DELIVERED', 'SENDING', 'UNKNOWN', 'FAILED', 'REJECTED', 'receipt-conflict']) {
  await t.test(status, async () => {
   const f = fixture(); await f.app.runDueInitiative();
   await f.mutate(d => { const receipt = d.messages.at(-1).receipts[0]; if (status === 'receipt-conflict') receipt.receiptConflict = {kind: 'provider_receipt_id_mismatch'}; else { receipt.status = status; if (status === 'REJECTED') delete receipt.id; } });
   f.restart(); await f.app.runDueInitiative(); assert.equal(f.sends.length, 1);
  });
 }
});

test('an active manual lease is respected; an expired unsent lease is recovered with honest attribution', async () => {
 const f = fixture(), prepared = await call(f, 'profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'}), id = prepared.body.task.id;
 assert.equal((await call(f, 'tasks', {action: 'claim', id, runtime: 'gemini'})).status, 200);
 await f.app.runDueInitiative(); assert.equal(f.sends.length, 0);
 f.advance(301000); await f.app.runDueInitiative(); assert.equal(f.sends.length, 1);
 const task = (await f.store.read()).data.initiative.deliveryTasks[0]; assert.equal(task.createdBy, 'work'); assert.equal(task.lease.runtime, INITIATIVE_SERVICE_RUNTIME); assert.equal(task.handovers[0].from, 'gemini');
});

test('a READY-to-REJECTED race cannot make the automatic claim retry a concurrent failed send', async () => {
 const f = fixture(), prepared = await call(f, 'profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'}), id = prepared.body.task.id;
 const update = f.store.update.bind(f.store); let intervened = false;
 f.store.update = async change => {
  if (!intervened) {
   intervened = true;
   // The service has already observed READY. A concurrent manual attempt now
   // commits a definite rejection before the automatic claim reads its CAS base.
   await update(data => {
    const task = data.initiative.deliveryTasks.find(row => row.id === id);
    data.messages.push({id: task.messageId, direction: 'outgoing', subject: task.subject, receipts: [{recipient: 'levi', channel: 'sms', provider: 'textbelt', status: 'REJECTED'}]});
    return data;
   });
  }
  return update(change);
 };
 const result = await f.app.runDueInitiative();
 assert.equal(result.reason, 'task-changed'); assert.equal(f.sends.length, 0);
 assert.equal((await f.store.read()).data.initiative.deliveryTasks[0].attempt, 1);
 // The original explicit manual review/retry path remains available.
 assert.equal((await call(f, 'tasks', {action: 'claim', id, runtime: 'work'})).status, 200);
 assert.equal((await f.store.read()).data.initiative.deliveryTasks[0].attempt, 2);
});

test('simultaneous automatic and manual runtimes cannot duplicate a participant send', async () => {
 const f = fixture();
 const manual = async () => { const prepared = await call(f, 'profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'}); if (prepared.status !== 200) return; const id = prepared.body.task.id; const claim = await call(f, 'tasks', {action: 'claim', id, runtime: 'work'}); if (claim.status === 200) await call(f, 'tasks', {action: 'deliver', id, runtime: 'work', claimId: claim.body.task.lease.id}); };
 await Promise.all([f.app.runDueInitiative(), manual()]);
 assert.equal(f.sends.length, 1); assert.equal((await f.store.read()).data.initiative.deliveryTasks.length, 1);
});

test('only the current day is dispatched; old, cancelled, future and urgent tasks remain untouched', async () => {
 const f = fixture(); f.setTime('2026-12-15T16:00:00Z');
 const old = await call(f, 'profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'});
 await call(f, 'tasks', {action: 'create', id: 'fixture-unrelated-urgent-1', runtime: 'work', recipients: ['timmy'], text: 'Unrelated fixture', subject: 'Unrelated urgent fixture', dueAt: '2026-12-16T16:00:00Z'});
 f.setTime('2026-12-16T16:00:00Z'); await f.app.runDueInitiative();
 assert.equal(f.sends.length, 1); assert.equal(f.sends[0].phone, '+12025550198');
 const tasks = (await f.store.read()).data.initiative.deliveryTasks; assert.equal(tasks.find(t => t.id === old.body.task.id).lease, null); assert.equal(tasks.find(t => t.id === 'fixture-unrelated-urgent-1').lease, null);
 const g = fixture(), prepared = await call(g, 'profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'});
 await call(g, 'tasks', {action: 'cancel', id: prepared.body.task.id, runtime: 'work'}); await g.app.runDueInitiative(); assert.equal(g.sends.length, 0);
 const h = fixture(); await call(h, 'profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'}); await h.mutate(d => { d.initiative.deliveryTasks[0].dueAt = '2026-12-16T17:00:00Z'; }); await h.app.runDueInitiative(); assert.equal(h.sends.length, 0);
});

test('existing scheduler invokes household due work even when analytics is disabled or its storage fails', async t => {
 t.mock.method(console, 'error', () => {});
 for (const fails of [false, true]) {
  let calls = 0;
  const scheduler = createPerformanceScheduler({store: {read: async () => { if (fails) throw Error('isolated analytics outage'); return {settings: {autoCollect: false}}; }}, onTick: async () => { calls++; }});
  await scheduler.start(); await nextTurn(); scheduler.stop(); assert.equal(calls, 1);
 }
});

test('a hung household check neither overlaps itself nor blocks analytics, and rejection can recover', async t => {
 t.mock.method(console, 'error', () => {});
 let calls = 0, reads = 0, release;
 const gate = new Promise(resolve => { release = resolve; });
 const scheduler = createPerformanceScheduler({store: {read: async () => { reads++; return {settings: {autoCollect: false}}; }}, onTick: async () => { calls++; if (calls === 1) return gate; if (calls === 2) throw Error('isolated due outage'); }});
 t.after(() => { release(); scheduler.stop(); });
 await scheduler.start(); await nextTurn(); await scheduler.tick(); await nextTurn(); assert.equal(calls, 1); assert.equal(reads, 2);
 release(); await nextTurn(); await scheduler.tick(); await nextTurn(); await scheduler.tick(); await nextTurn();
 assert.equal(calls, 3); assert.equal(reads, 4); scheduler.stop();
});
