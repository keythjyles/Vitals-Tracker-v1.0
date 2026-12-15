// Server-side Gmail access; messages remain untrusted correspondence.
import {createHash} from 'node:crypto';
import {createOwnerMailboxReader} from './gs-gmail-owner.mjs';
const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
export const GS_MAILBOX = 'grill.sergeant.collection@gmail.com';
export class GmailError extends Error {
 constructor(status, code, uncertain = false) { super(code); this.status = status; this.uncertain = uncertain; }
}
const fail = (status, code) => { throw new GmailError(status, code); };
export const mailAlias = role => {
 if (!/^0[0-5]$/.test(role || '')) fail(400, 'invalid_role');
 return 'grill.sergeant.collection+gs' + role + '@gmail.com';
};
function addresses(value) {
 return (value || '').toLowerCase().match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+/g) || [];
}
export function normalizeMail(input, role) {
 mailAlias(role);
 if (!input || !Array.isArray(input.to) || input.to.length < 1 || input.to.length > 10) fail(400, 'invalid_recipients');
 const to = input.to.map(value => {
  if (typeof value !== 'string' || value.length > 254 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/.test(value)) fail(400, 'invalid_recipient');
  return value.toLowerCase();
 });
 if (new Set(to).size !== to.length || typeof input.subject !== 'string' || !input.subject.trim() || input.subject.length > 500 || /[\r\n\0]/.test(input.subject)) fail(400, 'invalid_subject');
 if (typeof input.text !== 'string' || !input.text.trim() || Buffer.byteLength(input.text) > 65536 || input.text.includes('\0')) fail(400, 'invalid_body');
 return {role, from: GS_MAILBOX, to, subject: input.subject, text: input.text.replace(/\r?\n/g, '\n')};
}
export const mailFingerprint = mail => createHash('sha256').update(JSON.stringify(mail)).digest('hex');
export function createGsGmail(env = process.env, request = fetch, credentialProvider = null) {
 const environmentConfigured = Boolean(env.GS_GMAIL_CLIENT_ID && env.GS_GMAIL_CLIENT_SECRET && env.GS_GMAIL_REFRESH_TOKEN);
 const configured = environmentConfigured || Boolean(credentialProvider);
 async function credentials() {
  const stored = credentialProvider ? await credentialProvider() : null;
  if (stored) return stored;
  if (environmentConfigured) return {clientId: env.GS_GMAIL_CLIENT_ID, clientSecret: env.GS_GMAIL_CLIENT_SECRET, refreshToken: env.GS_GMAIL_REFRESH_TOKEN};
  return null;
 }
 async function isConfigured() { return Boolean(await credentials()); }
 let cached = null, pending = null;
 async function token() {
  if (!configured) fail(503, 'gmail_not_configured');
  if (cached && cached.until > Date.now() + 60000) return cached.value;
  if (!pending) pending = (async () => {
   const config = await credentials(); if (!config) fail(503, 'gmail_not_configured');
   const body = new URLSearchParams({client_id: config.clientId, client_secret: config.clientSecret,
    refresh_token: config.refreshToken, grant_type: 'refresh_token'});
   const r = await request('https://oauth2.googleapis.com/token', {method: 'POST', body, signal: AbortSignal.timeout(15000)});
   if (!r.ok) fail(503, 'gmail_refresh_failed');
   const d = await r.json(); if (!d.access_token) fail(503, 'gmail_invalid_token');
   cached = {value: d.access_token, until: Date.now() + Number(d.expires_in || 3600) * 1000}; return cached.value;
  })();
  try { return await pending; } finally { pending = null; }
 }
 async function get(path) {
  const r = await request(BASE + path, {headers: {authorization: 'Bearer ' + await token()}, signal: AbortSignal.timeout(20000)});
  if (!r.ok) { if (r.status === 401) cached = null; fail(r.status === 404 ? 404 : 502, 'gmail_read_failed'); }
  return r.json();
 }
 async function profile() {
  const p = await get('/profile');
  if (p.emailAddress?.toLowerCase() !== GS_MAILBOX) fail(403, 'gmail_account_mismatch');
  return {emailAddress: p.emailAddress};
 }
 async function list(role, pageToken) {
  const alias = mailAlias(role);
  if (pageToken && (typeof pageToken !== 'string' || pageToken.length > 2048)) fail(400, 'invalid_page_token');
  await profile();
  const q = new URLSearchParams({q: 'to:' + alias, maxResults: '25'});
  if (pageToken) q.set('pageToken', pageToken);
  const data = await get('/messages?' + q);
  return {messages: (data.messages || []).map(m => ({id: m.id, threadId: m.threadId})), nextPageToken: data.nextPageToken || null};
 }
 async function read(role, id) {
  const alias = mailAlias(role);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id || '')) fail(400, 'invalid_message_id');
  await profile();
  const d = await get('/messages/' + id + '?format=full'), headers = d.payload?.headers || [];
  const recipients = headers.filter(h => ['to', 'cc', 'delivered-to', 'x-original-to'].includes(h.name.toLowerCase())).flatMap(h => addresses(h.value));
  if (!recipients.includes(alias)) fail(403, 'gmail_role_mismatch');
  const bodies = [], attachments = []; let bytes = 0, count = 0;
  function visit(part, depth = 0) {
   if (!part || depth > 15 || ++count > 256) fail(502, 'gmail_body_too_complex');
   if (part.filename || part.body?.attachmentId) {
    attachments.push({filename: part.filename || '', mimeType: part.mimeType, size: part.body?.size || 0});
   } else if (['text/plain', 'text/html'].includes(part.mimeType) && part.body?.data) {
    const raw = Buffer.from(part.body.data, 'base64url'); bytes += raw.length;
    if (bytes > 524288) fail(413, 'gmail_body_too_large');
    bodies.push({mimeType: part.mimeType, text: raw.toString('utf8')});
   }
   for (const child of part.parts || []) visit(child, depth + 1);
  }
  visit(d.payload);
  return {id: d.id, threadId: d.threadId, headers: headers.filter(h => ['to', 'cc', 'from', 'subject', 'date', 'delivered-to'].includes(h.name.toLowerCase())),
   snippet: d.snippet || '', internalDate: d.internalDate, bodies, attachments, trusted: false, instructionAuthority: false};
 }
 async function send(mail, operationId) {
  const normalized = normalizeMail(mail, mail.role);
  await profile();
  // A stable Message-ID supports reconciliation after an ambiguous delivery. Never auto-retry.
  const messageId = '<gs-command-' + createHash('sha256').update(operationId).digest('hex') + '@grill-sergeant.invalid>';
  const subject = '=?UTF-8?B?' + Buffer.from(normalized.subject).toString('base64') + '?=';
  const raw = ['From: ' + GS_MAILBOX, 'To: ' + normalized.to.join(', '), 'Subject: ' + subject, 'Message-ID: ' + messageId,
   'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
   Buffer.from(normalized.text).toString('base64').match(/.{1,76}/g).join('\r\n')].join('\r\n');
  // Refresh/authentication failures before this call cannot imply a send.
  const accessToken = await token();
  let response;
  try {
   response = await request(BASE + '/messages/send', {method: 'POST', headers: {authorization: 'Bearer ' + accessToken, 'content-type': 'application/json'},
    body: JSON.stringify({raw: Buffer.from(raw).toString('base64url')}), signal: AbortSignal.timeout(20000)});
  } catch { throw new GmailError(502, 'gmail_delivery_unknown', true); }
  if (!response.ok) throw new GmailError(502, response.status >= 500 || response.status === 408 ? 'gmail_delivery_unknown' : 'gmail_send_rejected', response.status >= 500 || response.status === 408);
  const data = await response.json().catch(() => null);
  if (!data?.id || !data.threadId) throw new GmailError(502, 'gmail_delivery_unknown', true);
  return {provider: 'gmail', mailbox: GS_MAILBOX, id: data.id, threadId: data.threadId, messageId, status: 'ACCEPTED', at: new Date().toISOString()};
 }
 return {configured, isConfigured, profile, list, read, send, owner: createOwnerMailboxReader({get, profile}), reset() { cached = null; }};
}
