import {createGsGmail, normalizeMail, mailFingerprint, GmailError} from './gs-gmail.mjs';
import {CommandError, actorId, createCommandStore, validateLedger, readJson, json, stable, fail} from './gs-command.mjs';
const gmailDefault = createGsGmail();
const operationPattern = /^[a-zA-Z0-9_-]{16,64}$/;
export function applyMailEvent(state, event, actor, now = new Date().toISOString()) {
 validateLedger(state);
 if (!/^[a-zA-Z0-9_-]{16,100}$/.test(event?.id || '') || !operationPattern.test(event.operationId || '')) fail(400, 'invalid_operation_id');
 const prior = state.events.find(e => e.id === event.id), who = actorId(actor);
 if (prior) {
  if (prior.actor !== who || stable(prior.input) !== stable(event)) fail(409, 'event_id_conflict');
  return state;
 }
 const next = structuredClone(state), current = next.mail[event.operationId];
 if (event.type === 'mail_authorize') {
  if (actor.kind !== 'owner') fail(403, 'owner_send_authorization_required');
  if (current) fail(409, 'mail_operation_exists');
  const mail = normalizeMail(event.mail, event.mail?.role);
  const expires = Date.parse(event.expiresAt), at = Date.parse(now);
  if (!Number.isFinite(expires) || expires <= at || expires > at + 900000 ||
      typeof event.authorizationRef !== 'string' || !event.authorizationRef.trim() || event.authorizationRef.length > 2000) fail(400, 'invalid_send_authorization');
  if (event.authorizedFor !== 'owner') {
   const worker = next.sessions[event.authorizedFor];
   if (!worker || worker.workerType !== 'chat' || worker.status === 'RETIRED' || worker.role !== mail.role) fail(403, 'invalid_send_actor');
  }
  next.mail[event.operationId] = {id: event.operationId, mail, fingerprint: mailFingerprint(mail), authorizedFor: event.authorizedFor,
   expiresAt: event.expiresAt, authorizationRef: event.authorizationRef, authorizedAt: now, status: 'AUTHORIZED'};
 } else if (event.type === 'mail_attempt') {
  if (!current || current.authorizedFor !== who || current.status !== 'AUTHORIZED' || Date.parse(current.expiresAt) <= Date.parse(now)) fail(403, 'send_not_authorized');
  if (actor.kind === 'worker' && (actor.workerType !== 'chat' || !actor.scopes.includes('mail.send') || actor.role !== current.mail.role)) fail(403, 'send_scope_denied');
  if (current.fingerprint !== event.fingerprint) fail(409, 'authorized_content_mismatch');
  Object.assign(current, {status: 'SENDING', attemptAt: now, attemptedBy: who});
 } else if (event.type === 'mail_result') {
  if (!current || current.status !== 'SENDING' || current.attemptedBy !== who) fail(403, 'mail_result_denied');
  if (!['ACCEPTED', 'UNKNOWN', 'REJECTED'].includes(event.status)) fail(400, 'invalid_send_result');
  Object.assign(current, {status: event.status, completedAt: now, receipt: event.receipt || null, error: event.error || null});
 } else fail(400, 'invalid_mail_event');
 next.events.push({id: event.id, actor: who, at: now, input: structuredClone(event)});
 return next;
}
export async function handleGsGmail(req, res, u, options = {}) {
 if (u.pathname !== '/api/gs-mail') return false;
 try {
  const actor = options.authenticate?.(req);
  if (!actor) return json(res, 401, {error: 'unauthorized'});
  if (!['GET', 'POST'].includes(req.method)) return json(res, 405, {error: 'method_not_allowed'});
  const gmail = options.gmail || gmailDefault, store = options.store || createCommandStore(options.getToken);
  const role = actor.kind === 'owner' ? u.searchParams.get('role') || '00' : actor.role;
  if (!/^0[0-5]$/.test(role)) fail(400, 'invalid_role');
  if (actor.kind === 'worker' && u.searchParams.has('role') && u.searchParams.get('role') !== role) fail(403, 'mail_role_denied');
  if (actor.kind === 'worker' && !actor.scopes.includes(req.method === 'GET' ? 'mail.read' : 'mail.send')) fail(403, 'mail_scope_denied');
  const initial = await store.read();
  if (actor.kind === 'worker') {
   const self = initial.ledger.sessions[actor.sessionId];
   if (!self || self.role !== actor.role || self.workerType !== actor.workerType || self.status === 'RETIRED') fail(403, 'registration_required');
  }
  if (req.method === 'GET' && u.searchParams.get('operation')) {
   const operation = initial.ledger.mail[u.searchParams.get('operation')];
   if (!operation || (actor.kind !== 'owner' && operation.authorizedFor !== actorId(actor))) fail(404, 'mail_operation_not_found');
   return json(res, 200, {operation});
  }
  if (!(gmail.isConfigured ? await gmail.isConfigured() : gmail.configured)) return json(res, 503, {error: 'gmail_not_configured'});
  if (req.method === 'GET') {
   const id = u.searchParams.get('id');
   const result = id ? await gmail.read(role, id) : await gmail.list(role, u.searchParams.get('pageToken'));
   return json(res, 200, {role, result, trusted: false, instructionAuthority: false});
  }
  const input = await readJson(req, 100000);
  if (!operationPattern.test(input.operationId || '')) fail(400, 'invalid_operation_id');
  if (input.action === 'authorize') {
   if (input.ownerConfirmed !== true) fail(403, 'owner_send_authorization_required');
   const mail = normalizeMail(input.mail, role);
   const event = {id: 'mail-auth-' + input.operationId, operationId: input.operationId, type: 'mail_authorize', mail,
    authorizedFor: input.authorizedFor || 'owner', authorizationRef: input.authorizationRef,
    expiresAt: new Date(Date.now() + 900000).toISOString()};
   // A repeated authorization is successful only for exactly the already-authorized content and actor.
   const existing = initial.ledger.mail[input.operationId];
   if (existing) {
    if (actor.kind !== 'owner' || existing.fingerprint !== mailFingerprint(mail) || existing.authorizedFor !== event.authorizedFor || existing.authorizationRef !== event.authorizationRef) fail(409, 'mail_operation_exists');
    return json(res, 200, {operation: existing, idempotent: true, rev: initial.rev});
   }
   if (input.rev !== initial.rev) fail(409, 'reload_required');
   const next = applyMailEvent(initial.ledger, event, actor), rev = await store.save(next, initial.rev);
   return json(res, 200, {operation: next.mail[input.operationId], rev, persisted: true});
  }
  if (input.action !== 'send') fail(400, 'invalid_mail_action');
  const operation = initial.ledger.mail[input.operationId];
  if (!operation || (actor.kind !== 'owner' && operation.authorizedFor !== actorId(actor))) fail(403, 'send_not_authorized');
  if (operation.status !== 'AUTHORIZED') return json(res, operation.status === 'ACCEPTED' ? 200 : 409, {operation, retryAllowed: false});
  if (input.rev !== initial.rev) fail(409, 'reload_required');
  const event = {id: 'mail-attempt-' + input.operationId, operationId: input.operationId, type: 'mail_attempt', fingerprint: input.fingerprint};
  const reserved = applyMailEvent(initial.ledger, event, actor);
  await store.save(reserved, initial.rev); // Durable reservation precedes the only provider call.
  let receipt = null, status, code = null;
  try { receipt = await gmail.send(operation.mail, input.operationId); status = 'ACCEPTED'; }
  catch (error) { status = error instanceof GmailError && !error.uncertain ? 'REJECTED' : 'UNKNOWN'; code = error instanceof GmailError ? error.message : 'gmail_delivery_unknown'; }
  const outcome = {id: 'mail-result-' + input.operationId, operationId: input.operationId, type: 'mail_result', status, receipt, error: code};
  // CAS retries here repeat persistence only, never the provider request.
  for (let attempt = 0; attempt < 3; attempt++) {
   try {
    const latest = await store.read(), next = applyMailEvent(latest.ledger, outcome, actor), rev = await store.save(next, latest.rev);
    return json(res, status === 'ACCEPTED' ? 200 : 502, {operation: next.mail[input.operationId], rev, persisted: true, retryAllowed: false});
   } catch (error) {
    if (!(error instanceof CommandError) || error.status !== 409) return json(res, 502, {error: 'mail_receipt_not_persisted', providerStatus: status, receipt, retryAllowed: false});
   }
  }
  return json(res, 409, {error: 'mail_receipt_not_persisted', providerStatus: status, receipt, retryAllowed: false});
 } catch (error) {
  return json(res, error instanceof CommandError || error instanceof GmailError ? error.status : 502,
   {error: error instanceof CommandError || error instanceof GmailError ? error.message : 'gmail_access_unavailable'});
 }
}
