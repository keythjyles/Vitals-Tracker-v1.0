import {createHash} from 'node:crypto';

export class YouTubeExecutionError extends Error {
 constructor(status, code, uncertain = false) { super(code); this.name = 'YouTubeExecutionError'; this.status = status; this.uncertain = uncertain; }
}
const fail = (status, code) => { throw new YouTubeExecutionError(status, code); };
const digest = value => createHash('sha256').update(value).digest('hex');
const stable = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item) ?
 Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const operationPattern = /^[A-Za-z0-9_-]{16,64}$/;
const complete = new Set(['COMPLETED', 'NOOP', 'REJECTED']);
const pending = new Set(['MUTATING', 'VERIFYING', 'UNKNOWN']);
export const YOUTUBE_PROVIDER_TIMEOUT_MS = 20000;
const dispatchPreparationMs = 30000, reconciliationGraceMs = 10000;
const liveDispatches = new Set();
const projection = plan => ({schema: plan.schema, channelId: plan.channelId, type: plan.type,
 target: plan.target, before: plan.before, after: plan.after, unchanged: plan.unchanged});

function changeFor(plan) {
 if (plan.type === 'video.visibility') return {type: plan.type, videoId: plan.target?.videoId, privacyStatus: plan.after?.privacyStatus};
 if (plan.type === 'playlist.add') return {type: plan.type, playlistId: plan.target?.playlistId,
  videoId: plan.target?.videoId, position: plan.target?.position, allowDuplicate: true};
 if (plan.type === 'playlist.remove') return {type: plan.type, playlistId: plan.target?.playlistId, itemId: plan.target?.itemId};
 fail(400, 'youtube_change_not_supported');
}

// An original plan/hash binds approval. A fresh read has a different timestamp,
// so execution compares only the semantic target, ETag, order and before/after.
export function validateYouTubePlan(plan, channelId) {
 if (!plan || typeof plan !== 'object' || Array.isArray(plan)) fail(400, 'youtube_plan_invalid');
 const {planHash, ...original} = plan;
 if (!/^[a-f0-9]{64}$/.test(planHash || '') || digest(JSON.stringify(original)) !== planHash ||
     plan.schema !== 1 || plan.channelId !== channelId || plan.state !== 'preview' || plan.requiresApproval !== true) fail(400, 'youtube_plan_invalid');
 changeFor(plan);
 return structuredClone(plan);
}

export function youTubePlanMatches(snapshot, plan, preview) {
 try { return stable(projection(preview(snapshot, changeFor(plan)))) === stable(projection(plan)); }
 catch { return false; }
}

export function youTubeResultMatches(snapshot, plan, receipt = null) {
 if (!snapshot?.complete || !snapshot.paginationExhausted || snapshot.channelId !== plan.channelId || snapshot.channel?.id !== plan.channelId) return false;
 if (plan.type === 'video.visibility') {
  const video = snapshot.videos?.find(item => item.id === plan.target.videoId);
  return video?.snippet?.channelId === plan.channelId && stable(video.status) === stable(plan.after);
 }
 const list = snapshot.playlists?.find(item => item.id === plan.target.playlistId);
 if (!list || list.snippet?.channelId !== plan.channelId || !Array.isArray(list.items)) return false;
 const current = list.items.map(item => ({itemId: item.id, videoId: item.contentDetails?.videoId}));
 if (plan.type === 'playlist.remove') return stable(current) === stable(plan.after);
 if (plan.type !== 'playlist.add' || current.length !== plan.after.length) return false;
 const previousIds = new Set(plan.before.map(item => item.itemId));
 return current.every((item, index) => {
  const expected = plan.after[index];
  return expected.itemId === null ? item.videoId === expected.videoId && typeof item.itemId === 'string' &&
   (!receipt?.id || item.itemId === receipt.id) &&
   !previousIds.has(item.itemId) : stable(item) === stable(expected);
 });
}

