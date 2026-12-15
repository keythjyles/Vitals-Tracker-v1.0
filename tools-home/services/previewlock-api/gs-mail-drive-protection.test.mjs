import test from 'node:test';
import assert from 'node:assert/strict';
import {createMailDriveProtection, mailRecoverySources, MAIL_PROTECTION_FIELDS} from './gs-mail-drive-protection.mjs';

const FILES = Object.freeze({original: 'mailOriginalFixture123', archive: 'mailArchiveFixture123', canary: 'mailCanaryFixture123'});
const OWNER = 'kjiles71@gmail.com';
const REQUEST = 'recovery-fixture-lock-01';
const clone = x => structuredClone(x);
function fixture() {
 const files = new Map(Object.values(FILES).map(id => [id, {id, name: 'Existing mail record', mimeType: 'application/vnd.google-apps.document',
  version: '100', modifiedTime: '2026-12-15T15:00:00Z', parents: ['originalParent123'], trashed: false, explicitlyTrashed: false,
  ownedByMe: true, owners: [{emailAddress: OWNER, permissionId: 'existingOwner123'}],
  capabilities: {canModifyOwnerContentRestriction: true, canRemoveContentRestriction: true}, appProperties: {existingPrivateProperty: 'preserve'}}]));
 const calls = [], fault = {}, item = () => files.get(FILES.canary);
 let etagEnabled = true, readNumber = 0, patchNumber = 0;
 const snapshot = id => ({item: clone(files.get(id)), etag: etagEnabled ? '"drive-version-' + files.get(id).version + '"' : null});
 async function read(id) {
  readNumber++;calls.push({method: 'GET', id});
  await fault.beforeRead?.({id, readNumber});
  if (fault.readFailure === readNumber) throw Error('private provider failure');
  const result = snapshot(id);await fault.afterRead?.({id, readNumber, result});return result;
 }
 async function patch(id, etag, body) {
  patchNumber++;calls.push({method: 'PATCH', id, etag, body: clone(body)});
  await fault.beforePatch?.({id, etag, body, patchNumber});
  assert.equal(etag, snapshot(id).etag, 'real provider If-Match precondition');
  if (fault.patchFailureBefore === patchNumber) throw Error('private provider failure');
  const value = files.get(id);
  if (body.appProperties) value.appProperties = {...value.appProperties, ...body.appProperties};
  if (body.contentRestrictions) value.contentRestrictions = body.contentRestrictions[0].readOnly ? clone(body.contentRestrictions) : [];
  value.version = String(BigInt(value.version) + 1n);value.modifiedTime = '2026-12-15T15:01:' + patchNumber + '0Z';
  const result = snapshot(id);await fault.afterPatch?.({id, body, patchNumber, result});
  if (fault.patchFailureAfter === patchNumber) throw Error('provider reply lost');
  return result;
 }
 const adapter = () => createMailDriveProtection({read, patch, sources: FILES});
 return {files, calls, fault, item, adapter, read, patch, set noEtag(v) {etagEnabled = !v;}};
}
async function lockInput(f, record = 'canary') {return {record, action: 'lock', expected: (await f.adapter().inspect(OWNER, record)).expected};}
async function unlockInput(f, locked) {return {record: 'canary', action: 'unlock', expected: (await f.adapter().inspect(OWNER, 'canary')).expected,
 heldRequestId: locked.operation.requestId, heldHash: locked.operation.hash};}
const writes = f => f.calls.filter(x => x.method === 'PATCH');
const applies = f => writes(f).filter(x => x.body.contentRestrictions);

