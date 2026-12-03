import {createHash} from 'node:crypto';
import {contentHash, dropboxClient} from './audio-store.mjs';
import {validateBlueprint} from '../../tools/composition-planner/blueprint.js';

// A recipe-only project store. Media bytes and renderer/provider credentials never
// enter this record. The existing service owner authentication remains required.
export const COMPOSITION_ROOT = '/Grill Sergeant/Composition Blueprints';
export const COMPOSITION_ENDPOINT = '/api/composition-blueprint';
export const COMPOSITION_UI_URI = 'ui://gs/composition-planner/r1.html';
export const MAX_COMPOSITION_BYTES = 256 * 1024;
const MAX_VERSIONS = 512;
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{2,95}$/;
const REQUEST = /^[A-Za-z0-9][A-Za-z0-9_-]{15,99}$/;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const stable = value => Array.isArray(value) ? '[' + value.map(stable).join(',') + ']'
 : object(value) ? '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}'
 : JSON.stringify(value);
const digest = value => createHash('sha256').update(stable(value)).digest('hex');
const fail = (status, code) => { throw Object.assign(new Error(code), {status, code}); };
const rootPath = id => COMPOSITION_ROOT + '/' + id;
const headPath = id => rootPath(id) + '/current.json';
const snapshotPath = (id, requestId) => rootPath(id) + '/versions/' + requestId + '.json';

