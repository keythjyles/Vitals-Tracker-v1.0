import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHmac} from 'node:crypto';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications} from './gs-comms-store.mjs';
import {authorizeInitiative, INITIATIVE_SMS} from './gs-initiative.mjs';
import {CommandError} from './gs-command.mjs';

const ownerPhone = '+12025550199', participantPhone = '+12025550198', apiKey = 'synthetic-coaching-key-not-live';
function fixture() {
 let now = Date.parse('2026-12-10T20:00:00Z'), revision = 1, data = emptyCommunications(), sends = [], mail = [], afterSave = null;
 data.contacts.keyth = {name: 'Owner fixture', phone: ownerPhone, email: '', smsConsent: true};
 data.sms = {provider: 'textbelt', apiKey, enabled: true};
 authorizeInitiative(data, {id: 'fixture-approval-operation', participantId: 'levi', name: 'Participant fixture', agree: true, version: INITIATIVE_SMS.version}, participantPhone, new Date(now).toISOString());
 const store = {async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, rev) { if (String(revision) !== rev) throw new CommandError(409, 'communications_reload_required'); data = structuredClone(next); revision++; if (afterSave) afterSave(data); return String(revision); },
  async update(change) { for (let n = 0; n < 3; n++) { const c = await store.read(), next = await change(c.data); if (!next) return c; try { return {data: next, rev: await store.save(next, c.rev)}; } catch(e) { if (e.status !== 409 || n === 2) throw e; } } }};
 const options = {store, clock: () => now, env: {GS_COMMS_REPLY_INBOX: 'fixture@example.invalid'}, authenticate: req => req.headers.actor,
  gmail: {isConfigured: async () => true, list: async () => ({messages: []}), send: async message => { mail.push(message); return {id: 'fixture-relay-' + mail.length, status: 'ACCEPTED'}; }},
  smsProvider: () => ({quota: async () => 100, send: async (phone, text) => { sends.push({phone, text}); return {provider: 'textbelt', id: 'fixture-native-' + sends.length, status: 'ACCEPTED'}; },
   receipt: async id => ({message_id: id, status: 'DELIVERED', providerStatusCode: 'DELIVERED'})})};
 return {store, options, route: createCommunications(options).route, sends, mail, setTime: value => { now = Date.parse(value); }, now: () => now, afterSave: fn => { afterSave = fn; }};
}
async function call(f, path, body, actor = {kind: 'owner'}) {
 const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]); req.method = body === undefined ? 'GET' : 'POST'; req.headers = {actor};
 let status, value; const res = {writeHead(c) { status = c; }, end(b) { value = JSON.parse(b); }};
 await f.route(req, res, new URL('/api/gs-comms/initiative' + path, 'https://gs-previewlock-api.onrender.com')); return {status, body: value};
}
const operation = (action, extra = {}) => ({action, profileId: 'levi', id: 'fixture-' + action + '-operation-01', source: 'participant-in-owner-browser', ...extra});
async function routine(f) { return call(f, '/profile', operation('routine', {enabled: true, time: '10:00', expectedVersion: 0})); }
async function inbound(f, text) {
 const parent = (await f.store.read()).data.messages.find(m => m.direction === 'outgoing'), receipt = parent.receipts[0];
 const raw = Buffer.from(JSON.stringify({textId: receipt.id, fromNumber: participantPhone, text, data: parent.id})), timestamp = String(f.now() / 1000);
 const req = Readable.from([raw]); req.method = 'POST'; req.headers = {'content-type': 'application/json', 'x-textbelt-timestamp': timestamp, 'x-textbelt-signature': createHmac('sha256', apiKey).update(timestamp).update(raw).digest('hex')};
 let status; const res = {writeHead(c) { status = c; }, end() {}}; await f.route(req, res, new URL('https://gs-previewlock-api.onrender.com/api/gs-comms/textbelt-reply')); return status;
}

