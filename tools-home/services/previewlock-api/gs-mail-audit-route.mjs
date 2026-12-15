import {readJson, CommandError} from './gs-command.mjs';
import {MailAuditError, auditHash} from './gs-mail-audit-store.mjs';
const originDefault = 'https://gs-previewlock-api.onrender.com';
export function createMailAuditOwnerRoute({authenticate, runtime, origin = originDefault} = {}) {
 const json = (res, status, value) => { res.writeHead(status, {'content-type': 'application/json; charset=utf-8',
  'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff'}); res.end(JSON.stringify(value)); return true; };
 return async function(req, res, url) {
  if (!url.pathname.startsWith('/api/gs-mail/audit/')) return false;
  try {
   const actor = authenticate?.(req);
   if (!actor) return json(res, 401, {error: 'unauthorized'});
   if (actor.kind !== 'owner') return json(res, 403, {error: 'owner_mail_audit_required'});
   const action = url.pathname.slice('/api/gs-mail/audit/'.length);
   if (req.method === 'GET' && action === 'status') return json(res, 200, await runtime.status());
   if (req.method !== 'POST') return json(res, 405, {error: 'method_not_allowed'});
   if (req.headers.origin !== origin || req.headers['x-gs-command'] !== '1') return json(res, 403, {error: 'mail_audit_origin_required'});
   const input = await readJson(req, 2048);
   if (action === 'prepare' || action === 'stop') {
    const keys = action === 'prepare' ? ['approvalRef', 'rev'] : ['rev'];
    if (Object.keys(input).some(key => !keys.includes(key))) return json(res, 400, {error: 'mail_audit_request_invalid'});
    return json(res, 200, action === 'prepare' ? await runtime.prepare(req, input) : await runtime.stop(input));
   }
   if (action === 'review') return json(res, 403, {error: 'mail_audit_coordinator_review_required'});
   if (!['step', 'inventory'].includes(action)) return json(res, 404, {error: 'mail_audit_action_invalid'});
   if (!/^[A-Za-z0-9_-]{16,100}$/.test(input.id || '')) return json(res, 400, {error: 'mail_audit_request_invalid'});
   if (Object.keys(input).some(key => key !== 'id')) return json(res, 400, {error: 'mail_audit_request_invalid'});
   const context = {actor: 'owner-session', eventId: input.id, sourceCommit: null, requestPath: 'owner-mail-audit', requestHash: auditHash({action, ...input}),
    action};
   return json(res, 200, await runtime.run(input, context));
  } catch (error) {
   const known = error instanceof MailAuditError || error instanceof CommandError;
   return json(res, known ? error.status : 502, {error: known ? error.message : 'mail_audit_unavailable',
    ...(error instanceof MailAuditError && error.uncertain ? {retryAllowed: false, outcome: 'UNKNOWN'} : {})});
  }
 };
}
