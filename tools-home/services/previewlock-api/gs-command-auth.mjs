import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
const roles = ['00', '01', '02', '03', '04', '05'];
const kinds = ['chat', 'scheduled', 'implementation'];
const scopes = ['command.read', 'command.write', 'command.manage', 'mail.read', 'mail.send', 'youtube.read'];
const sessionPattern = /^GS-A(?:[0-9]+|C)-[0-9]{8}T[0-9]{9}Z-[A-Z0-9]{8}$/;
const cookieName = '__Host-gs-command';
const stateName = '__Host-gs-command-state';
const ownerEmail = 'kjiles71@gmail.com';
const base = 'https://gs-previewlock-api.onrender.com';
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function principal(header, env = process.env) {
 if (typeof header !== 'string' || !/^Bearer [A-Za-z0-9_-]{32,256}$/.test(header)) return null;
 const key = header.slice(7), hash = createHash('sha256').update(key).digest('hex'), matches = [];
 // A broad media setup credential must never grant command-worker access.
 if (equal(key, env.PREVIEWLOCK_SETUP_KEY)) return null;
 if (env.GS_COMMAND_OWNER_TOKEN?.length >= 32 && equal(key, env.GS_COMMAND_OWNER_TOKEN)) matches.push({kind: 'owner', auth: 'bearer'});
 let config;
 try { config = JSON.parse(env.GS_COMMAND_WORKERS_JSON || '[]'); } catch { return null; }
 if (!Array.isArray(config) || config.length > 100) return null;
 const hashes = new Set();
 for (const worker of config) {
  if (!worker || !/^[a-f0-9]{64}$/.test(worker.tokenHash || '') || hashes.has(worker.tokenHash) ||
      !sessionPattern.test(worker.sessionId || '') || !roles.includes(worker.role) || !kinds.includes(worker.workerType) ||
      !Array.isArray(worker.scopes) || worker.scopes.some(s => !scopes.includes(s)) ||
      (worker.scopes.includes('command.manage') && (worker.role !== '00' || worker.workerType !== 'chat')) ||
      (worker.scopes.includes('mail.send') && worker.workerType !== 'chat')) return null;
  hashes.add(worker.tokenHash);
  if (equal(hash, worker.tokenHash) && worker.disabled !== true) matches.push({kind: 'worker', sessionId: worker.sessionId,
   role: worker.role, workerType: worker.workerType, scopes: [...worker.scopes], auth: 'bearer'});
 }
 return matches.length === 1 ? matches[0] : null;
}
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(v => v.trim().split(/=(.*)/s)).filter(x => x.length > 1));
const cookie = (name, value, seconds, sameSite = 'Strict') => name + '=' + value + '; Path=/; Max-Age=' + seconds + '; Secure; HttpOnly; SameSite=' + sameSite;
export function createCommandAuth({env = process.env, request = fetch, clock = Date.now, origin = base} = {}) {
 const key = env.GS_COMMAND_SESSION_KEY || env.PREVIEWLOCK_SETUP_KEY || '';
 const clientId = env.GOOGLE_OAUTH_CLIENT_ID, clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET;
 const configured = Boolean(key && clientId && clientSecret);
 const sign = value => createHmac('sha256', key).update('GS Command v2:' + value).digest('base64url');
 function seal(data) { const value = Buffer.from(JSON.stringify(data)).toString('base64url'); return value + '.' + sign(value); }
 function unseal(value) {
  if (!key || typeof value !== 'string' || value.length > 4096) return null;
  const [data, mac, extra] = value.split('.');
  if (extra !== undefined || !equal(mac, sign(data))) return null;
  try { return JSON.parse(Buffer.from(data, 'base64url').toString('utf8')); } catch { return null; }
 }
 function authenticate(req) {
  if (req.headers.authorization !== undefined) return principal(req.headers.authorization, env);
  const session = unseal(cookies(req)[cookieName]);
  if (!session || session.kind !== 'owner' || session.email !== ownerEmail || !Number.isFinite(session.expires) || session.expires <= clock()) return null;
  if (!['GET', 'HEAD'].includes(req.method) && (req.headers.origin !== origin || req.headers['x-gs-command'] !== '1')) return null;
  return {kind: 'owner', auth: 'cookie'};
 }
 // Server-internal, nonsecret activation bound. No HTTP route returns cookies.
 function ownerSessionContext(req) {
  if (req.headers.authorization !== undefined || authenticate(req)?.auth !== 'cookie') return null;
  const value = cookies(req)[cookieName], session = unseal(value);
  if (!Number.isSafeInteger(session?.expires) || session.expires <= clock()) return null;
  return {expiresAt: session.expires, sessionHash: createHash('sha256').update(value).digest('hex')};
 }
 const headers = {'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'self'; connect-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
 function respond(res, status, data, extra = {}) {
  res.writeHead(status, {...headers, 'content-type': 'application/json; charset=utf-8', ...extra}); res.end(JSON.stringify(data)); return true;
 }
 function redirect(res, target, extra = {}) {
  res.writeHead(303, {...headers, location: target, ...extra}); res.end(); return true;
 }
 async function route(req, res, url) {
  const path = url.pathname;
  if (path === '/api/gs-command/session' && req.method === 'GET') return respond(res, 200, {connected: Boolean(authenticate(req)), signInAvailable: configured, version: 8.1});
  if (path === '/api/gs-command/logout' && req.method === 'POST') {
   if (!authenticate(req)) return respond(res, 401, {error: 'unauthorized'});
   return respond(res, 200, {disconnected: true}, {'set-cookie': cookie(cookieName, '', 0)});
  }
  if (path === '/oauth/gs-command/start' && req.method === 'GET') {
   if (!configured) return redirect(res, '/command/?connection=unavailable');
   const state = 'gs-command.' + randomBytes(24).toString('hex'), verifier = randomBytes(32).toString('base64url');
   const sealed = seal({kind: 'oauth', state, verifier, issued: clock()});
   const query = new URLSearchParams({client_id: clientId, redirect_uri: origin + '/oauth/google/callback', response_type: 'code',
    scope: 'openid email', state, login_hint: ownerEmail, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256'});
   res.writeHead(302, {...headers, location: 'https://accounts.google.com/o/oauth2/v2/auth?' + query,
    'set-cookie': cookie(stateName, sealed, 600, 'Lax')}); res.end(); return true;
  }
  if (path === '/oauth/google/callback' && url.searchParams.get('state')?.startsWith('gs-command.')) {
   const clear = cookie(stateName, '', 0, 'Lax'), state = unseal(cookies(req)[stateName]), age = clock() - state?.issued;
   if (!configured || req.method !== 'GET' || state?.kind !== 'oauth' || age < 0 || age > 600000 || !Number.isFinite(age) ||
       state.state !== url.searchParams.get('state') || !url.searchParams.get('code')) return redirect(res, '/command/?connection=expired', {'set-cookie': clear});
   try {
    const response = await request('https://oauth2.googleapis.com/token', {method: 'POST', body: new URLSearchParams({
     client_id: clientId, client_secret: clientSecret, grant_type: 'authorization_code', redirect_uri: origin + '/oauth/google/callback',
     code: url.searchParams.get('code'), code_verifier: state.verifier}), signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw Error();
    const {access_token: accessToken} = await response.json(); if (!accessToken) throw Error();
    const info = await request('https://openidconnect.googleapis.com/v1/userinfo', {headers: {authorization: 'Bearer ' + accessToken}, signal: AbortSignal.timeout(15000)});
    const account = info.ok ? await info.json() : null;
    if (account?.email?.toLowerCase() !== ownerEmail || account.email_verified !== true) return redirect(res, '/command/?connection=wrong-account', {'set-cookie': clear});
    const seconds = 7 * 86400, session = seal({kind: 'owner', email: ownerEmail, expires: clock() + seconds * 1000, nonce: randomBytes(16).toString('hex')});
    return redirect(res, '/command/', {'set-cookie': [clear, cookie(cookieName, session, seconds)]});
   } catch { return redirect(res, '/command/?connection=failed', {'set-cookie': clear}); }
  }
  const files = {'/command/': ['index.html', 'text/html; charset=utf-8'], '/command/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'], '/command/style.css': ['style.css', 'text/css; charset=utf-8']};
  if (path === '/command' && req.method === 'GET') return redirect(res, '/command/');
  if (Object.hasOwn(files, path) && ['GET', 'HEAD'].includes(req.method)) {
   try {
    const [name, type] = files[path], bytes = await readFile(new URL('../../tools/command-center/' + name, import.meta.url));
    res.writeHead(200, {...headers, 'content-type': type}); res.end(req.method === 'HEAD' ? undefined : bytes); return true;
   } catch { return respond(res, 503, {error: 'command_ui_unavailable'}); }
  }
  return false;
 }
 return {route, authenticate, configured, ownerSessionContext};
}
