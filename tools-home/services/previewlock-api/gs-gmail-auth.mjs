import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes} from 'node:crypto';
import {GS_MAILBOX, GmailError} from './gs-gmail.mjs';
const ORIGIN = 'https://gs-previewlock-api.onrender.com';
const PATH = '/Grill Sergeant/Command Center/gmail-grant.json';
const STATE_COOKIE = '__Host-gs-gmail-state';
export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/gmail.send'];
const basicScopes = ['openid', 'email', 'https://www.googleapis.com/auth/userinfo.email'];
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(s => s.trim().split(/=(.*)/s)).filter(x => x.length > 1));
const stateCookie = (value, age) => STATE_COOKIE + '=' + value + '; Path=/; Max-Age=' + age + '; Secure; HttpOnly; SameSite=Lax';
const issue = (status, code) => { throw new GmailError(status, code); };
export function createGsMailboxAuth({env = process.env, getToken, authenticate, gmail, request = fetch, clock = Date.now, origin = ORIGIN} = {}) {
 // Client identity may be shared; this mailbox's grant/refresh token is separate from Drive.
 const hasDedicatedClient = Boolean(env.GS_GMAIL_CLIENT_ID && env.GS_GMAIL_CLIENT_SECRET);
 const clientId = hasDedicatedClient ? env.GS_GMAIL_CLIENT_ID : env.GOOGLE_OAUTH_CLIENT_ID;
 const clientSecret = hasDedicatedClient ? env.GS_GMAIL_CLIENT_SECRET : env.GOOGLE_OAUTH_CLIENT_SECRET;
 const rootKey = env.GS_COMMAND_SESSION_KEY || env.PREVIEWLOCK_SETUP_KEY;
 const configured = Boolean(clientId && clientSecret && rootKey);
 const key = rootKey ? createHmac('sha256', rootKey).update('GS Gmail private grant v1').digest() : null;
 const clientHash = clientId ? createHash('sha256').update(clientId).digest('hex') : '';
 const aad = Buffer.from('GS Gmail v1:' + GS_MAILBOX + ':' + clientHash);
 function seal(value) {
  if (!key) issue(503, 'gmail_connection_unavailable');
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv); cipher.setAAD(aad);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64url');
 }
 function unseal(value) {
  try {
   if (!key || typeof value !== 'string' || value.length > 32768) throw Error();
   const bytes = Buffer.from(value, 'base64url'), cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
   cipher.setAAD(aad); cipher.setAuthTag(bytes.subarray(12, 28));
   return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'));
  } catch { issue(503, 'gmail_private_grant_unavailable'); }
 }
 async function dropbox(url, options) {
  if (!getToken) issue(503, 'gmail_private_storage_unavailable');
  return request(url, {...options, headers: {authorization: 'Bearer ' + await getToken(), ...options.headers}, signal: AbortSignal.timeout(20000)});
 }
 async function readGrant() {
  const r = await dropbox('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {'dropbox-api-arg': JSON.stringify({path: PATH})}});
  if (!r.ok) {
   const error = await r.json().catch(() => null);
   if (r.status === 409 && error?.error?.['.tag'] === 'path' && error.error.path?.['.tag'] === 'not_found') return {record: null, rev: null};
   issue(502, 'gmail_private_storage_unavailable');
  }
  const metadata = JSON.parse(r.headers.get('dropbox-api-result') || '{}'), record = await r.json().catch(() => null);
  if (!metadata.rev || record?.schema !== 1 || record.mailbox !== GS_MAILBOX || record.clientHash !== clientHash || !record.sealedGrant) issue(502, 'gmail_private_grant_invalid');
  return {record, rev: metadata.rev};
 }
 async function credentials() {
  if (!configured) return null;
  const {record} = await readGrant(); if (!record) return null;
  const grant = unseal(record.sealedGrant);
  if (grant.kind !== 'gmail-grant' || grant.mailbox !== GS_MAILBOX || !grant.refreshToken ||
      !GMAIL_SCOPES.every(s => grant.scopes?.includes(s))) issue(502, 'gmail_private_grant_invalid');
  return {clientId, clientSecret, refreshToken: grant.refreshToken};
 }
 async function saveGrant(refreshToken, grantedScopes, rev) {
  const folder = await dropbox('https://api.dropboxapi.com/2/files/create_folder_v2', {method: 'POST', headers: {'content-type': 'application/json'},
   body: JSON.stringify({path: '/Grill Sergeant/Command Center', autorename: false})});
  if (!folder.ok) {
   const e = await folder.json().catch(() => null);
   if (folder.status !== 409 || e?.error?.path?.['.tag'] !== 'conflict' || e.error.path.conflict?.['.tag'] !== 'folder') issue(502, 'gmail_private_storage_unavailable');
  }
  const body = JSON.stringify({schema: 1, mailbox: GS_MAILBOX, clientHash, authorizedAt: new Date(clock()).toISOString(),
   sealedGrant: seal({kind: 'gmail-grant', mailbox: GS_MAILBOX, refreshToken, scopes: grantedScopes})});
  const r = await dropbox('https://content.dropboxapi.com/2/files/upload', {method: 'POST', headers: {'content-type': 'application/octet-stream',
   'dropbox-api-arg': JSON.stringify({path: PATH, mode: rev ? {'.tag': 'update', update: rev} : {'.tag': 'add'}, autorename: false, strict_conflict: true, mute: true})}, body});
  if (!r.ok) issue(r.status === 409 ? 409 : 502, r.status === 409 ? 'gmail_connection_changed' : 'gmail_grant_save_failed');
  const metadata = await r.json().catch(() => null);
  if (!metadata?.rev || metadata.size !== Buffer.byteLength(body) || metadata.path_lower !== PATH.toLowerCase()) issue(502, 'gmail_grant_receipt_invalid');
  const verify = await dropbox('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {'dropbox-api-arg': JSON.stringify({path: 'rev:' + metadata.rev})}});
  if (!verify.ok || await verify.text() !== body) issue(502, 'gmail_grant_readback_failed');
 }
 const headers = {'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff'};
 const json = (res, status, value) => { res.writeHead(status, {...headers, 'content-type': 'application/json; charset=utf-8'}); res.end(JSON.stringify(value)); return true; };
 const redirect = (res, status, extra = {}) => { res.writeHead(303, {...headers, location: '/command/?mail=' + status, ...extra}); res.end(); return true; };
 async function route(req, res, url) {
  if (url.pathname === '/api/gs-mail/connection') {
   const actor = authenticate?.(req);
   if (!actor) return json(res, 401, {error: 'unauthorized'});
   if (actor.kind !== 'owner') return json(res, 403, {error: 'owner_connection_required'});
   if (req.method !== 'GET') return json(res, 405, {error: 'method_not_allowed'});
   try {
    const configuredMail = await gmail.isConfigured();
    if (!configuredMail) return json(res, 200, {configured: false, accountVerified: false, canConnect: configured, mailbox: GS_MAILBOX});
    try {
     await gmail.profile();
     return json(res, 200, {configured: true, accountVerified: true, canConnect: configured, mailbox: GS_MAILBOX});
    } catch (error) { return json(res, 200, {configured: true, accountVerified: false, canConnect: configured, error: error instanceof GmailError ? error.message : 'gmail_verification_unavailable'}); }
   } catch { return json(res, 502, {error: 'gmail_connection_status_unavailable'}); }
  }
  if (req.method === 'GET' && url.pathname === '/oauth/gs-gmail/start') {
   if (authenticate?.(req)?.kind !== 'owner') return json(res, 401, {error: 'owner_connection_required'});
   if (!configured) return redirect(res, 'unavailable');
   try {
    const current = await readGrant(), state = 'gs-gmail.' + randomBytes(24).toString('hex'), verifier = randomBytes(32).toString('base64url');
    const value = seal({kind: 'gmail-state', state, verifier, issued: clock(), rev: current.rev});
    const query = new URLSearchParams({client_id: clientId, redirect_uri: origin + '/oauth/google/callback', response_type: 'code',
     scope: GMAIL_SCOPES.join(' '), state, access_type: 'offline', prompt: 'consent', login_hint: GS_MAILBOX, include_granted_scopes: 'false',
     code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256'});
    res.writeHead(302, {...headers, location: 'https://accounts.google.com/o/oauth2/v2/auth?' + query, 'set-cookie': stateCookie(value, 600)}); res.end(); return true;
   } catch { return redirect(res, 'storage-unavailable'); }
  }
  if (url.pathname !== '/oauth/google/callback' || !url.searchParams.get('state')?.startsWith('gs-gmail.')) return false;
  const clear = {'set-cookie': stateCookie('', 0)};
  try {
   const pending = unseal(cookies(req)[STATE_COOKIE]), age = clock() - pending.issued;
   if (!configured || req.method !== 'GET' || pending.kind !== 'gmail-state' || !Number.isFinite(age) || age < 0 || age > 600000 ||
       pending.state !== url.searchParams.get('state') || !url.searchParams.get('code')) return redirect(res, 'expired', clear);
   const exchange = await request('https://oauth2.googleapis.com/token', {method: 'POST', body: new URLSearchParams({
    client_id: clientId, client_secret: clientSecret, redirect_uri: origin + '/oauth/google/callback',
    code: url.searchParams.get('code'), code_verifier: pending.verifier, grant_type: 'authorization_code'}), signal: AbortSignal.timeout(15000)});
   if (!exchange.ok) issue(502, 'gmail_authorization_failed');
   const data = await exchange.json(), grantedScopes = String(data.scope || '').split(' ').filter(Boolean);
   if (!data.access_token || !data.refresh_token || !GMAIL_SCOPES.every(s => grantedScopes.includes(s)) ||
       grantedScopes.some(s => !GMAIL_SCOPES.includes(s) && !basicScopes.includes(s))) return redirect(res, 'scope-or-offline-access-missing', clear);
   const profile = await request('https://gmail.googleapis.com/gmail/v1/users/me/profile', {headers: {authorization: 'Bearer ' + data.access_token}, signal: AbortSignal.timeout(20000)});
   if (!profile.ok) {
    const rejected = await profile.json().catch(() => ({}));
    const reasons = [...(Array.isArray(rejected.error?.errors) ? rejected.error.errors : []),
     ...(Array.isArray(rejected.error?.details) ? rejected.error.details : [])].map(item => item?.reason);
    const disabled = reasons.some(reason => ['SERVICE_DISABLED', 'API_DISABLED', 'accessNotConfigured'].includes(reason));
    // Return only an allowlisted classification, never provider messages, metadata or tokens.
    return redirect(res, profile.status === 403 && disabled ? 'gmail-api-disabled' : profile.status === 403 ? 'gmail-api-denied' :
     profile.status === 401 ? 'gmail-access-rejected' : 'gmail-api-unavailable', clear);
   }
   if ((await profile.json()).emailAddress?.toLowerCase() !== GS_MAILBOX) return redirect(res, 'wrong-account', clear);
   await saveGrant(data.refresh_token, grantedScopes, pending.rev);
   gmail.reset();
   return redirect(res, 'connected', clear);
  } catch { return redirect(res, 'failed', clear); }
 }
 return {route, credentials, configured};
}
