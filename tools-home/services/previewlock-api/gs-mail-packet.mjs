import {auditFail, auditHash, MAIL_AUDIT_OWNER} from './gs-mail-audit-store.mjs';
const DRIVE = 'https://www.googleapis.com/drive/v3/';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER = 'application/vnd.google-apps.folder';
const SCOPE = 'https://www.googleapis.com/auth/drive';
const FIELDS = 'id,name,mimeType,size,version,sha256Checksum,trashed,explicitlyTrashed,parents,driveId,owners(emailAddress),shared,appProperties';
const exactId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{8,200}$/.test(value);
export const MAIL_PACKET_APPROVAL = 'GS-COMMS-DRIVE-AUTH-20261215-E26B55E3';
export const generationFilename = generation => 'GS_Canonical_Mail_Private_Generation_' + generation + '.json';
export function packetText(packet) { return JSON.stringify(packet) + '\n'; }
export function parsePacket(text) {
 let packet; try { packet = JSON.parse(text); } catch { auditFail(409, 'mail_packet_content_changed'); }
 if (packet.schema !== 'GS-Mail-Review-Packet-1' || typeof packet.generation !== 'string' || !Array.isArray(packet.items)) auditFail(409, 'mail_packet_content_changed');
 return {packet, packetHash: auditHash(JSON.stringify(packet))};
}
export function createMailPacketProvider({clientId, clientSecret, request = fetch, clock = Date.now} = {}) {
 function client(binding, budget, {fileId = binding.fileId, generation = null, beforeUse, onProviderExpiry} = {}) {
  if (binding.owner !== MAIL_AUDIT_OWNER || binding.clientHash !== auditHash(clientId || '') || binding.approvalRef !== MAIL_PACKET_APPROVAL ||
      !binding.refreshToken || !Number.isSafeInteger(binding.expiresAt) || binding.expiresAt <= clock() || binding.revokedAt ||
      generation !== null && !/^[A-Za-z0-9_-]{16,100}$/.test(generation)) auditFail(403, 'mail_audit_binding_expired_or_revoked');
  let token = null, pending = null;
  async function response(url, options = {}, mutation = false) {
   if (binding.expiresAt <= clock() || binding.revokedAt) auditFail(403, 'mail_audit_binding_expired_or_revoked');
   if (budget.signal.aborted || budget.remaining() < 1) auditFail(503, 'mail_audit_deadline');
   await beforeUse?.();
   let result;
   try { result = await request(url, {...options, redirect: 'error', signal: AbortSignal.any([budget.signal, AbortSignal.timeout(Math.max(1, Math.min(8000, budget.remaining())))])}); }
   catch { auditFail(502, mutation ? 'mail_packet_write_unknown' : 'mail_packet_read_unavailable', mutation); }
   if (!result.ok) {
    if (url === 'https://oauth2.googleapis.com/token' && [400, 401, 403].includes(result.status)) auditFail(403, 'mail_audit_grant_rejected');
    const uncertain = mutation && (result.status >= 500 || [408, 425, 429].includes(result.status));
    auditFail(result.status === 404 ? 404 : result.status === 403 ? 403 : 502,
     mutation ? uncertain ? 'mail_packet_write_unknown' : 'mail_packet_write_rejected' : 'mail_packet_read_unavailable', uncertain);
   }
   return result;
  }
  async function json(url, options, mutation = false) {
   const value = await (await response(url, options, mutation)).json().catch(() => null);
   if (!value || typeof value !== 'object') auditFail(502, mutation ? 'mail_packet_write_unknown' : 'mail_packet_read_unavailable', mutation);
   return value;
  }
  async function access() {
   if (token) return token;
   pending ||= (async () => {
    const value = await json('https://oauth2.googleapis.com/token', {method: 'POST', body: new URLSearchParams({client_id: clientId,
     client_secret: clientSecret, refresh_token: binding.refreshToken, grant_type: 'refresh_token'})});
    if (typeof value.access_token !== 'string' || !String(value.scope || '').split(' ').includes(SCOPE)) auditFail(403, 'mail_packet_drive_scope_unverified');
    if (value.refresh_token_expires_in !== undefined) {
     const seconds = Number(value.refresh_token_expires_in), expiresAt = clock() + seconds * 1000;
     if (!Number.isSafeInteger(seconds) || seconds <= 0 || !Number.isSafeInteger(expiresAt)) auditFail(403, 'mail_audit_provider_expiry_invalid');
     if (!onProviderExpiry && expiresAt < binding.expiresAt) auditFail(403, 'mail_audit_provider_expiry_unrecorded');
     await onProviderExpiry?.(expiresAt);
    }
    const about = await json(DRIVE + 'about?fields=user(emailAddress)', {headers: {authorization: 'Bearer ' + value.access_token}});
    if (about.user?.emailAddress?.toLowerCase() !== MAIL_AUDIT_OWNER) auditFail(403, 'mail_packet_owner_mismatch');
    token = value.access_token; return token;
   })();
   try { return await pending; } finally { pending = null; }
  }
  const drive = async (path, options = {}, mutation = false) => json(DRIVE + path, {...options, headers: {authorization: 'Bearer ' + await access(), ...options.headers}}, mutation);
  async function audience(targetId) {
   const permissions = await drive('files/' + targetId + '/permissions?pageSize=100&fields=nextPageToken,permissions(id,type,role,emailAddress,deleted)');
   if (permissions.nextPageToken || !Array.isArray(permissions.permissions) || permissions.permissions.length !== 1 || permissions.permissions[0].type !== 'user' ||
       permissions.permissions[0].role !== 'owner' || permissions.permissions[0].deleted === true || permissions.permissions[0].emailAddress?.toLowerCase() !== MAIL_AUDIT_OWNER)
    auditFail(403, 'mail_packet_private_audience_unverified');
  }
  async function verifyItem(targetId, role, parentId, mimeType) {
   if (!exactId(targetId) || !exactId(parentId)) auditFail(409, 'mail_packet_file_missing');
   const file = await drive('files/' + targetId + '?fields=' + encodeURIComponent(FIELDS));
   if (file.id !== targetId || file.mimeType !== mimeType || file.trashed !== false || file.explicitlyTrashed === true || file.driveId || file.shared !== false ||
       file.parents?.length !== 1 || file.parents[0] !== parentId || file.owners?.length !== 1 || file.owners[0].emailAddress?.toLowerCase() !== MAIL_AUDIT_OWNER ||
       file.appProperties?.gsTool !== 'GS-MAIL-AUDIT' || file.appProperties.gsMailAuditBinding !== binding.id || file.appProperties.gsMailAuditRole !== role ||
       role === 'owner-private-generation' && file.appProperties.gsMailAuditGeneration !== generation) auditFail(409, 'mail_packet_private_location_unverified');
   await audience(targetId); return file;
  }
  const verifyFolder = () => verifyItem(binding.folderId, 'owner-private-folder', binding.rootId, FOLDER);
  async function verify() {
   await verifyFolder();
   return verifyItem(fileId, generation ? 'owner-private-generation' : 'owner-private-index', generation ? binding.folderId : binding.rootId, 'application/json');
  }
  async function root() {
   const file = await drive('files/root?fields=id,mimeType,trashed,driveId,owners(emailAddress),capabilities(canAddChildren)');
   if (!exactId(file.id) || file.mimeType !== FOLDER || file.trashed !== false || file.driveId || file.capabilities?.canAddChildren !== true ||
       file.owners?.length !== 1 || file.owners[0].emailAddress?.toLowerCase() !== MAIL_AUDIT_OWNER) auditFail(403, 'mail_packet_private_root_unverified');
   return file.id;
  }
  async function reserveId() {
   const value = await drive('files/generateIds?count=1&space=drive&type=files');
   if (!Array.isArray(value.ids) || value.ids.length !== 1 || !exactId(value.ids[0])) auditFail(502, 'mail_packet_reserved_id_invalid');
   return value.ids[0];
  }
  async function createFolder(reservedId) {
   if (!exactId(reservedId) || !exactId(binding.rootId)) auditFail(400, 'mail_packet_reserved_id_invalid');
   const value = await drive('files?fields=' + encodeURIComponent(FIELDS), {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({id: reservedId,
    name: 'GS Canonical Mail Private Review Generations', mimeType: FOLDER, parents: [binding.rootId],
    appProperties: {gsTool: 'GS-MAIL-AUDIT', gsMailAuditBinding: binding.id, gsMailAuditRole: 'owner-private-folder'}})}, true);
   if (value.id !== reservedId) auditFail(502, 'mail_packet_creation_unknown', true);
   return reservedId;
  }
  async function createJson(reservedId, text) {
   if (!exactId(reservedId) || !exactId(binding.rootId) || typeof text !== 'string' || Buffer.byteLength(text) > 1050000) auditFail(400, 'mail_packet_create_invalid');
   await verifyFolder();
   const metadata = {id: reservedId, name: generation ? generationFilename(generation) : 'GS_Canonical_Mail_Private_Review_Index_R1.json', mimeType: 'application/json',
    parents: [generation ? binding.folderId : binding.rootId], appProperties: {gsTool: 'GS-MAIL-AUDIT', gsMailAuditBinding: binding.id,
     gsMailAuditRole: generation ? 'owner-private-generation' : 'owner-private-index', ...(generation ? {gsMailAuditGeneration: generation} : {})}};
   const boundary = 'gs_mail_private_' + auditHash(reservedId).slice(0, 24);
   const body = Buffer.concat([Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(metadata) + '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'),
    Buffer.from(text), Buffer.from('\r\n--' + boundary + '--\r\n')]);
   const value = await json(UPLOAD + '?uploadType=multipart&fields=' + encodeURIComponent(FIELDS), {method: 'POST',
    headers: {authorization: 'Bearer ' + await access(), 'content-type': 'multipart/related; boundary=' + boundary}, body}, true);
   if (value.id !== reservedId) auditFail(502, 'mail_packet_creation_unknown', true);
   return reservedId;
  }
  async function read() {
   const before = await verify();
   if (!/^\d+$/.test(before.version || '') || !Number.isSafeInteger(Number(before.size)) || Number(before.size) > 1100000) auditFail(409, 'mail_packet_version_unverified');
   const result = await response(DRIVE + 'files/' + fileId + '?alt=media', {headers: {authorization: 'Bearer ' + await access()}}), chunks = []; let bytes = 0;
   for await (const chunk of result.body || []) { bytes += chunk.length; if (bytes > 1100000) auditFail(413, 'mail_packet_too_large'); chunks.push(chunk); }
   const raw = Buffer.concat(chunks); let text;
   try { text = new TextDecoder('utf-8', {fatal: true}).decode(raw); } catch { auditFail(409, 'mail_packet_content_changed'); }
   const after = await verify();
   if (after.version !== before.version || Number(after.size) !== bytes || Number(before.size) !== bytes || after.sha256Checksum && after.sha256Checksum !== auditHash(raw)) auditFail(409, 'mail_packet_changed_during_read');
   return {text, version: before.version, bytes, byteHash: auditHash(raw)};
  }
  return {root, reserveId, createFolder, createJson, verifyFolder, verify, read};
 }
 return {client};
}
