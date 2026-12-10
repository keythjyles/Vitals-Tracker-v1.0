import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';
import {createYouTubeExecutor, YouTubeExecutionError, YOUTUBE_PROVIDER_TIMEOUT_MS} from './gs-youtube-executor.mjs';

// One management grant supports inventory now and controlled playlist/visibility
// actions later, without a second consent just to remove a read-only bottleneck.
export const YOUTUBE_SCOPE = 'https://www.googleapis.com/auth/youtube.force-ssl';
export const YOUTUBE_TOOL = Object.freeze({name: 'GS YouTube Access', id: 'GS-TOOL-YOUTUBE-ACCESS', version: 2.1});
export const YOUTUBE_STATE_PREFIX = 'gs-youtube.';
const API = 'https://www.googleapis.com/youtube/v3/';
const TOKEN = 'https://oauth2.googleapis.com/token';
const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const COOKIE = '__Host-gs-youtube-state';
const hash = value => createHash('sha256').update(value).digest('hex');
const equal = (a, b) => typeof a === 'string' && typeof b === 'string' &&
 Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class YouTubeError extends Error {
 constructor(status, code) { super(code); this.name = 'YouTubeError'; this.status = status; }
}
const fail = (status, code) => { throw new YouTubeError(status, code); };
const safe = (error, code = 'youtube_unavailable') => error instanceof YouTubeError || error instanceof YouTubeExecutionError ? error : new YouTubeError(502, code);

// Pure previews. These describe exact changes but never call a mutation API or
// equate an OAuth grant with approval of the described operation.
export function previewYouTubeChange(snapshot, change) {
 if (!snapshot?.complete || !snapshot.paginationExhausted) fail(409, 'youtube_snapshot_incomplete');
 if (!/^UC[A-Za-z0-9_-]{22}$/.test(snapshot.channelId || '') || snapshot.channel?.id !== snapshot.channelId) fail(400, 'youtube_snapshot_invalid');
 const ownPlaylist = id => {
  const list = snapshot.playlists?.find(item => item.id === id);
  if (!list || list.snippet?.channelId !== snapshot.channelId) fail(403, 'youtube_playlist_not_owned');
  return list;
 };
 const ownVideo = id => {
  const video = snapshot.videos?.find(item => item.id === id);
  if (!video || video.snippet?.channelId !== snapshot.channelId) fail(403, 'youtube_video_not_owned');
  return video;
 };
 let before, after, target;
 if (change?.type === 'video.visibility') {
  if (!['private', 'unlisted', 'public'].includes(change.privacyStatus)) fail(400, 'youtube_visibility_invalid');
  const video = ownVideo(change.videoId);
  if (video.status?.publishAt) fail(409, 'youtube_scheduled_video_requires_explicit_plan');
  if (!video.etag || !video.status?.privacyStatus) fail(409, 'youtube_snapshot_incomplete');
  target = {videoId: video.id, etag: video.etag};
  before = structuredClone(video.status); after = {...before, privacyStatus: change.privacyStatus};
 } else if (change?.type === 'playlist.add') {
  const list = ownPlaylist(change.playlistId); ownVideo(change.videoId);
  if (!Array.isArray(list.items)) fail(409, 'youtube_snapshot_incomplete');
  before = list.items.map(item => ({itemId: item.id, videoId: item.contentDetails?.videoId}));
  if (before.some(item => item.videoId === change.videoId) && change.allowDuplicate !== true) fail(409, 'youtube_video_already_in_playlist');
  const position = change.position ?? before.length;
  if (!Number.isInteger(position) || position < 0 || position > before.length) fail(400, 'youtube_position_invalid');
  after = [...before]; after.splice(position, 0, {itemId: null, videoId: change.videoId});
  target = {playlistId: list.id, videoId: change.videoId, position, priorOrderHash: hash(JSON.stringify(before))};
 } else if (change?.type === 'playlist.remove') {
  const list = ownPlaylist(change.playlistId);
  if (!Array.isArray(list.items)) fail(409, 'youtube_snapshot_incomplete');
  const item = list.items.find(item => item.id === change.itemId);
  if (!item?.etag) fail(404, 'youtube_playlist_item_missing');
  before = list.items.map(item => ({itemId: item.id, videoId: item.contentDetails?.videoId}));
  after = before.filter(item => item.itemId !== change.itemId);
  target = {playlistId: list.id, itemId: item.id, videoId: item.contentDetails?.videoId, etag: item.etag, priorOrderHash: hash(JSON.stringify(before))};
 } else fail(400, 'youtube_change_not_supported');
 const plan = {schema: 1, channelId: snapshot.channelId, snapshotAt: snapshot.retrievedAt,
  type: change.type, target, before, after, unchanged: JSON.stringify(before) === JSON.stringify(after),
  state: 'preview', requiresApproval: true, executionImplemented: true};
 return {...plan, planHash: hash(JSON.stringify(plan))};
}