test('profiles are private, separate, and seed goals never assert participant adoption', async () => {
 const f = fixture();
 for (const actor of [null, {kind: 'worker'}]) assert.ok([401, 403].includes((await call(f, '/profile', undefined, actor)).status));
 const levi = (await call(f, '/profile')).body.profile, grace = (await call(f, '/profile?id=grace')).body.profile;
 assert.equal(levi.goals.length, 3); assert.ok(levi.goals.every(g => g.source === 'owner-seed' && g.status === 'exploring'));
 assert.equal(grace.goals.length, 0); assert.equal(grace.logs.length, 0); assert.equal(grace.smsAuthorized, false);
 assert.equal(f.sends.length, 0); assert.equal(JSON.stringify(levi).includes(apiKey), false);
});

test('actual-dose, weight and mood logs stay reported facts, immutable and idempotent', async () => {
 const f = fixture(), log = operation('log', {occurredAt: '2026-12-10T19:30:00Z', doseAmount: '0.25', doseUnit: 'mg', weight: '180', weightUnit: 'lb', mood: 'A little tired', note: 'My own report', doctor: 'Ignored field'});
 assert.equal((await call(f, '/profile', log)).status, 200); assert.equal((await call(f, '/profile', log)).status, 200);
 const profile = (await call(f, '/profile')).body.profile; assert.equal(profile.logs.length, 1); assert.deepEqual(profile.logs[0].actualDoseTaken, {amount: .25, unit: 'mg'});
 assert.equal('doctor' in profile.logs[0], false); assert.equal(profile.logs[0].source, 'participant-in-owner-browser');
 assert.equal((await call(f, '/profile', {...log, doseAmount: '2'})).status, 409);
 assert.equal((await call(f, '/profile', operation('log', {id: 'fixture-empty-log-0001', occurredAt: '2026-12-10T19:30:00Z'}))).status, 400);
 assert.equal((await call(f, '/profile', {...log, id: 'fixture-future-log-0001', occurredAt: '2026-12-11T19:30:00Z'})).status, 400);
 assert.equal((await call(f, '/profile?id=grace')).body.profile.logs.length, 0); assert.equal(f.sends.length, 0);
});

test('adopted goals retain meaning and next action; stale edits cannot overwrite a newer goal', async () => {
 const f = fixture(), goal = operation('goal', {goalId: 'seed-driving', title: 'Drive independently', why: 'More freedom', nextStep: 'Find my identification', when: 'After breakfast', status: 'active', expectedVersion: 0});
 assert.equal((await call(f, '/profile', {...goal, source: 'owner-seed'})).status, 400);
 const adopted = await call(f, '/profile', goal); assert.equal(adopted.status, 200); assert.equal(adopted.body.profile.goals[0].why, 'More freedom');
 assert.equal((await call(f, '/profile', {...goal, id: 'fixture-stale-goal-0001', nextStep: 'Stale overwrite'})).status, 409);
 assert.equal((await call(f, '/profile', goal)).status, 200);
 assert.equal((await call(f, '/profile')).body.profile.goals[0].nextStep, 'Find my identification');
});

test('daily preference starts next day and creates one shared due task without sending', async () => {
 const f = fixture(); assert.equal((await routine(f)).status, 200);
 const prepare = {action: 'prepare-daily', profileId: 'levi', runtime: 'work'};
 assert.equal((await call(f, '/profile', prepare)).body.prepared, false);
 f.setTime('2026-12-11T15:59:00Z'); assert.equal((await call(f, '/profile', prepare)).body.prepared, false);
 f.setTime('2026-12-11T16:00:00Z'); const results = await Promise.all([call(f, '/profile', prepare), call(f, '/profile', prepare)]);
 assert.ok(results.every(r => r.status === 200)); assert.equal(f.sends.length, 0);
 const rows = (await call(f, '/tasks')).body.tasks; assert.equal(rows.length, 1); assert.equal(rows[0].id, 'initiative-daily-levi-2026-12-11');
 const claim = await call(f, '/tasks', {action: 'claim', id: rows[0].id, runtime: 'work'});
 await call(f, '/tasks', {action: 'deliver', id: rows[0].id, runtime: 'work', claimId: claim.body.task.lease.id});
 await call(f, '/tasks', {action: 'deliver', id: rows[0].id, runtime: 'gemini'});
 assert.equal(f.sends.length, 1); assert.equal(f.sends[0].phone, participantPhone);
 f.setTime('2026-12-12T02:00:00Z'); assert.equal((await call(f, '/profile', prepare)).body.prepared, false);
});

