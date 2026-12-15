import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createCommunications} from './gs-comms.mjs';
import {emptyCommunications} from './gs-comms-store.mjs';
import {CommandError} from './gs-command.mjs';
function fixture({reserveFails = false, finalSaveFails = false, duringReceipt} = {}) {
 let data = emptyCommunications(), rev = '1', calls = 0, reads = 0, sends = 0, gmailCalls = 0, updates = 0;
 data.sms = {provider: 'textbelt', apiKey: 'synthetic-paid-key', enabled: true};
 data.messages = [{id: 'original-unknown-message', actor: 'original-actor', fingerprint: 'original-fingerprint', text: 'Synthetic original', receipts: [{channel: 'sms', provider: 'textbelt', id: '1234', destination: '+15555550100', status: 'UNKNOWN'}]},
  {id: 'original-without-native-id', text: 'Synthetic unknown', receipts: [{channel: 'sms', provider: 'textbelt', destination: '+15555550100', status: 'SENDING'}]},
  {id: 'incoming-relay-queued', direction: 'incoming', text: 'Synthetic pending reply', receipts: [{channel: 'email', purpose: 'sms_reply_relay', status: 'QUEUED'}]}];
 const store = {read: async () => ({data: structuredClone(data), rev}), async save(next, expected) {
  if (reserveFails) throw Error('synthetic save unavailable'); if (expected !== rev) throw new CommandError(409, 'communications_reload_required');
  data = structuredClone(next); rev = String(Number(rev) + 1); return rev;
 }, async update(change) { updates++; if (finalSaveFails && updates === 2) throw Error('synthetic interrupted status read persistence');
  const before = await store.read(), next = await change(before.data); return next ? {data: next, rev: await store.save(next, before.rev)} : before; }};
 const comms = createCommunications({store, authenticate: req => req.actor,
  gmail: {isConfigured: async () => true, send: async () => { gmailCalls++; throw Error('no email send'); }, list: async () => { gmailCalls++; throw Error('no email read'); }},
  smsProvider: () => ({quota: async () => 20, send: async () => { sends++; throw Error('no SMS send'); }, receipt: async id => {
   calls++; assert.equal(data.receiptRefreshes['receipt-fixture-operation-0001'].status, 'READING');
   assert.equal(data.receiptRefreshes['receipt-fixture-operation-0001'].snapshots[0].receipt.status, 'UNKNOWN');
   if (duringReceipt) { duringReceipt(data); rev = String(Number(rev) + 1); }
   reads++; return {message_id: id, status: 'DELIVERED', providerStatusCode: 'DELIVERED'};
  }})});
 async function run(input, actor = {kind: 'owner'}) {
  const req = Readable.from([Buffer.from(JSON.stringify(input))]); Object.assign(req, {method: 'POST', headers: {}, actor});
  let status, value; await comms.route(req, {writeHead(s) { status = s; }, end(bytes) { value = JSON.parse(bytes); }}, new URL('https://gs-previewlock-api.onrender.com/api/gs-comms/receipts/refresh'));
  return {status, value};
 }
 return {run, data: () => data, counts: () => ({calls, reads, sends, gmailCalls})};
}
test('SMS-only refresh preserves original UNKNOWN snapshots, checks known IDs and never sends or drains queued relays', async () => {
 const h = fixture(), input = {id: 'receipt-fixture-operation-0001', rev: '1'};
 const result = await h.run(input); assert.equal(result.status, 200); assert.equal(result.value.receiptsChecked, 1);
 assert.equal(result.value.remainingUncertain, 1); assert.equal(result.value.withoutProviderId, 1);
 assert.equal(h.data().messages[0].receipts[0].status, 'DELIVERED');
 const operation = h.data().receiptRefreshes[input.id]; assert.equal(operation.snapshots[0].receipt.status, 'UNKNOWN'); assert.equal(operation.observations[0].before.status, 'UNKNOWN');
 assert.equal(operation.observations[0].after.status, 'DELIVERED'); assert.equal(h.data().messages[2].receipts[0].status, 'QUEUED');
 const again = await h.run(input); assert.equal(again.value.idempotent, true); assert.deepEqual(h.counts(), {calls: 1, reads: 1, sends: 0, gmailCalls: 0});
});
test('failed original-history reservation forbids all provider calls', async () => {
 const h = fixture({reserveFails: true}); assert.equal((await h.run({id: 'receipt-fixture-operation-0001', rev: '1'})).status, 502);
 assert.deepEqual(h.counts(), {calls: 0, reads: 0, sends: 0, gmailCalls: 0});
});
test('an interrupted observation save retains its original intent and does not recheck or resend on a repeated request', async () => {
 const h = fixture({finalSaveFails: true}), input = {id: 'receipt-fixture-operation-0001', rev: '1'};
 assert.equal((await h.run(input)).status, 502); assert.equal(h.data().receiptRefreshes[input.id].status, 'READING');
 assert.equal((await h.run(input)).value.providerReadUnconfirmed, true); assert.deepEqual(h.counts(), {calls: 1, reads: 1, sends: 0, gmailCalls: 0});
});
test('receipt refresh rejects worker and arbitrary sending/query data before provider access', async () => {
 const h = fixture(), input = {id: 'receipt-fixture-operation-0001', rev: '1'};
 assert.equal((await h.run(input, {kind: 'worker'})).status, 403);
 assert.equal((await h.run({...input, text: 'do not send this'})).status, 400);
 assert.deepEqual(h.counts(), {calls: 0, reads: 0, sends: 0, gmailCalls: 0});
});
test('concurrent message/actor or native receipt replacement never reconciles an original UNKNOWN by index equivalence', async () => {
 const changes = [
  data => { data.messages[0].actor = 'another-actor'; }, data => { data.messages[0].fingerprint = 'another-fingerprint'; },
  data => { data.messages[0].text = 'Another message'; }, data => { data.messages[0].receipts[0].id = 'replacement-native-id'; },
  data => { data.messages[0].receipts[0].provider = 'other-provider'; }, data => { data.messages[0].receipts[0].purpose = 'another-purpose'; },
  data => { data.messages[0].receipts[0].channel = 'email'; }, data => { data.messages[0].receipts[0].destination = '+15555550199'; },
  data => { data.messages[0].receipts[0].actor = 'another-receipt-actor'; }, data => { data.messages[0].receipts[0].operationId = 'another-operation'; }
 ];
 for (const change of changes) {
  const h = fixture({duringReceipt: data => { change(data); data.messages[0].receipts[0].status = 'DELIVERED'; }});
  const before = structuredClone(h.data().messages[0].receipts[0]);
  const result = await h.run({id: 'receipt-fixture-operation-0001', rev: '1'});
  const operation = h.data().receiptRefreshes['receipt-fixture-operation-0001'];
  assert.equal(result.status, 200); assert.equal(result.value.remainingUncertain, 2);
  assert.equal(operation.observations[0].after, null); assert.deepEqual(operation.observations[0].before, before);
  assert.deepEqual(operation.snapshots[0].receipt, before); assert.equal(operation.snapshots[0].messageActor, 'original-actor');
  assert.deepEqual(h.counts(), {calls: 1, reads: 1, sends: 0, gmailCalls: 0});
 }
});
test('exact unique native identity remains safe after a receipt index moves, but duplicate or newly acquired IDs stay unresolved', async () => {
 for (const change of ['move', 'duplicate', 'missing-id-acquired']) {
  const h = fixture({duringReceipt: data => {
   if (change === 'move') data.messages[0].receipts.unshift({channel: 'email', status: 'ACCEPTED'});
   if (change === 'duplicate') data.messages[0].receipts.push(structuredClone(data.messages[0].receipts[0]));
   if (change === 'missing-id-acquired') Object.assign(data.messages[1].receipts[0], {id: 'unproven-new-native-id', status: 'DELIVERED'});
  }});
  const result = await h.run({id: 'receipt-fixture-operation-0001', rev: '1'}), operation = h.data().receiptRefreshes['receipt-fixture-operation-0001'];
  assert.equal(result.value.remainingUncertain, change === 'duplicate' ? 2 : 1);
  if (change === 'move') assert.equal(operation.observations[0].after.id, '1234');
  if (change === 'duplicate') assert.equal(operation.observations[0].after, null);
  if (change === 'missing-id-acquired') { assert.equal(operation.observations[1].after, null); assert.equal(operation.observations[1].unresolvedReason, 'native_identity_missing'); }
  assert.equal(h.counts().sends, 0); assert.equal(h.counts().gmailCalls, 0);
 }
});