// Keep this file outside GitHub and outside the public command ledger. Only sealed
// credentials and sealed PKCE verifiers are persisted; getToken stays server-side.
export function createYouTubeStore(getToken, request = fetch, path = '/Grill Sergeant/YouTube connection.json', {maxBytes = 32768} = {}) {
 if (!Number.isInteger(maxBytes) || maxBytes < 32768 || maxBytes > 1048576) fail(500, 'youtube_storage_limit_invalid');
 async function call(url, options = {}) {
  try {
   return await request(url, {...options, redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: {...options.headers, authorization: 'Bearer ' + await getToken()}});
  } catch { fail(502, 'youtube_storage_unavailable'); }
 }
 async function read(selector = path) {
  const response = await call('https://content.dropboxapi.com/2/files/download', {
   method: 'POST', headers: {'Dropbox-API-Arg': JSON.stringify({path: selector})},
  });
  if (response.status === 409) {
   const body = await response.json().catch(() => ({}));
   if (body.error?.['.tag'] === 'path' && body.error.path?.['.tag'] === 'not_found') return {record: null, rev: null};
  }
  if (!response.ok) fail(502, 'youtube_storage_unavailable');
  try {
   const metadata = JSON.parse(response.headers.get('dropbox-api-result') || '{}');
   const body = await response.text();
   if (Buffer.byteLength(body) > maxBytes || !metadata.rev || metadata.path_lower !== path.toLowerCase() ||
       metadata.size !== Buffer.byteLength(body) || (selector.startsWith('rev:') && metadata.rev !== selector.slice(4))) throw Error();
   return {record: JSON.parse(body), rev: metadata.rev};
  } catch { fail(502, 'youtube_storage_invalid'); }
 }
 async function save(record, rev) {
  const body = JSON.stringify(record);
  if (Buffer.byteLength(body) > maxBytes) fail(413, 'youtube_storage_too_large');
  const response = await call('https://content.dropboxapi.com/2/files/upload', {
   method: 'POST', headers: {'content-type': 'application/octet-stream', 'Dropbox-API-Arg': JSON.stringify({
    path, mode: rev ? {'.tag': 'update', update: rev} : 'add', autorename: false, mute: true, strict_conflict: true,
   })}, body,
  });
  if (response.status === 409) fail(409, 'youtube_storage_conflict');
  if (!response.ok) fail(502, 'youtube_storage_write_unverified');
  const saved = await response.json().catch(() => ({}));
  if (!saved.rev || saved.path_lower !== path.toLowerCase() || saved.size !== Buffer.byteLength(body)) fail(502, 'youtube_storage_write_unverified');
  const check = await read('rev:' + saved.rev);
  if (check.rev !== saved.rev || JSON.stringify(check.record) !== body) fail(502, 'youtube_storage_write_unverified');
  return check.rev;
 }
 return {read, save};
}

