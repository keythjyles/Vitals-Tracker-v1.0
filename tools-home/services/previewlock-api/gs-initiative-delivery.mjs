import {createHash, randomUUID} from 'node:crypto';
import {fail, stable} from './gs-command.mjs';
import {smsSegments} from './gs-comms-clicksend.mjs';

const taskId = /^[A-Za-z0-9_-]{16,60}$/;
export const INITIATIVE_SERVICE_RUNTIME = 'gs-service';
const runtimes = new Set(['work', 'gemini', INITIATIVE_SERVICE_RUNTIME]);
const fingerprint = value => createHash('sha256').update(stable(value)).digest('hex');
const rows = data => data.initiative?.deliveryTasks || [];
const currentMessage = (data, task) => data.messages.find(message => message.id === task.messageId);
const messageId = (id, attempt) => 'initiative-send-' + fingerprint([id, attempt]).slice(0, 40);

export function deliveryState(data, task, now) {
 if (task.cancelledAt) return 'CANCELLED';
 const message = currentMessage(data, task), receipts = message?.receipts || [];
 if (receipts.length) {
  if (receipts.some(r => r.receiptConflict || ['SENDING', 'UNKNOWN'].includes(r.status))) return 'UNCERTAIN';
  if (receipts.every(r => r.status === 'DELIVERED')) return 'DELIVERED';
  if (receipts.every(r => ['ACCEPTED', 'DELIVERED'].includes(r.status))) return 'ACCEPTED';
  if (receipts.every(r => ['FAILED', 'REJECTED'].includes(r.status))) return 'FAILED';
  return 'UNCERTAIN';
 }
 if (task.expiresAt && Date.parse(task.expiresAt) <= now) return 'EXPIRED';
 if (task.lease && Date.parse(task.lease.until) > now) return 'CLAIMED';
 if (Date.parse(task.dueAt) > now) return 'PENDING';
 return task.lease ? 'MISSED' : 'READY';
}

export function deliveryView(data, now) {
 return rows(data).map(task => ({...task, status: deliveryState(data, task, now),
  receipts: currentMessage(data, task)?.receipts || [], lastMessageAt: currentMessage(data, task)?.at || null})).reverse();
}

