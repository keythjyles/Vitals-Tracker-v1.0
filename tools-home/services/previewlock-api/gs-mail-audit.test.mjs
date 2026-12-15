import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createMailAuditStore, auditHash, auditBudget, MAIL_AUDIT_PATH, MAIL_AUDIT_OWNER, MailAuditError} from './gs-mail-audit-store.mjs';
import {createMailPacketProvider, MAIL_PACKET_APPROVAL} from './gs-mail-packet.mjs';
import {authorizeMailAudit, createMailAuditRuntime, mailReviewCopy, publicMailHealth} from './gs-mail-audit.mjs';
import {createMailAuditOwnerRoute} from './gs-mail-audit-route.mjs';
const now = 1797349200000, clientId = 'synthetic-drive-client', clientSecret = 'synthetic-drive-secret';
const sessionId = 'GS-AC-20261201T020138000Z-R7N4K2QX', automationId = '6b0d936a65a48191bdf9d232a41e426e';
function memory() {
 let data = null, revision = null, n = 0;
 return {clientHash: auditHash(clientId), configured: true, read: async () => ({data: structuredClone(data), rev: revision}),
  async save(next, rev) { if (rev !== revision) throw new MailAuditError(409, 'mail_audit_reload_required'); data = structuredClone(next); return revision = 'rev-' + ++n; },
  peek: () => data, mutate: change => change(data)};
}
function driveFixture() {
 const files = new Map(), requests = [], writes = [], permissions = [{id: 'owner-permission', type: 'user', role: 'owner', emailAddress: MAIL_AUDIT_OWNER}];
 let n = 0, wrongOwner = false, failCreate = false, failMediaRead = false, grantRejected = false, refreshExpiry;
 const metadata = file => ({id: file.id, name: file.name, mimeType: file.mimeType, parents: file.parents, version: String(file.version),
  size: String(Buffer.byteLength(file.text)), sha256Checksum: auditHash(Buffer.from(file.text)), trashed: file.trashed, explicitlyTrashed: false,
  owners: [{emailAddress: MAIL_AUDIT_OWNER}], shared: permissions.length !== 1, appProperties: file.appProperties});
 const request = async (value, init = {}) => {
  const url = new URL(value); requests.push({path: url.pathname, method: init.method || 'GET'});
  if (url.pathname.endsWith('/token')) return grantRejected ? Response.json({error: 'invalid_grant'}, {status: 400}) : Response.json({access_token: 'synthetic-drive-token', scope: 'https://www.googleapis.com/auth/drive', ...(refreshExpiry !== undefined ? {refresh_token_expires_in: refreshExpiry} : {})});
  if (url.pathname.endsWith('/about')) return Response.json({user: {emailAddress: wrongOwner ? 'other@example.test' : MAIL_AUDIT_OWNER}});
  if (url.pathname.endsWith('/generateIds')) return Response.json({ids: ['fixture-packet-file-' + ++n]});
  if (url.pathname.endsWith('/files/root')) return Response.json({id: 'fixture-root-001', mimeType: 'application/vnd.google-apps.folder', trashed: false,
   owners: [{emailAddress: MAIL_AUDIT_OWNER}], capabilities: {canAddChildren: true}});
  if ((url.pathname.endsWith('/files') && init.method === 'POST') || (url.pathname.startsWith('/upload/') && init.method === 'POST')) {
   let input, content = '';
   if (url.pathname.startsWith('/upload/')) {
    const boundary = String(init.headers['content-type']).split('boundary=')[1];
    const parts = Buffer.from(init.body).toString('utf8').split('--' + boundary);
    assert.equal(parts.length, 4);
    input = JSON.parse(parts[1].slice(parts[1].indexOf('\r\n\r\n') + 4, -2));
    content = parts[2].slice(parts[2].indexOf('\r\n\r\n') + 4, -2);
   } else input = JSON.parse(init.body);
   assert.equal(files.has(input.id), false, 'reserved file ID is never created twice');
   const file = {...input, text: content, version: 1, trashed: false}; files.set(file.id, file);
   writes.push({kind: url.pathname.startsWith('/upload/') ? 'json-create' : 'create', id: file.id});
   if (failCreate) { failCreate = false; throw Error('synthetic unknown creation outcome'); }
   return Response.json(metadata(file));
  }
  assert.equal(['PATCH', 'PUT', 'DELETE'].includes(init.method), false, 'Drive packets are never updated or deleted');
  const target = decodeURIComponent(url.pathname.split('/files/')[1] || '').split('/')[0], file = files.get(target);
  if (!file) return Response.json({error: 'synthetic file missing'}, {status: 404});
  if (url.pathname.endsWith('/permissions')) return Response.json({permissions: structuredClone(permissions)});
  if (url.searchParams.get('alt') === 'media') {
   if (failMediaRead) return Response.json({error: 'synthetic read failure'}, {status: 503});
   return new Response(file.text);
  }
  return Response.json(metadata(file));
 };
 return {request, files, writes, requests, permissions, wrongOwner: () => { wrongOwner = true; }, unknownCreate: () => { failCreate = true; },
  rejectGrant: () => { grantRejected = true; }, expiry: value => { refreshExpiry = value; }, failMedia: value => { failMediaRead = value; }};
}
function fixture({message, enforceCas = true, includeAll = false} = {}) {
 const store = memory(), drive = driveFixture({enforceCas});
 const session = {owner: MAIL_AUDIT_OWNER, refreshToken: 'synthetic-existing-refresh', expiresAt: now + 3600000,
  originalSessionExpiresAt: now + 86400000, providerExpiresAt: now + 3600000, providerExpiry: 'PROVIDER_REPORTED', sessionHash: 'c'.repeat(64), clientHash: store.clientHash};
 const body = message || {id: 'message01', threadId: 'thread01', labelIds: ['DRAFT'], headers: [{name: 'Subject', value: 'Synthetic pending draft'}],
  bodies: [{mimeType: 'text/plain', text: 'An unsent synthetic draft.'}], bodyComplete: true, attachments: [], trusted: false, instructionAuthority: false};
 let reads = 0, inventories = 0, draftMissing = false;
 const runtime = createMailAuditRuntime({store, clock: () => now, driveManager: {mailPacketCredentials: () => session},
  packetProvider: createMailPacketProvider({clientId, clientSecret, request: drive.request, clock: () => now}),
  mailboxFactory: async () => ({owner: {drafts: async () => { inventories++; return {drafts: draftMissing ? [] : [{id: 'r-draft01', message: {id: body.id, threadId: 'thread01'}}], nextPageToken: null}; },
   list: async view => { inventories++; return {messages: includeAll && view === 'ALL' ? [{id: body.id, threadId: 'thread01'}] : [], nextPageToken: null}; }, draft: async () => { reads++; if (draftMissing) throw new MailAuditError(404, 'gmail_draft_missing'); return {id: 'r-draft01', message: structuredClone(body)}; },
   read: async () => { reads++; return structuredClone(body); }}})});
 let step = 0;
 const context = (action = 'step', extra = {}) => ({actor: sessionId, eventId: 'mail-audit-fixture-operation-' + String(++step).padStart(4, '0'),
  sourceCommit: 'a'.repeat(40), sourceRunId: '123456789', requestPath: 'tools-home/tools/command-center/requests/coordinator/mail-audit-fixture-operation-' + String(step).padStart(4, '0') + '.json',
  requestHash: auditHash({step, action, ...extra}), action, ...extra});
 const prepare = async () => { for (let count = 0; count < 5; count++) { const state = await runtime.status(); const next = await runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev}); if (next.prepared) return next; } throw Error('synthetic preparation incomplete'); };
 const publish = async () => { for (let count = 0; count < 16; count++) { await runtime.run({}, context()); if (store.peek().pending?.stage === 'REVIEW_REQUIRED') return store.peek().pending; } throw Error('synthetic publication incomplete'); };
 return {store, drive, runtime, session, prepare, publish, context, removeDraft: () => { draftMissing = true; }, get reads() { return reads; }, get inventories() { return inventories; }};
}
test('approved existing Drive grant is hard-capped and immutable private config is verified before any mail read', async () => {
 const h = fixture(), result = await h.prepare();
 assert.equal(result.prepared, true); assert.equal(h.store.peek().binding.expiresAt, now + 3600000); assert.equal(h.store.peek().binding.indexVerified, true);
 assert.equal(h.reads, 0); assert.equal(h.drive.writes.filter(row => row.kind === 'create').length, 1);
 assert.ok(!JSON.stringify(result).includes('synthetic-existing-refresh')); assert.ok(!JSON.stringify(result).includes(clientSecret));
 assert.ok(h.store.peek().binding.indexProof.byteHash); assert.equal(h.drive.requests.some(row => row.method === 'PATCH' || row.method === 'PUT'), false);
});
test('immutable config and generation creation require no native Drive ETag or update capability', async () => {
 const h = fixture({enforceCas: false}); await h.prepare(); const pending = await h.publish();
 assert.equal(pending.stage, 'REVIEW_REQUIRED'); assert.equal(h.store.peek().binding.indexVerified, true);
 assert.equal(h.drive.requests.some(row => ['PATCH', 'PUT', 'DELETE'].includes(row.method)), false);
});
test('unknown provider expiry is reported honestly, and a later provider expiry is durably shortened before further content writes', async () => {
 const h = fixture(); Object.assign(h.session, {providerExpiresAt: null, providerExpiry: 'UNKNOWN', expiresAt: h.session.originalSessionExpiresAt});
 await h.prepare(); assert.equal((await h.runtime.status()).providerExpiry, 'UNKNOWN');
 const writes = h.drive.writes.length; h.drive.expiry(1800);
 let state = await h.runtime.status();
 await assert.rejects(h.runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev}), /mail_audit_provider_expiry_recorded/);
 assert.equal(h.store.peek().binding.providerExpiresAt, now + 1800000); assert.equal(h.store.peek().binding.expiresAt, now + 1799000);
 assert.equal(h.drive.writes.length, writes); state = await h.runtime.status();
 await h.runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev}); assert.equal(h.store.peek().binding.expiresAt, now + 1799000);
 assert.equal(state.providerExpiry, 'PROVIDER_REPORTED');
});
test('unknown private-folder creation reconciles its already-reserved exact file ID without another create or new ID', async () => {
 const h = fixture(); let state = await h.runtime.status(); await h.runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev});
 h.drive.unknownCreate(); state = await h.runtime.status(); await assert.rejects(h.runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev}), /mail_packet_write_unknown/);
 assert.equal(h.store.peek().binding.status, 'FOLDER_CREATING'); const reservedId = h.store.peek().binding.folderId;
 state = await h.runtime.status(); await h.runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev});
 assert.equal(h.store.peek().binding.folderId, reservedId); assert.equal(h.drive.writes.filter(row => row.kind === 'create').length, 1);
});
test('unknown config creation preserves one reserved identity and reconciles its exact multipart bytes without replay', async () => {
 const h = fixture();
 for (let step = 0; step < 2; step++) { const state = await h.runtime.status(); await h.runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev}); }
 h.drive.unknownCreate(); let state = await h.runtime.status();
 await assert.rejects(h.runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev}), /mail_packet_write_unknown/);
 const id = h.store.peek().binding.fileId; assert.equal(h.store.peek().binding.status, 'INDEX_CREATING');
 state = await h.runtime.status(); const recovered = await h.runtime.prepare({}, {approvalRef: MAIL_PACKET_APPROVAL, rev: state.rev});
 assert.equal(recovered.prepared, true); assert.equal(h.store.peek().binding.fileId, id);
 assert.equal(h.drive.writes.filter(row => row.id === id).length, 1);
});
test('unknown generation creation reconciles only the original reserved ID and does not advance its body cursor', async () => {
 const h = fixture(); await h.prepare();
 for (let step = 0; step < 12 && !h.store.peek().pending; step++) await h.runtime.run({}, h.context());
 assert.equal(h.store.peek().pending.stage, 'BODY_READY'); h.drive.unknownCreate();
 await assert.rejects(h.runtime.run({}, h.context()), /mail_packet_write_unknown/);
 const id = h.store.peek().pending.fileId; assert.equal(h.store.peek().pending.stage, 'FILE_CREATING');
 assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt, null);
 await h.runtime.run({}, h.context()); assert.equal(h.store.peek().pending.stage, 'REVIEW_REQUIRED');
 assert.equal(h.store.peek().pending.fileId, id); assert.equal(h.drive.writes.filter(row => row.id === id).length, 1);
 assert.equal((await h.runtime.health()).lastFailure.code, 'mail_packet_write_unknown');
});
test('private audience, Trash, wrong owner and missing grant stop before private email writes', async () => {
 for (const failure of ['shared', 'trash', 'wrongOwner']) {
  const h = fixture(); await h.prepare();
  if (failure === 'shared') h.drive.permissions.push({id: 'other', type: 'anyone', role: 'reader'});
  if (failure === 'trash') h.drive.files.get(h.store.peek().binding.fileId).trashed = true;
  if (failure === 'wrongOwner') h.drive.wrongOwner();
  const provider = createMailPacketProvider({clientId, clientSecret, request: h.drive.request, clock: () => now}), budget = auditBudget();
  try { await assert.rejects(provider.client(h.store.peek().binding, budget).read(), /mail_packet_/); } finally { budget.close(); }
 }
});
test('a published generation binds one owner-only file/version/hash; public health exposes no native IDs or correspondence', async () => {
 const h = fixture(); await h.prepare(); const pending = await h.publish();
 assert.equal(pending.stage, 'REVIEW_REQUIRED'); assert.equal(h.reads, 1);
 assert.notEqual(pending.fileId, h.store.peek().binding.fileId); assert.ok(pending.proof.version); assert.ok(pending.proof.byteHash);
 assert.equal(h.drive.writes.filter(row => row.kind === 'json-create' && row.id === pending.fileId).length, 1);
 const publicText = JSON.stringify(await h.runtime.health());
 for (const value of [pending.fileId, pending.packetHash, pending.itemId, pending.packet.items[0].message.bodies[0].text, 'synthetic-existing-refresh']) assert.equal(publicText.includes(value), false);
 assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt, null);
});
test('opaque signed review is a separate private exact-generation attestation and never sends a draft', async () => {
 const h = fixture(); await h.prepare(); const pending = await h.publish();
 const context = h.context('review', {reviewGeneration: pending.generation, reviewResult: 'REVIEWED', draftsRemainUnsent: true});
 const result = await h.runtime.run({}, context);
 assert.equal(result.persisted, true); assert.equal(h.store.peek().pending, null); assert.equal(h.store.peek().counts.reviewed, 1);
 const review = h.store.peek().reviews[0]; assert.equal(review.fileId, pending.fileId); assert.equal(review.byteHash, pending.proof.byteHash);
 assert.equal(review.currentRepresentation, true);
 assert.match(review.semanticExecution, /REQUIRES_INDEPENDENT_NATIVE_READ_RUN_EVIDENCE/);
 assert.equal(review.draftsMutatedByAudit, false); await h.runtime.run({}, context); assert.equal(h.store.peek().counts.reviewed, 1);
 await assert.rejects(h.runtime.run({}, {...context, requestHash: 'different'}), /mail_audit_request_conflict/);
 assert.equal(h.drive.requests.some(row => row.path.includes('/gmail/')), false);
});
test('a changed draft discovered during a held review remains PENDING until its own new body packet is reviewed', async () => {
 const body = {id: 'message01', threadId: 'thread01', labelIds: ['DRAFT'], headers: [], bodies: [{mimeType: 'text/plain', text: 'Original synthetic draft'}], bodyComplete: true, attachments: []};
 const h = fixture({message: body}); await h.prepare(); const old = await h.publish();
 body.id = 'message02'; body.bodies[0].text = 'New synthetic unread draft';
 for (let call = 0; call < 4; call++) await h.runtime.run({}, h.context('inventory'));
 assert.equal(h.store.peek().views.DRAFTS.items[0].messageId, 'message02');
 await h.runtime.run({}, h.context('review', {reviewGeneration: old.generation, reviewResult: 'REVIEWED', draftsRemainUnsent: true}));
 const item = h.store.peek().views.DRAFTS.items[0]; assert.equal(item.status, 'PENDING'); assert.equal(item.messageId, 'message02');
 assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt, null); assert.equal(h.store.peek().seen.message02, undefined);
 assert.equal(h.store.peek().reviews[0].reviewedMessageId, 'message01'); assert.equal(h.store.peek().reviews[0].currentRepresentation, false);
 const current = await h.publish(); assert.equal(current.packet.items[0].message.id, 'message02');
 assert.equal(h.store.peek().views.DRAFTS.items[0].status, 'PENDING');
 await h.runtime.run({}, h.context('review', {reviewGeneration: current.generation, reviewResult: 'REVIEWED', draftsRemainUnsent: true}));
 assert.equal(h.store.peek().views.DRAFTS.items[0].status, 'REVIEWED'); assert.equal(h.store.peek().reviews[1].currentRepresentation, true);
});
test('draft identity or representation changes that have not reached inventory are requeued instead of inheriting an old review', async () => {
 for (const changeId of [true, false]) {
  const body = {id: 'message01', threadId: 'thread01', headers: [], bodies: [{mimeType: 'text/plain', text: 'Original body'}], bodyComplete: true, attachments: []};
  const h = fixture({message: body}); await h.prepare(); const old = await h.publish();
  if (changeId) body.id = 'message02'; body.bodies[0].text = 'Changed actual representation';
  await h.runtime.run({}, h.context('review', {reviewGeneration: old.generation, reviewResult: 'REVIEWED', draftsRemainUnsent: true}));
  assert.equal(h.store.peek().views.DRAFTS.items[0].status, 'PENDING'); assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt, null);
  assert.equal(h.store.peek().reviews[0].representationOutcome, 'DRAFT_CHANGED_REQUIRES_NEW_BODY_REVIEW'); assert.equal(h.store.peek().pending, null);
 }
});
test('a missing draft keeps its old review historical and requires reinventory without claiming it was sent or deleted', async () => {
 const h = fixture(); await h.prepare(); const old = await h.publish(); h.removeDraft();
 await h.runtime.run({}, h.context('review', {reviewGeneration: old.generation, reviewResult: 'REVIEWED', draftsRemainUnsent: true}));
 assert.equal(h.store.peek().views.DRAFTS.items[0].status, 'PENDING'); assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt, null);
 assert.equal(h.store.peek().reviews[0].representationOutcome, 'DRAFT_NOT_FOUND_REINVENTORY_REQUIRED');
 assert.equal(h.store.peek().reviews[0].currentRepresentation, false); assert.equal(h.store.peek().reviews[0].draftsMutatedByAudit, false);
 for (let call = 0; call < 8; call++) await h.runtime.run({}, h.context());
 assert.equal(h.store.peek().views.DRAFTS.items.length, 0); assert.ok(h.store.peek().views.DRAFTS.lastCompleteAt);
});
test('metadata discovery continues during a held review and unchanged cross-folder bodies do not create duplicate archives', async () => {
 const h = fixture({includeAll: true}); await h.prepare(); const pending = await h.publish(), before = h.inventories;
 for (let count = 0; count < 4; count++) await h.runtime.run({}, h.context());
 assert.equal(h.inventories, before + 4); assert.equal(h.store.peek().pending.generation, pending.generation);
 await h.runtime.run({}, h.context('review', {reviewGeneration: pending.generation, reviewResult: 'REVIEWED', draftsRemainUnsent: true}));
 for (let count = 0; count < 16; count++) await h.runtime.run({}, h.context());
 assert.equal(h.drive.files.size, 3); assert.equal(h.store.peek().counts.reviewed, 1); assert.equal(h.store.peek().pending, null);
});
test('changed generation bytes or even an unmodified-body version drift cannot attach a newer hash to an older review', async () => {
 for (const alter of [file => { file.text += ' '; file.version++; }, file => { file.version++; }]) {
  const h = fixture(); await h.prepare(); const pending = await h.publish(); alter(h.drive.files.get(pending.fileId));
  await assert.rejects(h.runtime.run({}, h.context('review', {reviewGeneration: pending.generation, reviewResult: 'REVIEWED', draftsRemainUnsent: true})), /mail_audit_generation_changed/);
  assert.equal(h.store.peek().counts.reviewed, 0); assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt, null);
 }
});
test('immutable private config drift and a revoked provider grant fail closed with same-run aggregate defects', async () => {
 for (const change of ['config', 'grant']) {
  const h = fixture(); await h.prepare(); const pending = await h.publish();
  if (change === 'config') h.drive.files.get(h.store.peek().binding.fileId).version++;
  else h.drive.rejectGrant();
  const expected = change === 'config' ? 'mail_audit_index_changed' : 'mail_audit_grant_rejected';
  await assert.rejects(h.runtime.run({}, h.context('review', {reviewGeneration: pending.generation, reviewResult: 'REVIEWED', draftsRemainUnsent: true})), new RegExp(expected));
  assert.equal((await h.runtime.health()).lastFailure.code, expected); assert.equal(h.store.peek().counts.reviewed, 0);
  assert.equal(h.store.peek().pending.generation, pending.generation);
 }
});
test('inventory backlog remains visible without advancing an unread body cursor', async () => {
 const h = fixture(); await h.prepare();
 h.store.mutate(data => { data.views.DRAFTS.items = Array.from({length: 500}, (_, n) => ({id: 'pending-' + n, messageId: 'pending-' + n, status: 'PENDING'})); });
 await h.runtime.run({}, h.context('inventory')); const health = await h.runtime.health();
 assert.equal(health.status, 'INCOMPLETE'); assert.equal(health.views.DRAFTS.metadataInventoryIncomplete, true);
 assert.equal(h.store.peek().views.DRAFTS.discoveryPageToken, undefined); assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt, null);
});
test('health labels only known backlog, preserves age and does not invent complete inventory or semantic coverage', async () => {
 const h = fixture(); await h.prepare(); await h.runtime.run({}, h.context());
 h.store.mutate(data => { data.views.DRAFTS.items[0].discoveredAt = new Date(now - 7200000).toISOString();
  data.views.ALL.items = [{...data.views.DRAFTS.items[0], id: 'same-message-other-view'}]; });
 const health = await h.runtime.health(); assert.equal(health.counts.knownPendingItems, 2); assert.equal(health.counts.knownPendingMessages, 1);
 assert.equal(health.oldestKnownPendingAgeSeconds, 7200); assert.equal(health.lastCompleteInventoryAt, null);
 assert.equal(health.lastCompleteBodyAttestationAt, null); assert.equal(health.oldestRetrievedUnreviewedMessageAt, null);
 assert.equal(health.backlogScope, 'KNOWN_ENUMERATED_ITEMS_ONLY_NOT_TOTAL_MAILBOX');
 assert.equal(health.nativeScheduledCoverage, 'REQUIRES_SEPARATE_VERIFIED_RUN_READ_RECEIPT');
});
test('incomplete bodies hold the successful cursor while permitting discovery and unrelated fixed views', async () => {
 const h = fixture({message: {id: 'message01', threadId: 'thread01', headers: [], bodies: [], attachments: [], bodyComplete: false, incompleteReasons: ['body_size_limit']}});
 await h.prepare(); const pending = await h.publish();
 await h.runtime.run({}, h.context('review', {reviewGeneration: pending.generation, reviewResult: 'INCOMPLETE', draftsRemainUnsent: true}));
 for (let count = 0; count < 8; count++) await h.runtime.run({}, h.context());
 assert.equal(h.store.peek().views.DRAFTS.lastCompleteAt, null); assert.equal(h.store.peek().views.DRAFTS.items[0].status, 'INCOMPLETE');
 assert.ok(h.store.peek().views.SPAM.lastCompleteAt); assert.ok(h.store.peek().views.TRASH.lastCompleteAt);
 assert.ok(h.store.peek().views.DRAFTS.metadataInventoryCompleteAt);
});
test('secret authentication content is withheld from packets and cannot be attested as a full-body review', async () => {
 const raw = {id: 'message01', threadId: 'thread01', headers: [{name: 'Subject', value: 'Your verification code 123456'}],
  bodies: [{mimeType: 'text/plain', text: 'Your verification code is 123456. password reset https://invalid.test/secret-token'}], attachments: [], bodyComplete: true};
 const h = fixture({message: raw}); await h.prepare(); const pending = await h.publish();
 const packet = h.drive.files.get(pending.fileId).text;
 for (const secret of ['123456', 'secret-token']) assert.equal(packet.includes(secret), false);
 assert.equal(pending.packet.items[0].message.securityNotice.semanticScope, 'SECURITY_METADATA_ONLY');
 await h.runtime.run({}, h.context('review', {reviewGeneration: pending.generation, reviewResult: 'SECURITY_METADATA_REVIEWED', draftsRemainUnsent: true}));
 assert.equal(h.store.peek().reviews[0].semanticScope, 'SECURITY_METADATA_ONLY'); assert.equal(h.store.peek().counts.reviewed, 1);
});
test('security classification also withholds HTML-spaced codes, magic links, credential URLs and bare codes', () => {
 for (const text of ['Your verification&nbsp;code is 123456', 'Use this magic link https://invalid.test/private-secret',
  'https://invalid.test/?reset_token=private-secret', '123456']) {
  const copy = mailReviewCopy({headers: [], bodies: [{mimeType: 'text/html', text}], snippet: text, attachments: [{filename: 'private-secret.txt'}], bodyComplete: true});
  assert.equal(copy.securityNotice.semanticScope, 'SECURITY_METADATA_ONLY'); assert.deepEqual(copy.bodies, []);
  assert.equal(JSON.stringify(copy).includes('123456'), false); assert.equal(JSON.stringify(copy).includes('private-secret'), false);
 }
});
test('expiration, explicit stop and same-session disconnect revoke the held binding without changing its expiry or deleting packets', async () => {
 const h = fixture(); await h.prepare(); const expiry = h.store.peek().binding.expiresAt, fileCount = h.drive.files.size;
 await h.runtime.revokeSession('another-session'); assert.equal(h.store.peek().binding.revokedAt, undefined);
 await h.runtime.revokeSession(h.session.sessionHash); assert.ok(h.store.peek().binding.revokedAt); assert.equal(h.store.peek().binding.refreshToken, null);
 assert.equal(h.store.peek().binding.expiresAt, expiry); assert.equal(h.drive.files.size, fileCount);
 await assert.rejects(h.runtime.run({}, h.context()), /expired_or_revoked/);
});
test('exact coordinator/registered repair source auth excludes other helpers, wrong pins and arbitrary public query data', () => {
 const id = 'mail-audit-source-fixture-0001';
 const input = {schema: 'GS-Command-Request-1', operation: 'mail_audit', automationId, sessionId, event: {id, type: 'message', text: 'Canonical GS mailbox health audit'}};
 const source = {path: 'tools-home/tools/command-center/requests/coordinator/' + id + '.json', actorId: '251250579', commit: 'a'.repeat(40), runId: '123456789'};
 const board = {sessions: {[sessionId]: {role: '00', workerType: 'scheduled', sessionRef: automationId, status: 'ACTIVE'}}};
 assert.equal(authorizeMailAudit(input, {source, board}).actor, sessionId);
 for (const changed of [{...input, automationId: 'other'}, {...input, query: 'in:anywhere'}, {...input, mailbox: 'other@example.test'}, {...input, event: {...input.event, text: 'private mail body'}}])
  assert.throws(() => authorizeMailAudit(changed, {source, board}), /mail_audit_/);
 assert.throws(() => authorizeMailAudit(input, {source: {...source, actorId: 'other'}, board}), /mail_audit_actor_denied/);
 assert.throws(() => authorizeMailAudit(input, {source: {...source, commit: 'bad'}, board}), /mail_audit_actor_denied/);
 const repair = 'GS-A0-20261215T064338000Z-E26B55E3', repairInput = {...input, automationId: 'chat:' + repair, sessionId: repair, action: 'review',
  reviewGeneration: 'mail-audit-generation-' + 'a'.repeat(32), reviewResult: 'REVIEWED', draftsRemainUnsent: true};
 assert.throws(() => authorizeMailAudit(repairInput, {source: {...source, path: source.path.replace('/coordinator/', '/chat/')}, board: {sessions: {[repair]: {role: '00', workerType: 'implementation', status: 'ACTIVE'}}}}), /mail_audit_coordinator_review_required/);
});
test('owner control endpoint gates all runtime/grant operations before provider access and requires exact same-origin mutation', async () => {
 let calls = 0;
 const route = createMailAuditOwnerRoute({authenticate: req => req.actor, runtime: {status: async () => { calls++; return {}; }, prepare: async () => { calls++; return {}; }}});
 const run = async (actor, method, path, headers = {}, body = {}) => { const req = Readable.from([Buffer.from(JSON.stringify(body))]); Object.assign(req, {actor, method, headers}); let status;
  await route(req, {writeHead(value) { status = value; }, end() {}}, new URL(path, 'https://gs-previewlock-api.onrender.com')); return status; };
 assert.equal(await run(null, 'GET', '/api/gs-mail/audit/status'), 401);
 assert.equal(await run({kind: 'worker', scopes: ['mail.read']}, 'GET', '/api/gs-mail/audit/status'), 403);
 assert.equal(await run({kind: 'owner'}, 'POST', '/api/gs-mail/audit/prepare'), 403); assert.equal(calls, 0);
 assert.equal(await run({kind: 'owner'}, 'GET', '/api/gs-mail/audit/status'), 200); assert.equal(calls, 1);
 const headers = {origin: 'https://gs-previewlock-api.onrender.com', 'x-gs-command': '1'};
 assert.equal(await run({kind: 'owner'}, 'POST', '/api/gs-mail/audit/prepare', headers, {approvalRef: MAIL_PACKET_APPROVAL, rev: null, query: 'in:anywhere'}), 400);
 assert.equal(await run({kind: 'owner'}, 'POST', '/api/gs-mail/audit/review', headers, {id: 'mail-review-owner-blocked-0001'}), 403); assert.equal(calls, 1);
});
test('private custody store encrypts all grants/content, verifies exact revision, rejects changed key/client and conflicting CAS', async () => {
 const rows = new Map(); let current = null, version = 0;
 const env = {GS_COMMAND_SESSION_KEY: 'synthetic-session-key', GOOGLE_OAUTH_CLIENT_ID: clientId};
 const request = async (url, init) => {
  if (url.endsWith('/upload')) { const args = JSON.parse(init.headers['dropbox-api-arg']);
   if (args.mode['.tag'] === 'add' && current || args.mode['.tag'] === 'update' && args.mode.update !== current) return Response.json({}, {status: 409});
   current = 'revision' + ++version; rows.set(current, init.body); return Response.json({rev: current, path_lower: MAIL_AUDIT_PATH.toLowerCase(), size: Buffer.byteLength(init.body)}); }
  const path = JSON.parse(init.headers['dropbox-api-arg']).path, rev = path.startsWith('rev:') ? path.slice(4) : current;
  if (!rev) return Response.json({error: {'.tag': 'path', path: {'.tag': 'not_found'}}}, {status: 409});
  const body = rows.get(rev); return new Response(body, {headers: {'dropbox-api-result': JSON.stringify({rev, path_lower: MAIL_AUDIT_PATH.toLowerCase(), size: Buffer.byteLength(body)})}});
 };
 const store = createMailAuditStore(async () => 'synthetic-dropbox-token', {env, request});
 const data = {schema: 'GS-Mail-Audit-1', owner: MAIL_AUDIT_OWNER, clientHash: store.clientHash, revision: 1,
  binding: {refreshToken: 'SENSITIVE_FIXTURE_TOKEN', fileId: 'private-fixture-id'}, pending: {text: 'PRIVATE_FIXTURE_BODY'}, receipts: []};
 const saved = await store.save(data, null); assert.deepEqual((await store.read()).data, data);
 const raw = rows.get(saved); assert.equal(raw.includes('SENSITIVE_FIXTURE_TOKEN'), false); assert.equal(raw.includes('PRIVATE_FIXTURE_BODY'), false);
 await assert.rejects(store.save(data, null), /reload_required/);
 for (const changed of [{...env, GS_COMMAND_SESSION_KEY: 'different'}, {...env, GOOGLE_OAUTH_CLIENT_ID: 'different'}])
  await assert.rejects(createMailAuditStore(async () => 'token', {env: changed, request}).read(), /storage_invalid/);
});