export function createYouTubeAccess({key, clientId, clientSecret, expectedChannelId, store, operationStore,
 origin = 'https://gs-previewlock-api.onrender.com', request = fetch, clock = Date.now, maxPages = 1000} = {}) {
 let parsed;
 try { parsed = new URL(origin); } catch { fail(500, 'youtube_origin_invalid'); }
 if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) {
  fail(500, 'youtube_origin_invalid');
 }
 if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 1000) fail(500, 'youtube_page_limit_invalid');
 const configured = Boolean(typeof key === 'string' && key.length >= 32 && clientId && clientSecret &&
  /^UC[A-Za-z0-9_-]{22}$/.test(expectedChannelId || '') && store?.read && store?.save);
 const callback = parsed.origin + '/oauth/google/callback';
 const secret = configured ? createHmac('sha256', clientSecret).update('GS YouTube R1:' + key).digest() : null;
 const aad = Buffer.from('GS YouTube R1:' + clientId + ':' + expectedChannelId);
 let cached = null, refreshing = null;
 const requireConfig = () => { if (!configured) fail(503, 'youtube_configuration_missing'); };
 function seal(value) {
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', secret, iv);
  cipher.setAAD(aad);
  const bytes = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64url');
 }
 function unseal(value) {
  try {
   if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{40,20000}$/.test(value)) throw Error();
   const bytes = Buffer.from(value, 'base64url'), cipher = createDecipheriv('aes-256-gcm', secret, bytes.subarray(0, 12));
   cipher.setAAD(aad); cipher.setAuthTag(bytes.subarray(12, 28));
   return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString());
  } catch { fail(401, 'youtube_authorization_invalid'); }
 }
 async function load() {
  requireConfig();
  let value;
  try { value = await store.read(); } catch (error) { throw safe(error, 'youtube_storage_unavailable'); }
  if (!value || !Object.hasOwn(value, 'rev')) fail(502, 'youtube_storage_invalid');
  if (!value.record) return {record: {schema: 1, channelId: expectedChannelId, connection: null, pending: null}, rev: value.rev};
  if (value.record.schema !== 1 || value.record.channelId !== expectedChannelId) fail(409, 'youtube_storage_channel_mismatch');
  return value;
 }
 async function save(record, rev) {
  try { return await store.save(record, rev); } catch (error) { throw safe(error, 'youtube_storage_write_unverified'); }
 }
 async function exchange(parameters) {
  let response, data;
  try {
   response = await request(TOKEN, {method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
    body: new URLSearchParams({client_id: clientId, client_secret: clientSecret, ...parameters})});
   data = await response.json();
  } catch { fail(502, 'youtube_token_exchange_failed'); }
  if (data.error === 'invalid_grant') fail(401, 'youtube_consent_required');
  if (!response.ok || typeof data.access_token !== 'string' || !data.access_token) fail(502, 'youtube_token_exchange_failed');
  const granted = typeof data.scope === 'string' ? data.scope.split(' ').filter(Boolean) : [];
  if ((parameters.grant_type === 'authorization_code' || data.scope !== undefined) && !granted.includes(YOUTUBE_SCOPE)) fail(403, 'youtube_management_scope_missing');
  if (granted.some(scope => ![YOUTUBE_SCOPE, 'openid', 'email', 'https://www.googleapis.com/auth/userinfo.email'].includes(scope))) fail(403, 'youtube_unexpected_scope');
  const seconds = Number(data.expires_in);
  if (!Number.isFinite(seconds) || seconds <= 0) fail(502, 'youtube_token_response_invalid');
  return {...data, until: clock() + Math.max(0, seconds - 60) * 1000};
 }
 async function api(resource, parameters, accessToken) {
  // Internal allowlist: every YouTube operation is GET; no API origin/URL input.
  if (!['channels', 'videos', 'playlists', 'playlistItems', 'channelSections'].includes(resource)) fail(400, 'youtube_read_resource_invalid');
  const url = new URL(resource, API);
  for (const [name, value] of Object.entries(parameters)) if (value !== undefined && value !== null) url.searchParams.set(name, String(value));
  let response, data;
  try {
   response = await request(url, {method: 'GET', redirect: 'error', headers: {authorization: 'Bearer ' + accessToken}, signal: AbortSignal.timeout(20000)});
   data = await response.json();
  } catch { fail(502, 'youtube_read_failed'); }
  if (!response.ok) {
   const reasons = [...(data.error?.errors || []).map(x => x.reason), ...(data.error?.details || []).map(x => x.reason)];
   if (reasons.some(x => ['accessNotConfigured', 'SERVICE_DISABLED', 'API_DISABLED'].includes(x))) fail(503, 'youtube_api_not_enabled');
   if (reasons.some(x => ['insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT'].includes(x))) fail(403, 'youtube_management_scope_missing');
   if (response.status === 401) fail(401, 'youtube_consent_required');
   if (response.status === 429 || reasons.includes('quotaExceeded')) fail(429, 'youtube_quota_unavailable');
   fail(response.status === 403 ? 403 : 502, 'youtube_read_failed');
  }
  if (!Array.isArray(data.items)) fail(502, 'youtube_response_invalid');
  return data;
 }
 function ownChannel(data) {
  const matches = data.items.filter(item => item.id === expectedChannelId);
  if (matches.length !== 1) fail(403, 'youtube_wrong_channel');
  return matches[0];
 }
 async function token() {
  if (refreshing) return refreshing;
  const work = (async () => {
   const {record, rev} = await load();
   if (!record.connection) fail(401, 'youtube_consent_required');
   const credentials = unseal(record.connection), digest = hash(record.connection);
   if (credentials.channelId !== expectedChannelId || !credentials.refreshToken || !credentials.scopes?.includes(YOUTUBE_SCOPE)) {
    fail(401, 'youtube_authorization_invalid');
   }
   if (cached?.digest === digest && cached.until > clock()) return cached.token;
   const data = await exchange({grant_type: 'refresh_token', refresh_token: credentials.refreshToken});
   let stored = record.connection;
   if (data.refresh_token && data.refresh_token !== credentials.refreshToken) {
    stored = seal({...credentials, refreshToken: data.refresh_token});
    await save({...record, connection: stored}, rev);
   }
   cached = {digest: hash(stored), token: data.access_token, until: data.until};
   return cached.token;
  })();
  refreshing = work;
  try { return await work; } finally { if (refreshing === work) refreshing = null; }
 }
 async function pages(resource, parameters, accessToken) {
  const result = [], seen = new Set(); let pageToken;
  for (let i = 0; i < maxPages; i++) {
   const data = await api(resource, {...parameters, maxResults: 50, pageToken}, accessToken);
   result.push(...data.items);
   if (!data.nextPageToken) return result;
   if (typeof data.nextPageToken !== 'string' || seen.has(data.nextPageToken)) fail(502, 'youtube_pagination_invalid');
   seen.add(data.nextPageToken); pageToken = data.nextPageToken;
  }
  fail(502, 'youtube_pagination_limit');
 }
 async function status() {
  const base = {tool: YOUTUBE_TOOL, configured, channelId: expectedChannelId || null, requestedPermission: 'management',
   implementedOperations: ['inventory.read', 'change.preview', ...(executor.configured ? ['change.authorize', 'change.execute', 'change.reconcile', 'operation.read'] : [])],
   executionConfigured: executor.configured, liveVerified: false};
  if (!configured) return {...base, state: 'configuration_missing', credentialStored: false};
  const {record} = await load();
  if (!record.connection) return {...base, state: 'consent_required', credentialStored: false};
  const credentials = unseal(record.connection);
  if (credentials.channelId !== expectedChannelId || !credentials.refreshToken || !credentials.scopes?.includes(YOUTUBE_SCOPE)) fail(401, 'youtube_authorization_invalid');
  return {...base, state: 'authorization_saved', credentialStored: true, lastVerifiedAt: credentials.verifiedAt};
 }
 async function begin() {
  const {record, rev} = await load(), state = YOUTUBE_STATE_PREFIX + randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  await save({...record, pending: {stateHash: hash(state), issued: clock(), sealed: seal({verifier})}}, rev);
  const query = new URLSearchParams({client_id: clientId, redirect_uri: callback, response_type: 'code',
   scope: YOUTUBE_SCOPE, access_type: 'offline', prompt: 'consent', include_granted_scopes: 'false', state,
   code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256'});
  return {url: AUTHORIZE + '?' + query, state};
 }
 async function finish({state, cookie, code, error} = {}) {
  requireConfig();
  if (!/^gs-youtube\.[A-Za-z0-9_-]{43}$/.test(state || '') || !equal(state, cookie)) fail(400, 'youtube_oauth_state_invalid');
  const {record, rev} = await load(), pending = record.pending, age = clock() - pending?.issued;
  if (!pending || !equal(pending.stateHash, hash(state)) || !Number.isFinite(age) || age < 0 || age > 600000) fail(400, 'youtube_oauth_state_expired');
  const {verifier} = unseal(pending.sealed);
  if (!/^[A-Za-z0-9_-]{43}$/.test(verifier || '')) fail(400, 'youtube_oauth_state_invalid');
  // Durable CAS consumption happens before the non-repeatable code exchange.
  const consumed = {...record, pending: null}, consumedRev = await save(consumed, rev);
  if (error || typeof code !== 'string' || !code || code.length > 4096) fail(400, 'youtube_oauth_canceled');
  const data = await exchange({grant_type: 'authorization_code', redirect_uri: callback, code, code_verifier: verifier});
  if (typeof data.refresh_token !== 'string' || !data.refresh_token) fail(409, 'youtube_offline_grant_missing');
  const channel = ownChannel(await api('channels', {part: 'id,snippet,contentDetails', mine: true, maxResults: 50}, data.access_token));
  const connection = seal({channelId: expectedChannelId, refreshToken: data.refresh_token, scopes: [YOUTUBE_SCOPE], verifiedAt: new Date(clock()).toISOString()});
  await save({...consumed, connection}, consumedRev);
  cached = {digest: hash(connection), token: data.access_token, until: data.until};
  return {channelId: channel.id, title: channel.snippet?.title || null, state: 'authorization_verified'};
 }
 async function performanceInventory() {
  const startedAt=new Date(clock()).toISOString(),accessToken=await token();
  const channel=ownChannel(await api('channels',{part:'id,snippet,contentDetails,statistics',mine:true,maxResults:50},accessToken));
  const uploadsId=channel.contentDetails?.relatedPlaylists?.uploads;
  if(!uploadsId)fail(502,'youtube_uploads_playlist_missing');
  const uploads=await pages('playlistItems',{part:'contentDetails',playlistId:uploadsId},accessToken);
  const ids=[...new Set(uploads.map(x=>x.contentDetails?.videoId).filter(Boolean))],videos=[];
  for(let i=0;i<ids.length;i+=50)videos.push(...(await api('videos',{part:'id,snippet,contentDetails,status,statistics',id:ids.slice(i,i+50).join(','),maxResults:50},accessToken)).items);
  if(videos.some(v=>v.snippet?.channelId!==expectedChannelId))fail(403,'youtube_inventory_channel_mismatch');
  return {schema:1,channelId:expectedChannelId,channel,videos,startedAt,retrievedAt:new Date(clock()).toISOString(),requestCount:1+Math.ceil(uploads.length/50)+Math.ceil(ids.length/50)};
 }
 async function inventory() {
  const startedAt = new Date(clock()).toISOString(), accessToken = await token();
  const channel = ownChannel(await api('channels', {part: 'id,snippet,contentDetails,statistics,status', mine: true, maxResults: 50}, accessToken));
  const uploadsId = channel.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsId) fail(502, 'youtube_uploads_playlist_missing');
  const uploads = await pages('playlistItems', {part: 'id,snippet,contentDetails,status', playlistId: uploadsId}, accessToken);
  const videoIds = [...new Set(uploads.map(item => item.contentDetails?.videoId).filter(Boolean))], videos = [];
  for (let i = 0; i < videoIds.length; i += 50) {
   videos.push(...(await api('videos', {part: 'id,snippet,contentDetails,status,statistics', id: videoIds.slice(i, i + 50).join(','), maxResults: 50}, accessToken)).items);
  }
  if (videos.some(video => video.snippet?.channelId !== expectedChannelId || !videoIds.includes(video.id))) fail(403, 'youtube_inventory_channel_mismatch');
  if (new Set(videos.map(video => video.id)).size !== videos.length) fail(502, 'youtube_response_invalid');
  const playlists = await pages('playlists', {part: 'id,snippet,contentDetails,status', mine: true}, accessToken);
  if (playlists.some(list => list.snippet?.channelId !== expectedChannelId)) fail(403, 'youtube_inventory_channel_mismatch');
  const withItems = [];
  for (const playlist of playlists) {
   const items = await pages('playlistItems', {part: 'id,snippet,contentDetails,status', playlistId: playlist.id}, accessToken);
   const counts = new Map(); for (const item of items) { const id = item.contentDetails?.videoId; if (id) counts.set(id, (counts.get(id) || 0) + 1); }
   withItems.push({...playlist, items, duplicateVideoIds: [...counts].filter(([, n]) => n > 1).map(([id]) => id)});
  }
  const sections = await api('channelSections', {part: 'id,snippet,contentDetails', channelId: expectedChannelId}, accessToken);
  const resolved = new Set(videos.map(video => video.id));
  const missingVideoIds = videoIds.filter(id => !resolved.has(id));
  const unresolvedUploadItemIds = uploads.filter(item => !item.contentDetails?.videoId).map(item => item.id);
  return {schema: 1, tool: YOUTUBE_TOOL, channelId: expectedChannelId, startedAt, retrievedAt: new Date(clock()).toISOString(),
   complete: missingVideoIds.length === 0 && unresolvedUploadItemIds.length === 0, paginationExhausted: true,
   channel, uploads, videos, playlists: withItems, sections: sections.items, missingVideoIds, unresolvedUploadItemIds};
 }
 async function mutate(plan, {dispatchDeadlineAt, authorizationExpiresAt} = {}) {
  let resource, method, parameters, body;
  const headers = {};
  if (plan.type === 'video.visibility') {
   const writable = new Set(['privacyStatus', 'license', 'embeddable', 'publicStatsViewable', 'selfDeclaredMadeForKids', 'containsSyntheticMedia']);
   const readOnly = new Set(['uploadStatus', 'failureReason', 'rejectionReason', 'madeForKids']);
   if (Object.keys(plan.after).some(name => !writable.has(name) && !readOnly.has(name))) {
    throw new YouTubeExecutionError(409, 'youtube_status_fields_unhandled');
   }
   resource = 'videos'; method = 'PUT'; parameters = {part: 'status'};
   body = {id: plan.target.videoId, status: Object.fromEntries(Object.entries(plan.after).filter(([name]) => writable.has(name)))};
   headers['if-match'] = plan.target.etag;
  } else if (plan.type === 'playlist.add') {
   resource = 'playlistItems'; method = 'POST'; parameters = {part: 'snippet'};
   body = {snippet: {playlistId: plan.target.playlistId, position: plan.target.position,
    resourceId: {kind: 'youtube#video', videoId: plan.target.videoId}}};
  } else if (plan.type === 'playlist.remove') {
   resource = 'playlistItems'; method = 'DELETE'; parameters = {id: plan.target.itemId}; headers['if-match'] = plan.target.etag;
  } else throw new YouTubeExecutionError(400, 'youtube_change_not_supported');
  let accessToken;
  try { accessToken = await token(); }
  catch (error) { throw new YouTubeExecutionError(safe(error).status, safe(error).message); }
  const url = new URL(resource, API);
  for (const [name, value] of Object.entries(parameters)) url.searchParams.set(name, value);
  const init = {method, redirect: 'error', signal: AbortSignal.timeout(YOUTUBE_PROVIDER_TIMEOUT_MS),
   headers: {...headers, authorization: 'Bearer ' + accessToken, ...(body ? {'content-type': 'application/json'} : {})},
   ...(body ? {body: JSON.stringify(body)} : {})};
  // Token refresh/storage can await network I/O. Check again at the actual
  // dispatch boundary, not just before inventory or durable reservation.
  if (!Number.isFinite(Date.parse(authorizationExpiresAt)) || clock() >= Date.parse(authorizationExpiresAt)) {
   throw new YouTubeExecutionError(403, 'youtube_authorization_expired');
  }
  if (!Number.isFinite(Date.parse(dispatchDeadlineAt)) || clock() >= Date.parse(dispatchDeadlineAt)) {
   throw new YouTubeExecutionError(409, 'youtube_dispatch_window_expired');
  }
  let response;
  try {
   response = await request(url, init);
  } catch { throw new YouTubeExecutionError(502, 'youtube_mutation_unknown', true); }
  if (!response.ok) {
   const uncertain = response.status >= 500 || response.status === 408;
   throw new YouTubeExecutionError(response.status === 412 ? 409 : response.status === 429 ? 429 : 502,
    response.status === 412 ? 'youtube_provider_state_changed' : response.status === 429 ? 'youtube_quota_unavailable' :
     uncertain ? 'youtube_mutation_unknown' : 'youtube_mutation_rejected', uncertain);
  }
  if (method === 'DELETE') return {httpStatus: response.status, itemId: plan.target.itemId};
  let data;
  try { data = await response.json(); }
  catch { throw new YouTubeExecutionError(502, 'youtube_mutation_unknown', true); }
  if (typeof data.id !== 'string' || !data.id || resource === 'videos' && data.id !== plan.target.videoId ||
      resource === 'playlistItems' && (data.snippet?.playlistId !== plan.target.playlistId || data.snippet?.resourceId?.videoId !== plan.target.videoId)) {
   throw new YouTubeExecutionError(502, 'youtube_mutation_unknown', true);
  }
  return {httpStatus: response.status, id: data.id, ...(typeof data.etag === 'string' ? {etag: data.etag} : {})};
 }
 const preview = async change => previewYouTubeChange(await inventory(), change);
 const executor = createYouTubeExecutor({channelId: expectedChannelId, store: operationStore, inventory, preview: previewYouTubeChange, mutate, clock});
 return {configured, origin: parsed.origin, callback, status, begin, finish, inventory, performanceInventory, preview,
  authorize: executor.authorize, execute: executor.execute, reconcile: executor.reconcile, operation: executor.operation};
}

