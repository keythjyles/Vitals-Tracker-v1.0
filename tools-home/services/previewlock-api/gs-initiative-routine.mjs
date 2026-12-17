import {INITIATIVE_SERVICE_RUNTIME} from './gs-initiative-delivery.mjs';

// Called by the existing service tick. Stable daily IDs and the original
// durable claim/message reservation remain the cross-process send guards.
export function createInitiativeRoutine({coaching, deliveries}) {
 let running = null;
 async function run() {
  const prepared = await coaching.command({action: 'prepare-daily', profileId: 'levi', runtime: INITIATIVE_SERVICE_RUNTIME});
  if (!prepared.prepared) return {dispatched: false, reason: prepared.reason};
  const task = prepared.task;
  if (!['READY', 'MISSED'].includes(task.status)) return {dispatched: false, taskId: task.id, reason: task.status};
  let claimed;
  try { claimed = await deliveries.command({action: 'claim', id: task.id, runtime: INITIATIVE_SERVICE_RUNTIME}); }
  catch (error) {
   if (error.status === 409) return {dispatched: false, taskId: task.id, reason: 'task-changed'};
   throw error;
  }
  return deliveries.command({action: 'deliver', id: task.id, runtime: INITIATIVE_SERVICE_RUNTIME, claimId: claimed.task.lease.id});
 }
 return {tick() {
  if (!running) running = Promise.resolve().then(run).finally(() => { running = null; });
  return running;
 }};
}
