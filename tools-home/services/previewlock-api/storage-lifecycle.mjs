import {createHash} from 'node:crypto';

// Pure decisions only. Provider adapters must re-read the exact file and journal
// their recoverable mutation before calling a provider. This module cannot delete.
export const DEFAULT_STORAGE_POLICY = Object.freeze({
 intermediateDays: 7,
 disposableHours: 48,
 quarantineDays: 30,
 maxDependencyCheckAgeHours: 24,
 permanentDeletionAuthorized: false
});
const DAY = 86400000;
const HOUR = 3600000;
const COMPLETE = new Set(['COMPLETE', 'COMPLETED', 'DONE']);
const DISPOSABLE = new Set(['failed-export', 'disposable-test']);
const TEMPORARY = new Set(['intermediate-render', 'test-mix', 'temporary-composite',
 'inspection-image', 'contact-sheet', 'superseded-preview', ...DISPOSABLE]);
const PROTECTED_TYPES = new Set(['medical', 'medical-record', 'legal', 'legal-record',
 'personal', 'personal-document', 'family', 'family-photo', 'financial', 'financial-record',
 'household', 'conversation', 'conversation-history']);
const PERMANENT_ROLES = new Set(['original-footage', 'avatar', 'voice-asset', 'original-music',
 'reusable-graphic', 'production-tool', 'source-code', 'book', 'script', 'intellectual-property']);
const REUSABLE_ROLES = new Set(['clean-broll', 'clean-aroll', 'cinematic-sequence',
 'animation-layer', 'sound-effect', 'reusable-source']);
const FINAL_ROLES = new Set(['published-video', 'final-thumbnail', 'final-narration',
 'production-specification', 'distribution-metadata', 'publication-receipt']);
const hashText = value => createHash('sha256').update(value).digest('hex');
const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const list = value => Array.isArray(value) ? value : [];
const bytes = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
const timestamp = value => typeof value === 'string' && value.trim() && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const nowValue = value => {
 const result = value instanceof Date ? value.getTime() : timestamp(value || new Date().toISOString());
 if (!Number.isFinite(result)) throw new TypeError('A valid observation time is required.');
 return result;
};
const iso = value => new Date(value).toISOString();
const evidence = value => typeof value === 'string' ? !!value.trim() :
 isObject(value) && ['ref', 'receiptRef', 'source', 'id', 'url'].some(key => typeof value[key] === 'string' && !!value[key].trim());
const records = value => Array.isArray(value) ? value : isObject(value) ? Object.entries(value).map(([id, entry]) => ({id, ...entry})) : [];
const status = value => String(value || '').toUpperCase();
const assetIdentity = asset => `${asset.provider || ''}:${asset.providerId || asset.assetId || ''}`;
const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function protectedReason(asset) {
 if (!isObject(asset)) return 'invalid_asset';
 if (asset.appProperties?.gsTool === 'GS-MAIL-AUDIT' || asset.gsMailAuditRole || /GS_Canonical_Mail_Private_(?:Review_Index|Generation)_|GS Canonical Mail Private Review Generations|[\\/]Command Center[\\/]mail-audit(?:-browser-r3(?:-packet-[A-Za-z0-9_-]+)?)?\.json(?:[\\/]|$)/i.test((asset.location || '') + '/' + (asset.name || ''))) return 'protected_private_mail_record';
 const artifact=asset.libraryArtifactType || asset.library_artifact_type || asset.artifactType;
 if(['deep_research_report','site'].includes(artifact) || asset.siteMetadata?.projectId || asset.site_metadata?.project_id ||
   (asset.backing_conversation_id && asset.widget_session_id && asset.widget_state)) return 'protected_native_artifact';
 // Production families are permanent units. A stale D classification, a closed
 // project or a byte-identical second copy cannot make a family member disposable.
 if (asset.activeProductionFamily === true || asset.productionFamilyId || asset.familyId ||
     typeof asset.rootProductionSha256 === 'string' && asset.rootProductionSha256.trim() ||
     typeof asset.originalRootHash === 'string' && asset.originalRootHash.trim() ||
     typeof asset.familyRole === 'string' && asset.familyRole.trim()) return 'protected_production_family';
 if (asset.protected === true || asset.personal === true || asset.household === true) return 'protected_asset';
 if (PROTECTED_TYPES.has(String(asset.recordType || asset.protectedType || '').toLowerCase())) return 'protected_record';
 if (asset.isConversation === true || /conversation(?:-history)?/i.test(asset.mimeType || '')) return 'protected_conversation';
 // Names may add protection; they never prove that a file is disposable.
 const path = `${asset.location || ''}/${asset.name || ''}`;
 if (/(?:^|[\\/])(VA Claims|Medical Records|Legal Records|Financial Records|Family Photos|Personal Documents)(?:[\\/]|$)/i.test(path) ||
     /(?:^|[\\/])(?:Mom_and_James|Family_Portrait|KeythChat_Family_Contacts)(?:[_.\\/]|$)/i.test(path)) return 'protected_record_location';
 return null;
}

