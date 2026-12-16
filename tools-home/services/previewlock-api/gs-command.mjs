import {createHash} from 'node:crypto';
import {PRODUCTION_EVENTS, ProductionError, validateProductionState, applyProductionEvent} from './gs-production.mjs';
import {reconcileCompletions} from './storage-lifecycle.mjs';
import {METHOD_EVENTS, MethodsError, validateMethodState, acknowledgeMethods, requireMethods, requireCompletionUses, applyMethodEvent, methodsView} from './gs-methods.mjs';
export {principal} from './gs-command-auth.mjs';

export const COMMAND_ROOT = '/Grill Sergeant/Command Center';
export const COMMAND_PATH = COMMAND_ROOT + '/ledger.json';
export const ROLES = ['00', '01', '02', '03', '04', '05'];
export const SESSION_ID = /^GS-A(?:[0-9]+|C)-[0-9]{8}T[0-9]{9}Z-[A-Z0-9]{8}$/;
const EVENT_ID = /^[a-zA-Z0-9_-]{16,100}$/;
const TASK_ID = /^GS-[A-Z0-9][A-Z0-9_-]{1,95}$/;
const STATES = ['ACTIVE', 'PAUSED', 'BLOCKED', 'DONE', 'RETIRED', 'DUPLICATE/CONFLICT'];
const KINDS = ['chat', 'scheduled', 'implementation'];
const own = (value, key) => Object.hasOwn(value, key);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
export class CommandError extends Error {
 constructor(status, code) { super(code); this.status = status; }
}
export const fail = (status, code) => { throw new CommandError(status, code); };
export const isManager = actor => actor?.kind === 'owner' ||
 (actor?.role === '00' && actor.workerType === 'chat' && actor.scopes?.includes('command.manage'));
