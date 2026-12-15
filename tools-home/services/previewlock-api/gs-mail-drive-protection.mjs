import {createHash} from 'node:crypto';

// Public code contains role handles only. Actual private source pointers come
// from the intended service's private registry, never from request input.
export const MAIL_RECOVERY_RECORDS = Object.freeze(['original', 'archive', 'canary']);
export const MAIL_PROTECTION_FIELDS = 'id,name,mimeType,version,modifiedTime,parents,trashed,explicitlyTrashed,driveId,ownedByMe,owners(emailAddress,permissionId),capabilities(canModifyOwnerContentRestriction,canRemoveContentRestriction),contentRestrictions(readOnly,ownerRestricted,reason,restrictionTime,restrictingUser(emailAddress,permissionId),type),appProperties';
const OWNER = 'kjiles71@gmail.com';
const DOC = 'application/vnd.google-apps.document';
const PREFIX = 'GS mail recovery content protection / ';
const JOURNAL = ['gsMLId', 'gsMLHash', 'gsMLAction', 'gsMLState', 'gsMLBefore', 'gsMLHeld'];
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
const digest = value => sha(canonical(value));
const validId = value => typeof value === 'string' && /^[\w-]{16,100}$/.test(value);
const properties = item => item.appProperties || {};
const restrictions = item => item.contentRestrictions || [];
const journal = item => Object.fromEntries(JOURNAL.filter(k => k in properties(item)).map(k => [k, properties(item)[k]]));
const same = (a, b) => digest(a) === digest(b);

export class MailDriveProtectionError extends Error {
 constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new MailDriveProtectionError(status, message); };

export function mailRecoverySources(value) {
 let sources;
 try { sources = typeof value === 'string' ? JSON.parse(value) : value; } catch { return null; }
 if (!sources || typeof sources !== 'object' || Array.isArray(sources) ||
     Object.keys(sources).length !== MAIL_RECOVERY_RECORDS.length ||
     !Object.keys(sources).every(k => MAIL_RECOVERY_RECORDS.includes(k)) ||
     !MAIL_RECOVERY_RECORDS.every(k => typeof sources[k] === 'string' && /^[A-Za-z0-9_-]{8,200}$/.test(sources[k])) ||
     new Set(Object.values(sources)).size !== MAIL_RECOVERY_RECORDS.length) return null;
 return Object.freeze(Object.fromEntries(MAIL_RECOVERY_RECORDS.map(k => [k, sources[k]])));
}
function allowed(email, record, sources) {
 if (email !== OWNER) fail(403, 'Use the project owner’s existing Drive connection for mail recovery.');
 if (!MAIL_RECOVERY_RECORDS.includes(record)) fail(400, 'Choose one of the three registered mail recovery records.');
 if (!sources) fail(503, 'The private mail recovery registry is unavailable. Existing records are preserved.');
 return sources[record];
}
function checked(snapshot, fileId) {
 const item = snapshot?.item;
 if (!item || item.id !== fileId || item.mimeType !== DOC || item.driveId || item.ownedByMe !== true ||
     !Array.isArray(item.owners) || item.owners.length !== 1 || item.owners[0].emailAddress?.toLowerCase() !== OWNER ||
     typeof item.trashed !== 'boolean' || typeof item.explicitlyTrashed !== 'boolean' ||
     !Array.isArray(item.parents) || !item.parents.length || !/^\d+$/.test(item.version || '') ||
     !Array.isArray(restrictions(item)) || typeof properties(item) !== 'object' || Array.isArray(properties(item)))
  fail(409, 'The exact owner, document, location and version have not been verified. No protection change was made.');
 return snapshot;
}
function expectation(snapshot) {
 return {version: snapshot.item.version, etag: snapshot.etag || null, fingerprint: digest(snapshot.item)};
}
function stable(item) {
 // The contentRestriction operation may change capabilities, timestamps and
 // version. All other observed file identity, location and private properties
 // must remain as read; a result is not asserted from the PATCH response alone.
 const {version, modifiedTime, capabilities, contentRestrictions, appProperties, ...rest} = item;
 return {...rest, appProperties: Object.fromEntries(Object.entries(appProperties || {}).filter(([k]) => !JOURNAL.includes(k)))};
}
const reason = (requestId, hash) => PREFIX + requestId + ' / ' + hash;
function held(item, marker) {
 const r = restrictions(item);
 return r.length === 1 && r[0].readOnly === true && r[0].ownerRestricted === true && r[0].reason === marker;
}
function editable(item) { return restrictions(item).length === 0 || restrictions(item).every(r => r.readOnly === false && !r.reason && !r.ownerRestricted); }
function effect(item, action, marker) { return action === 'lock' ? held(item, marker) : editable(item); }
function supported(snapshot) {
 // A missing/weak ETag is not an atomic write precondition. Never silently
 // degrade to comparing version strings followed by an unconditional PATCH.
 return typeof snapshot.etag === 'string' && /^"[^"\r\n]{1,1000}"$/.test(snapshot.etag);
}
function output(snapshot, operation = null) {
 const item = snapshot.item;
 return {item, expected: expectation(snapshot), operation: operation || journal(item),
  writePreconditionAvailable: supported(snapshot),
  scope: 'CONTENT_ONLY_MUTABLE_OWNER_RESTRICTION',
  lifecycleProtected: false, immutable: false};
}

