import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {Transform} from 'node:stream';
import {Readable} from 'node:stream';

const DRIVE = 'https://www.googleapis.com/drive/v3/';
const SCOPE = 'https://www.googleapis.com/auth/drive';
const FOLDER = 'application/vnd.google-apps.folder';
const SESSION = '__Host-vt-drive';
const STATE = '__Host-vt-drive-state';
const STATE_PREFIX = 'vt-drive-manager.';
const FILE_FIELDS = 'id,name,driveId,mimeType,size,modifiedTime,parents,trashed,explicitlyTrashed,starred,webViewLink,resourceKey,shortcutDetails,capabilities(canAddChildren,canRename,canMoveItemWithinDrive,canTrash,canUntrash,canDownload,canCopy),owners(displayName,emailAddress),shared,appProperties';
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(x => x.trim().split(/=(.*)/s)).filter(x => x.length > 1));
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const escapeQuery = s => s.replaceAll('\\', '\\\\').replaceAll("'", "\\'");

export class DriveManagerError extends Error {
 constructor(status, message) { super(message); this.status = status; }
}

export function createDriveManager({key, clientId, clientSecret, baseURL = 'https://gs-previewlock-api.onrender.com', allowedEmails = ['kjiles71@gmail.com', 'keythjyles2@gmail.com'], fetcher = fetch, clock = Date.now, getProductionFamilyProtection, onMailAuditDisconnect}) {
 const origin = new URL(baseURL).origin;
 // Reuse the registered callback, without changing the existing audio/Field Guide flows.
 const callback = origin + '/oauth/google/callback';
 const configured = Boolean(key && clientId && clientSecret);
 const secret = configured ? createHmac('sha256', clientSecret).update('VT Drive Manager R1 ' + key).digest() : null;
 const cache = new Map();
 const operations = new Map();
 const lyricRoots = new Map(), lyricMirrors = new Map();
 const sign = value => createHmac('sha256', secret).update(value).digest('base64url');
 const cookie = (name, value, age) => `${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
 const clearCookie = cookie(SESSION, '', 0);

 function seal(value) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', secret, iv);
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
 }
 function unseal(value) {
  try {
   if (!configured || !/^[\w-]{40,6000}$/.test(value || '')) throw Error();
   const bytes = Buffer.from(value, 'base64url');
   const cipher = createDecipheriv('aes-256-gcm', secret, bytes.subarray(0, 12));
   cipher.setAuthTag(bytes.subarray(12, 28));
   const result = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
   if (!(result.expires > clock())) throw Error();
   return result;
  } catch { throw new DriveManagerError(401, 'Connect Google Drive to open your files.'); }
 }
 function identity(req) {
  const session = cookies(req)[SESSION], data = unseal(session);
  if (data.kind !== 'session' || !data.refreshToken || !allowedEmails.includes(data.email)) throw new DriveManagerError(401, 'Reconnect your Google Drive account.');
  return {...data, session};
 }
 function json(res, status, data, headers = {}) {
  res.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', ...headers});
  res.end(JSON.stringify(data)); return true;
 }
 function redirect(res, location, headers = {}) {
  res.writeHead(303, {location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', ...headers}); res.end(); return true;
 }
 async function exchange(parameters) {
  const response = await fetcher('https://oauth2.googleapis.com/token', {method: 'POST', body: new URLSearchParams({client_id: clientId, client_secret: clientSecret, ...parameters}), signal: AbortSignal.timeout(20000)});
  const result = await response.json().catch(() => ({}));
  if (result.error === 'invalid_grant') throw new DriveManagerError(401, 'Google requires you to reconnect this Drive account.');
  if (!response.ok || !result.access_token) throw new DriveManagerError(502, 'Google sign-in is temporarily unavailable. Try again.');
  if (result.scope && !result.scope.split(' ').includes(SCOPE)) throw new DriveManagerError(401, 'Approve access to manage your Drive files. The selected-file permission is too limited.');
  return result;
 }
 async function access(auth) {
  const hash = createHash('sha256').update(auth.session).digest('hex');
  const prior = cache.get(hash);
  if (prior?.until > clock()) return prior.token;
  if (prior?.pending) return prior.pending;
  const pending = exchange({grant_type: 'refresh_token', refresh_token: auth.refreshToken}).then(data => {
   cache.set(hash, {token: data.access_token, until: clock() + Math.max(0, (Number(data.expires_in) || 3600) - 90) * 1000});
   return data.access_token;
  }).catch(error => { cache.delete(hash); throw error; });
  if (cache.size > 16) cache.delete(cache.keys().next().value);
  cache.set(hash, {pending}); return pending;
 }
 function id(value, root = false) {
  if ((root && value === 'root') || /^[A-Za-z0-9_-]{8,200}$/.test(value || '')) return value;
  throw new DriveManagerError(400, 'Choose a valid Drive file or folder.');
 }
 function name(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 255 || /[\x00-\x1f\x7f]/.test(value)) throw new DriveManagerError(400, 'Enter a name of 1 to 255 characters.');
  return value.trim();
 }
 async function google(auth, path, {method = 'GET', parameters = {}, body, headers = {}} = {}) {
  const url = new URL(path, DRIVE);
  if (url.origin !== new URL(DRIVE).origin || !url.pathname.startsWith('/drive/v3/')) throw new DriveManagerError(400, 'Invalid Drive operation.');
  for (const [k, v] of Object.entries(parameters)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  const response = await fetcher(url, {method, headers: {authorization: 'Bearer ' + await access(auth), ...(body ? {'content-type': 'application/json'} : {}), ...headers}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(40000)});
  if (!response.ok) {
   const data = await response.json().catch(() => ({}));
   const reason = data.error?.errors?.[0]?.reason;
   const message = response.status === 404 ? 'Google Drive could not find this item in the connected account.' : response.status === 403 ? 'This account does not have permission for that action.' : response.status === 429 ? 'Google Drive is busy. Wait a moment, then refresh.' : 'Google Drive did not complete the request. Refresh to check the current result.';
   throw new DriveManagerError([401,403,404,409,429].includes(response.status) ? response.status : 502, reason === 'insufficientPermissions' ? 'Reconnect and approve full Drive management access.' : message);
  }
  return response.status === 204 ? {} : response.json();
 }
 const file = (auth, fileId) => google(auth, 'files/' + id(fileId, true), {parameters: {fields: FILE_FIELDS, supportsAllDrives: true}});
 async function lineage(auth, current) {
  const result = [current], seen = new Set([current.id]);
  for (let i = 0; i < 40 && result.at(-1).parents?.length; i++) {
   const parentId = result.at(-1).parents[0]; if (seen.has(parentId)) break;
   seen.add(parentId);
   try { result.push(await file(auth, parentId)); } catch (error) { if (error.status === 403 || error.status === 404) break; throw error; }
  }
  return result.reverse();
 }
 async function body(req, max = 40000) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > max) throw new DriveManagerError(413, 'This request is too large.'); chunks.push(chunk); }
  return Buffer.concat(chunks);
 }
 async function data(req) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new DriveManagerError(415, 'Send the operation as JSON.');
  try { return JSON.parse((await body(req)).toString()); } catch (e) { if (e instanceof DriveManagerError) throw e; throw new DriveManagerError(400, 'The request could not be read.'); }
 }
 function writeOrigin(req) {
  if (req.headers.origin !== origin) throw new DriveManagerError(403, 'Open Drive Manager to make this change.');
 }
 async function operation(req, auth, payload, fn) {
  const requestId = req.headers['x-request-id'];
  if (!/^[\w-]{16,100}$/.test(requestId || '')) throw new DriveManagerError(400, 'This change needs a request identifier.');
  for (const [k, v] of operations) if (v.expires < clock()) operations.delete(k);
  if (operations.size > 800) throw new DriveManagerError(429, 'Finish the current changes, then try again.');
  const k = auth.email + ':' + requestId;
  const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const prior = operations.get(k);
  if (prior) {
   if (prior.fingerprint !== fingerprint) throw new DriveManagerError(409, 'This request identifier already belongs to a different change.');
   return prior.promise;
  }
  const promise = fn(); operations.set(k, {fingerprint, promise, expires: clock() + 1800000});
  return promise;
 }
 async function targetFolder(auth, folderId) {
  const folder = await file(auth, id(folderId, true));
  if (folder.mimeType !== FOLDER || folder.trashed) throw new DriveManagerError(409, 'Choose an active folder. Restore a folder from Trash before using it.');
  if (folder.capabilities?.canAddChildren === false) throw new DriveManagerError(403, 'You cannot add files to this folder.');
  return folder;
 }
 // A trusted service callback supplies current private production references. Request
 // payloads cannot grant a disposition or turn this protection off. Resolve all
 // current parents so trashing a containing folder cannot bypass member protection.
 async function loadProductionProtection(auth) {
  let snapshot;
  try { snapshot = await getProductionFamilyProtection?.({email: auth.email}); }
  catch { throw new DriveManagerError(503, 'Production protection is unavailable. Files were preserved; retry after the current registry can be verified.'); }
  if (!snapshot || snapshot.verified !== true || !Array.isArray(snapshot.assets || []) ||
      !Array.isArray(snapshot.fileIds || []) || !Array.isArray(snapshot.folderIds || []))
   throw new DriveManagerError(503, 'Production protection is unavailable. Files were preserved; retry after the current registry can be verified.');
  const refs = new Set([...(snapshot.fileIds || []), ...(snapshot.folderIds || [])]);
  for (const asset of snapshot.assets || []) {
   if (!asset || typeof asset !== 'object') throw new DriveManagerError(503, 'Production protection metadata needs reconciliation. Files were preserved.');
   for (const value of [asset.fileId, asset.folderId]) if (value) refs.add(value);
  }
  const protectedIds = new Set();
  try {
   const root = await file(auth, 'root');
   if (!root || !/^[A-Za-z0-9_-]{8,200}$/.test(root.id || '') || root.mimeType !== FOLDER)
    throw Error('The account root was not verified.');
   const checkedParents = (current, requestedId) => {
    if (!current || current.id !== requestedId || !Array.isArray(current.parents) && current.id !== root.id && current.driveId !== current.id)
     throw Error('Provider identity or parent metadata is incomplete.');
    const parents = current.parents || [];
    if (!Array.isArray(parents) || !parents.length && current.id !== root.id && !(current.mimeType === FOLDER && current.driveId === current.id))
     throw Error('A non-root location is unknown.');
    return parents.map(value => id(value));
   };
   for (const ref of refs) {
    const pending = [id(ref)], seen = new Set();
    while (pending.length) {
     const currentId = pending.pop();
     if (seen.has(currentId)) continue;
     if (seen.size >= 100) throw Error('Production ancestry exceeded its bound.');
     seen.add(currentId);
     const current = await file(auth, currentId);
     const parents = checkedParents(current, currentId);
     protectedIds.add(current.id);
     for (const parentId of parents) if (!seen.has(parentId)) pending.push(id(parentId));
    }
   }
   return {refs, protectedIds, checkedParents};
  } catch {
   throw new DriveManagerError(503, 'Production ancestry could not be verified. Files were preserved; reconcile their current location before making this change.');
  }
 }
 async function assertProductionMutationAllowed(auth, before, action, context) {
  if (!['trash', 'move', 'rename'].includes(action)) return;
  // One immutable private snapshot/current-ancestry scan per bounded operation;
  // do not repeat every protected provider read for each row of a bulk change.
  const {refs, protectedIds, checkedParents} = await (context.protection ||= loadProductionProtection(auth));
  try {
   // A protected family ancestor in the item's own path also protects unindexed
   // new children while their exact provider receipt is being registered.
   const pending = [{current:before, requestedId:before.id}], seen = new Set();
   while (pending.length) {
    const {current, requestedId} = pending.pop();
    const parents = checkedParents(current, requestedId);
    if (seen.has(current.id)) continue;
    if (seen.size >= 100) throw Error('Item ancestry exceeded its bound.');
    seen.add(current.id);
    const properties = current.appProperties || {};
    if (current.id === before.id && protectedIds.has(current.id) || refs.has(current.id) || ['GS-TOOL-DERIVATIVE', 'GS-MAIL-AUDIT'].includes(properties.gsTool) || properties.gsProductionFamily)
     throw new DriveManagerError(409, 'This item belongs to a preserved production family. Use its verified family disposition procedure; routine rename, move and Trash are blocked.');
    for (const parentId of parents) if (!seen.has(parentId)) pending.push({current:await file(auth, parentId),requestedId:parentId});
   }
  } catch (error) {
   if (error instanceof DriveManagerError && error.status === 409) throw error;
   throw new DriveManagerError(503, 'Production ancestry could not be verified. Files were preserved; reconcile their current location before making this change.');
  }
 }
 async function change(auth, itemId, action, input, protectionContext) {
  const before = await file(auth, itemId); let after;
  await assertProductionMutationAllowed(auth, before, action, protectionContext);
  const expected=input.expected?.[itemId];
  if(expected&&Object.keys(expected).some(k=>!['name','parents','trashed','starred'].includes(k)||JSON.stringify(before[k])!==JSON.stringify(expected[k])))throw new DriveManagerError(409,'This item changed after you opened it. Refresh before applying the change.');
  if (action === 'rename') after = await google(auth, 'files/' + itemId, {method: 'PATCH', parameters: {fields: FILE_FIELDS, supportsAllDrives: true}, body: {name: name(input.name)}});
  else if (action === 'star') after = await google(auth, 'files/' + itemId, {method: 'PATCH', parameters: {fields: FILE_FIELDS, supportsAllDrives: true}, body: {starred: Boolean(input.starred)}});
  else if (action === 'trash' || action === 'restore') {
   after = await google(auth, 'files/' + itemId, {method: 'PATCH', parameters: {fields: FILE_FIELDS, supportsAllDrives: true}, body: {trashed: action === 'trash'}});
   if (action === 'restore' && after.trashed) throw new DriveManagerError(409, 'The parent folder is still in Trash. Restore its location first.');
  } else if (action === 'move') {
   const target = await targetFolder(auth, input.targetId);
   if (before.trashed) throw new DriveManagerError(409, 'Restore this item before moving it.');
   if ((await lineage(auth, target)).some(x => x.id === before.id)) throw new DriveManagerError(409, 'A folder cannot be moved inside itself.');
   if (before.parents?.includes(target.id)) return {id: itemId, before, after: before, unchanged: true};
   after = await google(auth, 'files/' + itemId, {method: 'PATCH', parameters: {addParents: target.id, removeParents: (before.parents || []).join(','), fields: FILE_FIELDS, supportsAllDrives: true}, body: {}});
   if (!after.parents?.includes(target.id)) throw new DriveManagerError(409, 'Drive has not verified the new location. Refresh before trying again.');
  } else throw new DriveManagerError(400, 'Choose a supported change.');
  return {id: itemId, before, after};
 }
 async function streamFile(req, res, auth, url) {
  const item = await file(auth, id(url.searchParams.get('id')));
  if (item.trashed) throw new DriveManagerError(409, 'Restore this file and its location before downloading it.');
  if (item.capabilities?.canDownload === false) throw new DriveManagerError(403, 'The current account does not have download permission for this file.');
  const native = item.mimeType?.startsWith('application/vnd.google-apps.');
  if (item.mimeType === FOLDER) throw new DriveManagerError(400, 'Open the folder to browse its files.');
  const source = new URL(native ? 'files/' + item.id + '/export' : 'files/' + item.id, DRIVE);
  source.searchParams.set(native ? 'mimeType' : 'alt', native ? 'application/pdf' : 'media');
  if (!native) source.searchParams.set('supportsAllDrives', 'true');
  const headers = {authorization: 'Bearer ' + await access(auth)};
  if (!native && /^bytes=\d*-\d*(?:,\d*-\d*)?$/.test(req.headers.range || '')) headers.range = req.headers.range;
  if (item.resourceKey) headers['x-goog-drive-resource-keys'] = item.id + '/' + item.resourceKey;
  const upstream = await fetcher(source, {headers, signal: AbortSignal.timeout(180000)});
  if (!upstream.ok) throw new DriveManagerError(upstream.status === 403 ? 403 : 502, 'Drive could not open this file. Google documents exported as PDF have a 10 MB export limit.');
  const type = native ? 'application/pdf' : item.mimeType || 'application/octet-stream';
  const safeInline = /^(application\/pdf|text\/plain|image\/(?:png|jpeg|gif|webp|avif)|audio\/[\w.+-]+|video\/[\w.+-]+)$/.test(type);
  const disposition = url.searchParams.get('download') === '1' || !safeInline ? 'attachment' : 'inline';
  const filename = item.name + (native ? '.pdf' : '');
  const responseHeaders = {'content-type': type, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(filename)}`, 'content-security-policy': "default-src 'none'; frame-ancestors 'self'"};
  for (const key of ['content-length','content-range','accept-ranges']) if (upstream.headers.get(key)) responseHeaders[key] = upstream.headers.get(key);
  res.writeHead(upstream.status, responseHeaders);
  if (upstream.body) Readable.fromWeb(upstream.body).on('error',()=>res.destroy()).pipe(res); else res.end(); return true;
 }

 async function route(req, res, url) {
  const path = url.pathname;
  const ownCallback = path === '/oauth/google/callback' && (url.searchParams.get('state') || '').startsWith(STATE_PREFIX);
  if (!path.startsWith('/drive/') && path !== '/drive' && !path.startsWith('/api/drive-manager/') && !ownCallback) return false;
  try {
   if (path === '/drive' && req.method === 'GET') return redirect(res, '/drive/');
   const assets = {'/drive/':'app.html', '/drive/manager.mjs':'manager.mjs', '/drive/manager.css':'manager.css', '/drive/manifest.webmanifest':'manifest.webmanifest', '/drive/icon.svg':'icon.svg'};
   if (assets[path] && req.method === 'GET') {
    const bytes = await readFile(new URL('../../tools/drive-manager/' + assets[path], import.meta.url));
    const types = {'html':'text/html; charset=utf-8','mjs':'text/javascript; charset=utf-8','css':'text/css; charset=utf-8','webmanifest':'application/manifest+json','svg':'image/svg+xml'};
    res.writeHead(200, {'content-type': types[assets[path].split('.').at(-1)], 'cache-control':'no-cache', 'x-content-type-options':'nosniff', 'referrer-policy':'no-referrer', 'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; frame-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'", 'x-frame-options':'SAMEORIGIN'}); res.end(bytes); return true;
   }
   if (path === '/drive/connect' && req.method === 'GET') {
    if (!configured) return redirect(res, '/drive/?connection=unavailable');
    const value = STATE_PREFIX + clock() + '.' + randomBytes(24).toString('hex');
    const state = value + '.' + sign(value);
    const query = new URLSearchParams({client_id:clientId,redirect_uri:callback,response_type:'code',scope:SCOPE,state,access_type:'offline',prompt:'consent',include_granted_scopes:'true',login_hint:allowedEmails[0]});
    return redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + query, {'set-cookie':cookie(STATE, state, 600)});
   }
   if (ownCallback && req.method === 'GET') {
    const state = url.searchParams.get('state'), at = state.lastIndexOf('.'), value = state.slice(0, at), mac = state.slice(at + 1);
    const time = Number(value.slice(STATE_PREFIX.length).split('.')[0]);
    if (!configured || !equal(state, cookies(req)[STATE]) || !equal(mac, sign(value)) || time > clock() || clock() - time > 600000) return redirect(res, '/drive/?connection=expired');
    const stateClear = cookie(STATE, '', 0);
    if (!url.searchParams.get('code')) return redirect(res, '/drive/?connection=canceled', {'set-cookie':stateClear});
    try {
     const tokens = await exchange({grant_type:'authorization_code',redirect_uri:callback,code:url.searchParams.get('code')});
     const account = await fetcher(DRIVE + 'about?fields=user(emailAddress,displayName,permissionId)', {headers:{authorization:'Bearer ' + tokens.access_token},signal:AbortSignal.timeout(15000)});
     const user = account.ok ? (await account.json()).user : null;
     if (!allowedEmails.includes(user?.emailAddress?.toLowerCase())) return redirect(res, '/drive/?connection=account', {'set-cookie':stateClear});
     if (!tokens.refresh_token) return redirect(res, '/drive/?connection=offline', {'set-cookie':stateClear});
     let providerExpiresAt;
     if (tokens.refresh_token_expires_in !== undefined) {
      const seconds = Number(tokens.refresh_token_expires_in); providerExpiresAt = clock() + seconds * 1000;
      if (!Number.isSafeInteger(seconds) || seconds <= 0 || !Number.isSafeInteger(providerExpiresAt)) throw new DriveManagerError(403, 'The provider grant expiration could not be verified.');
     }
     const session = seal({kind:'session',email:user.emailAddress.toLowerCase(),displayName:user.displayName,refreshToken:tokens.refresh_token,expires:clock()+365*86400000,
      ...(providerExpiresAt ? {providerExpiresAt} : {})});
     return redirect(res, '/drive/?connection=ready', {'set-cookie':[stateClear,cookie(SESSION,session,365*86400)]});
    } catch { return redirect(res, '/drive/?connection=failed', {'set-cookie':stateClear}); }
   }
   if (path === '/api/drive-manager/status' && req.method === 'GET') {
    try { const auth=identity(req); await access(auth); return json(res,200,{connected:true,email:auth.email,displayName:auth.displayName,configured,version:1}); }
    catch (e) { if (e.status !== 401) throw e; return json(res,200,{connected:false,configured,version:1}); }
   }
   if (!path.startsWith('/api/drive-manager/')) return json(res,404,{error:'This Drive Manager page was not found.'});
   if (!['GET','POST','PUT'].includes(req.method)) return json(res,405,{error:'This request method is not supported.'});
   const auth = identity(req);
   if (req.method !== 'GET') writeOrigin(req);
   if (path === '/api/drive-manager/disconnect' && req.method === 'POST') {
    if (auth.email === 'kjiles71@gmail.com' && onMailAuditDisconnect) {
     try { await onMailAuditDisconnect(createHash('sha256').update(auth.session).digest('hex')); }
     catch { throw new DriveManagerError(503, 'The private mail audit could not be stopped. Check its status before disconnecting.'); }
    }
    return json(res,200,{disconnected:true},{'set-cookie':clearCookie});
   }
   if (path === '/api/drive-manager/content' && req.method === 'GET') return await streamFile(req,res,auth,url);
   if (path === '/api/drive-manager/item' && req.method === 'GET') {
    const item=await file(auth,id(url.searchParams.get('id'),true));
    return json(res,200,{item,path:await lineage(auth,item)});
   }
   if (path === '/api/drive-manager/files' && req.method === 'GET') {
    const view=url.searchParams.get('view')||'folder', query=(url.searchParams.get('query')||'').trim();
    if (!['folder','all','recent','starred','trash','shared'].includes(view)||query.length>500) throw new DriveManagerError(400,'Choose a valid view or shorter search.');
    const folderId=id(url.searchParams.get('folder')||'root',true);
    const clauses=[view==='trash'?'trashed = true':'trashed = false'];
    if (view==='folder'&&!query) clauses.push(`'${escapeQuery(folderId)}' in parents`);
    if (view==='starred') clauses.push('starred = true');
    if (view==='shared') clauses.push('sharedWithMe = true');
    if (query) clauses.push(`(name contains '${escapeQuery(query)}' or fullText contains '${escapeQuery(query)}')`);
    if (url.searchParams.get('foldersOnly')==='1') clauses.push(`mimeType = '${FOLDER}'`);
    const sort={name:'folder,name_natural',modified:'folder,modifiedTime desc',oldest:'folder,modifiedTime',type:'mimeType,name_natural',size:'quotaBytesUsed desc'}[url.searchParams.get('sort')||'name'];
    if (!sort) throw new DriveManagerError(400,'Choose a valid sort order.');
    const token=url.searchParams.get('page')||'';if(token.length>8000)throw new DriveManagerError(400,'The page cursor is invalid.');
    const result=await google(auth,'files',{parameters:{q:clauses.join(' and '),pageSize:100,pageToken:token,orderBy:view==='recent'?'modifiedTime desc':sort,fields:`nextPageToken,incompleteSearch,files(${FILE_FIELDS})`,supportsAllDrives:true,includeItemsFromAllDrives:true}});
    let location=null;
    if(view==='folder'&&!query){const item=await file(auth,folderId);location={item,path:await lineage(auth,item)};}
    return json(res,200,{...result,location,view,query});
   }
   if (path === '/api/drive-manager/change' && req.method === 'POST') {
    const input=await data(req);
    if(!Array.isArray(input.ids)||!input.ids.length||input.ids.length>100)throw new DriveManagerError(400,'Select between 1 and 100 items.');
    const ids=[...new Set(input.ids.map(x=>id(x)))];
    if(!['rename','move','trash','restore','star'].includes(input.action))throw new DriveManagerError(400,'Choose a supported action.');
    if(input.action==='rename'&&ids.length!==1)throw new DriveManagerError(400,'Rename one item at a time.');
    const result=await operation(req,auth,input,async()=>{
     const results=[], protectionContext={};
     // Preserve caller order: the restoration dialog orders parents before descendants.
     for(const itemId of ids){try{results.push({ok:true,...await change(auth,itemId,input.action,input,protectionContext)});}catch(e){results.push({ok:false,id:itemId,error:e instanceof DriveManagerError?e.message:'Drive did not verify this change. Refresh before trying again.'});}}
     return {results,complete:results.every(x=>x.ok)};
    });
    return json(res,200,result);
   }
   if(path==='/api/drive-manager/folder'&&req.method==='POST'){
    const input=await data(req);const folderName=name(input.name);
    return json(res,200,await operation(req,auth,input,async()=>{const parent=await targetFolder(auth,input.parentId||'root');return {item:await google(auth,'files',{method:'POST',parameters:{fields:FILE_FIELDS,supportsAllDrives:true},body:{name:folderName,mimeType:FOLDER,parents:[parent.id]}})};}));
   }
   if(path==='/api/drive-manager/copy'&&req.method==='POST'){
    const input=await data(req),itemId=id(input.id);
    return json(res,200,await operation(req,auth,input,async()=>{const before=await file(auth,itemId);if(before.mimeType===FOLDER)throw new DriveManagerError(400,'Choose files to copy. Folders can be moved.');const parent=await targetFolder(auth,input.targetId||'root');return {item:await google(auth,'files/'+itemId+'/copy',{method:'POST',parameters:{fields:FILE_FIELDS,supportsAllDrives:true},body:{name:name(input.name||before.name),parents:[parent.id]}})};}));
   }
   if(path==='/api/drive-manager/upload'&&req.method==='POST'){
    const input=await data(req);const filename=name(input.name),size=Number(input.size);
    if(!Number.isSafeInteger(size)||size<0||size>5*1024**3)throw new DriveManagerError(400,'Choose a file smaller than 5 GB.');
    if(typeof input.mimeType!=='string'||input.mimeType.length>160||/[\r\n]/.test(input.mimeType))throw new DriveManagerError(400,'The file type is invalid.');
    return json(res,200,await operation(req,auth,input,async()=>{
     const parent=await targetFolder(auth,input.parentId||'root');
     const endpoint=new URL('https://www.googleapis.com/upload/drive/v3/files');endpoint.searchParams.set('uploadType','resumable');endpoint.searchParams.set('fields',FILE_FIELDS);endpoint.searchParams.set('supportsAllDrives','true');
     const response=await fetcher(endpoint,{method:'POST',headers:{authorization:'Bearer '+await access(auth),'content-type':'application/json','x-upload-content-type':input.mimeType||'application/octet-stream','x-upload-content-length':String(size)},body:JSON.stringify({name:filename,mimeType:input.mimeType||'application/octet-stream',parents:[parent.id]}),signal:AbortSignal.timeout(30000)});
     const location=response.headers.get('location');
     if(!response.ok||!location||new URL(location).origin!=='https://www.googleapis.com')throw new DriveManagerError(502,'Drive did not start the upload.');
     return {ticket:seal({kind:'upload',email:auth.email,location,size,expires:clock()+86400000}),offset:0};
    }));
   }
   if(path==='/api/drive-manager/upload-chunk'&&req.method==='PUT'){
    const ticket=unseal(req.headers['x-upload-ticket']);
    if(ticket.kind!=='upload'||ticket.email!==auth.email||new URL(ticket.location).origin!=='https://www.googleapis.com')throw new DriveManagerError(403,'This upload belongs to a different connection.');
    const raw=await body(req,8*1024**2);const range=req.headers['content-range'];
    const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(range||'');
    const probe=range===`bytes */${ticket.size}`&&raw.length===0;
    if(!probe&&(!match||Number(match[3])!==ticket.size||Number(match[2])-Number(match[1])+1!==raw.length||Number(match[2])>=ticket.size||Number(match[1])%262144!==0))throw new DriveManagerError(400,'The upload chunk is invalid.');
    const response=await fetcher(ticket.location,{method:'PUT',headers:{authorization:'Bearer '+await access(auth),'content-range':range,'content-type':'application/octet-stream'},body:raw,signal:AbortSignal.timeout(120000)});
    if(response.status===308){const m=/bytes=0-(\d+)/.exec(response.headers.get('range')||'');return json(res,200,{complete:false,offset:m?Number(m[1])+1:0});}
    if(response.ok){const item=await response.json();if(!item.id||Number(item.size)!==ticket.size)throw new DriveManagerError(409,'Drive has not verified the completed upload size. Refresh before retrying.');return json(res,200,{complete:true,item});}
    throw new DriveManagerError(response.status===404?410:502,response.status===404?'The upload session expired. Start the file upload again.':'The upload paused. Resume to check how much Drive received.');
   }
   return json(res,404,{error:'This Drive Manager operation was not found.'});
  } catch(error) {
   if(res.headersSent){res.destroy();return true;}
   const status=error instanceof DriveManagerError?error.status:502;
   return json(res,status,{error:error instanceof DriveManagerError?error.message:'Drive Manager could not complete this request. Refresh to check the result.'},status===401?{'set-cookie':clearCookie}:{});
  }
 }
 // Internal adapter only: reuse the owner's existing encrypted Drive session.
 // This is deliberately not an HTTP route or a credential-returning API.
 function lyricStore(req) {
  const auth = identity(req);
  if (auth.email !== 'kjiles71@gmail.com') throw new DriveManagerError(403, 'Use the project owner’s existing Drive account.');
  const fields = 'id,name,mimeType,size,md5Checksum,parents,webViewLink,appProperties';
  const find = async query => (await google(auth, 'files', {parameters: {q: 'trashed = false and ' + query, fields: `files(${fields})`, pageSize: 100}})).files || [];
  async function writeMirror({songId, hash, name: filename, mimeType, bytes}) {
   if (!/^[A-Za-z0-9_-]{1,100}$/.test(songId || '') || !/^[a-f0-9]{64}$/.test(hash || '') ||
       typeof filename !== 'string' || !filename.length || filename.length > 240 || !Buffer.isBuffer(bytes)) throw new DriveManagerError(400, 'Invalid LyricLock snapshot.');
   const marker = "appProperties has { key='gsTool' and value='GS-TOOL-LYRICLOCK' }";
   if (!lyricRoots.has(auth.email)) lyricRoots.set(auth.email, (async () => {
    const folders = await find(`${marker} and appProperties has { key='lyricRole' and value='root' } and mimeType = '${FOLDER}'`);
    if (folders.length > 1) throw new DriveManagerError(409, 'More than one LyricLock project folder was found. Existing copies were preserved.');
    return folders[0] || await google(auth, 'files', {method: 'POST', parameters: {fields}, body: {name: 'LyricLock', mimeType: FOLDER, appProperties: {gsTool: 'GS-TOOL-LYRICLOCK', lyricRole: 'root'}}});
   })().catch(error => { lyricRoots.delete(auth.email); throw error; }));
   const folder = await lyricRoots.get(auth.email);
   const candidates = await find(`${marker} and appProperties has { key='songId' and value='${escapeQuery(songId)}' } and appProperties has { key='sha256' and value='${hash}' } and '${escapeQuery(folder.id)}' in parents`);
   if (candidates.length > 1) throw new DriveManagerError(409, 'Duplicate snapshot receipts require reconciliation. Existing files were preserved.');
   let item = candidates[0];
   if (!item) {
    const boundary = 'gslyriclock_' + randomBytes(18).toString('hex');
    const metadata = {name: filename, mimeType: mimeType.split(';')[0], parents: [folder.id], appProperties: {gsTool: 'GS-TOOL-LYRICLOCK', lyricRole: 'snapshot', songId, sha256: hash}};
    const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]);
    const response = await fetcher('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=' + encodeURIComponent(fields), {method: 'POST', headers: {authorization: 'Bearer ' + await access(auth), 'content-type': `multipart/related; boundary=${boundary}`}, body, signal: AbortSignal.timeout(90000)});
    if (!response.ok) throw new DriveManagerError(502, 'Drive snapshot save is pending. The durable recovery copy is preserved.');
    item = await response.json();
   }
   if (!item.id || Number(item.size) !== bytes.length || item.md5Checksum !== createHash('md5').update(bytes).digest('hex')) throw new DriveManagerError(502, 'Drive snapshot metadata has not verified the original bytes.');
   const response = await fetcher(DRIVE + 'files/' + encodeURIComponent(item.id) + '?alt=media', {headers: {authorization: 'Bearer ' + await access(auth)}, signal: AbortSignal.timeout(90000)});
   if (!response.ok) throw new DriveManagerError(502, 'Drive snapshot readback is pending.');
   const saved = Buffer.from(await response.arrayBuffer());
   if (saved.length !== bytes.length || createHash('sha256').update(saved).digest('hex') !== hash) throw new DriveManagerError(502, 'Drive snapshot readback did not match.');
   return {verified: true, id: item.id, folderId: folder.id, bytes: saved.length, sha256: hash, url: item.webViewLink || `https://drive.google.com/file/d/${item.id}/view`, verifiedAt: new Date(clock()).toISOString(), method: 'drive-byte-readback'};
  }
  function mirror(input) {
   const key = auth.email + ':' + input.songId + ':' + input.hash;
   if (lyricMirrors.has(key)) return lyricMirrors.get(key);
   const pending = writeMirror(input).finally(() => { if (lyricMirrors.get(key) === pending) lyricMirrors.delete(key); });
   lyricMirrors.set(key, pending); return pending;
  }
  return {mirror};
 }
 // Derivative originals and renders reuse the existing private Drive connection.
 // This adapter exposes verified byte storage, never the grant or access token.
 function derivativeStore(req) {
  const auth=identity(req);
  if(auth.email!=='kjiles71@gmail.com')throw new DriveManagerError(403,'Use the project owner’s existing Drive account.');
  const fields='id,name,mimeType,size,md5Checksum,sha256Checksum,parents,trashed,explicitlyTrashed,capabilities(canDownload),webViewLink,webContentLink,appProperties';
  const marker="appProperties has { key='gsTool' and value='GS-TOOL-DERIVATIVE' }";
  const find=async q=>(await google(auth,'files',{parameters:{q:'trashed=false and '+q,fields:`files(${fields})`,pageSize:100}})).files||[];
  async function folder(projectId){
   const q=`${marker} and mimeType='${FOLDER}' and appProperties has { key='projectId' and value='${escapeQuery(projectId)}' }`;
   const existing=await find(q);
   if(existing.length>1)throw new DriveManagerError(409,'Duplicate derivative folders need reconciliation. Existing copies are preserved.');
   return existing[0]||await google(auth,'files',{method:'POST',parameters:{fields},body:{name:'GS Derivative Engine — '+projectId,mimeType:FOLDER,appProperties:{gsTool:'GS-TOOL-DERIVATIVE',projectId}}});
  }
  async function familyDestination(projectId,family,filename){
   if(!family)return folder(projectId); // Retain historical mirrors; future engine calls carry an exact family.
   if(!/^[a-f0-9]{64}$/.test(family.rootSha256||'')||typeof family.rootFilename!=='string'||typeof family.name!=='string'||!family.name||/[\\/\u0000-\u001f]/.test(family.name)||typeof family.relativePath!=='string')throw new DriveManagerError(400,'Exact production family is required.');
   const parts=family.relativePath.split('/');if(parts.at(-1)!==filename||parts.some(p=>!p||p==='.'||p==='..'||/[\\\u0000-\u001f]/.test(p)))throw new DriveManagerError(400,'Invalid production family destination.');
   const rootLookup=await google(auth,'files',{parameters:{q:`${marker} and mimeType='${FOLDER}' and appProperties has { key='gsFamilyRoot' and value='${family.rootSha256}' } and appProperties has { key='familyRole' and value='root' }`,fields:`nextPageToken,files(${fields})`,pageSize:100}});
   if(rootLookup.nextPageToken)throw new DriveManagerError(409,'Production root lookup is incomplete; do not create another folder.');
   const matches=rootLookup.files||[];
   if(matches.length>1)throw new DriveManagerError(409,'Duplicate production roots require reconciliation.');
   let parent=matches[0];
   // Exact December11 adoption: verified original SHA and existing folder ID, never a title match.
   if(!parent&&family.rootSha256==='62df28f24df1d7cec22ba55e288949e07e1b7d1b89bb5266941cb98159c13be7')parent=await file(auth,'1U3OaOH1HoD5fhr_9mA8tAH03p1pz3u3y');
   if(!parent)parent=await google(auth,'files',{method:'POST',parameters:{fields},body:{name:family.name,mimeType:FOLDER,appProperties:{gsTool:'GS-TOOL-DERIVATIVE',gsFamilyRoot:family.rootSha256,familyRole:'root'}}});
   if(parent.trashed!==false||parent.mimeType!==FOLDER||parent.name!==family.name)throw new DriveManagerError(409,'The exact production folder must be active with its preserved name.');
   const root=parent;
   for(const part of parts.slice(0,-1)){
    const children=await exactFamilyFile(parent,part);
    if(children.some(x=>x.mimeType!==FOLDER))throw new DriveManagerError(409,'The expected production subfolder is a different object.');
    if(children.length>1)throw new DriveManagerError(409,'Duplicate production subfolders require reconciliation.');
    parent=children[0]||await google(auth,'files',{method:'POST',parameters:{fields},body:{name:part,mimeType:FOLDER,parents:[parent.id],appProperties:{gsTool:'GS-TOOL-DERIVATIVE',gsFamilyRoot:family.rootSha256,familyRole:'member'}}});
    if(parent.trashed!==false)throw new DriveManagerError(409,'Restore or verify the production folder before saving.');
   }
   return {...parent,familyRootId:root.id};
  }
  async function verifiedDeliveryMetadata(item,parent,filename){
   const current=await google(auth,'files/'+encodeURIComponent(item.id),{parameters:{fields,supportsAllDrives:true}});
   if(current.name!==filename||!current.parents?.includes(parent.id)||current.trashed!==false||current.capabilities?.canDownload!==true)throw new DriveManagerError(409,'The active production location and recipient download permission are not verified.');
   return current;
  }
  async function exactFamilyFile(parent,filename){
   // Include Trash. An empty active listing must never authorize a replacement upload.
   const result=await google(auth,'files',{parameters:{q:`name='${escapeQuery(filename)}' and '${escapeQuery(parent.id)}' in parents`,fields:`nextPageToken,files(${fields})`,pageSize:100,supportsAllDrives:true,includeItemsFromAllDrives:true}});
   if(result.nextPageToken)throw new DriveManagerError(409,'Exact family file lookup is incomplete; preserve the existing files.');
   const found=(result.files||[]).filter(x=>x.name===filename&&x.parents?.includes(parent.id));
   if(found.length>1)throw new DriveManagerError(409,'Duplicate family filenames require reconciliation before saving.');
   if(found[0]?.trashed===true)throw new DriveManagerError(409,'Restore the exact production file from Trash; do not upload a replacement.');
   return found;
  }
  async function mirror({projectId,hash,name:filename,mimeType,bytes,family}){
   if(!/^[A-Za-z0-9_-]{1,100}$/.test(projectId||'')||!/^[a-f0-9]{64}$/.test(hash||'')||typeof filename!=='string'||filename.length<1||filename.length>240||!Buffer.isBuffer(bytes)||createHash('sha256').update(bytes).digest('hex')!==hash)throw new DriveManagerError(400,'Invalid derivative storage request.');
   const parent=await familyDestination(projectId,family,filename);
   const found=family?await exactFamilyFile(parent,filename):await find(`${marker} and appProperties has { key='sha256' and value='${hash}' } and '${escapeQuery(parent.id)}' in parents`);
   if(found.length>1)throw new DriveManagerError(409,'Duplicate derivative storage receipts need reconciliation.');
   let item=found.find(x=>x.name===filename);if(found.length&&!item)throw new DriveManagerError(409,'Exact stored filename differs; reconcile the existing bytes instead of making an alias.');
   if(!item){
    const boundary='gsderivative_'+randomBytes(18).toString('hex');
    const metadata={name:filename,mimeType:mimeType.split(';')[0],parents:[parent.id],appProperties:{gsTool:'GS-TOOL-DERIVATIVE',projectId,sha256:hash,...(family?{gsFamilyRoot:family.rootSha256,familyRelativePath:family.relativePath}:{})}};
    const body=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),bytes,Buffer.from(`\r\n--${boundary}--\r\n`)]);
    const response=await fetcher('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields='+encodeURIComponent(fields),{method:'POST',headers:{authorization:'Bearer '+await access(auth),'content-type':`multipart/related; boundary=${boundary}`},body,signal:AbortSignal.timeout(90000)});
    if(!response.ok)throw new DriveManagerError(502,'Drive derivative save is unconfirmed. Reconcile this exact hash before retrying.');
    item=await response.json();
   }
   if(!item.id||Number(item.size)!==bytes.length||item.md5Checksum!==createHash('md5').update(bytes).digest('hex'))throw new DriveManagerError(502,'Drive metadata has not verified the exact derivative bytes.');
   const response=await fetcher(DRIVE+'files/'+encodeURIComponent(item.id)+'?alt=media',{headers:{authorization:'Bearer '+await access(auth)},signal:AbortSignal.timeout(90000)});
   if(!response.ok)throw new DriveManagerError(502,'Drive derivative readback is pending.');
   const saved=Buffer.from(await response.arrayBuffer());
   if(saved.length!==bytes.length||createHash('sha256').update(saved).digest('hex')!==hash)throw new DriveManagerError(502,'Drive derivative readback did not match.');
   if(family)item=await verifiedDeliveryMetadata(item,parent,filename);
   return {verified:true,id:item.id,folderId:parent.id,familyRootId:parent.familyRootId||null,bytes:saved.length,sha256:hash,url:item.webViewLink||`https://drive.google.com/file/d/${item.id}/view`,previewUrl:item.webViewLink||null,downloadUrl:item.webContentLink||null,downloadAllowed:item.capabilities?.canDownload??null,trashed:item.trashed??null,recipientDownloadTest:'UNOBSERVED',physicalAndroid:'UNOBSERVED',verifiedAt:new Date(clock()).toISOString(),method:'drive-byte-readback'};
  }
  async function readOriginal(fileId){
   if(!/^[A-Za-z0-9_-]{8,200}$/.test(fileId||''))throw new DriveManagerError(400,'Choose a valid original video.');
   const metadata=await google(auth,'files/'+encodeURIComponent(fileId),{parameters:{fields:'id,name,mimeType,size,parents,webViewLink,sha256Checksum,md5Checksum,trashed'}});
   if(metadata.trashed||!metadata.mimeType?.startsWith('video/')||!(Number(metadata.size)>0)||Number(metadata.size)>100*1024*1024)throw new DriveManagerError(400,'Choose an original video up to100MB.');
   const response=await fetcher(DRIVE+'files/'+encodeURIComponent(fileId)+'?alt=media',{headers:{authorization:'Bearer '+await access(auth)},signal:AbortSignal.timeout(90000)});
   if(!response.ok)throw new DriveManagerError(502,'The original video could not be read from Drive.');
   const bytes=Buffer.from(await response.arrayBuffer()),sha256=createHash('sha256').update(bytes).digest('hex');
   if(bytes.length!==Number(metadata.size)||metadata.sha256Checksum&&metadata.sha256Checksum!==sha256||metadata.md5Checksum&&metadata.md5Checksum!==createHash('md5').update(bytes).digest('hex'))throw new DriveManagerError(409,'The original changed during import. Refresh its Drive entry.');
   return {name:metadata.name,mimeType:metadata.mimeType,bytes,sha256,receipt:{verified:true,id:fileId,bytes:bytes.length,sha256,url:metadata.webViewLink||`https://drive.google.com/file/d/${fileId}/view`,parents:metadata.parents||[],verifiedAt:new Date(clock()).toISOString(),method:'drive-original-byte-readback'}};
  }
  async function fileDigest(filePath){
   const sha=createHash('sha256'),md5=createHash('md5');let bytes=0;
   for await(const chunk of createReadStream(filePath)){bytes+=chunk.length;sha.update(chunk);md5.update(chunk);}
   return {sha256:sha.digest('hex'),md5:md5.digest('hex'),bytes};
  }
  async function mirrorFile({projectId,hash,name:filename,mimeType,filePath,bytes,family}){
   if(!/^[A-Za-z0-9_-]{1,100}$/.test(projectId||'')||!/^[a-f0-9]{64}$/.test(hash||'')||typeof filename!=='string'||filename.length<1||filename.length>240||typeof filePath!=='string'||!Number.isSafeInteger(bytes)||bytes<1)throw new DriveManagerError(400,'Invalid derivative file save.');
   const local=await fileDigest(filePath);if(local.bytes!==bytes||local.sha256!==hash)throw new DriveManagerError(409,'Derivative bytes changed before Drive save.');
   const parent=await familyDestination(projectId,family,filename),found=family?await exactFamilyFile(parent,filename):await find(`${marker} and appProperties has { key='sha256' and value='${hash}' } and '${escapeQuery(parent.id)}' in parents`);
   if(found.length>1)throw new DriveManagerError(409,'Duplicate derivative receipts need reconciliation.');
   let item=found.find(x=>x.name===filename);if(found.length&&!item)throw new DriveManagerError(409,'Exact stored filename differs; reconcile the existing bytes instead of making an alias.');
   if(!item){
    const boundary='gsderivative_'+randomBytes(18).toString('hex'),metadata={name:filename,mimeType:mimeType.split(';')[0],parents:[parent.id],appProperties:{gsTool:'GS-TOOL-DERIVATIVE',projectId,sha256:hash,...(family?{gsFamilyRoot:family.rootSha256,familyRelativePath:family.relativePath}:{})}};
    const head=Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),tail=Buffer.from(`\r\n--${boundary}--\r\n`);
    const body=Readable.from((async function*(){yield head;for await(const chunk of createReadStream(filePath))yield chunk;yield tail;})());
    const response=await fetcher('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields='+encodeURIComponent(fields),{method:'POST',headers:{authorization:'Bearer '+await access(auth),'content-type':`multipart/related; boundary=${boundary}`,'content-length':String(head.length+bytes+tail.length)},body,duplex:'half',signal:AbortSignal.timeout(120000)});
    if(!response.ok)throw new DriveManagerError(502,'Drive file save is unconfirmed. Reconcile this exact hash before retrying.');item=await response.json();
   }
   if(!item.id||Number(item.size)!==bytes||item.md5Checksum!==local.md5)throw new DriveManagerError(502,'Drive file metadata has not verified the exact bytes.');
   const response=await fetcher(DRIVE+'files/'+encodeURIComponent(item.id)+'?alt=media',{headers:{authorization:'Bearer '+await access(auth)},signal:AbortSignal.timeout(120000)});if(!response.ok)throw new DriveManagerError(502,'Drive file readback is pending.');
   const check=createHash('sha256');let size=0;for await(const chunk of response.body){size+=chunk.length;check.update(chunk);}
   if(size!==bytes||check.digest('hex')!==hash)throw new DriveManagerError(502,'Drive streamed readback did not match.');
   if(family)item=await verifiedDeliveryMetadata(item,parent,filename);
   return {verified:true,id:item.id,folderId:parent.id,familyRootId:parent.familyRootId||null,bytes:size,sha256:hash,url:item.webViewLink||`https://drive.google.com/file/d/${item.id}/view`,previewUrl:item.webViewLink||null,downloadUrl:item.webContentLink||null,downloadAllowed:item.capabilities?.canDownload??null,trashed:item.trashed??null,recipientDownloadTest:'UNOBSERVED',physicalAndroid:'UNOBSERVED',verifiedAt:new Date(clock()).toISOString(),method:'drive-streamed-byte-readback'};
  }
  async function readOriginalTo(fileId,destinationPath){
   if(!/^[A-Za-z0-9_-]{8,200}$/.test(fileId||'')||typeof destinationPath!=='string')throw new DriveManagerError(400,'Choose a valid original video.');
   const metadata=await google(auth,'files/'+encodeURIComponent(fileId),{parameters:{fields:'id,name,mimeType,size,parents,webViewLink,sha256Checksum,md5Checksum,trashed'}});
   if(metadata.trashed||!metadata.mimeType?.startsWith('video/')||!(Number(metadata.size)>0)||Number(metadata.size)>100*1024*1024)throw new DriveManagerError(400,'Choose an original video up to100MB.');
   const response=await fetcher(DRIVE+'files/'+encodeURIComponent(fileId)+'?alt=media',{headers:{authorization:'Bearer '+await access(auth)},signal:AbortSignal.timeout(120000)});if(!response.ok)throw new DriveManagerError(502,'The original could not be read from Drive.');
   const sha=createHash('sha256'),md5=createHash('md5');let bytes=0;
   const checker=new Transform({transform(chunk,enc,next){bytes+=chunk.length;if(bytes>100*1024*1024)return next(new DriveManagerError(413,'The original exceeds100MB.'));sha.update(chunk);md5.update(chunk);next(null,chunk);}});
   await pipeline(Readable.fromWeb(response.body),checker,createWriteStream(destinationPath,{flags:'wx',mode:0o600}));const sha256=sha.digest('hex'),md5sum=md5.digest('hex');
   if(bytes!==Number(metadata.size)||metadata.sha256Checksum&&metadata.sha256Checksum!==sha256||metadata.md5Checksum&&metadata.md5Checksum!==md5sum)throw new DriveManagerError(409,'The original changed during import. Refresh its Drive entry.');
   return {name:metadata.name,mimeType:metadata.mimeType,bytes,sha256,localPath:destinationPath,receipt:{verified:true,id:fileId,bytes,sha256,url:metadata.webViewLink||`https://drive.google.com/file/d/${fileId}/view`,parents:metadata.parents||[],verifiedAt:new Date(clock()).toISOString(),method:'drive-original-streamed-byte-readback'}};
  }
  async function mirrorFamilyLineage(input){
   const {projectId,hash,name:filename,bytes,family}=input;
   if(filename!=='lineage.json'||family?.relativePath!=='lineage.json'||!Buffer.isBuffer(bytes)||bytes.length>4*1024*1024||createHash('sha256').update(bytes).digest('hex')!==hash)throw new DriveManagerError(400,'Exact family lineage bytes are required.');
   let next;try{next=JSON.parse(bytes.toString('utf8'));}catch{throw new DriveManagerError(400,'Family lineage JSON is invalid.');}
   if(next.rootSha256!==family.rootSha256||next.rootFilename!==family.rootFilename)throw new DriveManagerError(409,'Family lineage root identity changed.');
   const parent=await familyDestination(projectId,family,filename),found=await exactFamilyFile(parent,filename);
   if(!found.length)return mirror({...input,mimeType:'application/json'});
   const item=found[0],response=await fetcher(DRIVE+'files/'+encodeURIComponent(item.id)+'?alt=media',{headers:{authorization:'Bearer '+await access(auth)},signal:AbortSignal.timeout(40000)});
   if(!response.ok)throw new DriveManagerError(502,'Existing family lineage readback is required before update.');
   const prior=Buffer.from(await response.arrayBuffer());if(prior.length>4*1024*1024)throw new DriveManagerError(413,'Existing family lineage is too large.');
   const priorHash=createHash('sha256').update(prior).digest('hex');
   if(priorHash===hash){const current=await verifiedDeliveryMetadata(item,parent,filename);return {verified:true,id:item.id,folderId:parent.id,sha256:hash,bytes:bytes.length,url:current.webViewLink||null,method:'drive-lineage-exact-readback',recipientDownloadTest:'UNOBSERVED',physicalAndroid:'UNOBSERVED'};}
   let old;try{old=JSON.parse(prior.toString());}catch{throw new DriveManagerError(409,'Existing lineage is not the known production record.');}
   if(old.rootSha256!==family.rootSha256||old.rootFilename!==family.rootFilename)throw new DriveManagerError(409,'Do not replace a different production lineage.');
   const historicalName=family.name+'_lineage_'+priorHash.slice(0,16)+'.json';
   await mirror({projectId,hash:priorHash,name:historicalName,mimeType:'application/json',bytes:prior,family:{...family,relativePath:'recipes/'+historicalName}});
   const boundary='gslineage_'+randomBytes(18).toString('hex'),metadata={name:filename,appProperties:{gsTool:'GS-TOOL-DERIVATIVE',projectId,sha256:hash,gsFamilyRoot:family.rootSha256,familyRelativePath:'lineage.json'}};
   const body=Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n`),bytes,Buffer.from(`\r\n--${boundary}--\r\n`)]);
   const saved=await fetcher('https://www.googleapis.com/upload/drive/v3/files/'+encodeURIComponent(item.id)+'?uploadType=multipart&fields='+encodeURIComponent(fields),{method:'PATCH',headers:{authorization:'Bearer '+await access(auth),'content-type':`multipart/related; boundary=${boundary}`,...(response.headers.get('etag')?{'if-match':response.headers.get('etag')}:{})},body,signal:AbortSignal.timeout(60000)});
   if(!saved.ok)throw new DriveManagerError(502,'Family lineage update is uncertain; reconcile the same object before retry.');
   const checkResponse=await fetcher(DRIVE+'files/'+encodeURIComponent(item.id)+'?alt=media',{headers:{authorization:'Bearer '+await access(auth)},signal:AbortSignal.timeout(40000)});if(!checkResponse.ok)throw new DriveManagerError(502,'Updated lineage readback is pending.');
   const check=Buffer.from(await checkResponse.arrayBuffer());if(check.length!==bytes.length||createHash('sha256').update(check).digest('hex')!==hash)throw new DriveManagerError(409,'Family lineage changed concurrently; original and snapshots are preserved.');
   const current=await verifiedDeliveryMetadata(item,parent,filename);return {verified:true,id:item.id,folderId:parent.id,sha256:hash,bytes:bytes.length,url:current.webViewLink||null,method:'drive-lineage-versioned-readback',previousSha256:priorHash,recipientDownloadTest:'UNOBSERVED',physicalAndroid:'UNOBSERVED'};
  }
  return {mirror,readOriginal,mirrorFile,readOriginalTo,mirrorFamilyLineage};
 }
 // Server-internal custody adapter. No HTTP route returns any of these fields.
 // The caller seals this existing session for one fixed private mail-packet purpose.
 function mailPacketCredentials(req) {
  const auth = identity(req);
  if (auth.email !== 'kjiles71@gmail.com') throw new DriveManagerError(403, 'Use the existing primary Drive owner session.');
  const providerExpiresAt = Number.isSafeInteger(auth.providerExpiresAt) ? auth.providerExpiresAt : null;
  if (auth.providerExpiresAt !== undefined && providerExpiresAt === null) throw new DriveManagerError(403, 'The provider grant expiration could not be verified.');
  const expiresAt = Math.min(auth.expires, providerExpiresAt || auth.expires);
  if (expiresAt <= clock()) throw new DriveManagerError(401, 'The existing Drive grant has expired.');
  return {owner: auth.email, refreshToken: auth.refreshToken, expiresAt, originalSessionExpiresAt: auth.expires, providerExpiresAt,
   providerExpiry: providerExpiresAt ? 'PROVIDER_REPORTED' : 'UNKNOWN', sessionHash: createHash('sha256').update(auth.session).digest('hex'),
   clientHash: createHash('sha256').update(clientId).digest('hex')};
 }
 return {route,configured,lyricStore,derivativeStore,mailPacketCredentials};
}
