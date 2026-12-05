import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto';
import {CommandError, fail} from './gs-command.mjs';

export const COMMS_PATH = '/Grill Sergeant/Command Center/communications.json';
const aad = Buffer.from('GS communications R1');
export const emptyCommunications = () => ({schema: 1, contacts: {
 keyth: {name: 'Keyth', email: 'kjiles71@gmail.com', phone: '', smsConsent: false},
 timmy: {name: 'Timmy', email: '', phone: '', smsConsent: false}
}, sms: {provider: 'clicksend', username: '', apiKey: '', from: '', enabled: false, emailGateway: false}, messages: []});

export function createCommunicationsStore(getToken, {env = process.env, request = fetch} = {}) {
 const secret = env.GS_COMMAND_SESSION_KEY || env.PREVIEWLOCK_SETUP_KEY;
 const key = secret ? createHash('sha256').update('GS communications encryption:' + secret).digest() : null;
 async function call(url, init) {
  if (!key) fail(503, 'communications_encryption_unavailable');
  return request(url, {...init, headers: {authorization: 'Bearer ' + await getToken(), ...init.headers}, signal: AbortSignal.timeout(20000)});
 }
 function unpack(body) {
  try {
   const envelope = JSON.parse(body);
   if (envelope.schema !== 'GS-Communications-Encrypted-1') throw Error();
   const bytes = Buffer.from(envelope.sealed, 'base64url');
   if (bytes.length < 29) throw Error();
   const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
   cipher.setAAD(aad); cipher.setAuthTag(bytes.subarray(12, 28));
   const data = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
   if (data.schema !== 1 || !data.contacts?.keyth || !data.contacts?.timmy || !data.sms || !Array.isArray(data.messages)) throw Error();
   return data;
  } catch { fail(502, 'communications_storage_invalid'); }
 }
 async function read() {
  const response = await call('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {'dropbox-api-arg': JSON.stringify({path: COMMS_PATH})}});
  if (!response.ok) {
   const data = await response.json().catch(() => null);
   if (response.status === 409 && data?.error?.['.tag'] === 'path' && data.error.path?.['.tag'] === 'not_found') return {data: emptyCommunications(), rev: null};
   fail(502, 'communications_storage_unavailable');
  }
  const meta = JSON.parse(response.headers.get('dropbox-api-result') || '{}');
  if (!meta.rev) fail(502, 'communications_storage_invalid');
  return {data: unpack(await response.text()), rev: meta.rev};
 }
 async function save(data, rev) {
  if (!key) fail(503, 'communications_encryption_unavailable');
  if (Buffer.byteLength(JSON.stringify(data)) > 2 * 1024 * 1024) fail(413, 'communications_archive_required');
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
  const body = JSON.stringify({schema: 'GS-Communications-Encrypted-1', sealed: Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')});
  const response = await call('https://content.dropboxapi.com/2/files/upload', {method: 'POST', headers: {
   'content-type': 'application/octet-stream', 'dropbox-api-arg': JSON.stringify({path: COMMS_PATH,
    mode: rev ? {'.tag': 'update', update: rev} : {'.tag': 'add'}, autorename: false, strict_conflict: true, mute: true})}, body});
  if (!response.ok) fail(response.status === 409 ? 409 : 502, response.status === 409 ? 'communications_reload_required' : 'communications_save_failed');
  const meta = await response.json().catch(() => null);
  if (!meta?.rev || meta.path_lower !== COMMS_PATH.toLowerCase() || meta.size !== Buffer.byteLength(body)) fail(502, 'communications_receipt_invalid');
  const check = await call('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {'dropbox-api-arg': JSON.stringify({path: 'rev:' + meta.rev})}});
  if (!check.ok || await check.text() !== body) fail(502, 'communications_readback_failed');
  return meta.rev;
 }
 async function update(change) {
  for (let attempt = 0; attempt < 3; attempt++) {
   const current = await read(), next = await change(structuredClone(current.data));
   if (!next) return current;
   try { return {data: next, rev: await save(next, current.rev)}; }
   catch (error) { if (!(error instanceof CommandError) || error.status !== 409 || attempt === 2) throw error; }
  }
 }
 return {read, save, update};
}