/** Classification is conservative: a filename alone can never establish D. */
export function classifyAsset(asset, context = {}) {
 const protect = protectedReason(asset);
 if (protect) return {category: 'E', protected: true, reason: protect, verified: false};
 const inScope = asset.scope === 'GS' || asset.gsScoped === true || context.scope === 'GS';
 if (!inScope) return {category: 'E', protected: true, reason: 'outside_verified_gs_scope', verified: false};
 if (asset.original === true || PERMANENT_ROLES.has(asset.assetRole))
  return {category: 'A', protected: true, reason: 'permanent_source_or_intellectual_property', verified: asset.classificationVerified === true};
 if (asset.final === true || asset.published === true || FINAL_ROLES.has(asset.assetRole))
  return {category: 'B', protected: true, reason: 'final_or_publication_asset', verified: asset.classificationVerified === true};
 if (asset.reusable === true || REUSABLE_ROLES.has(asset.assetRole))
  return {category: 'C', protected: true, reason: 'reusable_production_asset', verified: asset.classificationVerified === true};
 if (['A', 'B', 'C'].includes(asset.category))
  return {category: asset.category, protected: true, reason: 'retained_asset_category', verified: asset.classificationVerified === true};
 if (asset.category === 'D' && asset.classificationVerified === true && evidence(asset.classificationEvidence) && TEMPORARY.has(asset.temporaryKind))
  return {category: 'D', protected: false, reason: 'verified_temporary_production_asset', verified: true};
 return {category: 'E', protected: false, reason: asset.category === 'D' ? 'temporary_classification_unverified' : 'classification_unresolved', verified: false};
}

function normalizedHashes(asset) {
 const result = [];
 for (const entry of [...list(asset.hashes), ...(asset.hash ? [asset.hash] : [])]) {
  if (!isObject(entry) || entry.verified === false || !nonempty(entry.algorithm) || !nonempty(entry.value)) continue;
  const aliases = {'sha-256': 'sha256', 'sha-1': 'sha1', 'dropbox_content_hash': 'dropbox-content-hash', 'dropbox': 'dropbox-content-hash'};
  const algorithm = aliases[entry.algorithm.toLowerCase()] || entry.algorithm.toLowerCase();
  const length = {md5: 32, sha1: 40, sha256: 64, 'dropbox-content-hash': 64, 'git-blob-sha1': 40}[algorithm];
  const value = entry.value.toLowerCase();
  if (!length || !new RegExp(`^[a-f0-9]{${length}}$`).test(value)) continue;
  if (!result.some(item => item.algorithm === algorithm && item.value === value)) result.push({algorithm, value});
 }
 // Conflicting values for one algorithm invalidate that algorithm for this
 // record; they must never bridge two otherwise unrelated checksum groups.
 return result.filter(item => result.filter(other => other.algorithm === item.algorithm).length === 1);
}