function safeJson(value, depth = 0) {
 if (depth > 18) fail(400, 'recipe_too_deep');
 if (value === null || typeof value === 'boolean') return;
 if (typeof value === 'number') { if (!Number.isFinite(value)) fail(400, 'recipe_nonfinite_number'); return; }
 if (typeof value === 'string') {
  if (/^(?:blob:|data:|file:|javascript:)/i.test(value)) fail(400, 'transient_media_reference');
  if (/^https?:\/\//i.test(value)) {
   let url; try { url = new URL(value); } catch { fail(400, 'invalid_media_url'); }
   if (url.protocol !== 'https:' || url.username || url.password) fail(400, 'unsafe_media_url');
   if ([...url.searchParams.keys()].some(key => /(?:token|secret|signature|credential|authorization|api.?key|x-amz|x-goog)|^(?:sig|key)$/i.test(key))) fail(400, 'credential_media_url');
  }
  return;
 }
 if (Array.isArray(value)) { if (value.length > 512) fail(400, 'recipe_array_too_large'); for (const item of value) safeJson(item, depth + 1); return; }
 if (!object(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail(400, 'invalid_recipe_json');
 for (const [key, item] of Object.entries(value)) {
  if (['__proto__', 'prototype', 'constructor'].includes(key) || /^(?:authorization|token|access_?token|refresh_?token|api_?key|password|secret|credentials|signature)$/i.test(key)) fail(400, 'forbidden_recipe_field');
  safeJson(item, depth + 1);
 }
}

export function validateCompositionRequest(input) {
 if (!object(input) || !ID.test(input.id || '') || !REQUEST.test(input.requestId || '') ||
     !['draft', 'handoff'].includes(input.intent) ||
     !(input.expectedRevision === null || typeof input.expectedRevision === 'string' && /^[A-Za-z0-9_-]{1,160}$/.test(input.expectedRevision))) fail(400, 'invalid_composition_request');
 safeJson(input.blueprint);
 if (input.blueprint?.id !== input.id || input.blueprint?.schema !== 'GS-Composition-Blueprint-1') fail(400, 'composition_identity_mismatch');
 const bytes = Buffer.byteLength(stable(input.blueprint));
 if (bytes > MAX_COMPOSITION_BYTES) fail(413, 'composition_recipe_too_large');
 const validation = validateBlueprint(input.blueprint, {requireSourceIdentity: true});
 if (!validation.valid) fail(400, 'invalid_composition_recipe');
 if (input.intent === 'handoff' && !validation.ready) fail(409, 'composition_sources_unresolved');
 return {id: input.id, requestId: input.requestId, expectedRevision: input.expectedRevision,
  intent: input.intent, blueprint: structuredClone(input.blueprint), validation};
}

function assertHead(data, id) {
 if (data?.schema !== 'GS-Composition-Record-1' || data.id !== id || !Number.isSafeInteger(data.version) || data.version < 1 ||
     !Array.isArray(data.history) || data.history.length !== data.version || data.history.length > MAX_VERSIONS ||
     !REQUEST.test(data.currentRequestId || '') || data.blueprint?.id !== id ||
     digest(data.blueprint) !== data.sha256 || !data.history.some(entry => entry.requestId === data.currentRequestId && entry.version === data.version && entry.sha256 === data.sha256)) fail(502, 'composition_record_invalid');
 return data;
}

async function verifiedRead(db, path) {
 const saved = await db.read(path);
 if (!saved) return null;
 const bytes = Buffer.from(stable(saved.data)), meta = await db.meta(path);
 if (!saved.rev || !meta?.id || meta.rev !== saved.rev || meta.size !== bytes.length || meta.content_hash !== contentHash(bytes)) fail(502, 'composition_readback_unverified');
 return saved;
}

async function writeVerified(db, path, data, revision) {
 const bytes = Buffer.from(stable(data));
 let failure;
 try { await db.write(path, bytes, revision); }
 catch (error) { failure = error; }
 // A response can be lost after a write. Reconcile the exact saved bytes before
 // reporting uncertainty; never dispatch a second write from this helper.
 const saved = await verifiedRead(db, path);
 if (saved && stable(saved.data) === stable(data)) return saved;
 if (failure?.status === 409) fail(409, 'composition_revision_conflict');
 fail(502, 'composition_save_unverified');
}

function result(snapshot, revision, currentRevision, idempotent = false) {
 return {id: snapshot.id, requestId: snapshot.requestId, version: snapshot.version,
  revision, currentRevision, sha256: snapshot.sha256, persisted: true, verified: true, idempotent,
  blueprint: snapshot.blueprint, intent: snapshot.intent, handoff: snapshot.handoff,
  sourceVerification: 'references_only', renderStatus: 'not_requested',
  driveMirrorStatus: 'not_requested'};
}

export async function getCompositionBlueprint(db, id, requestId = null) {
 if (!ID.test(id || '') || requestId !== null && !REQUEST.test(requestId)) fail(400, 'invalid_composition_identity');
 const current = await verifiedRead(db, headPath(id));
 if (!current) return {id, blueprint: null, revision: null, version: 0, persisted: false};
 const head = assertHead(current.data, id), selectedId = requestId || head.currentRequestId;
 const history = head.history.find(entry => entry.requestId === selectedId);
 if (!history) fail(404, 'composition_version_not_found');
 const saved = await verifiedRead(db, snapshotPath(id, selectedId));
 if (!saved || saved.data?.schema !== 'GS-Composition-Snapshot-1' || saved.data.requestId !== selectedId || saved.data.sha256 !== history.sha256 ||
     digest(saved.data.blueprint) !== history.sha256 || saved.data.version !== history.version) fail(502, 'composition_snapshot_invalid');
 return result(saved.data, current.rev, current.rev);
}

export async function saveCompositionBlueprint(db, raw, {actor = 'owner', clock = () => new Date().toISOString()} = {}) {
 const input = validateCompositionRequest(raw), requestHash = digest({intent: input.intent, blueprint: input.blueprint});
 const current = await verifiedRead(db, headPath(input.id));
 const head = current ? assertHead(current.data, input.id) : null;
 const prior = head?.history.find(entry => entry.requestId === input.requestId);
 if (prior) {
  if (prior.requestHash !== requestHash) fail(409, 'composition_request_id_conflict');
  const saved = await getCompositionBlueprint(db, input.id, input.requestId);
  return {...saved, idempotent: true};
 }
 if ((current?.rev || null) !== input.expectedRevision) fail(409, 'composition_revision_conflict');
 if ((head?.history.length || 0) >= MAX_VERSIONS) fail(409, 'composition_history_full');
 const sha256 = digest(input.blueprint), version = (head?.version || 0) + 1;
 const path = snapshotPath(input.id, input.requestId);
 let snapshot = (await verifiedRead(db, path))?.data;
 if (snapshot) {
  if (snapshot.requestHash !== requestHash || snapshot.baseRevision !== input.expectedRevision || snapshot.version !== version || snapshot.id !== input.id) fail(409, 'composition_request_id_conflict');
 } else {
  const at = clock();
  if (!Number.isFinite(Date.parse(at)) || typeof actor !== 'string' || !actor || actor.length > 150) fail(500, 'invalid_composition_context');
  snapshot = {schema: 'GS-Composition-Snapshot-1', id: input.id, requestId: input.requestId, requestHash,
   baseRevision: input.expectedRevision, version, at, actor, sha256, blueprint: input.blueprint, intent: input.intent,
   handoff: input.intent === 'handoff' ? {schema: 'GS-Composition-Handoff-1', id: input.requestId, projectId: input.id,
    version, blueprintSha256: sha256, status: 'recipe_ready', sourceVerification: 'references_only',
    instruction: 'Resolve and hash-check every original asset, render this exact recipe, independently review and return the render receipt. This record does not authorize publication or spending.'} : null};
  await db.folder(COMPOSITION_ROOT); await db.folder(rootPath(input.id)); await db.folder(rootPath(input.id) + '/versions');
  await writeVerified(db, path, snapshot);
 }
 const next = {schema: 'GS-Composition-Record-1', id: input.id, version, currentRequestId: input.requestId,
  sha256, blueprint: input.blueprint, updatedAt: snapshot.at,
  history: [...(head?.history || []), {requestId: input.requestId, requestHash, version, sha256, at: snapshot.at, actor: snapshot.actor, intent: input.intent}]};
 const saved = await writeVerified(db, headPath(input.id), next, current?.rev);
 return result(snapshot, saved.rev, saved.rev);
}

async function body(req) {
 const chunks = []; let size = 0;
 for await (const chunk of req) { size += Buffer.byteLength(chunk); if (size > MAX_COMPOSITION_BYTES + 4096) fail(413, 'composition_request_too_large'); chunks.push(Buffer.from(chunk)); }
 try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(400, 'invalid_composition_json'); }
}

export function createCompositionPlannerRoute({authenticate, getToken, store, clock, allowedOrigins = ['https://gs-previewlock-api.onrender.com', 'https://keythjyles.github.io']} = {}) {
 if (typeof authenticate !== 'function' || !store && typeof getToken !== 'function') throw new TypeError('Composition route requires existing private authentication and storage');
 return async (req, res, url) => {
  if (url.pathname !== COMPOSITION_ENDPOINT) return false;
  const send = (status, data) => { res.writeHead(status, {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
   'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'vary': 'Origin',
   ...(allowedOrigins.includes(req.headers.origin) ? {'access-control-allow-origin': req.headers.origin, 'access-control-allow-credentials': 'true'} : {})}); res.end(JSON.stringify(data)); return true; };
  try {
   if (req.headers.origin && !allowedOrigins.includes(req.headers.origin)) return send(403, {error: 'composition_origin_denied'});
   const principal = await authenticate(req);
   // Existing board worker read/write scopes are not media-account authority.
   if (principal?.kind !== 'owner') return send(401, {error: 'composition_owner_auth_required'});
   if (!['GET', 'POST'].includes(req.method)) return send(405, {error: 'composition_method_not_allowed'});
   const db = store || dropboxClient(await getToken());
   if (req.method === 'GET') return send(200, await getCompositionBlueprint(db, url.searchParams.get('id'), url.searchParams.get('requestId')));
   return send(200, await saveCompositionBlueprint(db, await body(req), {actor: 'owner', clock}));
  } catch (error) { return send([400, 404, 409, 413].includes(error.status) ? error.status : 502,
   {error: [400, 404, 409, 413].includes(error.status) ? error.code : 'composition_storage_unavailable'}); }
 };
}

export function compositionPlannerMcpTools() {
 const id = {type: 'string', pattern: ID.source};
 return [
  {name: 'composition_read_blueprint', description: 'Read the owner’s exact saved composition recipe. This does not render or publish media.',
   inputSchema: {type: 'object', required: ['id'], properties: {id, requestId: {type: 'string', pattern: REQUEST.source}}, additionalProperties: false},
   annotations: {readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false},
   _meta: {ui: {resourceUri: COMPOSITION_UI_URI, visibility: ['model', 'app']}, 'openai/outputTemplate': COMPOSITION_UI_URI}},
  {name: 'composition_save_blueprint', description: 'Save a versioned owner composition recipe or handoff. Reconcile the same requestId after uncertain delivery. No rendering, publication or spending is performed.',
   inputSchema: {type: 'object', required: ['id', 'requestId', 'expectedRevision', 'intent', 'blueprint'], properties: {id,
    requestId: {type: 'string', pattern: REQUEST.source}, expectedRevision: {type: ['string', 'null']}, intent: {enum: ['draft', 'handoff']}, blueprint: {type: 'object'}}, additionalProperties: false},
   annotations: {readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false},
   _meta: {ui: {visibility: ['model', 'app']}, 'openai/widgetAccessible': true}}
 ];
}

// Deliberately not registered or exposed as an unauthenticated HTTP endpoint.
// A future supported MCP connection can reuse the exact same store and owner
// authentication. Microphone is requested, never represented as granted.
export function createCompositionPlannerMcpAdapter({authenticate, store, getToken, resourceHtml, clock} = {}) {
 if (typeof authenticate !== 'function' || !store && typeof getToken !== 'function' || typeof resourceHtml !== 'string') throw new TypeError('MCP adapter requires explicit owner auth, store and self-contained UI');
 return async (message, request) => {
  if ((await authenticate(request))?.kind !== 'owner') fail(401, 'composition_owner_auth_required');
  if (!object(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') return {jsonrpc: '2.0', id: message?.id ?? null, error: {code: -32600, message: 'Invalid request'}};
  if (message.method === 'notifications/initialized') return null;
  const reply = result => ({jsonrpc: '2.0', id: message.id ?? null, result});
  if (message.method === 'initialize') return reply({protocolVersion: '2025-06-18', capabilities: {tools: {}, resources: {}}, serverInfo: {name: 'gs-composition-planner', version: '1.0.0'}});
  if (message.method === 'ping') return reply({});
  if (message.method === 'tools/list') return reply({tools: compositionPlannerMcpTools()});
  if (message.method === 'resources/list') return reply({resources: [{uri: COMPOSITION_UI_URI, name: 'GS composition planner', mimeType: 'text/html;profile=mcp-app'}]});
  if (message.method === 'resources/read') {
   if (message.params?.uri !== COMPOSITION_UI_URI) return {jsonrpc: '2.0', id: message.id ?? null, error: {code: -32602, message: 'Unknown UI resource'}};
   return reply({contents: [{uri: COMPOSITION_UI_URI, mimeType: 'text/html;profile=mcp-app', text: resourceHtml,
    _meta: {ui: {permissions: {microphone: {}}, csp: {connectDomains: [], resourceDomains: []}, prefersBorder: false}}}]});
  }
  if (message.method !== 'tools/call') return {jsonrpc: '2.0', id: message.id ?? null, error: {code: -32601, message: 'Method not found'}};
  try {
   const db = store || dropboxClient(await getToken()), args = message.params?.arguments;
   let data;
   if (message.params?.name === 'composition_read_blueprint') data = await getCompositionBlueprint(db, args?.id, args?.requestId ?? null);
   else if (message.params?.name === 'composition_save_blueprint') data = await saveCompositionBlueprint(db, args, {actor: 'owner', clock});
   else return {jsonrpc: '2.0', id: message.id ?? null, error: {code: -32602, message: 'Unknown composition tool'}};
   return reply({content: [{type: 'text', text: 'Composition recipe ' + (data.persisted ? 'verified.' : 'not yet saved.')}], structuredContent: data});
  } catch (error) { return reply({isError: true, content: [{type: 'text', text: [400, 404, 409, 413].includes(error.status) ? error.code : 'composition_storage_unavailable'}]}); }
 };
}