// read returns real Drive metadata + response ETag. patch performs ONE
// If-Match PATCH. This module never retries a mutation. INTENT is stored on the
// same provider object before a lock/unlock attempt; it outlives server memory.
export function createMailDriveProtection({read, patch, sources}) {
 const registry = mailRecoverySources(sources);
 async function inspect(email, record) {
  const fileId = allowed(email, record, registry);
  return {...output(checked(await read(fileId), fileId)), record};
 }
 async function change(email, requestId, input) {
  const fileId = allowed(email, input?.record, registry);
  if (!validId(requestId) || input.id !== undefined || !['lock', 'unlock'].includes(input?.action) ||
      !input.expected || !/^\d+$/.test(input.expected.version || '') ||
      !/^[a-f0-9]{64}$/.test(input.expected.fingerprint || '') ||
      input.action === 'unlock' && (!validId(input.heldRequestId) || !/^[a-f0-9]{64}$/.test(input.heldHash || '')))
   fail(400, 'Use a fresh inspected version and the exact protection receipt.');
  const hash = digest({record: input.record, fileId, action: input.action, expected: input.expected,
   ...(input.action === 'unlock' ? {heldRequestId: input.heldRequestId, heldHash: input.heldHash} : {})});
  const marker = input.action === 'lock' ? reason(requestId, hash) : reason(input.heldRequestId, input.heldHash);
  const before = checked(await read(fileId), fileId), p = properties(before.item);
  if (p.gsMLId === requestId) {
   if (p.gsMLHash !== hash || p.gsMLAction !== input.action) fail(409, 'This request identifier belongs to a different protection change.');
   if (p.gsMLState === 'APPLIED' && effect(before.item, input.action, marker)) return {...output(before, {requestId, hash, action: input.action, state: 'APPLIED', reconciled: true}), record: input.record};
   fail(409, 'This protection request is unresolved or its current effect changed. Read its saved receipt; do not replay it.');
  }
  if (p.gsMLState === 'INTENT') fail(409, 'An earlier protection request is unresolved. Reconcile that exact request before another change.');
  if (!same(input.expected, expectation(before))) fail(409, 'The record changed after inspection. Inspect its current version before proceeding.');
  if (!supported(before)) fail(409, 'Drive did not provide an atomic version precondition. This record remains unchanged.');
  if (before.item.trashed || before.item.explicitlyTrashed) fail(409, 'Restore this exact isolated record before testing content protection. This action does not restore files.');
  if (input.action === 'lock') {
   if (!editable(before.item)) fail(409, 'An existing content restriction must be preserved; this action will not replace it.');
   if (before.item.capabilities?.canModifyOwnerContentRestriction !== true) fail(403, 'Drive has not confirmed permission to set owner content protection.');
  } else {
   if (p.gsMLState !== 'APPLIED' || p.gsMLId !== input.heldRequestId || p.gsMLHash !== input.heldHash ||
       p.gsMLAction !== 'lock' || !held(before.item, marker)) fail(409, 'Only the exact recorded GS protection can be removed. Other restrictions are preserved.');
   if (before.item.capabilities?.canRemoveContentRestriction !== true) fail(403, 'Drive has not confirmed permission to remove this content protection.');
  }
  const intent = {gsMLId: requestId, gsMLHash: hash, gsMLAction: input.action, gsMLState: 'INTENT',
   gsMLBefore: input.expected.fingerprint, gsMLHeld: input.action === 'unlock' ? input.heldRequestId : requestId};
  let reservation, reserved;
  try {
   reservation = checked(await patch(fileId, before.etag, {appProperties: intent}), fileId);
   reserved = checked(await read(fileId), fileId);
  } catch {
   // Even the reservation may have reached Google. No second PATCH is sent.
   fail(502, 'The protection reservation is unconfirmed. Inspect this exact request before any retry.');
  }
  if (!same(expectation(reservation), expectation(reserved)) ||
      !same(journal(reserved.item), intent) || !same(stable(before.item), stable(reserved.item)) ||
      !same(restrictions(before.item), restrictions(reserved.item)) || !supported(reserved))
   fail(409, 'The protection reservation needs reconciliation. No content-protection PATCH was sent.');
  try {
   await patch(fileId, reserved.etag, {contentRestrictions: [input.action === 'lock' ?
    {readOnly: true, ownerRestricted: true, reason: marker} : {readOnly: false, ownerRestricted: false}],
    appProperties: {...intent, gsMLState: 'APPLIED'}});
  } catch {
   // A lost reply is reconciled through one read; the mutation is never replayed.
   let observed;
   try { observed = checked(await read(fileId), fileId); } catch { /* Preserve UNKNOWN. */ }
   if (observed && same(journal(observed.item), {...intent, gsMLState: 'APPLIED'}) &&
       effect(observed.item, input.action, marker) && same(stable(before.item), stable(observed.item)))
    return {...output(observed, {requestId, hash, action: input.action, state: 'APPLIED', reconciled: true}), record: input.record};
   fail(502, 'The protection result is unconfirmed. Its saved intent blocks replay; inspect the same record.');
  }
  let after;
  try { after = checked(await read(fileId), fileId); }
  catch { fail(502, 'Drive accepted the change; current readback is pending. Do not repeat the protection request.'); }
  if (!same(journal(after.item), {...intent, gsMLState: 'APPLIED'}) || !effect(after.item, input.action, marker) ||
      !same(stable(before.item), stable(after.item)))
   fail(409, 'Current Drive metadata does not verify this protection result. Reconcile it without replay.');
  return {...output(after, {requestId, hash, action: input.action, state: 'APPLIED', reconciled: false}), record: input.record};
 }
 return {inspect, change};
}
