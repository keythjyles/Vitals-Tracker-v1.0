import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {importBoard, handleCommandImport} from './gs-command-import.mjs';
import {emptyLedger, applyEvent} from './gs-command.mjs';
import {Readable} from 'node:stream';
const owner = {kind: 'owner'};
const ids = ['GS-A3-20261130T160000000Z-ABCDEFGH', 'GS-A3-20261130T160000000Z-ABCDEFGI'];
const page = 'page_0123456789abcdef0123456789abcdef';
function fixture() {
 const markdown = 'Fixture roster: ' + ids.join(' / ') + '\nGS-003 is owned by ' + ids[0] + '. Retired support is ' + ids[1] + '.';
 const checksum = createHash('sha256').update(markdown).digest('hex');
 const block = {id: 'fixture-block', markdown, hash: 'opaque-provider-revision-hash'};
 return {id: 'fixture-import-00001', authorizationRef: 'Explicit fixture migration; no cutover',
  snapshot: {content: {page_id: page, blocks: [block], through_sequence: 2}, metadata: {page_id: page, url: 'https://chatgpt.com/space/' + page}},
  sourceDigests: {[block.id]: {providerHash: block.hash, sha256: checksum}},
  sessions: ids.map((id, i) => ({id, role: '03', workerType: 'chat', status: i ? 'RETIRED' : 'PAUSED',
   sessionRef: 'fixture-session-' + i, label: 'Fixture session ' + i, sourceBlockId: block.id})),
  tasks: [{id: 'GS-003', ownerId: ids[0], sourceBlockId: block.id}],
  scheduledIdentities: [{automationId: 'fixture-existing-schedule', registeredSessionId: null, state: 'unregistered'}]};
}
test('private import preserves exact source blocks, retired identities, explicit ownership and unregistered schedules', () => {
 const input = fixture(), state = importBoard(emptyLedger(), input, owner);
 assert.equal(Object.keys(state.sessions).length, 2);
 assert.equal(state.sessions[ids[1]].status, 'RETIRED');
 assert.equal(state.tasks['GS-003'].ownerId, ids[0]);
 assert.deepEqual(state.imports[0].snapshot, input.snapshot);
 assert.equal(state.imports[0].scheduledIdentities[0].registeredSessionId, null);
 assert.equal(state.events[0].input.instructionAuthority, false);
 assert.equal(importBoard(state, fixture(), owner), state);
 assert.throws(() => importBoard(state, {...fixture(), authorizationRef: 'Changed'}, owner), /import_id_conflict/);
});
test('imports cannot fabricate/omit observed identities, alter source hashes, or overwrite a live ledger', () => {
 const missing = fixture(); missing.sessions.pop(); assert.throws(() => importBoard(emptyLedger(), missing, owner), /unmapped_observed_identity/);
 const fabricated = fixture(); fabricated.sessions[0].id = fabricated.sessions[0].id.replace('ABCDEFGH', 'ABCDEFGZ');
 assert.throws(() => importBoard(emptyLedger(), fabricated, owner), /invalid_session_mapping/);
 const altered = fixture(); altered.snapshot.content.blocks[0].markdown += ' tampered';
 assert.throws(() => importBoard(emptyLedger(), altered, owner), /invalid_source_block/);
 const live = importBoard(emptyLedger(), fixture(), owner);
 assert.throws(() => importBoard(live, {...fixture(), id: 'fixture-import-00002'}, owner), /empty_ledger/);
 assert.throws(() => importBoard(emptyLedger(), fixture(), {kind: 'worker', role: '03', workerType: 'scheduled', scopes: []}), /import_denied/);
});
test('import route requires a manager, a current revision and a verified private save', async () => {
 let writes = 0;
 const store = {async read() { return {ledger: emptyLedger(), rev: null}; }, async save() { writes++; throw Error('fixture storage failure'); }};
 const run = async (actor, rev) => {
  const req = Readable.from([JSON.stringify({rev, import: fixture()})]); req.method = 'POST'; req.headers = {};
  const res = {writeHead(status) { this.status = status; }, end(value) { this.body = JSON.parse(value); }};
  await handleCommandImport(req, res, new URL('https://fixture.test/api/gs-command/import'), null, {authenticate: () => actor, store}); return res;
 };
 assert.equal((await run(null, null)).status, 401); assert.equal(writes, 0);
 assert.equal((await run(owner, 'stale')).status, 409); assert.equal(writes, 0);
 const failed = await run(owner, null); assert.equal(failed.status, 502); assert.equal(failed.body.persisted, undefined);
});