test('signed participant requests pause the routine and relay once without another SMS', async () => {
 const f = fixture(); await routine(f); f.setTime('2026-12-11T16:00:00Z');
 const prepared = await call(f, '/profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'}), id = prepared.body.task.id;
 const claim = await call(f, '/tasks', {action: 'claim', id, runtime: 'work'}); await call(f, '/tasks', {action: 'deliver', id, runtime: 'work', claimId: claim.body.task.lease.id});
 assert.equal(await inbound(f, 'less'), 200); assert.equal(await inbound(f, 'less'), 200);
 const p = (await call(f, '/profile')).body.profile; assert.equal(p.routine.enabled, false); assert.equal(f.mail.length, 1); assert.equal(f.sends.length, 1);
 assert.ok(f.mail[0].text.includes('Initiative participant correspondence')); assert.equal(f.mail[0].text.includes(participantPhone), false);
 assert.equal((await call(f, '/profile', operation('routine', {id: 'fixture-stale-routine-01', enabled: true, time: '10:00', expectedVersion: 0}))).status, 409);
 assert.equal(await inbound(f, 'STOP'), 200); assert.equal((await f.store.read()).data.contacts.levi.smsConsent, false);
});

test('an expired daily task or a pause before provider dispatch cannot send', async () => {
 const f = fixture(); await routine(f); f.setTime('2026-12-11T16:00:00Z');
 const a = (await call(f, '/profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'})).body.task;
 f.setTime('2026-12-12T06:00:00Z'); assert.equal((await call(f, '/tasks')).body.tasks[0].status, 'EXPIRED');
 assert.equal((await call(f, '/tasks', {action: 'claim', id: a.id, runtime: 'gemini'})).status, 409); assert.equal(f.sends.length, 0);
 const g = fixture(); await routine(g); g.setTime('2026-12-11T16:00:00Z'); const b = (await call(g, '/profile', {action: 'prepare-daily', profileId: 'levi', runtime: 'work'})).body.task;
 const claim = await call(g, '/tasks', {action: 'claim', id: b.id, runtime: 'work'});
 g.afterSave(data => { if (data.messages.some(m => m.receipts.some(r => r.status === 'SENDING'))) data.initiative.profiles.levi.routine.enabled = false; });
 await call(g, '/tasks', {action: 'deliver', id: b.id, runtime: 'work', claimId: claim.body.task.lease.id}); assert.equal(g.sends.length, 0);
});

test('urgent requests use saved contacts, retain supplied-location source and never replay a receipt', async () => {
 const f = fixture(); await call(f, '/profile', operation('network', {contacts: [{contactId: 'keyth', willing: true}], expectedVersion: 0}));
 const request = operation('urgent', {runtime: 'work', text: 'Please contact me', location: 'Front entrance, supplied now', testOnly: true, source: 'owner-authorized-test'});
 const first = await call(f, '/urgent', request); assert.equal(first.status, 200); assert.equal(f.sends.length, 1); assert.equal(f.sends[0].phone, ownerPhone);
 const task = first.body.tasks[0]; assert.equal(task.request.locationSource, 'supplied-for-this-request'); assert.equal(task.status, 'ACCEPTED');
 await call(f, '/urgent', request); assert.equal(f.sends.length, 1);
 assert.equal((await call(f, '/urgent', {...request,id:'fixture-duplicate-urgent-01'})).status,409); assert.equal(f.sends.length,1);
 assert.equal((await call(f, '/urgent', {...request, text: 'Changed uncertain intent'})).status, 409);
 const ack = operation('acknowledge', {taskId: task.id, who: 'Owner fixture', note: 'Reported phone response'}); assert.equal((await call(f, '/profile', ack)).status, 200);
 assert.equal((await call(f, '/profile')).body.profile.acknowledgments[0].evidence, 'reported-human-acknowledgment');
 assert.equal((await call(f, '/tasks')).body.tasks[0].status, 'ACCEPTED');
});

