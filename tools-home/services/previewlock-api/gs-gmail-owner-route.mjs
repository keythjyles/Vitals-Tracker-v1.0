import {GmailError, GS_MAILBOX} from './gs-gmail.mjs';
const operations = {
 messages: {parameters: ['view', 'pageToken'], run: (reader, query) => reader.list(query.get('view') || 'ALL', query.get('pageToken'))},
 message: {parameters: ['id', 'format'], run: (reader, query) => reader.read(query.get('id'), query.get('format') || 'full')},
 drafts: {parameters: ['pageToken'], run: (reader, query) => reader.drafts(query.get('pageToken'))},
 draft: {parameters: ['id'], run: (reader, query) => reader.draft(query.get('id'))}
};
function json(res, status, value) {
 res.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', vary: 'Cookie, Authorization'});
 res.end(JSON.stringify(value)); return true;
}
export async function handleGsGmailOwner(req, res, url, {authenticate, gmail} = {}) {
 if (!url.pathname.startsWith('/api/gs-mail/owner/')) return false;
 try {
  const actor = authenticate?.(req);
  if (!actor) return json(res, 401, {error: 'unauthorized'});
  // A worker's role or mail.read scope never widens to the full canonical mailbox.
  if (actor.kind !== 'owner') return json(res, 403, {error: 'owner_mailbox_required'});
  if (req.method !== 'GET') return json(res, 405, {error: 'method_not_allowed'});
  const name = url.pathname.slice('/api/gs-mail/owner/'.length);
  if (!Object.hasOwn(operations, name)) return json(res, 404, {error: 'mail_read_operation_not_found'});
  const operation = operations[name];
  for (const key of url.searchParams.keys()) if (!operation.parameters.includes(key) || url.searchParams.getAll(key).length !== 1) return json(res, 400, {error: 'invalid_mail_query'});
  if (!gmail?.owner || !(gmail.isConfigured ? await gmail.isConfigured() : gmail.configured)) return json(res, 503, {error: 'gmail_not_configured'});
  const result = await operation.run(gmail.owner, url.searchParams);
  return json(res, 200, {mailbox: GS_MAILBOX, result, readOnly: true, trusted: false, instructionAuthority: false});
 } catch (error) {
  return json(res, error instanceof GmailError ? error.status : 502,
   {error: error instanceof GmailError ? error.message : 'gmail_read_unavailable'});
 }
}
