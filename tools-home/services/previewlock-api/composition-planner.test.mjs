import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {contentHash} from './audio-store.mjs';
import {COMPOSITION_ROOT, COMPOSITION_UI_URI, createCompositionPlannerRoute, createCompositionPlannerMcpAdapter,
 getCompositionBlueprint, saveCompositionBlueprint, validateCompositionRequest} from './composition-planner.mjs';

const clock = () => '2026-12-03T18:25:00.000Z';
function fixture() {
 return {schema: 'GS-Composition-Blueprint-1', id: 'composition-test', title: 'Fixture', revision: 1,
  output: {width: 1080, height: 1920, fps: 25, duration: null},
  assets: [{id: 'music-source', type: 'audio', name: 'test.wav', mime: 'audio/wav', bytes: 1024,
   sha256: 'a'.repeat(64), duration: 12, reference: {provider: 'dropbox', path: '/Grill Sergeant/Test/test.wav'}}],
  layers: [{id: 'music-placement', assetId: 'music-source', type: 'audio', name: 'Music', enabled: true,
   start: 2, duration: null, sourceIn: 3, sourceOut: 8, rate: 1, gain: 0.3, muted: false, solo: false,
   fadeIn: 0.25, fadeOut: 0.5, geometry: {x: 0.5, y: 0.5, width: 1, height: null, scale: 1,
    rotation: 0, opacity: 1, fit: 'contain'}, text: {value: '', color: '#ffffff', fontSize: 0.06,
     fontFamily: 'sans-serif', align: 'center', weight: 500}}]};
}
const input = (blueprint = fixture(), extra = {}) => ({id: blueprint.id, requestId: 'composition-request-0001',
 expectedRevision: null, intent: 'draft', blueprint, ...extra});
function memoryStore() {
 const files = new Map(), folders = new Set(); let sequence = 0, writes = 0, loseNextResponse = false, corruptRead = false;
 const meta = (path, row) => row && {id: 'id:' + path, rev: row.rev, size: row.bytes.length, content_hash: contentHash(row.bytes), path_display: path};
 return {files, folders, get writes() { return writes; }, loseResponse(pathSuffix = true) { loseNextResponse = pathSuffix; }, corrupt(value = true) { corruptRead = value; },
  async folder(path) { folders.add(path); },
  async read(path) { const row = files.get(path); return row ? {data: corruptRead ? {...JSON.parse(row.bytes), changed: true} : JSON.parse(row.bytes), rev: row.rev} : null; },
  async meta(path) { return meta(path, files.get(path)); },
  async write(path, bytes, rev) {
   const row = files.get(path);
   if (row ? row.rev !== rev : rev !== undefined) throw Object.assign(new Error('conflict'), {status: 409});
   const saved = {bytes: Buffer.from(bytes), rev: 'rev-' + ++sequence}; files.set(path, saved); writes++;
   if (loseNextResponse === true || typeof loseNextResponse === 'string' && path.endsWith(loseNextResponse)) { loseNextResponse = false; throw Error('lost-response'); }
   return meta(path, saved);
  }
 };
}
async function routeCall(route, {method = 'GET', query = '?id=composition-test', value, principal = 'owner', origin = 'https://gs-previewlock-api.onrender.com'} = {}) {
 const req = Readable.from(value === undefined ? [] : [Buffer.from(typeof value === 'string' ? value : JSON.stringify(value))]);
 Object.assign(req, {method, headers: {origin}, principal});
 const response = {writeHead(status, headers) { this.status = status; this.headers = headers; }, end(value) { this.data = value ? JSON.parse(value) : null; }};
 const handled = await route(req, response, new URL('/api/composition-blueprint' + query, 'https://gs-previewlock-api.onrender.com'));
 return {handled, ...response};
}

test('recipe save verifies provider bytes plus readback, preserving exact source clocks and blank OUT', async () => {
 const db = memoryStore(), blueprint = fixture(); blueprint.layers[0].sourceOut = null;
 const saved = await saveCompositionBlueprint(db, input(blueprint), {clock});
 assert.equal(saved.persisted, true); assert.equal(saved.verified, true); assert.equal(saved.version, 1);
 assert.equal(saved.renderStatus, 'not_requested'); assert.equal(saved.sourceVerification, 'references_only');
 assert.equal(saved.driveMirrorStatus, 'not_requested'); assert.deepEqual(saved.blueprint, blueprint);
 assert.deepEqual((await getCompositionBlueprint(db, blueprint.id)).blueprint, blueprint);
 assert.equal(db.writes, 2); assert.equal(db.folders.has(COMPOSITION_ROOT), true);
});

test('same request after lost provider response reconciles once and never duplicates a save', async () => {
 const db = memoryStore(); db.loseResponse();
 const saved = await saveCompositionBlueprint(db, input(), {clock});
 const again = await saveCompositionBlueprint(db, input(), {clock});
 assert.equal(again.idempotent, true); assert.equal(again.sha256, saved.sha256); assert.equal(db.writes, 2);
 await assert.rejects(saveCompositionBlueprint(db, input({...fixture(), title: 'changed'}), {clock}), /request_id_conflict/);
});

test('lost head-write response is verified from the exact committed current version', async () => {
 const db = memoryStore(); db.loseResponse('/current.json');
 const saved = await saveCompositionBlueprint(db, input(), {clock});
 assert.equal(saved.verified, true); assert.equal(saved.version, 1); assert.equal(db.writes, 2);
 assert.equal((await saveCompositionBlueprint(db, input(), {clock})).idempotent, true);
 assert.equal(db.writes, 2);
});