/** Exact checksum evidence only. Groups are findings, never deletion authority. */
export function duplicateGroups(assets = []) {
 const unique = new Map(), identities = new Set();
 for (const asset of list(assets)) if (isObject(asset) && nonempty(asset.assetId) && !asset.isFolder && !['folder', 'mount'].includes(asset.kind)) {
  const identity = assetIdentity(asset);
  if (!unique.has(asset.assetId) && !identities.has(identity)) { unique.set(asset.assetId, asset); identities.add(identity); }
 }
 const entries = [...unique.values()], parents = entries.map((_, i) => i), matches = new Map();
 const root = i => { while (parents[i] !== i) { parents[i] = parents[parents[i]]; i = parents[i]; } return i; };
 const join = (a, b) => { const left = root(a), right = root(b); if (left !== right) parents[right] = left; };
 entries.forEach((asset, index) => {
  const size = bytes(asset.sizeBytes);
  if (size === null) return;
  for (const hash of normalizedHashes(asset)) {
   const key = `${hash.algorithm}:${hash.value}:${size}`;
   if (!matches.has(key)) matches.set(key, {hash, sizeBytes: size, indexes: []});
   const match = matches.get(key);
   if (match.indexes.length) join(index, match.indexes[0]);
   match.indexes.push(index);
  }
 });
 const groups = new Map();
 entries.forEach((asset, index) => { const key = root(index); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(index); });
 return [...groups.values()].filter(indexes => indexes.length > 1).map(indexes => {
  const ids = indexes.map(index => entries[index].assetId).sort();
  const hashes = [...matches.values()].filter(match => match.indexes.length > 1 && indexes.includes(match.indexes[0])).map(match => match.hash);
  const sizeBytes = entries[indexes[0]].sizeBytes;
  return {id: 'dup-' + hashText(ids.join('\n')).slice(0, 24), assetIds: ids, hashes, sizeBytes,
   duplicateFiles: ids.length - 1, duplicateBytes: sizeBytes * (ids.length - 1),
   intentionalBackupAssetIds: indexes.map(index => entries[index]).filter(asset => asset.backupRequired === true || asset.intentionalBackup === true).map(asset => asset.assetId).sort()};
 }).sort((a, b) => a.id.localeCompare(b.id));
}

function preservation(project, name) {
 const nested = project.preservation?.[name];
 return nested?.verified === true && evidence(nested.receiptRef || nested.evidence) ||
  project[name === 'final' ? 'finalPreservationVerified' : 'sourcePreservationVerified'] === true &&
  evidence(project[name === 'final' ? 'finalPreservationReceipt' : 'sourcePreservationReceipt']);
}
function published(project) {
 const receipts = list(project.publicationReceipts || project.publications);
 return receipts.length > 0 && receipts.every(receipt => receipt?.verified === true &&
  status(receipt.status) === 'PUBLISHED' && evidence(receipt.receiptRef || receipt.nativeId || receipt.url));
}
function completionIssue(project, now) {
 if (!project || !COMPLETE.has(status(project.status))) return 'project_not_complete';
 if (project.completionVerified !== true || !evidence(project.completionReceiptRef || project.completionEvidence)) return 'project_completion_unverified';
 const completedAt = timestamp(project.completedAt);
 if (completedAt === null || completedAt > now) return 'project_completion_time_unknown';
 if (!preservation(project, 'final')) return 'final_preservation_unverified';
 if (!preservation(project, 'sources')) return 'source_preservation_unverified';
 if (project.publicationRequired !== false && (project.publicationRequired !== true || !published(project))) return 'publication_status_unverified';
 return null;
}

