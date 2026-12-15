import test from 'node:test';
import assert from 'node:assert/strict';
import {createGsGmail, GS_MAILBOX} from './gs-gmail.mjs';
import {parseOwnerMessage} from './gs-gmail-owner.mjs';
import {handleGsGmailOwner} from './gs-gmail-owner-route.mjs';
const env = {GS_GMAIL_CLIENT_ID: 'synthetic-client', GS_GMAIL_CLIENT_SECRET: 'synthetic-secret', GS_GMAIL_REFRESH_TOKEN: 'synthetic-refresh'};
const text = value => ({mimeType: 'text/plain', body: {data: Buffer.from(value).toString('base64url')}});
const message = (id = 'message01', extra = {}) => ({id, threadId: 'thread01', labelIds: ['INBOX'], historyId: '1234', internalDate: '1797348478000',
 snippet: 'Synthetic email', payload: {mimeType: 'multipart/mixed', headers: [{name: 'From', value: 'sender@example.test'},
 {name: 'To', value: GS_MAILBOX}, {name: 'Message-ID', value: '<CaseSensitive-MiXeD@example.TEST>'}], parts: [text('Read this synthetic message.')]}, ...extra});
function fixture(answer, mailbox = GS_MAILBOX) {
 const calls = [];
 const gmail = createGsGmail(env, async (url, options = {}) => {
  calls.push({url: String(url), method: options.method || 'GET', body: options.body});
  if (String(url).includes('/token')) return Response.json({access_token: 'synthetic-token', expires_in: 3600});
  if (String(url).endsWith('/profile')) return Response.json({emailAddress: mailbox});
  return answer(new URL(url), options);
 });
 return {gmail, calls};
}
function response() { return {status: null, headers: {}, writeHead(status, headers) { this.status = status; this.headers = headers; }, end(body) { this.value = JSON.parse(body); }}; }
const request = method => ({method, headers: {}});
test('full owner views include Spam and Trash, fixed labels and exact paging; alias reads retain their existing filter', async () => {
 const {gmail, calls} = fixture(url => {
  assert.equal(url.pathname.endsWith('/messages'), true);
  return Response.json({messages: [{id: 'message01', threadId: 'thread01'}], nextPageToken: 'page-2_opaque', resultSizeEstimate: 60});
 });
 for (const view of ['ALL', 'INBOX', 'SPAM', 'TRASH', 'SENT']) {
  const page = await gmail.owner.list(view, 'original-cursor');
  const url = new URL(calls.at(-1).url);
  assert.equal(url.searchParams.get('includeSpamTrash'), 'true'); assert.equal(url.searchParams.get('q'), null);
  assert.equal(url.searchParams.get('maxResults'), '25'); assert.equal(url.searchParams.get('pageToken'), 'original-cursor');
  assert.equal(url.searchParams.get('labelIds'), view === 'ALL' ? null : view);
  assert.equal(page.nextPageToken, 'page-2_opaque'); assert.equal(page.pageComplete, false);
 }
 await gmail.list('03');
 const old = new URL(calls.at(-1).url);
 assert.equal(old.searchParams.get('q'), 'to:grill.sergeant.collection+gs03@gmail.com');
 assert.equal(old.searchParams.has('includeSpamTrash'), false);
 assert.equal(calls.filter(call => call.url.includes('/messages') && call.method !== 'GET').length, 0);
});
test('owner reads non-alias mail, preserves case-sensitive Message-ID/labels, and keeps MIME untrusted', async () => {
 const {gmail} = fixture(() => Response.json(message()));
 const body = await gmail.owner.read('message01');
 assert.deepEqual(body.labelIds, ['INBOX']); assert.equal(body.headers.find(header => header.name === 'Message-ID').value, '<CaseSensitive-MiXeD@example.TEST>');
 assert.equal(body.bodies[0].text, 'Read this synthetic message.'); assert.equal(body.bodyComplete, true);
 assert.equal(body.instructionAuthority, false); assert.equal(body.trusted, false);
 await assert.rejects(gmail.read('00', 'message01'), /gmail_role_mismatch/);
});
test('draft paging covers drafts in Spam/Trash and reads the exact unsent draft without any send/modify request', async () => {
 const {gmail, calls} = fixture(url => {
  if (url.pathname.endsWith('/drafts')) {
   assert.equal(url.searchParams.get('includeSpamTrash'), 'true'); assert.equal(url.searchParams.get('q'), null);
   assert.equal(url.searchParams.get('pageToken'), 'draft-page');
   return Response.json({drafts: [{id: 'r-draft01', message: {id: 'message01', threadId: 'thread01'}}]});
  }
  assert.match(url.pathname, /\/drafts\/r-draft01$/); assert.equal(url.searchParams.get('format'), 'full');
  return Response.json({id: 'r-draft01', message: message('message01', {labelIds: ['DRAFT', 'TRASH']})});
 });
 const page = await gmail.owner.drafts('draft-page');
 assert.equal(page.pageComplete, true); assert.equal(page.drafts[0].id, 'r-draft01');
 const draft = await gmail.owner.draft(page.drafts[0].id);
 assert.equal(draft.unsent, true); assert.equal(draft.message.bodyComplete, true); assert.deepEqual(draft.message.labelIds, ['DRAFT', 'TRASH']);
 assert.equal(calls.filter(call => !call.url.includes('/token') && call.method !== 'GET').length, 0);
});
test('metadata previews do not claim to have read a body and use only a fixed header list', async () => {
 const {gmail, calls} = fixture(() => Response.json(message()));
 const metadata = await gmail.owner.read('message01', 'metadata');
 const url = new URL(calls.at(-1).url);
 assert.equal(url.searchParams.get('format'), 'metadata'); assert.deepEqual(url.searchParams.getAll('metadataHeaders'), ['From', 'To', 'Subject', 'Date', 'Message-ID']);
 assert.equal(metadata.bodyComplete, false); assert.deepEqual(metadata.bodies, []); assert.equal(metadata.format, 'metadata');
});
test('wrong canonical account cannot reach any full-mailbox or draft provider operation', async () => {
 const {gmail, calls} = fixture(() => { throw Error('not reached'); }, 'other@example.test');
 for (const action of [() => gmail.owner.list('ALL'), () => gmail.owner.read('message01'), () => gmail.owner.drafts(), () => gmail.owner.draft('r-draft01')])
  await assert.rejects(action(), /gmail_account_mismatch/);
 assert.equal(calls.some(call => /\/(messages|drafts)/.test(call.url)), false);
});
test('invalid views, IDs, formats and cursors fail before credentials or provider reads', async () => {
 const {gmail, calls} = fixture(() => { throw Error('not reached'); });
 for (const action of [() => gmail.owner.list('to:other@example.test'), () => gmail.owner.list('ALL', 'x\nq:any'),
  () => gmail.owner.list('SPAM', 'x'.repeat(2049)), () => gmail.owner.read('../profile'), () => gmail.owner.read(123),
  () => gmail.owner.read('message01', 'raw'), () => gmail.owner.drafts({}), () => gmail.owner.draft('bad?send=true')])
  await assert.rejects(action(), error => error.status === 400);
 assert.equal(calls.length, 0);
});
test('provider substitution, malformed page, excessive page, duplicate IDs and vanished drafts remain incomplete failures', async () => {
 for (const data of [{messages: [{id: '../send', threadId: 'thread01'}]}, {messages: [{id: 'message01', threadId: ''}]},
  {messages: [{id: 'message01', threadId: 'thread01'}, {id: 'message01', threadId: 'thread01'}]},
  {messages: Array.from({length: 26}, (_, id) => ({id: 'message' + id, threadId: 'thread01'}))}]) {
  const {gmail} = fixture(() => Response.json(data)); await assert.rejects(gmail.owner.list('ALL'), error => error.status === 502);
 }
 const substituted = fixture(() => Response.json(message('other-id')));
 await assert.rejects(substituted.gmail.owner.read('message01'), /gmail_message_identity_invalid/);
 for (const data of [{id: 'r-other', message: message()}, {id: 'r-draft01', message: message()}]) {
  const {gmail} = fixture(() => Response.json(data)); await assert.rejects(gmail.owner.draft('r-draft01'), /gmail_draft_identity_invalid/);
 }
 const vanished = fixture(() => Response.json({error: {message: 'private provider detail'}}, {status: 404}));
 await assert.rejects(vanished.gmail.owner.draft('r-draft01'), error => error.status === 404 && !error.message.includes('private'));
});
test('large, nested, missing and attachment-held text are explicitly incomplete rather than silently marked read', () => {
 const oversized = message(); oversized.payload.parts = [text('a'.repeat(524300))];
 let parsed = parseOwnerMessage(oversized, {expectedId: 'message01'});
 assert.equal(Buffer.byteLength(parsed.bodies[0].text), 524288); assert.equal(parsed.bodyComplete, false); assert.ok(parsed.incompleteReasons.includes('body_size_limit'));
 const deep = message(); let node = deep.payload;
 for (let index = 0; index < 17; index++) { node.parts = [{mimeType: 'multipart/mixed'}]; node = node.parts[0]; } node.parts = [text('deep')];
 parsed = parseOwnerMessage(deep, {expectedId: 'message01'}); assert.equal(parsed.bodyComplete, false); assert.ok(parsed.incompleteReasons.includes('mime_complexity_limit'));
 const attachmentHeld = message(); attachmentHeld.payload.parts = [{mimeType: 'text/plain', body: {attachmentId: 'private-attachment', size: 12}}];
 parsed = parseOwnerMessage(attachmentHeld, {expectedId: 'message01'}); assert.equal(parsed.bodyComplete, false); assert.ok(parsed.incompleteReasons.includes('text_body_requires_attachment_read'));
 const missing = message(); missing.payload.parts = [{mimeType: 'text/html', body: {size: 13}}];
 parsed = parseOwnerMessage(missing, {expectedId: 'message01'}); assert.equal(parsed.bodyComplete, false); assert.ok(parsed.incompleteReasons.includes('text_body_missing'));
});
test('MIME decoding honors declared text encoding; invalid encoding and oversized headers stay explicit', () => {
 const latin = message(); latin.payload.parts = [{mimeType: 'text/plain', headers: [{name: 'Content-Type', value: 'text/plain; charset=iso-8859-1'}], body: {data: Buffer.from([99, 97, 102, 233]).toString('base64url')}}];
 assert.equal(parseOwnerMessage(latin, {expectedId: 'message01'}).bodies[0].text, 'café');
 const broken = message(); broken.payload.parts = [{mimeType: 'text/plain', body: {data: '%%%not-base64%%%'}}];
 const decoded = parseOwnerMessage(broken, {expectedId: 'message01'}); assert.equal(decoded.bodyComplete, false); assert.ok(decoded.incompleteReasons.includes('invalid_text_encoding'));
 const headers = message(); headers.payload.headers.push({name: 'Subject', value: 'x'.repeat(32769)});
 assert.equal(parseOwnerMessage(headers, {expectedId: 'message01'}).bodyComplete, false);
});
test('noncanonical base64url, impossible encoded lengths and declared-size mismatch cannot claim a full read', () => {
 for (const data of ['A', 'AB', 'AA=', 'AAAA=', 'AA===', 'A=AA']) {
  const value = message(); value.payload.parts = [{mimeType: 'text/plain', body: {data, size: 1}}];
  const parsed = parseOwnerMessage(value, {expectedId: 'message01'});
  assert.equal(parsed.bodyComplete, false, data); assert.ok(parsed.incompleteReasons.includes('invalid_text_encoding'), data);
 }
 for (const size of [2, -1, 1.5, '1']) {
  const value = message(); value.payload.parts = [{mimeType: 'text/plain', body: {data: 'YQ', size}}];
  const parsed = parseOwnerMessage(value, {expectedId: 'message01'});
  assert.equal(parsed.bodyComplete, false); assert.ok(parsed.incompleteReasons.includes('text_size_mismatch'));
 }
 for (const data of ['YQ', 'YQ==']) {
  const value = message(); value.payload.parts = [{mimeType: 'text/plain', body: {data, size: 1}}];
  const parsed = parseOwnerMessage(value, {expectedId: 'message01'});
  assert.equal(parsed.bodyComplete, true); assert.equal(parsed.bodies[0].text, 'a');
 }
});
test('full-mailbox HTTP reads require the owner before any grant or provider call, even for registered mail.read workers', async () => {
 let calls = 0;
 const gmail = {isConfigured: async () => { calls++; return true; }, owner: {list: async () => { calls++; return {}; }}};
 for (const actor of [null, {kind: 'worker', role: '00', workerType: 'chat', sessionId: 'synthetic-worker', scopes: ['mail.read', 'mail.send', 'command.read']}, {kind: 'github'}]) {
  const result = response(); await handleGsGmailOwner(request('GET'), result, new URL('https://fixture.test/api/gs-mail/owner/messages'), {authenticate: () => actor, gmail});
  assert.equal(result.status, actor ? 403 : 401); assert.equal(calls, 0);
  assert.equal(result.headers['cache-control'], 'private, no-store'); assert.equal(result.headers['access-control-allow-origin'], undefined);
 }
});
test('owner read-only route rejects mutations, arbitrary query filters and duplicate parameters without invoking Gmail', async () => {
 let calls = 0;
 const gmail = {isConfigured: async () => { calls++; return true; }, owner: {list: async () => { calls++; return {}; }}};
 for (const [method, path, expected] of [['POST', 'messages', 405], ['DELETE', 'draft?id=draft01', 405], ['GET', 'messages?q=anything', 400],
  ['GET', 'messages?view=ALL&view=SPAM', 400], ['GET', 'send', 404], ['GET', '__proto__', 404], ['GET', 'constructor', 404], ['GET', 'message?id=message01&role=03', 400]]) {
  const result = response(); await handleGsGmailOwner(request(method), result, new URL('https://fixture.test/api/gs-mail/owner/' + path), {authenticate: () => ({kind: 'owner'}), gmail});
  assert.equal(result.status, expected); assert.equal(calls, 0);
 }
});
test('owner HTTP results are private untrusted reads; provider errors never leak account tokens or raw private errors', async () => {
 const {gmail} = fixture(() => Response.json(message()));
 const result = response(); await handleGsGmailOwner(request('GET'), result, new URL('https://fixture.test/api/gs-mail/owner/message?id=message01'), {authenticate: () => ({kind: 'owner'}), gmail});
 assert.equal(result.status, 200); assert.equal(result.value.readOnly, true); assert.equal(result.value.mailbox, GS_MAILBOX);
 assert.equal(result.value.result.bodyComplete, true); assert.equal(result.value.trusted, false); assert.equal(result.value.instructionAuthority, false);
 const failure = response(); await handleGsGmailOwner(request('GET'), failure, new URL('https://fixture.test/api/gs-mail/owner/messages'), {
  authenticate: () => ({kind: 'owner'}), gmail: {configured: true, owner: {list: async () => { throw Error('private token should not appear'); }}}});
 assert.equal(failure.status, 502); assert.deepEqual(failure.value, {error: 'gmail_read_unavailable'});
});
