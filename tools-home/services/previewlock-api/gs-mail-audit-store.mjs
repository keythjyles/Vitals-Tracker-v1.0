import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes} from 'node:crypto';
export const MAIL_AUDIT_PATH = '/Grill Sergeant/Command Center/mail-audit.json';
export const MAIL_AUDIT_OWNER = 'kjiles71@gmail.com';
export class MailAuditError extends Error {
 constructor(status, code, uncertain = false) { super(code); Object.assign(this, {status, uncertain}); }
}
export const auditFail = (status, code, uncertain = false) => { throw new MailAuditError(status, code, uncertain); };
export const auditHash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export function auditBudget({clock = Date.now, milliseconds = 45000} = {}) {
 const deadline = clock() + Math.min(45000, Math.max(1, milliseconds));
 const controller = new AbortController(), timer = setTimeout(() => controller.abort(), Math.min(45000, Math.max(1, milliseconds)));
 timer.unref?.();
 return {signal: controller.signal, remaining: () => Math.max(0, deadline - clock()), close: () => clearTimeout(timer)};
}
export async function auditAwait(promise, signal) {
 if (!signal) return promise;
 if (signal.aborted) auditFail(503, 'mail_audit_deadline');
 return new Promise((resolve, reject) => {
  const abort = () => { signal.removeEventListener('abort', abort); reject(new MailAuditError(503, 'mail_audit_deadline')); };
  signal.addEventListener('abort', abort, {once: true});
  Promise.resolve(promise).then(value => { signal.removeEventListener('abort', abort); resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
 });
}
export function createMailAuditStore(getToken, {env = process.env, request = fetch} = {}) {
 const clientId = env.GOOGLE_OAUTH_CLIENT_ID, secret = env.GS_COMMAND_SESSION_KEY || env.PREVIEWLOCK_SETUP_KEY;
 const clientHash = clientId ? auditHash(clientId) : '';
 const purpose = 'GS mail audit private Drive binding v1:' + MAIL_AUDIT_OWNER + ':' + clientHash;
 const key = secret && clientId ? createHmac('sha256', secret).update(purpose).digest() : null;
 const aad = Buffer.from(purpose);
 function seal(data) {
  if (!key) auditFail(503, 'mail_audit_encryption_unavailable');
  const plain = JSON.stringify(data);
  if (Buffer.byteLength(plain) > 1400000) auditFail(413, 'mail_audit_archive_required');
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(aad);
  const bytes = Buffer.concat([cipher.update(plain), cipher.final()]);
  return JSON.stringify({schema: 'GS-Mail-Audit-Encrypted-1', sealed: Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url')});
 }
 function unpack(body) {
  try {
   if (!key || Buffer.byteLength(body) > 2000000) throw Error();
   const envelope = JSON.parse(body);
   if (envelope.schema !== 'GS-Mail-Audit-Encrypted-1' || typeof envelope.sealed !== 'string') throw Error();
   const bytes = Buffer.from(envelope.sealed, 'base64url');
   if (bytes.length < 29) throw Error();
   const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); cipher.setAAD(aad); cipher.setAuthTag(bytes.subarray(12, 28));
   const plain = Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString();
   if (Buffer.byteLength(plain) > 1400000) throw Error();
   const data = JSON.parse(plain);
   if (data.schema !== 'GS-Mail-Audit-1' || data.owner !== MAIL_AUDIT_OWNER || data.clientHash !== clientHash ||
       !Number.isSafeInteger(data.revision) || data.revision < 1 || !data.binding || !Array.isArray(data.receipts)) throw Error();
   return data;
  } catch { auditFail(502, 'mail_audit_storage_invalid'); }
 }
 async function call(url, init, budget) {
  if (!key || typeof getToken !== 'function') auditFail(503, 'mail_audit_encryption_unavailable');
  if (budget?.signal.aborted || budget?.remaining() < 1) auditFail(503, 'mail_audit_deadline');
  const token = await auditAwait(getToken(), budget?.signal);
  return request(url, {...init, redirect: 'error', headers: {authorization: 'Bearer ' + token, ...init.headers},
   signal: budget ? AbortSignal.any([budget.signal, AbortSignal.timeout(Math.max(1, Math.min(8000, budget.remaining())))]) : AbortSignal.timeout(8000)});
 }
 async function read(budget) {
  let response;
  try { response = await call('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {'dropbox-api-arg': JSON.stringify({path: MAIL_AUDIT_PATH})}}, budget); }
  catch { auditFail(502, 'mail_audit_storage_unavailable'); }
  if (!response.ok) {
   const value = await response.json().catch(() => null);
   if (response.status === 409 && value?.error?.['.tag'] === 'path' && value.error.path?.['.tag'] === 'not_found') return {data: null, rev: null};
   auditFail(502, 'mail_audit_storage_unavailable');
  }
  let metadata; try { metadata = JSON.parse(response.headers.get('dropbox-api-result') || '{}'); } catch { auditFail(502, 'mail_audit_storage_invalid'); }
  if (!metadata.rev || metadata.path_lower !== MAIL_AUDIT_PATH.toLowerCase() || !Number.isSafeInteger(metadata.size) || metadata.size > 2000000) auditFail(502, 'mail_audit_storage_invalid');
  const body = await response.text();
  if (Buffer.byteLength(body) !== metadata.size) auditFail(502, 'mail_audit_storage_invalid');
  return {data: unpack(body), rev: metadata.rev};
 }
 async function save(data, rev, budget) {
  if (data?.schema !== 'GS-Mail-Audit-1' || data.owner !== MAIL_AUDIT_OWNER || data.clientHash !== clientHash) auditFail(400, 'mail_audit_record_invalid');
  const body = seal(data);
  let response;
  try { response = await call('https://content.dropboxapi.com/2/files/upload', {method: 'POST', headers: {'content-type': 'application/octet-stream',
   'dropbox-api-arg': JSON.stringify({path: MAIL_AUDIT_PATH, mode: rev ? {'.tag': 'update', update: rev} : {'.tag': 'add'}, autorename: false, strict_conflict: true, mute: true})}, body}, budget); }
  catch { auditFail(502, 'mail_audit_save_unknown', true); }
  if (!response.ok) auditFail(response.status === 409 ? 409 : 502, response.status === 409 ? 'mail_audit_reload_required' : 'mail_audit_save_unknown', response.status !== 409);
  const metadata = await response.json().catch(() => null);
  if (!metadata?.rev || metadata.path_lower !== MAIL_AUDIT_PATH.toLowerCase() || metadata.size !== Buffer.byteLength(body)) auditFail(502, 'mail_audit_receipt_unknown', true);
  let check;
  try { check = await call('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {'dropbox-api-arg': JSON.stringify({path: 'rev:' + metadata.rev})}}, budget); }
  catch { auditFail(502, 'mail_audit_readback_unknown', true); }
  if (!check.ok || await check.text() !== body) auditFail(502, 'mail_audit_readback_unknown', true);
  return metadata.rev;
 }
 return {read, save, clientHash, configured: Boolean(key), path: MAIL_AUDIT_PATH};
}