/** Build a reversible-only plan. No per-file approval is required by this policy. */
export function planCleanup({assets = [], projects = [], policy = {}, now} = {}) {
 const time = nowValue(now), rules = {...DEFAULT_STORAGE_POLICY, ...policy};
 for (const key of ['intermediateDays', 'disposableHours', 'quarantineDays', 'maxDependencyCheckAgeHours'])
  if (!Number.isFinite(rules[key]) || rules[key] < 0) throw new TypeError('Invalid retention policy: ' + key);
 const projectMap = new Map(records(projects).map(project => [project.id, project]));
 const eligible = [], held = [], occurrences = new Map();
 for (const asset of list(assets)) if (isObject(asset)) {
  const identity = assetIdentity(asset); occurrences.set(identity, (occurrences.get(identity) || 0) + 1);
 }
 const hold = (asset, reason, extra = {}) => held.push({assetId: asset?.assetId || null, provider: asset?.provider || null, reason, ...extra});
 for (const asset of list(assets)) {
  const classification = classifyAsset(asset);
  if (!isObject(asset) || !nonempty(asset.assetId) || !nonempty(asset.provider) || !nonempty(asset.providerId) || !nonempty(asset.location)) { hold(asset, 'unverified_asset_identity'); continue; }
  const identity = assetIdentity(asset);
  if (occurrences.get(identity) > 1) { hold(asset, 'duplicate_inventory_identity'); continue; }
  if (classification.protected || classification.category !== 'D') { hold(asset, classification.reason); continue; }
  if (asset.active === true || asset.activeProduction === true) { hold(asset, 'active_production_asset'); continue; }
  if (asset.backupRequired === true || asset.intentionalBackup === true || asset.requiredVariant === true) { hold(asset, 'required_backup_or_variant'); continue; }
  if (['QUARANTINED', 'TRASHED', 'REMOVED', 'DELETED'].includes(status(asset.state))) { hold(asset, 'already_removed_or_quarantined'); continue; }
  if (asset.isFolder === true || ['folder', 'mount', 'conversation'].includes(asset.kind)) { hold(asset, 'unsupported_asset_kind'); continue; }
  if (bytes(asset.sizeBytes) === null) { hold(asset, 'file_size_unknown'); continue; }
  const projectIds = [...new Set(list(asset.projectIds))];
  if (!projectIds.length || projectIds.some(id => !nonempty(id))) { hold(asset, 'project_association_unknown'); continue; }
  const associated = projectIds.map(id => projectMap.get(id));
  const projectIssue = associated.map(project => completionIssue(project, time)).find(Boolean);
  if (projectIssue) { hold(asset, projectIssue); continue; }
  const activeElsewhere = [...projectMap.values()].some(project => !COMPLETE.has(status(project.status)) &&
   [...list(project.assetIds), ...list(project.sourceAssetIds), ...list(project.activeAssetIds)].includes(asset.assetId));
  if (activeElsewhere) { hold(asset, 'active_cross_project_dependency'); continue; }
  if (!Array.isArray(asset.dependencies) || asset.dependenciesVerified !== true) { hold(asset, 'dependencies_unverified'); continue; }
  const checkedAt = timestamp(asset.dependencyVerifiedAt);
  if (checkedAt === null || checkedAt > time || time - checkedAt > rules.maxDependencyCheckAgeHours * HOUR) { hold(asset, 'dependency_check_stale_or_unknown'); continue; }
  let dependencyIssue = null;
  for (const dependency of asset.dependencies) {
   const id = typeof dependency === 'string' ? dependency : dependency?.projectId;
   const project = projectMap.get(id);
   if (!project || dependency?.active === true || !COMPLETE.has(status(project.status))) { dependencyIssue = 'active_or_unknown_dependency'; break; }
   if (completionIssue(project, time)) { dependencyIssue = 'dependency_completion_unverified'; break; }
  }
  if (dependencyIssue) { hold(asset, dependencyIssue); continue; }
  const classifiedAt = timestamp(asset.classifiedAt);
  if (classifiedAt === null || classifiedAt > time) { hold(asset, 'classification_time_unknown'); continue; }
  const completedAt = Math.max(...associated.map(project => timestamp(project.completedAt)));
  if (checkedAt < completedAt) { hold(asset, 'dependency_check_predates_completion'); continue; }
  const firstDependencyCheck = timestamp(asset.dependencyFirstVerifiedAt) ?? checkedAt;
  if (DISPOSABLE.has(asset.temporaryKind) && (firstDependencyCheck > checkedAt || firstDependencyCheck < completedAt)) {
   hold(asset, 'initial_dependency_check_unverified'); continue;
  }
  const eligibleAt = DISPOSABLE.has(asset.temporaryKind) ? Math.max(classifiedAt, firstDependencyCheck) + rules.disposableHours * HOUR :
   completedAt + rules.intermediateDays * DAY;
  if (time < eligibleAt) { hold(asset, 'retention_period', {eligibleAt: iso(eligibleAt)}); continue; }
  eligible.push({...asset, category: 'D', action: 'QUARANTINE', reason: 'verified_temporary_asset_retention_elapsed',
   eligibleAt: iso(eligibleAt), quarantineDays: rules.quarantineDays, permanentDeletionAuthorized: false});
 }
 return {at: iso(time), policy: {...rules, permanentDeletionAuthorized: false}, eligible, held,
  totals: {eligibleFiles: eligible.length, eligibleBytes: eligible.reduce((sum, asset) => sum + asset.sizeBytes, 0), heldFiles: held.length}};
}