export function createYouTubeRoute({access, authenticate}) {
 const headers = {'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff'};
 const stateCookie = (value, seconds) => `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; Secure; HttpOnly; SameSite=Lax`;
 const callbackErrors = new Set(['youtube_api_not_enabled', 'youtube_wrong_channel', 'youtube_management_scope_missing',
  'youtube_unexpected_scope', 'youtube_offline_grant_missing', 'youtube_oauth_state_invalid', 'youtube_oauth_state_expired',
  'youtube_oauth_canceled', 'youtube_consent_required', 'youtube_quota_unavailable', 'youtube_storage_conflict',
  'youtube_storage_unavailable', 'youtube_storage_invalid', 'youtube_storage_write_unverified']);
 const returnToCommand = (res, result) => {
  res.writeHead(303, {...headers, location: '/command/?youtube=' + result, 'set-cookie': stateCookie('', 0)});
  res.end(); return true;
 };
 const json = (res, status, data, extra = {}) => {
  res.writeHead(status, {...headers, 'content-type': 'application/json; charset=utf-8', ...extra}); res.end(JSON.stringify(data)); return true;
 };
 const readAllowed = actor => actor?.kind === 'owner' || actor?.kind === 'worker' && actor.scopes?.includes('youtube.read');
 return async function route(req, res, url) {
  const path = url.pathname, callback = path === '/oauth/google/callback' && url.searchParams.get('state')?.startsWith(YOUTUBE_STATE_PREFIX);
  if (!path.startsWith('/api/gs-youtube/') && !callback) return false;
  try {
   if (callback) {
    if (req.method !== 'GET') return json(res, 405, {error: 'method_not_allowed'}, {allow: 'GET'});
    const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map(v => v.trim().split(/=(.*)/s)).filter(v => v.length > 1));
    try {
     await access.finish({state: url.searchParams.get('state'), cookie: cookies[COOKIE], code: url.searchParams.get('code'), error: url.searchParams.get('error')});
     return returnToCommand(res, 'connected');
    } catch (error) {
     const e = safe(error);
     // Fixed local redirects remove one-time codes/state from the address bar.
     // Only known classifications survive; no provider text or credentials do.
     return returnToCommand(res, callbackErrors.has(e.message) ? e.message : 'youtube_authorization_failed');
    }
   }
   const actor = await authenticate(req);
   if (!actor) return json(res, 401, {error: 'unauthorized'});
   if (path === '/api/gs-youtube/connect' && req.method === 'POST') {
    if (actor.kind !== 'owner') return json(res, 403, {error: 'owner_required'});
    if (actor.auth !== 'bearer' && (req.headers.origin !== access.origin || req.headers['x-gs-command'] !== '1')) return json(res, 403, {error: 'origin_denied'});
    const result = await access.begin();
    return json(res, 200, {authorizationUrl: result.url, tool: YOUTUBE_TOOL}, {'set-cookie': stateCookie(result.state, 600)});
   }
   if (path === '/api/gs-youtube/connect') return json(res, 405, {error: 'method_not_allowed'}, {allow: 'POST'});
   if (['/api/gs-youtube/authorize', '/api/gs-youtube/execute', '/api/gs-youtube/reconcile'].includes(path)) {
    if (req.method !== 'POST') return json(res, 405, {error: 'method_not_allowed'}, {allow: 'POST'});
    if (actor.kind !== 'owner') return json(res, 403, {error: 'youtube_owner_authorization_required'});
    if (actor.auth !== 'bearer' && (req.headers.origin !== access.origin || req.headers['x-gs-command'] !== '1')) return json(res, 403, {error: 'origin_denied'});
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return json(res, 415, {error: 'json_required'});
    let body = '', input;
    for await (const chunk of req) { body += chunk.toString(); if (Buffer.byteLength(body) > 65536) return json(res, 413, {error: 'request_too_large'}); }
    try { input = JSON.parse(body); } catch { return json(res, 400, {error: 'invalid_json'}); }
    const result = await access[path.split('/').at(-1)](input, actor);
    return json(res, result.reconciliationRequired || result.operation.status === 'UNKNOWN' ? 409 : 200, result);
   }
   if (path === '/api/gs-youtube/operation') {
    if (req.method !== 'GET') return json(res, 405, {error: 'method_not_allowed'}, {allow: 'GET'});
    if (actor.kind !== 'owner') return json(res, 403, {error: 'youtube_owner_authorization_required'});
    return json(res, 200, await access.operation(url.searchParams.get('id'), actor));
   }
   if (path === '/api/gs-youtube/preview' && req.method === 'POST') {
    if (!readAllowed(actor)) return json(res, 403, {error: 'youtube_scope_denied'});
    if (actor.auth !== 'bearer' && (req.headers.origin !== access.origin || req.headers['x-gs-command'] !== '1')) return json(res, 403, {error: 'origin_denied'});
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) return json(res, 415, {error: 'json_required'});
    let body = '', input;
    for await (const chunk of req) { body += chunk.toString(); if (Buffer.byteLength(body) > 16384) return json(res, 413, {error: 'request_too_large'}); }
    try { input = JSON.parse(body); } catch { return json(res, 400, {error: 'invalid_json'}); }
    return json(res, 200, await access.preview(input));
   }
   if (path === '/api/gs-youtube/preview') return json(res, 405, {error: 'method_not_allowed'}, {allow: 'POST'});
   if (req.method !== 'GET') return json(res, 405, {error: 'method_not_allowed'}, {allow: 'GET'});
   if (!readAllowed(actor)) return json(res, 403, {error: 'youtube_scope_denied'});
   if (path === '/api/gs-youtube/status') return json(res, 200, await access.status());
   if (path === '/api/gs-youtube/inventory') return json(res, 200, await access.inventory());
   return json(res, 404, {error: 'not_found'});
  } catch (error) { const e = safe(error); return json(res, e.status, {error: e.message}); }
 };
}