test('inspect is read-only, uses only registered IDs and reports actual scope and metadata', async () => {
 const f = fixture();for (const [record, id] of Object.entries(FILES)) {
  const result = await f.adapter().inspect(OWNER, record);assert.equal(result.item.id, id);assert.equal(result.expected.version, '100');
  assert.match(result.expected.etag, /^"/);assert.equal(result.writePreconditionAvailable, true);
  assert.equal(result.lifecycleProtected, false);assert.equal(result.immutable, false);
 }
 assert.equal(writes(f).length, 0);assert.match(MAIL_PROTECTION_FIELDS, /ownerRestricted/);assert.match(MAIL_PROTECTION_FIELDS, /canModifyOwnerContentRestriction/);
});
test('secondary account and arbitrary/URL IDs are rejected before any provider call', async () => {
 const f = fixture();await assert.rejects(f.adapter().inspect('keythjyles2@gmail.com', 'canary'), {status: 403});
 for (const id of ['unregisteredFile123', 'https://www.googleapis.com/drive/v3/files/x', '__proto__'])
  await assert.rejects(f.adapter().inspect(OWNER, id), {status: 400});
 assert.equal(f.calls.length, 0);
});
test('private registry requires exactly three distinct safe role pointers; missing/bad configuration fails closed', async () => {
 assert.deepEqual(mailRecoverySources(JSON.stringify(FILES)), FILES);
 for (const value of [undefined, '', 'invalid JSON', {}, {...FILES, extra: 'otherFixture123'}, {...FILES, original: FILES.archive},
  {...FILES, original: 'https://foreign.example/file'}, {...FILES, canary: null}, Object.values(FILES)]) {
  assert.equal(mailRecoverySources(value), null);
  const f = fixture(), adapter = createMailDriveProtection({read: f.read, patch: f.patch, sources: value});
  await assert.rejects(adapter.inspect(OWNER, 'canary'), {status: 503});
  await assert.rejects(adapter.inspect('keythjyles2@gmail.com', 'canary'), {status: 403});assert.equal(f.calls.length, 0);
 }
 const mutable = {...FILES}, f = fixture(), adapter = createMailDriveProtection({read: f.read, patch: f.patch, sources: mutable});
 mutable.canary = 'foreignReplacement123';assert.equal((await adapter.inspect(OWNER, 'canary')).item.id, FILES.canary);
});
test('incomplete or mismatched native owner, file identity and lifecycle metadata fails closed', async t => {
 for (const [label, mutate] of [
  ['id', x => x.id = FILES.original], ['mime', x => x.mimeType = 'application/pdf'], ['owned', x => delete x.ownedByMe],
  ['owner', x => x.owners[0].emailAddress = 'other@example.test'], ['multiple owners', x => x.owners.push({emailAddress: OWNER})],
  ['parents', x => delete x.parents], ['empty parents', x => x.parents = []], ['version', x => x.version = 'unknown'],
  ['trash', x => delete x.trashed], ['explicit trash', x => delete x.explicitlyTrashed], ['shared drive', x => x.driveId = 'sharedDrive123'],
  ['restriction type', x => x.contentRestrictions = {}], ['property type', x => x.appProperties = []]
 ]) await t.test(label, async () => {const f = fixture();mutate(f.item());await assert.rejects(f.adapter().inspect(OWNER, 'canary'), {status: 409});assert.equal(writes(f).length, 0);});
});
test('stale metadata, changed ETag and supplied fingerprint cannot authorize a PATCH', async () => {
 const f = fixture(), input = await lockInput(f);f.item().version = '101';
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 409});assert.equal(writes(f).length, 0);
 input.expected = (await f.adapter().inspect(OWNER, 'canary')).expected;input.expected.fingerprint = '0'.repeat(64);
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 409});assert.equal(writes(f).length, 0);
});
test('missing or weak provider ETag never degrades to an unconditional mutation', async () => {
 const f = fixture();f.noEtag = true;const input = await lockInput(f);
 assert.equal((await f.adapter().inspect(OWNER, 'canary')).writePreconditionAvailable, false);
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 409});assert.equal(writes(f).length, 0);
 const adapter = createMailDriveProtection({read: async id => ({item: clone(f.files.get(id)), etag: 'W/"weak"'}), patch: f.patch, sources: FILES});
 const weak = await adapter.inspect(OWNER, 'canary');assert.equal(weak.writePreconditionAvailable, false);
 await assert.rejects(adapter.change(OWNER, REQUEST, {record: 'canary', action: 'lock', expected: weak.expected}), {status: 409});assert.equal(writes(f).length, 0);
});
test('Trash and absent owner lock capability are inspected but cannot be changed', async t => {
 for (const [label, mutate, status] of [['trash', x => x.trashed = true, 409], ['explicit Trash', x => x.explicitlyTrashed = true, 409],
  ['permission false', x => x.capabilities.canModifyOwnerContentRestriction = false, 403], ['permission missing', x => delete x.capabilities, 403]])
  await t.test(label, async () => {const f = fixture();mutate(f.item());const input = await lockInput(f);await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status});assert.equal(writes(f).length, 0);});
});
test('preexisting foreign or editor content restrictions are preserved without reservation', async () => {
 for (const r of [{readOnly: true, ownerRestricted: true, reason: 'Other review'}, {readOnly: true, ownerRestricted: false}, {readOnly: false, reason: 'Existing reason'}]) {
  const f = fixture();f.item().contentRestrictions = [r];const input = await lockInput(f);
  await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 409});assert.deepEqual(f.item().contentRestrictions, [r]);assert.equal(writes(f).length, 0);
 }
});
test('lock reserves provider intent before one owner-only restriction and verifies fresh readback', async () => {
 const f = fixture(), input = await lockInput(f), before = clone(f.item());
 const saved = await f.adapter().change(OWNER, REQUEST, input), [reservation, content] = writes(f);
 assert.equal(writes(f).length, 2);assert.equal(applies(f).length, 1);
 assert.deepEqual(Object.keys(reservation.body), ['appProperties']);assert.equal(reservation.body.appProperties.gsMLState, 'INTENT');
 assert.equal(content.body.appProperties.gsMLState, 'APPLIED');assert.equal(content.etag, '"drive-version-101"');
 const r = content.body.contentRestrictions[0];assert.equal(r.readOnly, true);assert.equal(r.ownerRestricted, true);assert.ok(r.reason.includes(REQUEST));
 assert.equal(saved.operation.state, 'APPLIED');assert.equal(saved.operation.reconciled, false);assert.equal(saved.item.version, '102');
 assert.equal(saved.item.appProperties.existingPrivateProperty, before.appProperties.existingPrivateProperty);
 for (const key of ['id', 'parents', 'owners', 'trashed', 'name', 'mimeType']) assert.deepEqual(saved.item[key], before[key]);
 assert.equal(saved.lifecycleProtected, false);assert.equal(saved.immutable, false);
});
test('only exact held marker/hash and current snapshot can remove our lock; unlock has durable receipt', async () => {
 const f = fixture(), locked = await f.adapter().change(OWNER, REQUEST, await lockInput(f)), input = await unlockInput(f, locked);
 const saved = await f.adapter().change(OWNER, 'recovery-fixture-unlock-01', input);
 assert.equal(saved.operation.state, 'APPLIED');assert.equal(saved.operation.action, 'unlock');assert.deepEqual(saved.item.contentRestrictions, []);
 assert.equal(applies(f).length, 2);assert.equal(saved.item.appProperties.gsMLState, 'APPLIED');assert.equal(saved.item.appProperties.gsMLAction, 'unlock');
 const restarted = f.adapter();const retry = await restarted.change(OWNER, 'recovery-fixture-unlock-01', input);
 assert.equal(retry.operation.reconciled, true);assert.equal(writes(f).length, 4);
});
test('foreign restriction and wrong held receipt cannot be unlocked even by primary session', async () => {
 for (const fault of ['wrong hash', 'wrong held id', 'foreign reason', 'missing permission']) {
  const f = fixture(), locked = await f.adapter().change(OWNER, REQUEST, await lockInput(f));
  if (fault === 'foreign reason') f.item().contentRestrictions[0].reason = 'Existing owner review';
  if (fault === 'missing permission') f.item().capabilities.canRemoveContentRestriction = false;
  const input = await unlockInput(f, locked);
  if (fault === 'wrong hash') input.heldHash = '0'.repeat(64);
  if (fault === 'wrong held id') input.heldRequestId = 'different-existing-lock';
  await assert.rejects(f.adapter().change(OWNER, 'recovery-fixture-unlock-01', input), {status: fault === 'missing permission' ? 403 : 409});assert.equal(writes(f).length, 2);
 }
});
test('same accepted request reconciles after restart; changing its payload cannot replay', async () => {
 const f = fixture(), input = await lockInput(f);await f.adapter().change(OWNER, REQUEST, input);
 const saved = await f.adapter().change(OWNER, REQUEST, input);assert.equal(saved.operation.reconciled, true);assert.equal(writes(f).length, 2);
 const altered = clone(input);altered.expected.version = '99';await assert.rejects(f.adapter().change(OWNER, REQUEST, altered), {status: 409});assert.equal(writes(f).length, 2);
});
test('uncertain reservation retains INTENT and prevents same and new requests after restart', async () => {
 const f = fixture(), input = await lockInput(f);f.fault.patchFailureAfter = 1;
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 502});assert.equal(f.item().appProperties.gsMLState, 'INTENT');assert.equal(applies(f).length, 0);
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 409});
 const latest = await lockInput(f);await assert.rejects(f.adapter().change(OWNER, 'different-fixture-request', latest), {status: 409});assert.equal(writes(f).length, 1);
});
test('lost content PATCH reply is reconciled by GET only without another mutation', async () => {
 const f = fixture(), input = await lockInput(f);f.fault.patchFailureAfter = 2;
 const saved = await f.adapter().change(OWNER, REQUEST, input);assert.equal(saved.operation.reconciled, true);assert.equal(writes(f).length, 2);
 await f.adapter().change(OWNER, REQUEST, input);assert.equal(applies(f).length, 1);
});
test('unapplied or unreadable content PATCH outcome preserves original intent and blocks replay', async () => {
 const f = fixture(), input = await lockInput(f);f.fault.patchFailureBefore = 2;
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 502});assert.equal(f.item().appProperties.gsMLState, 'INTENT');
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 409});assert.equal(writes(f).length, 2);assert.equal(f.item().contentRestrictions, undefined);
});
test('accepted change with readback failure stays unverified until later read; never retried', async () => {
 const f = fixture(), input = await lockInput(f);f.fault.afterPatch = ({patchNumber}) => {if (patchNumber === 2) f.fault.readFailure = f.calls.filter(x => x.method === 'GET').length + 1;};
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 502});assert.equal(f.item().appProperties.gsMLState, 'APPLIED');
 const saved = await f.adapter().change(OWNER, REQUEST, input);assert.equal(saved.operation.reconciled, true);assert.equal(writes(f).length, 2);
});
test('change between intent response and readback prevents content PATCH despite valid new version', async () => {
 const f = fixture(), input = await lockInput(f);f.fault.afterPatch = ({patchNumber}) => {if (patchNumber === 1) f.item().version = '200';};
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 409});assert.equal(applies(f).length, 0);assert.equal(f.item().appProperties.gsMLState, 'INTENT');
});
test('conditional content PATCH prevents a race after reserved read and never overwrites concurrent metadata', async () => {
 const f = fixture(), input = await lockInput(f);f.fault.beforePatch = ({patchNumber}) => {if (patchNumber === 2) {f.item().version = '200';f.item().name = 'Concurrent owner edit';}};
 await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 502});assert.equal(f.item().name, 'Concurrent owner edit');assert.equal(f.item().contentRestrictions, undefined);assert.equal(writes(f).length, 2);
});
test('readback must match exact marker and retain identity/location/private properties', async () => {
 for (const fault of ['marker', 'location', 'property']) {
  const f = fixture(), input = await lockInput(f);f.fault.afterPatch = ({patchNumber}) => {if (patchNumber !== 2) return;
   if (fault === 'marker') f.item().contentRestrictions[0].reason = 'Other lock';
   if (fault === 'location') f.item().parents = ['otherParent123'];
   if (fault === 'property') f.item().appProperties.existingPrivateProperty = 'Changed by other writer';
  };
  await assert.rejects(f.adapter().change(OWNER, REQUEST, input), {status: 409});assert.equal(writes(f).length, 2);
 }
});
test('invalid action, identifiers, expected version and hash cannot start an intent', async () => {
 const f = fixture(), input = await lockInput(f);
 for (const [requestId, data] of [['short', input], [REQUEST, {...input, action: 'restore'}], [REQUEST, {...input, expected: null}],
  [REQUEST, {...input, expected: {...input.expected, version: null}}], [REQUEST, {...input, expected: {...input.expected, fingerprint: 'forged'}}],
  [REQUEST, {...input, id: FILES.original}]])
  await assert.rejects(f.adapter().change(OWNER, requestId, data), {status: 400});
 assert.equal(writes(f).length, 0);
});
test('concurrent requests on the same inspected version cannot perform two content mutations', async () => {
 const f = fixture(), input = await lockInput(f);
 const results = await Promise.allSettled([f.adapter().change(OWNER, REQUEST, input), f.adapter().change(OWNER, 'other-concurrent-request', input)]);
 assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);assert.equal(applies(f).length, 1);
 assert.equal(f.item().appProperties.gsMLState, 'APPLIED');
});