function sumBytes(items, selector = item => item.sizeBytes) {
 let knownBytes = 0, unknown = 0;
 for (const item of items) { const value = bytes(selector(item)); if (value === null) unknown++; else knownBytes += value; }
 return {bytes: unknown ? null : knownBytes, knownBytes, unknown};
}
function verifiedTransaction(transaction) {
 return transaction?.verified === true && evidence(transaction.receiptRef || transaction.evidence) &&
  !['PENDING', 'FAILED', 'UNKNOWN'].includes(status(transaction.status));
}
function providerMeasurements(value) {
 const capacityBytes = bytes(value.capacityBytes ?? value.totalCapacityBytes);
 const totalStorageUsedBytes = bytes(value.totalStorageUsedBytes ?? value.usedBytes);
 const availableCapacityBytes = bytes(value.availableCapacityBytes ?? value.availableBytes) ??
  (capacityBytes !== null && totalStorageUsedBytes !== null && capacityBytes >= totalStorageUsedBytes ? capacityBytes - totalStorageUsedBytes : null);
 return {totalStorageUsedBytes, availableCapacityBytes, capacityBytes,
  percentageUtilized: capacityBytes !== null && capacityBytes > 0 && totalStorageUsedBytes !== null ? totalStorageUsedBytes / capacityBytes * 100 : null};
}

/** Indexed bytes are never presented as a provider's total consumed capacity. */
export function summarizeStorage({providers = {}, assets = [], transactions = [], now} = {}) {
 const time = nowValue(now), measured = Array.isArray(providers) ? Object.fromEntries(providers.map(provider => [provider.id || provider.provider, provider])) : providers;
 const providerIds = new Set([...Object.keys(measured || {}), ...list(assets).map(asset => asset.provider).filter(nonempty)]);
 const result = {};
 for (const id of providerIds) {
  const provider = measured?.[id] || {}, members = list(assets).filter(asset => asset.provider === id && !asset.isFolder && !['folder', 'mount'].includes(asset.kind));
  const uniqueMembers = [...new Map(members.map(asset => [assetIdentity(asset), asset])).values()];
  const sizes = sumBytes(uniqueMembers), duplicates = duplicateGroups(uniqueMembers);
  const candidates = uniqueMembers.filter(asset => !['QUARANTINED','TRASHED','REMOVED','DELETED'].includes(status(asset.state)) &&
   (asset.cleanupEligible === true || (asset.cleanupEligible !== false && status(asset.retentionStatus) === 'ELIGIBLE')));
  const recoverable = sumBytes(candidates);
  const tx = [...new Map(list(transactions).filter(transaction => transaction.provider === id && verifiedTransaction(transaction))
   .map(transaction => [transaction.id || `${transaction.provider}:${transaction.assetId}:${transaction.action}:${JSON.stringify(transaction.receiptRef || transaction.evidence)}`, transaction])).values()];
  const currentQuarantine = new Set(uniqueMembers.filter(asset => ['QUARANTINED', 'TRASHED'].includes(status(asset.state))).map(asset => asset.assetId));
  for (const transaction of tx) {
   if (!nonempty(transaction.assetId)) continue;
   if (['QUARANTINE', 'TRASH'].includes(status(transaction.action))) currentQuarantine.add(transaction.assetId);
   if (['RESTORE', 'PURGE'].includes(status(transaction.action))) currentQuarantine.delete(transaction.assetId);
  }
  // A trash/move receipt alone never proves that physical quota was reclaimed.
  const reclaimed = tx.filter(transaction => transaction.reclamationVerified === true && evidence(transaction.reclamationReceiptRef));
  const reclaimedSizes = sumBytes(reclaimed, transaction => transaction.actualReclaimedBytes);
  const used = providerMeasurements(provider);
  const history = list(provider.observations).filter(observation => timestamp(observation.at) !== null && timestamp(observation.at) <= time && bytes(observation.totalStorageUsedBytes ?? observation.usedBytes) !== null).sort((a, b) => timestamp(a.at) - timestamp(b.at));
  const previous = history.filter(observation => timestamp(observation.at) < time).at(-1);
  result[id] = {...used, totalIndexedFiles: uniqueMembers.length, indexedBytes: sizes.bytes, knownIndexedBytes: sizes.knownBytes,
   unknownSizeFiles: sizes.unknown, indexComplete: provider.indexComplete === true,
   duplicateFilesIdentified: duplicates.reduce((sum, group) => sum + group.duplicateFiles, 0),
   duplicateBytesIdentified: duplicates.reduce((sum, group) => sum + group.duplicateBytes, 0),
   cleanupCandidates: candidates.length, recoverableStorageBytes: recoverable.bytes,
   knownRecoverableStorageBytes: recoverable.knownBytes, storageReclaimedBytes: reclaimedSizes.bytes,
   quarantinedAssets: currentQuarantine.size,
   permanentAssetsPreserved: uniqueMembers.filter(asset => classifyAsset(asset).category === 'A' && asset.preservationVerified === true && evidence(asset.preservationReceiptRef || asset.preservationEvidence)).length,
   unresolvedClassificationIssues: uniqueMembers.filter(asset => classifyAsset(asset).category === 'E' && !classifyAsset(asset).protected).length,
   storageTrendBytes: previous && used.totalStorageUsedBytes !== null ? used.totalStorageUsedBytes - (previous.totalStorageUsedBytes ?? previous.usedBytes) : null,
   observationAt: provider.observedAt || null, access: provider.access || 'unknown'};
 }
 const values = Object.values(result);
 return {at: iso(time), providers: result, totals: {
  totalIndexedFiles: values.reduce((sum, provider) => sum + provider.totalIndexedFiles, 0),
  indexedBytes: sumBytes(values, provider => provider.indexedBytes).bytes,
  knownIndexedBytes: values.reduce((sum, provider) => sum + provider.knownIndexedBytes, 0),
  cleanupCandidates: values.reduce((sum, provider) => sum + provider.cleanupCandidates, 0),
  recoverableStorageBytes: sumBytes(values, provider => provider.recoverableStorageBytes).bytes,
  storageReclaimedBytes: sumBytes(values, provider => provider.storageReclaimedBytes).bytes,
  quarantinedAssets: values.reduce((sum, provider) => sum + provider.quarantinedAssets, 0),
  permanentAssetsPreserved: values.reduce((sum, provider) => sum + provider.permanentAssetsPreserved, 0),
  unresolvedClassificationIssues: values.reduce((sum, provider) => sum + provider.unresolvedClassificationIssues, 0),
  crossProviderDuplicateGroups: duplicateGroups(assets).filter(group => new Set(group.assetIds.map(id => assets.find(asset => asset.assetId === id)?.provider)).size > 1).length
 }};
}

