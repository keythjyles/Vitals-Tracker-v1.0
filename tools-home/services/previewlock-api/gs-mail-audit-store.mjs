import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes} from 'node:crypto';
export const MAIL_AUDIT_PATH = '/Grill Sergeant/Command Center/mail-audit-browser-r3.json';
export const MAIL_AUDIT_LEGACY_PATH = '/Grill Sergeant/Command Center/mail-audit.json';
const PACKET_PREFIX = '/Grill Sergeant/Command Center/mail-audit-browser-r3-packet-';
export const MAIL_AUDIT_OWNER = 'grill.sergeant.collection@gmail.com';
export const MAIL_AUDIT_PROTOCOL = 'GS-Mail-Browser-Audit-3';
export const MAIL_AUDIT_EVENT_TEXT = 'Canonical GS browser mailbox audit R3';
export const purposePattern = /^mail-browser-purpose-[a-f0-9]{32}$/;
export const generationPattern = /^mail-browser-generation-[a-f0-9]{32}$/;
export const itemPattern = /^mail-item-[a-f0-9]{32}$/;
export const PACKET_MAX_BYTES = 524288;
export class MailAuditError extends Error {
 constructor(status, code, uncertain = false) { super(code); Object.assign(this, {status, uncertain}); }
}
export const auditFail = (status, code, uncertain = false) => { throw new MailAuditError(status, code, uncertain); };
export const auditHash = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)).digest('hex');
export function auditBudget({clock = Date.now, milliseconds = 45000} = {}) {
 const limit = Math.min(45000, Math.max(1, milliseconds)), deadline = clock() + limit;
 const controller = new AbortController(), timer = setTimeout(() => controller.abort(), limit); timer.unref?.();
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
export function auditRequest(request, budget) {
 return (url, init = {}) => request(url, {...init, redirect: 'error', signal: AbortSignal.any([budget.signal, AbortSignal.timeout(Math.max(1, Math.min(7000, budget.remaining() - 8000))), ...(init.signal ? [init.signal] : [])])});
}
function privateStore(getToken, {env = process.env, request = fetch} = {}, spec) {
 const clientId = spec.legacy ? env.GOOGLE_OAUTH_CLIENT_ID : (env.GS_GMAIL_CLIENT_ID && env.GS_GMAIL_CLIENT_SECRET ? env.GS_GMAIL_CLIENT_ID : env.GOOGLE_OAUTH_CLIENT_ID);
 const secret = env.GS_COMMAND_SESSION_KEY || env.PREVIEWLOCK_SETUP_KEY, clientHash = clientId ? auditHash(clientId) : '';
 const purpose = spec.legacy ? 'GS mail audit private Drive binding v1:kjiles71@gmail.com:' + clientHash :
  'GS canonical mail browser review v3:' + MAIL_AUDIT_OWNER + ':' + clientHash + ':' + spec.path;
 const key = secret && clientId ? createHmac('sha256', secret).update(purpose).digest() : null, aad = Buffer.from(purpose);
 const maxPlain = spec.packet ? PACKET_MAX_BYTES : 1400000, maxCipher = spec.packet ? 750000 : 2000000;
 function valid(data) {
  if (spec.legacy) return data?.schema === 'GS-Mail-Audit-1' && data.owner === 'kjiles71@gmail.com' && data.clientHash === clientHash && data.binding && Array.isArray(data.receipts);
  if (spec.packet) return data?.schema === 'GS-Mail-Review-Packet-3' && data.mailbox === MAIL_AUDIT_OWNER && data.purposeId === spec.purposeId && data.generation === spec.generation && Array.isArray(data.items);
  return data?.schema === 'GS-Mail-Browser-Audit-3' && data.mailbox === MAIL_AUDIT_OWNER && data.clientHash === clientHash && data.purpose && Array.isArray(data.receipts);
 }
 function encrypt(data) {
  if (!key) auditFail(503, 'mail_audit_encryption_unavailable');
  if (!valid(data)) auditFail(400, 'mail_audit_record_invalid');
  const plain = JSON.stringify(data); if (Buffer.byteLength(plain) > maxPlain) auditFail(413, 'mail_audit_archive_required');
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(aad);
  const bytes = Buffer.concat([cipher.update(plain), cipher.final()]);
  return JSON.stringify({schema: spec.envelope, sealed: Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url')});
 }
 function unpack(body) {
  try {
   const envelope = JSON.parse(body); if (!key || envelope.schema !== spec.envelope || typeof envelope.sealed !== 'string' || !/^[A-Za-z0-9_-]+$/.test(envelope.sealed)) throw Error();
   const bytes = Buffer.from(envelope.sealed, 'base64url'); if (bytes.length < 29 || bytes.toString('base64url') !== envelope.sealed) throw Error();
   const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0,12)); cipher.setAAD(aad); cipher.setAuthTag(bytes.subarray(12,28));
   const plain = Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]); if (plain.length > maxPlain) throw Error();
   const data = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(plain)); if (!valid(data)) throw Error(); return data;
  } catch { auditFail(502, 'mail_audit_storage_invalid'); }
 }
 async function call(url, init, budget) {
  if (!key || typeof getToken !== 'function') auditFail(503, 'mail_audit_encryption_unavailable');
  if (budget?.signal.aborted || budget?.remaining() < 1) auditFail(503, 'mail_audit_deadline');
  const token = await auditAwait(getToken(), budget?.signal);
  return request(url, {...init, redirect:'error', headers:{authorization:'Bearer '+token,...init.headers},
   signal:budget ? AbortSignal.any([budget.signal,AbortSignal.timeout(Math.max(1,Math.min(8000,budget.remaining())))]) : AbortSignal.timeout(8000)});
 }
 async function boundedText(response) {
  const chunks=[];let n=0; for await(const chunk of response.body||[]){n+=chunk.length;if(n>maxCipher)auditFail(413,'mail_audit_storage_limit');chunks.push(chunk);}
  return Buffer.concat(chunks).toString('utf8');
 }
 async function download(path, budget) {
  let response;try{response=await call('https://content.dropboxapi.com/2/files/download',{method:'POST',headers:{'dropbox-api-arg':JSON.stringify({path})}},budget);}catch{auditFail(502,'mail_audit_storage_unavailable');}
  if(!response.ok){const value=await response.json().catch(()=>null);if(response.status===409&&value?.error?.['.tag']==='path'&&value.error.path?.['.tag']==='not_found')return null;auditFail(502,'mail_audit_storage_unavailable');}
  let meta;try{meta=JSON.parse(response.headers.get('dropbox-api-result')||'{}');}catch{auditFail(502,'mail_audit_storage_invalid');}
  if(typeof meta.rev!=='string'||!meta.rev||meta.path_lower!==spec.path.toLowerCase()||!Number.isSafeInteger(meta.size)||meta.size<1||meta.size>maxCipher)auditFail(502,'mail_audit_storage_invalid');
  const body=await boundedText(response);if(Buffer.byteLength(body)!==meta.size)auditFail(502,'mail_audit_storage_invalid');
  return {data:unpack(body),rev:meta.rev,encryptedHash:auditHash(body),bytes:meta.size,raw:body};
 }
 async function read(budget, proof) {
  const found=await download(spec.path,budget);if(!found)return {data:null,rev:null};
  if(proof&&(found.rev!==proof.rev||found.encryptedHash!==proof.encryptedHash))auditFail(409,'mail_audit_packet_changed');
  const {raw,...result}=found;return result;
 }
 async function save(data,rev,budget) {
  if(spec.legacy)auditFail(403,'mail_audit_legacy_read_only');
  if(spec.packet&&rev!==null)auditFail(403,'mail_audit_packet_immutable');
  const body=encrypt(data);let response;
  try{response=await call('https://content.dropboxapi.com/2/files/upload',{method:'POST',headers:{'content-type':'application/octet-stream','dropbox-api-arg':JSON.stringify({path:spec.path,mode:rev?{'.tag':'update',update:rev}:{'.tag':'add'},autorename:false,strict_conflict:true,mute:true})},body},budget);}catch{auditFail(502,'mail_audit_save_unknown',true);}
  if(!response.ok)auditFail(response.status===409?409:502,response.status===409?'mail_audit_reload_required':'mail_audit_save_unknown',response.status!==409);
  const meta=await response.json().catch(()=>null);if(!meta?.rev||meta.path_lower!==spec.path.toLowerCase()||meta.size!==Buffer.byteLength(body))auditFail(502,'mail_audit_receipt_unknown',true);
  let check;try{check=await download('rev:'+meta.rev,budget);}catch{auditFail(502,'mail_audit_readback_unknown',true);}
  if(!check||check.rev!==meta.rev||check.raw!==body)auditFail(502,'mail_audit_readback_unknown',true);
  return {rev:meta.rev,encryptedHash:auditHash(body),bytes:Buffer.byteLength(body)};
 }
 return {read,...(!spec.legacy?{save}:{}),clientHash,configured:Boolean(key),path:spec.path};
}
export function createMailAuditStore(getToken, options) {
 const s=privateStore(getToken,options,{path:MAIL_AUDIT_PATH,envelope:'GS-Mail-Browser-State-Encrypted-3'});
 return {...s,save:async(data,rev,budget)=>(await s.save(data,rev,budget)).rev};
}
export function createLegacyMailAuditReader(getToken,options) {
 return privateStore(getToken,options,{path:MAIL_AUDIT_LEGACY_PATH,envelope:'GS-Mail-Audit-Encrypted-1',legacy:true});
}
export function createMailPacketStore(getToken,options) {
 function store(purposeId,generation){if(!purposePattern.test(purposeId||'')||!generationPattern.test(generation||''))auditFail(400,'mail_audit_packet_scope_invalid');return privateStore(getToken,options,{path:PACKET_PREFIX+purposeId+'-'+generation+'.json',envelope:'GS-Mail-Browser-Packet-Encrypted-3',packet:true,purposeId,generation});}
 return {create:(packet,budget)=>store(packet.purposeId,packet.generation).save(packet,null,budget),read:(purposeId,generation,budget,proof)=>store(purposeId,generation).read(budget,proof)};
}