export const actorId = actor => actor.kind === 'owner' ? 'owner' : actor.sessionId;
export function stable(value) {
 if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
 if (object(value)) return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
 return JSON.stringify(value);
}
export const fingerprint = value => createHash('sha256').update(stable(value)).digest('hex');
export const emptyLedger = () => ({schema: 2, sessions: {}, tasks: {}, handoffs: {}, mail: {}, events: [], imports: []});
function text(value, name = 'text', max = 12000) {
 if (typeof value !== 'string' || !value.trim() || value.length > max) fail(400, 'invalid_' + name);
 return value;
}
function session(state, id) {
 if (!SESSION_ID.test(id || '') || !own(state.sessions, id)) fail(409, 'unknown_session');
 return state.sessions[id];
}
function activeSession(state, id) {
 const value = session(state, id);
 if (value.status === 'RETIRED') fail(403, 'retired_session');
 return value;
}
function taskId(value) { if (!TASK_ID.test(value || '')) fail(400, 'invalid_task'); return value; }
function taskOwner(state, task, actor) {
 taskId(task);
 if (!own(state.tasks, task) || state.tasks[task].ownerId !== actorId(actor)) fail(403, 'not_task_owner');
}
// A legacy live ledger needs an explicit private import. Never infer or replace identities.
export function validateLedger(state) {
 if (state?.schema !== 2 || !object(state.sessions) || !object(state.tasks) || !object(state.handoffs) || !object(state.mail) ||
     !Array.isArray(state.events) || !Array.isArray(state.imports)) fail(502, 'invalid_storage');
 const ids = new Set();
 for (const [id, value] of Object.entries(state.sessions)) {
  if (!SESSION_ID.test(id) || value.id !== id || !ROLES.includes(value.role) || !KINDS.includes(value.workerType) || !STATES.includes(value.status)) fail(502, 'invalid_storage');
 }
 for (const [id, task] of Object.entries(state.tasks)) {
  if (!TASK_ID.test(id) || !own(state.sessions, task.ownerId) || state.sessions[task.ownerId].workerType !== 'chat' ||
      task.role !== state.sessions[task.ownerId].role || (/^GS-00[1-5]$/.test(id) && task.role !== '0' + id.at(-1))) fail(502, 'invalid_storage');
 }
 for (const event of state.events) {
  if (!EVENT_ID.test(event.id || '') || ids.has(event.id) || typeof event.actor !== 'string' || !object(event.input)) fail(502, 'invalid_storage');
  ids.add(event.id);
 }
 try { validateProductionState(state.production); } catch (e) { if (e instanceof ProductionError) fail(e.status, e.message); throw e; }
 try { validateMethodState(state); } catch (e) { if (e instanceof MethodsError) fail(e.status,e.message); throw e; }
 return state;
}
export function applyEvent(state, event, actor, now = new Date().toISOString()) {
 validateLedger(state);
 if (!actor || !['owner', 'worker'].includes(actor.kind)) fail(401, 'unauthorized');
 if (!object(event) || !EVENT_ID.test(event.id || '')) fail(400, 'invalid_event_id');
 const who = actorId(actor);
 const prior = state.events.find(e => e.id === event.id);
 if (prior) {
  if (prior.actor !== who || stable(prior.input) !== stable(event)) fail(409, 'event_id_conflict');
  return state;
 }
 const next = structuredClone(state), manager = isManager(actor);
 if (event.type === 'register') {
  if (!SESSION_ID.test(event.sessionId || '') || !ROLES.includes(event.role) || !KINDS.includes(event.workerType)) fail(400, 'invalid_registration');
  if (actor.kind === 'worker' && (event.sessionId !== actor.sessionId || event.role !== actor.role || event.workerType !== actor.workerType)) fail(403, 'identity_mismatch');
  if (actor.kind === 'owner') text(event.provenance, 'provenance', 2000);
  if (own(next.sessions, event.sessionId)) {
   const old = next.sessions[event.sessionId];
   if (old.role !== event.role || old.workerType !== event.workerType || old.sessionRef !== event.sessionRef) fail(409, 'immutable_identity');
   if (old.status === 'RETIRED') fail(403, 'retired_session');
  } else {
   const ref = text(event.sessionRef, 'session_reference', 1000);
   if (Object.values(next.sessions).some(s => s.sessionRef === ref && s.workerType === event.workerType)) fail(409, 'duplicate_session_reference');
   next.sessions[event.sessionId] = {id: event.sessionId, role: event.role, workerType: event.workerType,
    sessionRef: ref, label: text(event.label, 'label', 200), registeredAt: now, status: 'PAUSED', provenance: event.provenance || 'self-registration'};
  }
 } else {
  if (actor.kind === 'worker') {
   const self = activeSession(next, who);
   if (self.role !== actor.role || self.workerType !== actor.workerType) fail(403, 'identity_mismatch');
  }
  try {
   if (event.methodContext !== undefined) acknowledgeMethods(next,event.methodContext,actor,now);
   if ((PRODUCTION_EVENTS.includes(event.type) && !['production_bottleneck','production_metrics'].includes(event.type) && !(event.type==='production_review' && event.review?.readiness==='FIX')) || (event.type === 'checkin' && ['ACTIVE','DONE'].includes(event.status))) requireMethods(next,actor);
   if (event.type === 'checkin' && event.status === 'DONE') requireCompletionUses(next,actor,event.methodUseIds,event.completedWork);
  } catch (e) { if (e instanceof MethodsError) fail(e.status,e.message); throw e; }
  if (METHOD_EVENTS.includes(event.type)) {
   try { applyMethodEvent(next,event,actor,now); } catch (e) { if (e instanceof MethodsError) fail(e.status,e.message); throw e; }
  } else if (PRODUCTION_EVENTS.includes(event.type)) {
   try { applyProductionEvent(next, event, actor, now); } catch (e) { if (e instanceof ProductionError || e instanceof MethodsError) fail(e.status, e.message); throw e; }
  } else if (event.type === 'assign') {
   const task = taskId(event.task), target = activeSession(next, event.ownerId);
   if (target.workerType !== 'chat') fail(403, 'support_only_worker');
   if (/^GS-00[1-5]$/.test(task) && target.role !== '0' + task.at(-1)) fail(403, 'task_role_mismatch');
   const previous = next.tasks[task];
   const handoff = Object.values(next.handoffs).find(h => h.task === task && h.from === previous?.ownerId && h.assignmentEventId === previous.assignmentEventId && h.to === target.id && h.acknowledgedAt && !h.appliedAt);
   if (!manager && !(who === target.id && handoff)) fail(403, 'assignment_denied');
   if (previous && previous.ownerId !== target.id && !handoff) text(event.authorizationRef, 'transfer_authorization', 2000);
   const reason = text(event.reason, 'reason', 2000);
   next.tasks[task] = {...previous, ownerId: target.id, role: target.role, status: event.status || previous?.status || 'OPEN', assignedAt: now, assignmentEventId: event.id,
    history: [...(previous?.history || []), {from: previous?.ownerId || null, to: target.id, at: now, actor: who, reason, authorizationRef: event.authorizationRef || null, handoffId: handoff?.id || null}]};
   if (handoff) handoff.appliedAt = now;
  } else if (event.type === 'handoff') {
   taskOwner(next, event.task, actor);
   const target = activeSession(next, event.toSessionId);
   if (target.workerType !== 'chat' || target.id === who) fail(403, 'invalid_handoff_target');
   next.handoffs[event.id] = {id: event.id, task: event.task, from: who, to: target.id, assignmentEventId: next.tasks[event.task].assignmentEventId, at: now, text: text(event.text), acknowledgedAt: null};
  } else if (event.type === 'acknowledge') {
   const target = next.events.find(e => e.id === event.messageId);
   if (!target || !['message', 'handoff'].includes(target.input.type)) fail(409, 'unknown_message');
   if (target.input.toSessionId && target.input.toSessionId !== who && actor.kind !== 'owner') fail(403, 'not_message_recipient');
   if (next.handoffs[event.messageId] && next.handoffs[event.messageId].to === who) next.handoffs[event.messageId].acknowledgedAt = now;
   text(event.text);
  } else if (event.type === 'checkin') {
   if (actor.kind !== 'worker' || !STATES.includes(event.status) || event.status === 'RETIRED') fail(400, 'invalid_status');
   if (event.task) {
    if (actor.workerType === 'scheduled' || actor.workerType === 'implementation') {
     if (event.supportOnly !== true) fail(403, 'support_only_worker');
     taskId(event.task);
    } else taskOwner(next, event.task, actor);
   }
   Object.assign(next.sessions[who], {status: event.status, lastCheckin: now, summary: text(event.text), nextAction: text(event.nextAction, 'next_action', 2000), blockers: event.blockers ? text(event.blockers, 'blockers', 2000) : '', ...(event.completedWork?{lastCompletion:structuredClone(event.completedWork)}:{})});
  } else if (event.type === 'message') {
   text(event.text);
   if (event.toSessionId) session(next, event.toSessionId);
   if (event.task) taskId(event.task);
  } else if (event.type === 'retire') {
   if (!manager && event.sessionId !== who) fail(403, 'retirement_denied');
   const target = activeSession(next, event.sessionId);
   if (Object.values(next.tasks).some(t => t.ownerId === target.id && t.status !== 'DONE')) fail(409, 'owned_tasks_require_handoff');
   Object.assign(target, {status: 'RETIRED', retiredAt: now, retirementReason: text(event.reason, 'reason', 2000)});
  } else if (event.type === 'decision') {
   if (!manager) fail(403, 'decision_denied');
   text(event.text);
   if (!['PENDING', 'APPROVED', 'DECLINED', 'RESOLVED'].includes(event.status)) fail(400, 'invalid_decision');
  } else fail(400, 'invalid_event_type');
 }
 // Completion creates a durable storage-review job in the same transaction.
 // Review jobs do not authorize removal or mark preservation as verified.
 next.storageJobs = reconcileCompletions({production:next.production, tasks:next.tasks, previousJobs:next.storageJobs || [], now}).jobs;
 next.events.push({id: event.id, actor: who, at: now, input: structuredClone(event)});
 return validateLedger(next);
}
export function commandView(state, actor) {
 const result = structuredClone(state);
 if (actor.kind !== 'owner') {
  const canReadMail = entry => actor.scopes.includes('mail.read') && entry?.mail?.role === actor.role;
  result.mail = Object.fromEntries(Object.entries(result.mail).filter(([, entry]) => canReadMail(entry)));
  result.events = result.events.filter(e => (!e.input.privateTo || e.actor === actorId(actor) || e.input.privateTo === actorId(actor)) &&
   (!e.input.type.startsWith('mail_') || canReadMail(state.mail[e.input.operationId])));
 }
 return result;
}
export function createCommandStore(getToken, request = fetch) {
 let pendingRead = null;
 async function call(url, init = {}) {
  return request(url, {...init, headers: {authorization: 'Bearer ' + await getToken(), ...init.headers}, signal: AbortSignal.timeout(20000)});
 }
 async function load() {
  const r = await call('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {'dropbox-api-arg': JSON.stringify({path: COMMAND_PATH})}});
  if (r.ok) {
   let ledger, metadata;
   try { ledger = validateLedger(await r.json()); metadata = JSON.parse(r.headers.get('dropbox-api-result') || '{}'); }
   catch { fail(502, 'invalid_storage'); }
   if (typeof metadata.rev !== 'string' || !metadata.rev) fail(502, 'invalid_storage');
   return {ledger, rev: metadata.rev};
  }
  const error = await r.json().catch(() => null);
  if (r.status === 409 && error?.error?.['.tag'] === 'path' && error.error.path?.['.tag'] === 'not_found') return {ledger: emptyLedger(), rev: null};
  fail(502, 'command_storage_unavailable');
 }
 async function read() {
  // Readers only inspect this revision; reducers create a separate working copy.
  // Share the download/parse while it is pending, without caching later reads.
  const pending = pendingRead || (pendingRead = load());
  try { return await pending; }
  finally { if (pendingRead === pending) pendingRead = null; }
 }
 async function persist(ledger, rev) {
  validateLedger(ledger);
  if (rev === null) {
   const mk = await call('https://api.dropboxapi.com/2/files/create_folder_v2', {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({path: COMMAND_ROOT, autorename: false})});
   if (!mk.ok) {
    const err = await mk.json().catch(() => null);
    if (mk.status !== 409 || err?.error?.['.tag'] !== 'path' || err.error.path?.['.tag'] !== 'conflict' || err.error.path.conflict?.['.tag'] !== 'folder') fail(502, 'command_folder_unavailable');
   }
  }
  const body = JSON.stringify(ledger);
  const r = await call('https://content.dropboxapi.com/2/files/upload', {method: 'POST', headers: {'content-type': 'application/octet-stream',
   'dropbox-api-arg': JSON.stringify({path: COMMAND_PATH, mode: rev ? {'.tag': 'update', update: rev} : {'.tag': 'add'}, autorename: false, strict_conflict: true, mute: true})}, body});
  if (!r.ok) fail(r.status === 409 ? 409 : 502, r.status === 409 ? 'reload_required' : 'command_save_failed');
  const receipt = await r.json().catch(() => null);
  if (!receipt?.rev || receipt.path_lower !== COMMAND_PATH.toLowerCase() || receipt.size !== Buffer.byteLength(body)) fail(502, 'invalid_save_receipt');
  const verify = await call('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {'dropbox-api-arg': JSON.stringify({path: 'rev:' + receipt.rev})}});
  if (!verify.ok || await verify.text() !== body) fail(502, 'command_readback_failed');
  return receipt.rev;
 }
 async function save(ledger, rev) {
  try { return await persist(ledger, rev); }
  finally { pendingRead = null; }
 }
 return {read, save};
}
export async function readJson(req, max = 32768) {
 const chunks = []; let size = 0;
 for await (const chunk of req) { const bytes = Buffer.from(chunk); size += bytes.length; if (size > max) fail(413, 'request_too_large'); chunks.push(bytes); }
 try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(400, 'invalid_json'); }
}
export function json(res, status, data) {
 res.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'});
 res.end(JSON.stringify(data)); return true;
}
export async function handleCommand(req, res, u, getToken, options = {}) {
 if (u.pathname !== '/api/gs-command') return false;
 try {
  const actor = options.authenticate?.(req);
  if (!actor) return json(res, 401, {error: 'unauthorized'});
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, {error: 'method_not_allowed'});
  if (actor.kind === 'worker' && !actor.scopes.includes(req.method === 'GET' ? 'command.read' : 'command.write')) fail(403, 'scope_denied');
  const store = options.store || createCommandStore(getToken);
  const {ledger, rev} = await store.read();
  if (actor.kind === 'worker' && own(ledger.sessions, actor.sessionId)) {
   const self = activeSession(ledger, actor.sessionId);
   if (self.role !== actor.role || self.workerType !== actor.workerType) fail(403, 'identity_mismatch');
  }
  if (req.method === 'GET') {
   let storage;
   if(options.storageRuntime){try{storage=await options.storageRuntime.snapshot(ledger);}catch{storage={status:'UNAVAILABLE',error:'storage_snapshot_unavailable'};}}
   return json(res, 200, {ledger: commandView(ledger, actor), rev, actor, methods:methodsView(ledger), ...(storage?{storage}:{})});
  }
  const body = await readJson(req), next = applyEvent(ledger, body.event, actor);
  if (next === ledger) return json(res, 200, {rev, persisted: true, idempotent: true});
  if (!own(body, 'rev') || body.rev !== rev) fail(409, 'reload_required');
  const savedRev = await store.save(next, rev);
  return json(res, 200, {rev: savedRev, persisted: true});
 } catch (error) { return json(res, error instanceof CommandError ? error.status : 502, {error: error instanceof CommandError ? error.message : 'command_storage_unavailable'}); }
}

