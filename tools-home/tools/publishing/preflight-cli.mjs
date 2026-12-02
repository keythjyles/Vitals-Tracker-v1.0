#!/usr/bin/env node
import {readFileSync, writeFileSync} from 'node:fs';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {validateRegistry, inspectPublication, applyPublicationEvent, serializeRegistry, gitBlobSha, REGISTRY_PATH, PublicationError} from './preflight.mjs';

const usage = `Publication preflight (no provider calls or remote writes)
  validate [--registry FILE]
  inspect --request FILE [--registry FILE] [--review] [--now ISO]
  stage-event --event FILE --actor FILE --expected-sha SHA --output FILE [--registry FILE] [--now ISO]
Stage-event writes a LOCAL candidate and receipt. It is not a durable reservation.
Use existing GitHub content-SHA CAS and exact blob readback before submission.`;
const json = path => JSON.parse(readFileSync(path, 'utf8'));
function integrity(registry) {
 validateRegistry(registry);
 const hashOwners = new Map(), targets = new Map();
 for (const [key, account] of Object.entries(registry.accounts)) {
  for (const alias of [account.accountId, ...(account.aliases || [])]) {
   if (typeof alias !== 'string' || !alias) throw new PublicationError('ACCOUNT_ALIAS_INVALID', {key});
   const target = account.platform + '|' + alias;
   if (targets.has(target) && targets.get(target) !== key) throw new PublicationError('ACCOUNT_ALIAS_COLLISION', {key});
   targets.set(target, key);
  }
 }
 for (const [key, asset] of Object.entries(registry.assets)) {
  for (const value of asset.aliases?.sha256 || []) {
   if (!/^[a-f0-9]{64}$/.test(value)) throw new PublicationError('ASSET_HASH_INVALID', {key});
   if (hashOwners.has(value) && hashOwners.get(value) !== key) throw new PublicationError('ASSET_ALIAS_COLLISION', {key});
   hashOwners.set(value, key);
  }
 }
 for (const [id, record] of Object.entries(registry.publications)) {
  if (!registry.assets[record.contentKey]) throw new PublicationError('PUBLICATION_ASSET_MISSING', {id});
  if (!targets.has(record.platform + '|' + record.accountId)) throw new PublicationError('PUBLICATION_ACCOUNT_MISSING', {id});
 }
 for (const [key, check] of Object.entries(registry.queueChecks || {})) {
  for (const id of check.recordIds || []) {
   const record = registry.publications[id];
   if (!record || key !== record.platform + '|' + record.accountId) throw new PublicationError('QUEUE_RECORD_TARGET_MISMATCH', {key, id});
  }
 }
 for (const review of Object.values(registry.historyReviews || {})) {
  if (review.schema !== 'GS-History-Review-1' || review.verified !== true || !Array.isArray(review.records) ||
      review.contentKey && !registry.assets[review.contentKey] || review.records.some(item => !registry.publications[item.publicationId])) {
   throw new PublicationError('HISTORY_REVIEW_REFERENCE_INVALID');
  }
 }
 const ids = (registry.events || []).map(event => event.id);
 if (new Set(ids).size !== ids.length) throw new PublicationError('DUPLICATE_EVENT_ID');
 return {valid: true, validation: 'semantic and reference integrity; formal JSON Schema is separate', sequence: registry.sequence,
  assets: Object.keys(registry.assets).length, publications: Object.keys(registry.publications).length,
  verifiedTargets: Object.values(registry.accounts).filter(account => account.targetVerified === true).length,
  policyStatus: registry.policy.status, sameContentWindowDays: registry.policy.sameContentWindowDays,
  adsStatus: registry.policy.ads?.status, totalAdCapUsd: registry.policy.ads?.totalCapUsd,
  completeQueueChecks: Object.values(registry.queueChecks || {}).filter(check => check.complete === true).length};
}

export function run(argv = process.argv.slice(2)) {
 const {values, positionals} = parseArgs({args: argv, allowPositionals: true, options: {
  registry: {type: 'string'}, request: {type: 'string'}, event: {type: 'string'}, actor: {type: 'string'},
  'expected-sha': {type: 'string'}, output: {type: 'string'}, now: {type: 'string'}, review: {type: 'boolean'}, help: {type: 'boolean'}
 }});
 const [command] = positionals;
 if (values.help || !command) return {help: usage};
 const source = values.registry || fileURLToPath(new URL('./registry.json', import.meta.url));
 const content = readFileSync(source, 'utf8'), registry = JSON.parse(content), sourceSha = gitBlobSha(content);
 const summary = integrity(registry), options = {now: values.now};
 if (command === 'validate') return {...summary, sourceSha};
 if (command === 'inspect') {
  if (!values.request) throw new PublicationError('REQUEST_FILE_REQUIRED');
  return {...inspectPublication(registry, json(values.request), {...options, review: values.review}), sourceSha, persisted: false, dispatchReady: false};
 }
 if (command === 'stage-event') {
  if (!values.event || !values.actor || !values.output || !values['expected-sha']) throw new PublicationError('EVENT_ACTOR_OUTPUT_AND_EXPECTED_SHA_REQUIRED');
  if (values['expected-sha'] !== sourceSha) throw new PublicationError('REGISTRY_SOURCE_SHA_MISMATCH');
  if (resolve(source) === resolve(values.output)) throw new PublicationError('CANDIDATE_MUST_NOT_OVERWRITE_SOURCE');
  const event = json(values.event), actor = json(values.actor), result = applyPublicationEvent(registry, event, actor, options);
  const candidate = serializeRegistry(result.registry);
  const receipt = {mode: 'LOCAL_CANDIDATE_ONLY', persisted: false, readbackVerified: false, dispatchReady: false,
   repository: registry.storage?.repository, branch: registry.storage?.branch, path: REGISTRY_PATH,
   expectedSha: sourceSha, candidateSha: gitBlobSha(candidate), expectedSequence: registry.sequence,
   event, actor, receipt: result.receipt, idempotent: result.idempotent,
   commitMessage: `Record publication ${event.type} ${event.id} [skip render]`};
  writeFileSync(values.output + '.receipt.json', JSON.stringify(receipt, null, 2) + '\n', {flag: 'wx', mode: 0o600});
  writeFileSync(values.output, candidate, {flag: 'wx', mode: 0o600});
  return receipt;
 }
 throw new PublicationError('COMMAND_UNSUPPORTED');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 try { process.stdout.write(JSON.stringify(run(), null, 2) + '\n'); }
 catch (error) { process.stderr.write(JSON.stringify({error: error.code || error.message, details: error.details || null}) + '\n'); process.exitCode = 1; }
}
