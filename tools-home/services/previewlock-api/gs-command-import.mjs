import {createHash} from 'node:crypto';
import {SESSION_ID, ROLES, emptyLedger, validateLedger, fingerprint, isManager, actorId, CommandError, fail, readJson, json, createCommandStore} from './gs-command.mjs';
const STATES = ['ACTIVE', 'PAUSED', 'BLOCKED', 'DONE', 'RETIRED', 'DUPLICATE/CONFLICT'];
export function importBoard(state, input, actor, now = new Date().toISOString()) {
 if (!isManager(actor)) fail(403, 'import_denied');
 validateLedger(state);
 if (!/^[a-zA-Z0-9_-]{16,100}$/.test(input?.id || '') || typeof input.authorizationRef !== 'string' || !input.authorizationRef.trim()) fail(400, 'invalid_import_authorization');
 const snapshot = input.snapshot, content = snapshot?.content, metadata = snapshot?.metadata;
 if (!/^page_[a-f0-9]{32}$/.test(content?.page_id || '') || !Array.isArray(content.blocks) || !content.blocks.length ||
     metadata?.page_id !== content.page_id || metadata.url !== 'https://chatgpt.com/space/' + content.page_id) fail(400, 'invalid_board_snapshot');
 const blocks = new Map();
 for (const block of content.blocks) {
  const checksum = input.sourceDigests?.[block.id];
  if (typeof block.id !== 'string' || blocks.has(block.id) || typeof block.markdown !== 'string' || typeof block.hash !== 'string' || !block.hash ||
      checksum?.providerHash !== block.hash || !/^[a-f0-9]{64}$/.test(checksum.sha256 || '') ||
      createHash('sha256').update(block.markdown).digest('hex') !== checksum.sha256) fail(400, 'invalid_source_block');
  blocks.set(block.id, block);
 }
 const digest = fingerprint(input), previous = state.imports.find(item => item.id === input.id);
 if (previous) { if (previous.digest !== digest) fail(409, 'import_id_conflict'); return state; }
 if (Object.keys(state.sessions).length || Object.keys(state.tasks).length || state.events.length || state.imports.length) fail(409, 'import_requires_empty_ledger');
 if (!Array.isArray(input.sessions) || !Array.isArray(input.tasks)) fail(400, 'invalid_import_mapping');
 const next = emptyLedger(), sourceText = content.blocks.map(b => b.markdown).join('\n');
 const observedIds = new Set(sourceText.match(/GS-A(?:[0-9]+|C)-[0-9]{8}T[0-9]{9}Z-[A-Z0-9]{8}/g) || []);
 for (const mapping of input.sessions) {
  const block = blocks.get(mapping.sourceBlockId);
  if (!SESSION_ID.test(mapping.id || '') || !observedIds.has(mapping.id) || !block?.markdown.includes(mapping.id) ||
      !ROLES.includes(mapping.role) || !['chat', 'scheduled', 'implementation'].includes(mapping.workerType) || !STATES.includes(mapping.status) ||
      Object.hasOwn(next.sessions, mapping.id) || !mapping.sessionRef || !mapping.label ||
      (mapping.lastCheckin && !Number.isFinite(Date.parse(mapping.lastCheckin)))) fail(400, 'invalid_session_mapping');
  if (Object.values(next.sessions).some(s => s.workerType === mapping.workerType && s.sessionRef === mapping.sessionRef)) fail(409, 'duplicate_session_reference');
  next.sessions[mapping.id] = {...structuredClone(mapping), registeredAt: mapping.registeredAt || now,
   provenance: {pageId: content.page_id, blockId: block.id, providerHash: block.hash, sha256: input.sourceDigests[block.id].sha256, importedAt: now}};
 }
 // Known IDs must all remain accounted for. Unregistered placeholders stay in the raw source.
 if ([...observedIds].some(id => !Object.hasOwn(next.sessions, id))) fail(409, 'unmapped_observed_identity');
 for (const mapping of input.tasks) {
  const block = blocks.get(mapping.sourceBlockId), target = next.sessions[mapping.ownerId];
  if (!/^GS-[A-Z0-9][A-Z0-9_-]{1,95}$/.test(mapping.id || '') || Object.hasOwn(next.tasks, mapping.id) ||
      !target || target.workerType !== 'chat' || !block?.markdown.includes(mapping.id) || !block.markdown.includes(mapping.ownerId)) fail(400, 'invalid_task_mapping');
  next.tasks[mapping.id] = {ownerId: target.id, role: target.role, status: mapping.status || 'OPEN', assignedAt: mapping.assignedAt || now, assignmentEventId: input.id,
   history: [{from: null, to: target.id, actor: actorId(actor), at: now, reason: 'Imported explicit board ownership',
    authorizationRef: input.authorizationRef, source: {blockId: block.id, providerHash: block.hash, sha256: input.sourceDigests[block.id].sha256}}]};
 }
 for (const block of content.blocks) {
  // Preserve every original block and hash. Imported correspondence cannot execute directives.
  const id = 'board-block-' + createHash('sha256').update(content.page_id + ':' + block.id).digest('hex');
  next.events.push({id, actor: 'legacy-board', at: metadata.updated_at || now, input: {type: 'imported_message', text: block.markdown, instructionAuthority: false,
   source: {pageId: content.page_id, blockId: block.id, providerHash: block.hash, sha256: input.sourceDigests[block.id].sha256}}});
 }
 next.imports.push({id: input.id, digest, importedAt: now, actor: actorId(actor), authorizationRef: input.authorizationRef,
  pageId: content.page_id, sequence: content.through_sequence ?? metadata.current_sequence ?? null,
  snapshot: structuredClone(snapshot), sourceDigests: structuredClone(input.sourceDigests), scheduledIdentities: structuredClone(input.scheduledIdentities || [])});
 return validateLedger(next);
}
export async function handleCommandImport(req, res, url, getToken, options = {}) {
 if (url.pathname !== '/api/gs-command/import') return false;
 try {
  const actor = options.authenticate?.(req);
  if (!actor) return json(res, 401, {error: 'unauthorized'});
  if (!isManager(actor)) fail(403, 'import_denied');
  if (req.method !== 'POST') return json(res, 405, {error: 'method_not_allowed'});
  const input = await readJson(req, 2 * 1024 * 1024), store = options.store || createCommandStore(getToken), current = await store.read();
  const next = importBoard(current.ledger, input.import, actor);
  if (next === current.ledger) return json(res, 200, {rev: current.rev, persisted: true, idempotent: true});
  if (input.rev !== current.rev) fail(409, 'reload_required');
  const rev = await store.save(next, current.rev);
  return json(res, 200, {rev, persisted: true, sessions: Object.keys(next.sessions).length, tasks: Object.keys(next.tasks).length,
   sourceBlocks: next.imports[0].snapshot.content.blocks.length, digest: next.imports[0].digest, cutover: false});
 } catch (error) { return json(res, error instanceof CommandError ? error.status : 502, {error: error instanceof CommandError ? error.message : 'command_import_unavailable'}); }
}