export function createYouTubeExecutor({channelId, store, inventory, preview, mutate, clock = Date.now} = {}) {
 const configured = Boolean(channelId && store?.read && store?.save && inventory && preview && mutate);
 const now = () => new Date(clock()).toISOString();
 const owner = actor => { if (actor?.kind !== 'owner') fail(403, 'youtube_owner_authorization_required'); };
 const identify = id => { if (!operationPattern.test(id || '')) fail(400, 'youtube_operation_id_invalid'); };
 async function read() {
  if (!configured) fail(503, 'youtube_execution_not_configured');
  const state = await store.read();
  if (!state || !Object.hasOwn(state, 'rev')) fail(502, 'youtube_operation_storage_invalid');
  if (!state.record) return {record: {schema: 1, channelId, operations: {}, activeOperationId: null}, rev: state.rev};
  const record = state.record;
  if (record.schema !== 1 || record.channelId !== channelId || !record.operations ||
      typeof record.operations !== 'object' || Array.isArray(record.operations) ||
      (record.activeOperationId !== null && !record.operations[record.activeOperationId])) fail(502, 'youtube_operation_storage_invalid');
  return state;
 }
 async function persist(record, rev) {
  const saved = await store.save(record, rev), check = await store.read('rev:' + saved);
  if (!saved || check?.rev !== saved || stable(check.record) !== stable(record)) fail(502, 'youtube_operation_write_unverified');
  return saved;
 }
 const result = (operation, rev, extra = {}) => ({operation: structuredClone(operation), rev,
  persisted: true, readbackVerified: true, retryAllowed: false, ...extra});
 const find = (state, id, planHash) => {
  identify(id);
  const operation = state.record.operations[id];
  if (!operation) fail(404, 'youtube_operation_not_found');
  validateYouTubePlan(operation.plan, channelId);
  if (planHash !== undefined && planHash !== operation.plan.planHash) fail(409, 'youtube_authorized_plan_mismatch');
  return operation;
 };
 const liveKey = operation => channelId + ':' + operation.id + ':' + operation.plan.planHash;
 const authorizationValid = operation => Number.isFinite(Date.parse(operation.expiresAt)) && Date.parse(operation.expiresAt) > clock();
 const dispatchError = operation => !authorizationValid(operation) ? 'youtube_authorization_expired' :
  Date.parse(operation.dispatchDeadlineAt) <= clock() ? 'youtube_dispatch_window_expired' : null;
 async function authorize(input, actor) {
  owner(actor); identify(input?.operationId);
  if (input.ownerConfirmed !== true || typeof input.authorizationRef !== 'string' || !input.authorizationRef.trim() ||
      input.authorizationRef.length > 2000) fail(403, 'youtube_exact_authorization_required');
  const plan = validateYouTubePlan(input.plan, channelId);
  if (input.planHash !== plan.planHash) fail(409, 'youtube_authorized_plan_mismatch');
  const initial = await read(), existing = initial.record.operations[input.operationId];
  if (existing) {
   if (existing.plan?.planHash !== plan.planHash || existing.authorizationRef !== input.authorizationRef) fail(409, 'youtube_operation_exists');
   return result(existing, initial.rev, {idempotent: true});
  }
  if (!youTubePlanMatches(await inventory(), plan, preview)) fail(409, 'youtube_plan_state_changed');
  const operation = {id: input.operationId, plan, authorizedBy: 'owner', authorizationRef: input.authorizationRef,
   authorizedAt: now(), expiresAt: new Date(clock() + 900000).toISOString(), status: 'AUTHORIZED'};
  const record = structuredClone(initial.record); record.operations[operation.id] = operation;
  return result(operation, await persist(record, initial.rev));
 }
 // Only persistence is retried on a CAS conflict. This function never invokes a
 // provider mutation, including when the provider already accepted the request.
 async function outcome(id, planHash, update, release = false) {
  for (let attempt = 0; attempt < 3; attempt++) {
   const latest = await read(), previous = find(latest, id, planHash);
   if (complete.has(previous.status)) {
    // A recovery read may have observed the final state before a delayed actual
    // response was persisted. Never discard that response or clear a newer lock.
    if (!update.providerReceipt || stable(update.providerReceipt) === stable(previous.providerReceipt)) return result(previous, latest.rev, {idempotent: true});
    const record = structuredClone(latest.record), operation = record.operations[id];
    if (operation.providerReceipt) {
     operation.additionalProviderReceipts ||= []; operation.additionalProviderReceipts.push(update.providerReceipt);
     operation.providerReceiptConflict = true;
    } else operation.providerReceipt = update.providerReceipt;
    operation.providerResponseObservedAt = now();
    try { return result(operation, await persist(record, latest.rev), {idempotent: true}); }
    catch (error) { if (error.message !== 'youtube_storage_conflict' || attempt === 2) throw error; continue; }
   }
   if (!pending.has(previous.status) || latest.record.activeOperationId !== id) fail(409, 'youtube_operation_state_changed');
   const record = structuredClone(latest.record), operation = {...record.operations[id], ...update};
   record.operations[id] = operation;
   if (release) record.activeOperationId = null;
   try { return result(operation, await persist(record, latest.rev)); }
   catch (error) { if (error.message !== 'youtube_storage_conflict' || attempt === 2) throw error; }
  }
 }
 async function execute(input, actor) {
  owner(actor);
  const initial = await read(), operation = find(initial, input?.operationId, input?.planHash);
  if (typeof input?.planHash !== 'string') fail(409, 'youtube_authorized_plan_mismatch');
  if (complete.has(operation.status)) return result(operation, initial.rev, {idempotent: true});
  // A previous attempt, including a process crash before its receipt, cannot be
  // repeated. Explicit reconciliation only reads the provider's current state.
  if (pending.has(operation.status)) return result(operation, initial.rev, {reconciliationRequired: true});
  if (operation.status !== 'AUTHORIZED' || !authorizationValid(operation)) fail(403, 'youtube_authorization_expired');
  if (initial.record.activeOperationId) fail(409, 'youtube_execution_in_progress');
  const snapshot = await inventory();
  if (!authorizationValid(operation)) fail(403, 'youtube_authorization_expired');
  if (!youTubePlanMatches(snapshot, operation.plan, preview)) fail(409, 'youtube_plan_state_changed');
  const record = structuredClone(initial.record), reserved = record.operations[operation.id];
  if (operation.plan.unchanged) {
   Object.assign(reserved, {status: 'NOOP', completedAt: now(), independentlyVerified: true});
   return result(reserved, await persist(record, initial.rev));
  }
  const deadline = Math.min(Date.parse(operation.expiresAt), clock() + dispatchPreparationMs);
  Object.assign(reserved, {status: 'MUTATING', attemptAt: now(), dispatchDeadlineAt: new Date(deadline).toISOString(),
   reconcileAfter: new Date(deadline + YOUTUBE_PROVIDER_TIMEOUT_MS + reconciliationGraceMs).toISOString()}); record.activeOperationId = operation.id;
  await persist(record, initial.rev); // Durable, exclusive channel reservation first.
  const expired = dispatchError(reserved);
  if (expired) return outcome(operation.id, operation.plan.planHash, {status: 'REJECTED', completedAt: now(), error: expired, dispatched: false}, true);
  let receipt;
  liveDispatches.add(liveKey(operation));
  try { receipt = await mutate(operation.plan, {dispatchDeadlineAt: reserved.dispatchDeadlineAt, authorizationExpiresAt: operation.expiresAt}); }
  catch (error) {
   const rejected = error instanceof YouTubeExecutionError && error.uncertain === false;
   return outcome(operation.id, operation.plan.planHash, {status: rejected ? 'REJECTED' : 'UNKNOWN',
    completedAt: now(), error: error instanceof YouTubeExecutionError ? error.message : 'youtube_mutation_unknown'}, rejected);
  } finally { liveDispatches.delete(liveKey(operation)); }
  await outcome(operation.id, operation.plan.planHash, {status: 'VERIFYING', providerReceipt: receipt});
  let verified = false, error = null;
  try { verified = youTubeResultMatches(await inventory(), operation.plan, receipt); }
  catch { error = 'youtube_result_read_unavailable'; }
  return outcome(operation.id, operation.plan.planHash, {status: verified ? 'COMPLETED' : 'UNKNOWN',
   completedAt: now(), independentlyVerified: verified, error: verified ? null : error || 'youtube_result_not_verified'}, verified);
 }
 async function reconcile(input, actor) {
  owner(actor);
  const state = await read(), operation = find(state, input?.operationId, input?.planHash);
  if (typeof input?.planHash !== 'string') fail(409, 'youtube_authorized_plan_mismatch');
  if (complete.has(operation.status)) return result(operation, state.rev, {idempotent: true});
  if (!pending.has(operation.status)) fail(409, 'youtube_operation_not_attempted');
  if (operation.status === 'MUTATING') {
   // A live dispatch cannot be terminalized by a concurrent read. On another
   // process, the persisted deadline outlasts the bounded request window. Legacy
   // R8 records without a deadline wait conservatively beyond their approval.
   const barrier = operation.reconcileAfter ? Date.parse(operation.reconcileAfter) : Date.parse(operation.expiresAt) + 180000;
   if (liveDispatches.has(liveKey(operation)) || !Number.isFinite(barrier) || clock() < barrier) {
    return result(operation, state.rev, {inFlight: true, reconciliationRequired: true, reconcileAfter: Number.isFinite(barrier) ? new Date(barrier).toISOString() : null});
   }
  }
  const snapshot = await inventory(), verified = youTubeResultMatches(snapshot, operation.plan, operation.providerReceipt);
  return outcome(operation.id, operation.plan.planHash, {status: verified ? 'COMPLETED' : 'UNKNOWN',
   reconciledAt: now(), independentlyVerified: verified, reconciliation: verified ? 'intended_state_observed' :
    youTubePlanMatches(snapshot, operation.plan, preview) ? 'before_state_observed_no_replay' : 'state_diverged_no_replay',
   error: verified ? null : 'youtube_outcome_needs_review'}, verified);
 }
 async function operation(id, actor) { owner(actor); const state = await read(); return result(find(state, id), state.rev); }
 return {configured, authorize, execute, reconcile, operation};
}