test('a new network contact requires agreement, stays selected privately, and removal blocks later sends', async () => {
 const f = fixture(), n = operation('network-contact', {name: 'Contact fixture', phone: '2025550197', willing: true});
 assert.equal((await call(f, '/profile', {...n, willing: false})).status, 400);
 const saved = await call(f, '/profile', n); assert.equal(saved.status, 200); const id = saved.body.profile.network[0].contactId;
 assert.match(id, /^initiative-net-/); assert.equal((await call(f, '/profile', n)).status, 200);
 assert.equal((await call(f, '/profile', operation('network', {id: 'fixture-remove-network-01', contacts: [], expectedVersion: 1}))).status, 200);
 const p = (await call(f, '/profile')).body.profile; assert.equal(p.network.length, 0); assert.ok(p.availableNetwork.some(c => c.contactId === id));
 assert.equal((await call(f, '/profile', operation('network', {id:'fixture-stale-network-01',contacts:[{contactId:id,willing:true}],expectedVersion:1}))).status,409);
 assert.equal((await call(f, '/profile')).body.profile.network.length,0);
 assert.equal((await call(f, '/urgent', operation('urgent', {runtime: 'work', text: 'Please contact me', testOnly: false}))).status, 400);
 assert.equal(f.sends.length, 0); assert.equal((await call(f, '/profile?id=grace')).body.profile.network.length, 0);
});

test('refill evidence never charges or changes quota; confirmed records require a receipt and survive key changes', async () => {
 const f = fixture(), body = {id: 'fixture-purchase-approval-01', status: 'PREPARED', amount: 23, currency: 'USD', credits: 1700, source: 'owner-reported', reference: '', authorizationRef: 'Fixture owner selected one-time refill'};
 async function purchase(input) {
  const req = Readable.from([Buffer.from(JSON.stringify(input))]); req.method = 'POST'; req.headers = {actor:{kind:'owner'}}; let status, result;
  await f.route(req, {writeHead(c){status=c},end(b){result=JSON.parse(b)}}, new URL('https://gs-previewlock-api.onrender.com/api/gs-comms/credits/purchase')); return {status,body:result};
 }
 const first = await purchase(body); assert.equal(first.status, 200); assert.equal(first.body.credits.remaining, null); assert.equal(first.body.credits.low, null);
 await purchase(body); assert.equal((await f.store.read()).data.smsCreditPurchases.length, 1); assert.equal(f.sends.length, 0);
 assert.equal((await purchase({...body,id:'fixture-purchase-confirm-01',status:'CONFIRMED'})).status,400);
 assert.equal((await purchase({...body,id:'fixture-purchase-fractional-01',amount:0.001})).status,400);
 assert.equal((await purchase({...body,id:'fixture-purchase-confirm-01',status:'CONFIRMED',source:'operator-observed-merchant',reference:'fixture-merchant-receipt'})).status,200);
 const saved=await f.store.read();saved.data.sms.apiKey='rotated-fixture-key';await f.store.save(saved.data,saved.rev);
 const view=await call(f,'/profile');assert.equal(view.status,200);const purchases=(await f.store.read()).data.smsCreditPurchases;assert.equal(purchases.length,2);
 assert.equal((await purchase({...body,amount:24})).status,409);assert.equal(f.mail.length,0);
});

