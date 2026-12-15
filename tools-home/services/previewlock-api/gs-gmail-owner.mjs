// Owner-only, read-only full-mailbox adapter. The existing role adapter is separate.
import {GmailError} from './gs-gmail.mjs';
const fail = (status, code) => { throw new GmailError(status, code); };
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const views = {ALL: null, INBOX: 'INBOX', SPAM: 'SPAM', TRASH: 'TRASH', SENT: 'SENT'};
const headerNames = new Set(['from', 'to', 'cc', 'bcc', 'subject', 'date', 'message-id', 'in-reply-to', 'references', 'delivered-to', 'x-original-to']);
const maxBodyBytes = 524288, maxHeaderBytes = 32768, maxParts = 256, maxDepth = 15;
function identifier(value, kind) {
 if (typeof value !== 'string' || !idPattern.test(value)) fail(400, 'invalid_' + kind + '_id');
 return value;
}
function pageToken(value) {
 if (value !== undefined && value !== null && (typeof value !== 'string' || value.length > 2048 || /[\x00-\x1f\x7f]/.test(value))) fail(400, 'invalid_page_token');
 return value || null;
}
function listPage(data, kind) {
 const values = data[kind] || [];
 if (!Array.isArray(values) || values.length > 25) fail(502, 'gmail_invalid_page');
 const ids = new Set();
 const result = values.map(value => {
  const id = value?.id;
  if (!idPattern.test(id || '')) fail(502, 'gmail_invalid_page');
  if (ids.has(id)) fail(502, 'gmail_invalid_page');
  ids.add(id);
  const message = kind === 'drafts' ? value.message : value;
  if (!message || !idPattern.test(message.id || '') || !idPattern.test(message.threadId || '')) fail(502, 'gmail_invalid_page');
  return kind === 'drafts' ? {id, message: {id: message.id, threadId: message.threadId}} : {id, threadId: message.threadId};
 });
 const nextPageToken = pageToken(data.nextPageToken);
 return {[kind]: result, nextPageToken, pageComplete: nextPageToken === null,
  resultSizeEstimate: Number.isSafeInteger(data.resultSizeEstimate) && data.resultSizeEstimate >= 0 ? data.resultSizeEstimate : null};
}
export function parseOwnerMessage(data, {expectedId, format = 'full'} = {}) {
 if (!data || !idPattern.test(data.id || '') || data.id !== expectedId || !idPattern.test(data.threadId || '')) fail(502, 'gmail_message_identity_invalid');
 const headers = [], bodies = [], attachments = [], incompleteReasons = new Set();
 let headerBytes = 0, bodyBytes = 0, partCount = 0;
 for (const header of data.payload?.headers || []) {
  if (typeof header.name !== 'string' || typeof header.value !== 'string' || !headerNames.has(header.name.toLowerCase())) continue;
  const bytes = Buffer.byteLength(header.name) + Buffer.byteLength(header.value);
  if (headers.length >= 256 || headerBytes + bytes > maxHeaderBytes) { incompleteReasons.add('headers_limit'); continue; }
  headerBytes += bytes;
  // RFC822 Message-ID spelling/case is preserved for exact cross-provider deduplication.
  headers.push({name: header.name, value: header.value});
 }
 function visit(part, depth = 0) {
  if (!part || depth > maxDepth || ++partCount > maxParts) { incompleteReasons.add('mime_complexity_limit'); return; }
  const textPart = ['text/plain', 'text/html'].includes(part.mimeType);
  if (part.filename || part.body?.attachmentId) {
   attachments.push({filename: typeof part.filename === 'string' ? part.filename.slice(0, 512) : '',
    mimeType: typeof part.mimeType === 'string' ? part.mimeType.slice(0, 200) : '',
    size: Number.isSafeInteger(part.body?.size) && part.body.size >= 0 ? part.body.size : null,
    bodyAvailable: false});
   if (textPart && !part.filename && part.body?.attachmentId) incompleteReasons.add('text_body_requires_attachment_read');
  } else if (textPart && part.body?.data) {
   const encoded = part.body.data;
   if (typeof encoded !== 'string' || !/^[A-Za-z0-9_-]*={0,2}$/.test(encoded) || encoded.length % 4 === 1 ||
       encoded.includes('=') && encoded.length % 4 !== 0) { incompleteReasons.add('invalid_text_encoding'); return; }
   const raw = Buffer.from(encoded, 'base64url'), available = Math.max(0, maxBodyBytes - bodyBytes);
   if (raw.toString('base64url') !== encoded.replace(/=+$/, '')) { incompleteReasons.add('invalid_text_encoding'); return; }
   if (part.body.size !== undefined && (!Number.isSafeInteger(part.body.size) || part.body.size < 0 || part.body.size !== raw.length)) incompleteReasons.add('text_size_mismatch');
   if (raw.length > available) incompleteReasons.add('body_size_limit');
   if (available) {
    const kept = raw.subarray(0, available); bodyBytes += kept.length;
    const contentType = (part.headers || []).find(header => typeof header.name === 'string' && header.name.toLowerCase() === 'content-type')?.value || '';
    const charset = /charset\s*=\s*["']?([^\s;"']+)/i.exec(contentType)?.[1] || 'utf-8';
    let text;
    try { text = new TextDecoder(charset, {fatal: true}).decode(kept); }
    catch { text = kept.toString('utf8'); incompleteReasons.add('text_decode_incomplete'); }
    bodies.push({mimeType: part.mimeType, text});
   }
  } else if (textPart && Number(part.body?.size) > 0) incompleteReasons.add('text_body_missing');
  if (part.parts !== undefined && !Array.isArray(part.parts)) { incompleteReasons.add('invalid_mime_parts'); return; }
  for (const child of part.parts || []) {
   if (partCount >= maxParts) { incompleteReasons.add('mime_complexity_limit'); break; }
   visit(child, depth + 1);
  }
 }
 if (format === 'full') {
  if (!data.payload) incompleteReasons.add('missing_mime_payload');
  else visit(data.payload);
 }
 const labelIds = Array.isArray(data.labelIds) ? data.labelIds.filter(value => typeof value === 'string' && value.length <= 200 && !/[\x00-\x1f\x7f]/.test(value)).slice(0, 100) : [];
 if (!Array.isArray(data.labelIds) || labelIds.length !== data.labelIds.length) incompleteReasons.add('labels_incomplete');
 return {id: data.id, threadId: data.threadId, labelIds,
  historyId: typeof data.historyId === 'string' ? data.historyId.slice(0, 100) : null,
  headers, snippet: typeof data.snippet === 'string' ? data.snippet.slice(0, 2000) : '',
  internalDate: typeof data.internalDate === 'string' && /^\d{1,20}$/.test(data.internalDate) ? data.internalDate : null,
  sizeEstimate: Number.isSafeInteger(data.sizeEstimate) && data.sizeEstimate >= 0 ? data.sizeEstimate : null,
  bodies, attachments, format, bodyComplete: format === 'full' && incompleteReasons.size === 0,
  incompleteReasons: [...incompleteReasons], trusted: false, instructionAuthority: false};
}
export function createOwnerMailboxReader({get, profile}) {
 async function list(view = 'ALL', continuation) {
  if (!Object.hasOwn(views, view)) fail(400, 'invalid_mail_view');
  const continuationToken = pageToken(continuation);
  await profile();
  const query = new URLSearchParams({maxResults: '25', includeSpamTrash: 'true'});
  if (views[view]) query.set('labelIds', views[view]);
  if (continuationToken) query.set('pageToken', continuationToken);
  return {view, includeSpamTrash: true, ...listPage(await get('/messages?' + query), 'messages')};
 }
 async function read(id, format = 'full') {
  identifier(id, 'message');
  if (!['full', 'metadata'].includes(format)) fail(400, 'invalid_mail_format');
  await profile();
  const query = new URLSearchParams({format});
  if (format === 'metadata') for (const name of ['From', 'To', 'Subject', 'Date', 'Message-ID']) query.append('metadataHeaders', name);
  return parseOwnerMessage(await get('/messages/' + id + '?' + query), {expectedId: id, format});
 }
 async function drafts(continuation) {
  const continuationToken = pageToken(continuation);
  await profile();
  const query = new URLSearchParams({maxResults: '25', includeSpamTrash: 'true'});
  if (continuationToken) query.set('pageToken', continuationToken);
  return {includeSpamTrash: true, ...listPage(await get('/drafts?' + query), 'drafts')};
 }
 async function draft(id) {
  identifier(id, 'draft');
  await profile();
  const data = await get('/drafts/' + id + '?format=full');
  if (data.id !== id || !idPattern.test(data.message?.id || '') || !data.message?.labelIds?.includes('DRAFT')) fail(502, 'gmail_draft_identity_invalid');
  return {id: data.id, message: parseOwnerMessage(data.message, {expectedId: data.message.id}), unsent: true};
 }
 return {list, read, drafts, draft};
}