export function createInitiativeDelivery({store, dispatch, reconcile, clock = Date.now}) {
 async function command(input) {
  if (!runtimes.has(input.runtime)) fail(400, 'delivery_runtime_required');
  if (!taskId.test(input.id || '')) fail(400, 'invalid_delivery_task');
  const now = clock(), timestamp = new Date(now).toISOString();
  if (input.action === 'reconcile') {
   await reconcile(); const current = await store.read();
   if (!rows(current.data).some(t => t.id === input.id)) fail(404, 'delivery_task_not_found');
   return {tasks: deliveryView(current.data, clock()), rev: current.rev};
  }
  if (input.action === 'deliver') {
   const current = await store.read(), task = rows(current.data).find(t => t.id === input.id);
   if (!task) fail(404, 'delivery_task_not_found');
   const status = deliveryState(current.data, task, now);
   if (['DELIVERED', 'ACCEPTED', 'UNCERTAIN', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(status))
    return {tasks: deliveryView(current.data, now), rev: current.rev, dispatched: false, reason: status};
   if (!task.lease || task.lease.runtime !== input.runtime || task.lease.id !== input.claimId || Date.parse(task.lease.until) <= now)
    fail(409, 'delivery_lease_required');
   // The stable message ID is shared by both runtimes. Its durable reservation prevents duplicate sends.
   let outcome, error;
   try { outcome = await dispatch({id: task.messageId, rev: current.rev, recipients: task.recipients, channels: ['sms'], subject: task.subject, text: task.text}); }
   catch (caught) { error = caught.message || 'delivery_unavailable'; }
   await store.update(data => {
    const saved = rows(data).find(t => t.id === task.id);
    if (!saved) fail(409, 'delivery_task_conflict');
    saved.lastRun = {runtime: input.runtime, at: timestamp, messageId: task.messageId, ...(error ? {error} : {})};
    if (!currentMessage(data, saved) && saved.lease?.id === input.claimId) saved.lease = null; // Definite preflight failure never called the provider.
    return data;
   });
   const latest = await store.read();
   return {tasks: deliveryView(latest.data, clock()), rev: latest.rev, dispatched: Boolean(outcome), ...(error ? {error} : {})};
  }
  let selected;
  const result = await store.update(data => {
   const tasks = rows(data), existing = tasks.find(t => t.id === input.id);
   if (input.action === 'create') {
    const recipients = input.testOnly === true ? ['keyth'] : [...new Set(input.recipients || [])];
    if (!recipients.length || recipients.length > 3 || recipients.some(id => !['keyth', 'timmy', 'levi'].includes(id) && !/^initiative-net-[a-f0-9]{24}$/.test(id))) fail(400, 'invalid_delivery_recipients');
    if (input.testOnly === true && input.recipients?.some(id => id !== 'keyth')) fail(400, 'tests_use_owner_only');
    if (typeof input.text !== 'string' || !input.text.trim() || input.text.length > 1600 || input.text.includes('\0')) fail(400, 'invalid_delivery_text');
    if (smsSegments(input.text.trim()).segments > 3) fail(400, 'delivery_sms_too_long');
    if (typeof input.subject !== 'string' || !input.subject.trim() || input.subject.length > 150 || /[\r\n\0]/.test(input.subject)) fail(400, 'invalid_delivery_subject');
    const dueAt = new Date(input.dueAt); if (!Number.isFinite(dueAt.getTime())) fail(400, 'invalid_delivery_due');
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && (!Number.isFinite(expiresAt.getTime()) || expiresAt <= dueAt || expiresAt - dueAt > 7 * 86400000)) fail(400, 'invalid_delivery_expiry');
    const request = input.request;
    if (request && (!['participant-in-owner-browser', 'owner-reported-participant', ...(input.testOnly === true ? ['owner-authorized-test'] : [])].includes(request.source) || !/^[A-Za-z0-9_-]{16,80}$/.test(request.operationId || '') || !Number.isFinite(Date.parse(request.requestAt)) || ![null, 'supplied-for-this-request'].includes(request.locationSource))) fail(400, 'invalid_network_request');
    const payload = {recipients, text: input.text.trim(), subject: input.subject.trim(), dueAt: dueAt.toISOString(), testOnly: input.testOnly === true,
     ...(expiresAt ? {expiresAt: expiresAt.toISOString()} : {}), ...(request ? {request: {source: request.source, operationId: request.operationId, locationSource: request.locationSource, requestAt: request.requestAt, ...(input.previousTaskId ? {previousTaskId: input.previousTaskId} : {})}} : {})};
    const hash = fingerprint(payload);
    if (existing) { if (existing.fingerprint !== hash) fail(409, 'delivery_task_id_conflict'); selected = existing; return null; }
    if (request) {
     const previous = tasks.filter(t => t.id.startsWith('initiative-urgent-') && t.request?.operationId).at(-1);
     if (previous && (input.previousTaskId !== previous.id || !['ACCEPTED', 'DELIVERED', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(deliveryState(data, previous, now)))) fail(409, 'network_previous_request_reconcile');
    }
    if (tasks.length >= 500) fail(413, 'initiative_delivery_archive_required');
    selected = {id: input.id, ...payload, fingerprint: hash, createdAt: timestamp, createdBy: input.runtime, attempt: 1,
     messageId: messageId(input.id, 1), lease: null, handovers: []};
    data.initiative = {...data.initiative, deliveryTasks: [...tasks, selected]}; return data;
   }
   if (!existing) fail(404, 'delivery_task_not_found'); selected = existing;
   const status = deliveryState(data, existing, now);
   if (input.action === 'cancel') {
    if (currentMessage(data, existing)) fail(409, 'delivery_already_dispatched');
    existing.cancelledAt = timestamp; existing.cancelledBy = input.runtime; return data;
   }
   if (input.action !== 'claim') fail(400, 'invalid_delivery_action');
   if (['ACCEPTED', 'DELIVERED', 'UNCERTAIN', 'CANCELLED', 'PENDING', 'EXPIRED'].includes(status)) fail(409, 'delivery_not_claimable');
   if (status === 'CLAIMED') {
    if (existing.lease.runtime !== input.runtime) fail(409, 'delivery_already_claimed');
    return null;
   }
   if (status === 'FAILED') {
    // Recheck inside the CAS transaction: a concurrent manual attempt may have
    // failed after the service's earlier READY/MISSED observation.
    if (input.runtime === INITIATIVE_SERVICE_RUNTIME) fail(409, 'delivery_failure_needs_review');
    const receipts = currentMessage(data, existing)?.receipts || [];
    if (existing.attempt >= 3 || !receipts.length || !receipts.every(r => r.status === 'REJECTED' && !r.id && !r.receiptConflict))
     fail(409, 'delivery_failure_needs_review');
    existing.attempt++; existing.messageId = messageId(existing.id, existing.attempt);
   }
   const previous = existing.lease;
   if (previous && previous.runtime !== input.runtime) existing.handovers.push({from: previous.runtime, to: input.runtime, at: timestamp, reason: status === 'FAILED' ? 'definite-unsent-rejection' : 'prior-lease-expired-before-send'});
   const seconds = existing.testOnly && input.leaseSeconds === 15 ? 15 : 300;
   existing.lease = {id: randomUUID(), runtime: input.runtime, at: timestamp, until: new Date(now + seconds * 1000).toISOString()};
   return data;
  });
  return {tasks: deliveryView(result.data, clock()), rev: result.rev, task: selected};
 }
 return {command};
}