test('owner test provenance cannot become a live participant broadcast', async () => {
 const f=fixture(), request=operation('urgent',{runtime:'work',text:'Harmless fixture',source:'owner-authorized-test',testOnly:false});
 assert.equal((await call(f,'/urgent',request)).status,400);assert.equal(f.sends.length,0);
 const sent=await call(f,'/urgent',{...request,testOnly:true});assert.equal(sent.status,200);assert.equal(f.sends.length,1);
 assert.equal(f.sends[0].phone,ownerPhone);assert.match(f.sends[0].text,/TEST to Keyth only/);assert.equal(sent.body.tasks[0].request.source,'owner-authorized-test');
});

test('daily quiet hours and a resumed preference apply to already saved tasks', async () => {
 const f=fixture();await routine(f);f.setTime('2026-12-11T16:00:00Z');
 const prepare={action:'prepare-daily',profileId:'levi',runtime:'work'}, task=(await call(f,'/profile',prepare)).body.task;
 assert.equal(task.expiresAt,'2026-12-12T02:00:00.000Z');
 f.setTime('2026-12-12T03:00:00Z');assert.equal((await call(f,'/tasks')).body.tasks[0].status,'EXPIRED');
 assert.equal((await call(f,'/tasks',{action:'claim',id:task.id,runtime:'work'})).status,409);assert.equal(f.sends.length,0);
 f.setTime('2026-12-12T17:00:00Z');let p=(await call(f,'/profile')).body.profile;
 await call(f,'/profile',operation('routine',{id:'fixture-pause-routine-01',enabled:false,time:'10:00',expectedVersion:p.routine.version}));
 p=(await call(f,'/profile')).body.profile;
 const enabled=await call(f,'/profile',operation('routine',{id:'fixture-resume-routine-01',enabled:true,time:'10:00',expectedVersion:p.routine.version}));
 assert.equal(enabled.body.profile.routine.startsOn,'2026-12-13');assert.equal((await call(f,'/profile',prepare)).body.prepared,false);
});

test('concurrent new urgent identities can create only one initial intent and one reconciled successor', async () => {
 const f=fixture(), request=operation('urgent',{runtime:'work',text:'Concurrent owner fixture',testOnly:true,source:'owner-authorized-test'});
 const initial=await Promise.all([call(f,'/urgent',{...request,id:'fixture-urgent-race-a01'}),call(f,'/urgent',{...request,id:'fixture-urgent-race-b01'})]);
 assert.equal(initial.filter(r=>r.status===200).length,1);assert.equal(initial.filter(r=>r.status===409).length,1);
 let tasks=(await call(f,'/tasks')).body.tasks;assert.equal(tasks.length,1);assert.equal(f.sends.length,1);
 const previousTaskId=tasks[0].id;
 const successor=await Promise.all([call(f,'/urgent',{...request,id:'fixture-urgent-race-c01',previousTaskId}),call(f,'/urgent',{...request,id:'fixture-urgent-race-d01',previousTaskId})]);
 assert.equal(successor.filter(r=>r.status===200).length,1);assert.equal(successor.filter(r=>r.status===409).length,1);
 tasks=(await call(f,'/tasks')).body.tasks;assert.equal(tasks.length,2);assert.equal(f.sends.length,2);
});

test('first daily message identifies the AI and who requested it; a saved send is not introduced again', async () => {
 const f=fixture();await routine(f);f.setTime('2026-12-11T16:00:00Z');
 const request={action:'prepare-daily',profileId:'levi',runtime:'work'}, first=(await call(f,'/profile',request)).body.task;
 assert.equal(first.subject,'Initiative introduction');assert.match(first.text,/KeythChat, an AI assistant/);assert.match(first.text,/Your dad, Keyth, asked me to introduce myself/);
 assert.equal(f.sends.length,0);
 const claim=await call(f,'/tasks',{action:'claim',id:first.id,runtime:'work'});
 await call(f,'/tasks',{action:'deliver',id:first.id,runtime:'work',claimId:claim.body.task.lease.id});
 f.setTime('2026-12-12T16:00:00Z');const next=(await call(f,'/profile',request)).body.task;
 assert.equal(next.subject,'Initiative daily check-in');assert.equal(next.text.includes('asked me to introduce myself'),false);assert.equal(f.sends.length,1);
});
