import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createGithubBoardBridge} from './gs-command-github.mjs';
import {emptyLedger} from './gs-command.mjs';
const sessionId = 'GS-AC-20261201T020138000Z-R7N4K2QX', automationId = '6b0d936a65a48191bdf9d232a41e426e';
const id = 'canonical-audit-bridge-fixture-001', path = 'tools-home/tools/command-center/requests/coordinator/' + id + '.json';
const input = {schema: 'GS-Command-Request-1', operation: 'mail_audit', protocol:'GS-Mail-Browser-Audit-3',purposeId:'mail-browser-purpose-'+'a'.repeat(32), automationId, sessionId, event: {id, type: 'message', text: 'Canonical GS browser mailbox audit R3'}};
const identity = {actorId: '251250579', commit: 'b'.repeat(40), runId: '123456789'};
function fixture({document = input, sourceIdentity = identity, elapsed = 0, actorStatus = 'ACTIVE'} = {}) {
 const ledger = emptyLedger(); ledger.sessions[sessionId] = {id: sessionId, role: '00', workerType: 'scheduled', sessionRef: automationId, status: actorStatus};
 let calls = 0, stateReads = 0, time = 0;
 const bridge = createGithubBoardBridge(null, {clock: () => time, verify: async () => sourceIdentity,
  readSource: async (requestedPath, pin) => { assert.equal(requestedPath, path); assert.equal(pin.commit, sourceIdentity.commit); time += elapsed; return document; },
  store: {read: async () => { stateReads++; return {ledger, rev: 'board-revision'}; }}, mailAudit: {health: async () => ({schema: 'GS-Mail-Audit-Health-3', receipts: []}),
   run: async (actual, context, {budget}) => { assert.equal(actual, document); assert.equal(context.sourceCommit, identity.commit); assert.ok(budget.remaining() <= 45000);
    calls++; return {persisted: true, operation: 'mail_audit', eventId: id, sourceCommit: context.sourceCommit}; }}});
 const run = async (body = {path}) => { const req = Readable.from([JSON.stringify(body)]); Object.assign(req, {method: 'POST', headers: {authorization: 'synthetic-oidc'}});
  let status, value; await bridge(req, {writeHead(s) { status = s; }, end(bytes) { value = JSON.parse(bytes); }}, new URL('https://gs-previewlock-api.onrender.com/api/gs-command/github'));
  return {status, value}; };
 return {run, counts: () => ({calls, stateReads})};
}
test('only the exact pinned coordinator request enters the separately scoped internal canonical audit', async () => {
 const h = fixture(); const result = await h.run({path, operation: 'mail_send', mailbox: 'attacker@example.test'});
 assert.equal(result.status, 200); assert.equal(result.value.operation, 'mail_audit'); assert.deepEqual(h.counts(), {calls: 1, stateReads: 1});
});
test('a different helper, changed source-owner or arbitrary mailbox/query is denied before canonical-mail invocation', async () => {
 for (const options of [{document: {...input, automationId: 'another-helper'}}, {sourceIdentity: {...identity, actorId: 'other'}},
  {document: {...input, mailbox: 'other@example.test'}}, {document: {...input, query: 'secret query'}}]) {
  const h = fixture(options); assert.equal((await h.run()).status, options.document?.mailbox || options.document?.query ? 400 : 403); assert.equal(h.counts().calls, 0);
 }
});
test('spent request budget prevents audit work and private state reads instead of starting a late provider operation', async () => {
 const h = fixture({elapsed: 46000}); assert.equal((await h.run()).status, 503); assert.deepEqual(h.counts(), {calls: 0, stateReads: 0});
});
test('paused and retired coordinators cannot invoke audit or review, while BLOCKED remains eligible for legitimate reporting', async () => {
 for (const actorStatus of ['PAUSED', 'RETIRED']) for (const action of ['step', 'review']) {
  const document = {...input, action, ...(action === 'review' ? {reviewGeneration: 'mail-browser-generation-' + 'a'.repeat(32), reviewItems:[{itemId:'mail-item-'+'b'.repeat(32),result:'REVIEWED'}], draftsRemainUnsent: true} : {})};
  const h = fixture({actorStatus, document}); assert.equal((await h.run()).status, 403); assert.equal(h.counts().calls, 0);
 }
 const h = fixture({actorStatus: 'BLOCKED'}); assert.equal((await h.run()).status, 200); assert.equal(h.counts().calls, 1);
});