test('stale revisions fail and retained versions can be retrieved without restoring older current state', async () => {
 const db = memoryStore(), first = await saveCompositionBlueprint(db, input(), {clock});
 const revised = fixture(); revised.layers[0].gain = 0.6;
 await assert.rejects(saveCompositionBlueprint(db, input(revised, {requestId: 'composition-request-0002'}), {clock}), /revision_conflict/);
 const second = await saveCompositionBlueprint(db, input(revised, {requestId: 'composition-request-0002', expectedRevision: first.revision}), {clock});
 assert.equal(second.version, 2);
 const old = await getCompositionBlueprint(db, revised.id, 'composition-request-0001');
 assert.equal(old.blueprint.layers[0].gain, 0.3); assert.equal(old.currentRevision, second.revision);
 const repeatedFirst = await saveCompositionBlueprint(db, input(), {clock});
 assert.equal(repeatedFirst.version, 1); assert.equal(repeatedFirst.idempotent, true);
 assert.equal((await getCompositionBlueprint(db, revised.id)).blueprint.layers[0].gain, 0.6);
});

test('concurrent first writes cannot both acquire the same current version', async () => {
 const db = memoryStore();
 const attempts = await Promise.allSettled([saveCompositionBlueprint(db, input(), {clock}),
  saveCompositionBlueprint(db, input({...fixture(), title: 'other'}, {requestId: 'composition-request-0002'}), {clock})]);
 assert.equal(attempts.filter(value => value.status === 'fulfilled').length, 1);
 assert.equal((await getCompositionBlueprint(db, 'composition-test')).version, 1);
});

test('unresolved local source may be a draft but cannot claim a specialist-ready handoff', async () => {
 const db = memoryStore(), local = fixture(); local.assets[0].reference = {provider: 'local'};
 await saveCompositionBlueprint(db, input(local), {clock});
 await assert.rejects(saveCompositionBlueprint(memoryStore(), input(local, {intent: 'handoff'}), {clock}), /sources_unresolved/);
 const ready = await saveCompositionBlueprint(memoryStore(), input(fixture(), {intent: 'handoff'}), {clock});
 assert.equal(ready.handoff.status, 'recipe_ready'); assert.equal(ready.renderStatus, 'not_requested');
});

test('transient or credential-bearing URLs, traversal ids and nonfinite values are rejected', () => {
 for (const url of ['blob:fake', 'data:audio/wav;base64,AA', 'file:///tmp/a', 'javascript:alert(1)',
  'https://x.test/a?access_token=secret', 'https://user:password@x.test/a', 'http://x.test/a']) {
  const recipe = fixture(); recipe.assets[0].reference = {provider: 'url', url};
  assert.throws(() => validateCompositionRequest(input(recipe)), /reference|url/);
 }
 assert.throws(() => validateCompositionRequest(input(fixture(), {id: '../escape'})), /request/);
 const nan = fixture(); nan.layers[0].gain = NaN;
 assert.throws(() => validateCompositionRequest(input(nan)), /nonfinite/);
 const credential = fixture(); credential.assets[0].reference.secret = 'secret';
 assert.throws(() => validateCompositionRequest(input(credential)), /forbidden/);
});

test('unverified stored bytes never become a successful save or read receipt', async () => {
 const db = memoryStore(); await saveCompositionBlueprint(db, input(), {clock}); db.corrupt();
 await assert.rejects(getCompositionBlueprint(db, 'composition-test'), /readback_unverified/);
});

test('HTTP route requires existing owner auth, denies worker and unknown origin, bounds body, and preserves CORS', async () => {
 const db = memoryStore(), route = createCompositionPlannerRoute({store: db, authenticate: req => req.principal ? {kind: req.principal} : null, clock});
 assert.equal((await routeCall(route, {principal: null})).status, 401);
 assert.equal((await routeCall(route, {principal: 'worker'})).status, 401);
 assert.equal((await routeCall(route, {origin: 'https://other.test'})).status, 403);
 assert.equal((await routeCall(route, {method: 'DELETE'})).status, 405);
 assert.equal((await routeCall(route, {method: 'POST', value: '{broken'})).status, 400);
 const saved = await routeCall(route, {method: 'POST', value: input()});
 assert.equal(saved.status, 200); assert.equal(saved.data.verified, true);
 assert.equal(saved.headers['access-control-allow-origin'], 'https://gs-previewlock-api.onrender.com');
 assert.equal((await routeCall(route)).data.blueprint.id, 'composition-test');
 assert.equal((await routeCall(route, {method: 'POST', value: ' '.repeat(270000)})).status, 413);
});

test('MCP adapter exposes private recipe tools, optional mic permission and real mutation receipts only', async () => {
 const db = memoryStore(), adapter = createCompositionPlannerMcpAdapter({store: db, authenticate: req => req, resourceHtml: '<div>Composition</div>', clock});
 await assert.rejects(adapter({jsonrpc: '2.0', id: 1, method: 'tools/list'}, {kind: 'worker'}), /owner_auth/);
 const call = (method, params = {}) => adapter({jsonrpc: '2.0', id: 1, method, params}, {kind: 'owner'});
 assert.equal((await call('initialize')).result.serverInfo.name, 'gs-composition-planner');
 const tools = (await call('tools/list')).result.tools;
 assert.equal(tools.find(tool => tool.name === 'composition_save_blueprint').annotations.readOnlyHint, false);
 const resource = (await call('resources/read', {uri: COMPOSITION_UI_URI})).result.contents[0];
 assert.deepEqual(resource._meta.ui.permissions, {microphone: {}});
 assert.equal(resource.mimeType, 'text/html;profile=mcp-app');
 const saved = (await call('tools/call', {name: 'composition_save_blueprint', arguments: input()})).result.structuredContent;
 assert.equal(saved.persisted, true); assert.equal(saved.renderStatus, 'not_requested');
 assert.equal((await call('tools/call', {name: 'delete_everything', arguments: {}})).error.code, -32602);
});