/** Completion queues review, never deletion. Existing jobs and their state survive.
 * A fully POSTABLE batch starts classification only, before optional publication.
 */
export function reconcileCompletions({production = {}, tasks = {}, previousJobs = [], now} = {}) {
 const time = nowValue(now), jobs = list(previousJobs).map(job => structuredClone(job)), created = [];
 const sources = [...records(production.batches).map(batch => ({...batch, sourceKind: 'batch'})),
  ...records(tasks).map(task => ({...task, sourceKind: 'task'}))];
 const existing = new Set(jobs.map(job => job.completionKey));
 for (const source of sources) {
  const reviewOnly = source.sourceKind === 'batch' && status(source.status) === 'POSTABLE';
  if (!nonempty(source.id) || (!COMPLETE.has(status(source.status)) && !reviewOnly)) continue;
  const finishedUnits=Array.isArray(source.units)&&source.units.length ? hashText(JSON.stringify(source.units.map(unit=>({id:unit.id,fingerprint:unit.fingerprint || unit.artifact?.media?.sha256 || null})).sort((a,b)=>String(a.id).localeCompare(String(b.id))))) : null;
  const marker = reviewOnly ? source.fingerprint || finishedUnits || source.version || source.completedAt || 'postable' :
   source.completionEventId || source.completionReceiptRef || source.completedAt || source.version || source.assignedAt || 'legacy-complete';
  const completionKey = `${reviewOnly ? 'batch-postable' : source.sourceKind}:${source.id}:${marker}`;
  if (existing.has(completionKey)) continue;
  const job = {id: 'storage-review-' + hashText(completionKey).slice(0, 24), completionKey,
   sourceKind: source.sourceKind, projectId: source.id, detectedAt: iso(time),
   completedAt: timestamp(source.completedAt) === null ? null : source.completedAt,
   status: reviewOnly ? 'REVIEW_ONLY' : 'PENDING_VERIFICATION', reviewOnly,
   nextAction: reviewOnly ? 'Classify and index the finished batch assets. Retain all files until explicit project completion and preservation are verified.' :
    'Verify final, publication, reusable assets, dependencies and preservation before planning recoverable cleanup.',
   ownerRole: '00', permanentDeletionAuthorized: false};
  jobs.push(job); created.push(job); existing.add(completionKey);
 }
 return {jobs, created};
}
