import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_STORAGE_POLICY, classifyAsset, duplicateGroups, planCleanup, summarizeStorage, reconcileCompletions} from './storage-lifecycle.mjs';

const NOW = '2026-12-06T18:00:00.000Z';
const SHA = 'a'.repeat(64);
const MD5 = 'b'.repeat(32);
const project = overrides => ({id: 'gs-project', scope: 'GS', status: 'COMPLETE', completionVerified: true,
 completedAt: '2026-11-20T18:00:00.000Z', completionReceiptRef: 'command:completion-1', publicationRequired: false,
 finalPreservationVerified: true, finalPreservationReceipt: 'drive:final-receipt',
 sourcePreservationVerified: true, sourcePreservationReceipt: 'dropbox:original-receipt', ...overrides});
const asset = overrides => ({assetId: 'temp-1', provider: 'dropbox', providerId: 'id:one', scope: 'GS',
 name: 'test.mp4', location: 'ns:123//GS/project/test.mp4', sizeBytes: 1000,
 category: 'D', classificationVerified: true, classificationEvidence: 'manifest:temp-1',
 temporaryKind: 'intermediate-render', classifiedAt: '2026-11-20T18:00:00.000Z', projectIds: ['gs-project'],
 dependencies: [], dependenciesVerified: true, dependencyVerifiedAt: '2026-12-06T17:00:00.000Z',
 hash: {algorithm: 'sha256', value: SHA}, ...overrides});
const plan = (a = asset(), p = project(), extras = {}) => planCleanup({assets: [a], projects: [p], now: NOW, ...extras});
const reason = result => result.held[0]?.reason;

test('verified obsolete render is automatically planned for recoverable quarantine, without per-file approval', () => {
 const input = asset(), before = structuredClone(input), result = plan(input);
 assert.equal(result.eligible.length, 1);
 assert.equal(result.eligible[0].action, 'QUARANTINE');
 assert.equal(result.eligible[0].quarantineDays, 30);
 assert.equal(result.eligible[0].permanentDeletionAuthorized, false);
 assert.deepEqual(result.totals, {eligibleFiles: 1, eligibleBytes: 1000, heldFiles: 0});
 assert.deepEqual(input, before);
 assert.equal(DEFAULT_STORAGE_POLICY.intermediateDays, 7);
});

test('a misleading filename and category cannot classify unknown provenance as disposable', () => {
 for (const patch of [{classificationVerified: false}, {classificationEvidence: ''}, {category: undefined}, {temporaryKind: undefined}]) {
  const input = asset({...patch, name: 'obsolete_duplicate_failed_preview_DELETE_ME.mp4'});
  assert.equal(classifyAsset(input).category, 'E');
  assert.equal(plan(input).eligible.length, 0);
 }
 assert.equal(classifyAsset({name: 'test.mp4'}).protected, true);
});

test('medical/legal/personal/family/financial records and conversations remain protected under forged D metadata', () => {
 for (const recordType of ['medical', 'legal', 'personal', 'family-photo', 'financial-record', 'household', 'conversation-history']) {
  assert.equal(classifyAsset(asset({recordType})).protected, true);
  assert.equal(plan(asset({recordType})).eligible.length, 0);
 }
 for (const patch of [{scope: 'PERSONAL'}, {protected: true}, {personal: true}, {isConversation: true},
  {location: '/VA Claims/appeal.mp4'}, {name: 'Mom_and_James_Approved_Portrait.png'}, {name: 'KeythChat_Family_Contacts.json'}])
  assert.equal(plan(asset(patch)).eligible.length, 0);
});

test('originals, finals, reusable material, intentional backups and required variants are preserved', () => {
 for (const patch of [{original: true}, {final: true}, {published: true}, {reusable: true},
  {assetRole: 'source-code'}, {assetRole: 'original-music'}, {assetRole: 'clean-broll'},
  {assetRole: 'publication-receipt'}, {category: 'A'}, {category: 'B'}, {category: 'C'},
  {backupRequired: true}, {intentionalBackup: true}, {requiredVariant: true}]) {
  assert.equal(plan(asset(patch)).eligible.length, 0, JSON.stringify(patch));
 }
});

test('active projects, cross-project sources and unknown dependencies cannot be cleaned', () => {
 assert.equal(reason(plan(asset({active: true}))), 'active_production_asset');
 assert.equal(reason(plan(asset(), project({status: 'ACTIVE'}))), 'project_not_complete');
 assert.equal(reason(plan(asset(), project(), {projects: [project(), {id: 'active-other', status: 'ACTIVE', sourceAssetIds: ['temp-1']}]})), 'active_cross_project_dependency');
 assert.equal(reason(plan(asset({dependencies: ['unknown-project']}))), 'active_or_unknown_dependency');
 assert.equal(reason(plan(asset({dependencies: ['active-other']}), project(), {projects: [project(), {id: 'active-other', status: 'ACTIVE'}]})), 'active_or_unknown_dependency');
 assert.equal(reason(plan(asset({dependencies: null}))), 'dependencies_unverified');
 assert.equal(reason(plan(asset({dependenciesVerified: false}))), 'dependencies_unverified');
});

test('completion, final/source preservation and publications require real verified evidence', () => {
 const cases = [
  [{completionVerified: false}, 'project_completion_unverified'],
  [{completionReceiptRef: ''}, 'project_completion_unverified'],
  [{completedAt: null}, 'project_completion_time_unknown'],
  [{completedAt: '2027-01-01'}, 'project_completion_time_unknown'],
  [{finalPreservationVerified: false}, 'final_preservation_unverified'],
  [{finalPreservationReceipt: null}, 'final_preservation_unverified'],
  [{sourcePreservationVerified: false}, 'source_preservation_unverified'],
  [{publicationRequired: undefined}, 'publication_status_unverified'],
  [{publicationRequired: true, publicationReceipts: [{verified: true, status: 'SCHEDULED', nativeId: 'post-1'}]}, 'publication_status_unverified']
 ];
 for (const [patch, expected] of cases) assert.equal(reason(plan(asset(), project(patch))), expected);
 assert.equal(plan(asset(), project({publicationRequired: true, publicationReceipts: [{verified: true, status: 'PUBLISHED', nativeId: 'post-1'}]})).eligible.length, 1);
 assert.equal(plan(asset(), project({finalPreservationVerified: false, sourcePreservationVerified: false,
  preservation: {final: {verified: true, receiptRef: 'receipt:final'}, sources: {verified: true, receiptRef: 'receipt:sources'}}})).eligible.length, 1);
});

test('every associated project must be complete and its latest completion controls seven-day retention', () => {
 const other = project({id: 'project-two', completedAt: '2026-12-01T18:00:00.000Z'});
 const result = plan(asset({projectIds: ['gs-project', 'project-two']}), project(), {projects: [project(), other]});
 assert.equal(reason(result), 'retention_period');
 assert.equal(result.held[0].eligibleAt, '2026-12-08T18:00:00.000Z');
 assert.equal(reason(plan(asset({projectIds: []}))), 'project_association_unknown');
 assert.equal(reason(plan(asset({projectIds: ['missing-project']}))), 'project_not_complete');
});

test('48-hour disposable clock is frozen at initial classification/dependency verification and fresh rechecks do not restart it', () => {
 const disposable = asset({temporaryKind: 'failed-export', classifiedAt: '2026-12-03T12:00:00.000Z', dependencyFirstVerifiedAt: '2026-12-03T13:00:00.000Z'});
 const result = plan(disposable);
 assert.equal(result.eligible.length, 1);
 assert.equal(result.eligible[0].eligibleAt, '2026-12-05T13:00:00.000Z');
 assert.equal(reason(plan({...disposable, dependencyFirstVerifiedAt: '2026-12-05T13:00:00.000Z'})), 'retention_period');
 assert.equal(reason(plan({...disposable, dependencyFirstVerifiedAt: undefined})), 'retention_period');
 assert.equal(reason(plan({...disposable, dependencyFirstVerifiedAt: '2026-12-07T13:00:00.000Z'})), 'initial_dependency_check_unverified');
 assert.equal(reason(plan({...disposable, dependencyFirstVerifiedAt: '2026-11-19T13:00:00.000Z'})), 'initial_dependency_check_unverified');
});

test('fresh dependency checks, known times, exact identity/size and non-folder files are required', () => {
 for (const patch of [{dependencyVerifiedAt: null}, {dependencyVerifiedAt: 'not a timestamp'},
  {dependencyVerifiedAt: '2026-12-04T18:00:00.000Z'}, {dependencyVerifiedAt: '2027-01-01'}])
  assert.equal(reason(plan(asset(patch))), 'dependency_check_stale_or_unknown');
 assert.equal(reason(plan(asset({dependencyVerifiedAt: '2026-11-19T18:00:00.000Z'}), project(), {policy: {maxDependencyCheckAgeHours: 1000}})), 'dependency_check_predates_completion');
 assert.equal(reason(plan(asset({classifiedAt: null}))), 'classification_time_unknown');
 assert.equal(reason(plan(asset({providerId: ''}))), 'unverified_asset_identity');
 assert.equal(reason(plan(asset({location: ''}))), 'unverified_asset_identity');
 assert.equal(reason(plan(asset({sizeBytes: null}))), 'file_size_unknown');
 assert.equal(reason(plan(asset({sizeBytes: -1}))), 'file_size_unknown');
 assert.equal(plan(asset({sizeBytes: 0})).eligible.length, 1);
 assert.equal(reason(plan(asset({kind: 'folder'}))), 'unsupported_asset_kind');
 assert.equal(reason(plan(asset({state: 'QUARANTINED'}))), 'already_removed_or_quarantined');
});

test('duplicate inventory records cannot create duplicate cleanup operations', () => {
 const result = planCleanup({assets: [asset(), asset({assetId: 'second-entry'})], projects: [project()], now: NOW});
 assert.equal(result.eligible.length, 0);
 assert.equal(result.held.length, 2);
 assert.equal(result.held[0].reason, 'duplicate_inventory_identity');
});

test('contradictory inventory records and checksum claims cannot hide protected copies or invent duplicates', () => {
 const conflicting = planCleanup({assets: [asset(), asset({assetId: 'protected-shadow', original: true})], projects: [project()], now: NOW});
 assert.equal(conflicting.eligible.length, 0);
 assert.equal(duplicateGroups([asset(), asset({assetId: 'same-object'})]).length, 0);
 const uncertain = asset({hashes: [{algorithm: 'sha256', value: 'c'.repeat(64)}]});
 assert.equal(duplicateGroups([uncertain, asset({assetId: 'two', providerId: 'two'})]).length, 0);
});

test('exact checksum groups distinguish algorithms, sizes and intentional backups without treating filenames as evidence', () => {
 const a = asset(), same = asset({assetId: 'same', provider: 'drive', providerId: 'other', name: 'totally-different.mov', backupRequired: true});
 const variants = [asset({assetId: 'dropboxhash', providerId: 'dbx', hash: {algorithm: 'dropbox-content-hash', value: SHA}}),
  asset({assetId: 'different-encoding', providerId: 'encode', hash: {algorithm: 'sha256', value: 'c'.repeat(64)}}),
  asset({assetId: 'wrong-size', providerId: 'large', sizeBytes: 1001}),
  asset({assetId: 'unknown-size', providerId: 'unknown', sizeBytes: null}),
  asset({assetId: 'bad-hash', providerId: 'bad', hash: {algorithm: 'sha256', value: 'not a hash'}}),
  asset({assetId: 'unverified-hash', providerId: 'unverified', hash: {algorithm: 'sha256', value: SHA, verified: false}})];
 const groups = duplicateGroups([a, same, ...variants, a]);
 assert.equal(groups.length, 1);
 assert.deepEqual(groups[0].assetIds, ['same', 'temp-1']);
 assert.equal(groups[0].duplicateFiles, 1);
 assert.equal(groups[0].duplicateBytes, 1000);
 assert.deepEqual(groups[0].intentionalBackupAssetIds, ['same']);
});

test('multiple shared exact checksum algorithms produce one group and cannot double count savings', () => {
 const shared = {algorithm: 'md5', value: MD5};
 const items = [asset({hashes: [shared]}), asset({assetId: 'two', providerId: 'two', hashes: [shared]}),
  asset({assetId: 'three', providerId: 'three', hash: shared})];
 const groups = duplicateGroups(items);
 assert.equal(groups.length, 1);
 assert.equal(groups[0].duplicateFiles, 2);
 assert.equal(groups[0].duplicateBytes, 2000);
});

test('unknown provider capacity/usage stay unknown while indexed bytes remain separately measurable', () => {
 const result = summarizeStorage({providers: {dropbox: {indexComplete: true}}, assets: [asset(), asset({assetId: 'unknown', providerId: 'unknown', sizeBytes: null})], now: NOW});
 const metrics = result.providers.dropbox;
 assert.equal(metrics.totalStorageUsedBytes, null);
 assert.equal(metrics.availableCapacityBytes, null);
 assert.equal(metrics.percentageUtilized, null);
 assert.equal(metrics.indexedBytes, null);
 assert.equal(metrics.knownIndexedBytes, 1000);
 assert.equal(metrics.unknownSizeFiles, 1);
 assert.equal(metrics.totalIndexedFiles, 2);
 assert.equal(metrics.indexComplete, true);
 assert.equal(metrics.storageReclaimedBytes, 0);
});

test('provider usage, capacity and trends use measured totals and preserve a valid zero', () => {
 const result = summarizeStorage({providers: {dropbox: {usedBytes: 1500, capacityBytes: 2000,
  observations: [{at: '2026-12-05T18:00:00.000Z', usedBytes: 1000}]}, empty: {usedBytes: 0, capacityBytes: 100}}, now: NOW});
 assert.equal(result.providers.dropbox.availableCapacityBytes, 500);
 assert.equal(result.providers.dropbox.percentageUtilized, 75);
 assert.equal(result.providers.dropbox.storageTrendBytes, 500);
 assert.equal(result.providers.empty.percentageUtilized, 0);
});

test('moving to trash is quarantine, not physical storage reclamation', () => {
 const tx = {id: 'tx-one', provider: 'dropbox', assetId: 'temp-1', action: 'TRASH', verified: true, receiptRef: 'dropbox:deleted-1', status: 'VERIFIED', bytes: 1000};
 let metrics = summarizeStorage({assets: [asset()], transactions: [tx], now: NOW}).providers.dropbox;
 assert.equal(metrics.quarantinedAssets, 1);
 assert.equal(metrics.storageReclaimedBytes, 0);
 metrics = summarizeStorage({assets: [asset()], transactions: [{...tx, reclamationVerified: true, reclamationReceiptRef: 'quota:measured-delta', actualReclaimedBytes: 1000}], now: NOW}).providers.dropbox;
 assert.equal(metrics.storageReclaimedBytes, 1000);
 metrics = summarizeStorage({assets: [asset()], transactions: [{...tx, verified: false, reclamationVerified: true, reclamationReceiptRef: 'quota:measured-delta', actualReclaimedBytes: 1000}], now: NOW}).providers.dropbox;
 assert.equal(metrics.storageReclaimedBytes, 0);
 assert.equal(metrics.quarantinedAssets, 0);
});

test('repeated journal receipts do not double-count actual reclaimed bytes', () => {
 const transaction = {id: 'same-tx', provider: 'dropbox', assetId: 'temp-1', action: 'TRASH', verified: true,
  receiptRef: 'dropbox:deleted-1', reclamationVerified: true, reclamationReceiptRef: 'quota:delta', actualReclaimedBytes: 1000};
 const metrics = summarizeStorage({assets: [asset()], transactions: [transaction, {...transaction}], now: NOW}).providers.dropbox;
 assert.equal(metrics.storageReclaimedBytes, 1000);
 assert.equal(metrics.quarantinedAssets, 1);
});

test('cleanup byte estimates, unknown candidate sizes, preservation evidence and restored quarantine are honest', () => {
 const items = [asset({cleanupEligible: true}), asset({assetId: 'unknown', providerId: 'unknown', sizeBytes: null, cleanupEligible: true}),
  asset({assetId: 'original', providerId: 'original', category: 'A', preservationVerified: true, preservationReceiptRef: 'receipt:original'}),
  asset({assetId: 'unverified-original', providerId: 'unverified-original', category: 'A', preservationVerified: true})];
 const metrics = summarizeStorage({assets: items, now: NOW, transactions: [
  {provider: 'dropbox', assetId: 'temp-1', action: 'QUARANTINE', verified: true, receiptRef: 'q:1'},
  {provider: 'dropbox', assetId: 'temp-1', action: 'RESTORE', verified: true, receiptRef: 'r:1'}
 ]}).providers.dropbox;
 assert.equal(metrics.cleanupCandidates, 2);
 assert.equal(metrics.recoverableStorageBytes, null);
 assert.equal(metrics.knownRecoverableStorageBytes, 1000);
 assert.equal(metrics.permanentAssetsPreserved, 1);
 assert.equal(metrics.quarantinedAssets, 0);
});

test('completed projects queue exactly one review, a POSTABLE batch is review-only, and jobs retain state', () => {
 const input = {production: {batches: {batch1: {status: 'POSTABLE'}, batch2: {status: 'COMPLETE', completedAt: '2026-12-05T18:00:00Z'}}},
  tasks: {task1: {status: 'DONE'}, task2: {status: 'PUBLISHED'}, task3: {status: 'SCHEDULED'}}, now: NOW};
 const first = reconcileCompletions(input);
 assert.equal(first.created.length, 3);
 assert.deepEqual(first.created.map(job => job.projectId), ['batch1', 'batch2', 'task1']);
 assert.equal(first.created[0].status, 'REVIEW_ONLY');
 assert.equal(first.created[0].reviewOnly, true);
 assert.match(first.created[0].completionKey, /^batch-postable:/);
 first.jobs[0].status = 'CLEANUP_VERIFIED';
 const second = reconcileCompletions({...input, previousJobs: first.jobs});
 assert.equal(second.created.length, 0);
 assert.equal(second.jobs[0].status, 'CLEANUP_VERIFIED');
 assert.notEqual(second.jobs, first.jobs);
 assert.equal(second.jobs[2].completedAt, null);
 assert.equal(second.jobs[2].status, 'PENDING_VERIFICATION');
 const reopened = reconcileCompletions({...input, production: {batches: {batch2: {status: 'COMPLETE', completedAt: '2026-12-06T17:00:00Z'}}}, previousJobs: second.jobs});
 assert.equal(reopened.created.length, 1);
});

test('invalid policy/time cannot silently shorten retention or authorize permanent deletion', () => {
 assert.throws(() => plan(asset(), project(), {policy: {intermediateDays: -1}}), /Invalid retention/);
 assert.throws(() => plan(asset(), project(), {now: 'not a date'}), /valid observation/);
 const result = plan(asset(), project(), {policy: {permanentDeletionAuthorized: true}});
 assert.equal(result.policy.permanentDeletionAuthorized, false);
 assert.equal(result.eligible[0].permanentDeletionAuthorized, false);
});

test('native protected research reports and Site projections cannot enter cleanup under a D label',()=>{
 for(const extra of [{libraryArtifactType:'deep_research_report'},{library_artifact_type:'site'},{site_metadata:{project_id:'app-project'}},{backing_conversation_id:'chat',widget_session_id:'widget',widget_state:{}}]){
  assert.equal(classifyAsset(asset(extra)).protected,true);assert.equal(plan(asset(extra)).eligible.length,0);
 }
});

test('a metrics-only batch update cannot create another review for the same finished artifact set',()=>{
 const batch={status:'POSTABLE',updatedAt:'2026-12-01T00:00:00Z',units:[{id:'u1',fingerprint:'exact-artifact-one'},{id:'u2',fingerprint:'exact-artifact-two'}]};
 const first=reconcileCompletions({production:{batches:{batch}},now:NOW});
 const second=reconcileCompletions({production:{batches:{batch:{...batch,updatedAt:NOW,metrics:[{observedAt:NOW}]}}},previousJobs:first.jobs,now:NOW});
 assert.equal(second.created.length,0);
 const changed={...batch,units:[{id:'u1',fingerprint:'changed-artifact'},{id:'u2',fingerprint:'exact-artifact-two'}]};
 assert.equal(reconcileCompletions({production:{batches:{batch:changed}},previousJobs:first.jobs,now:NOW}).created.length,1);
});

test('quarantined assets and an authoritative failed current plan cannot remain cleanup candidates',()=>{
 const assets=[asset({assetId:'removed',providerId:'id:removed',state:'QUARANTINED',retentionStatus:'ELIGIBLE',cleanupEligible:true}),asset({assetId:'held',providerId:'id:held',retentionStatus:'ELIGIBLE',cleanupEligible:false})];
 const measured=summarizeStorage({assets,now:NOW});assert.equal(measured.providers.dropbox.cleanupCandidates,0);assert.equal(measured.providers.dropbox.recoverableStorageBytes,0);
});


test('production-family identity overrides stale temporary completion and duplicate classifications',()=>{
 const familyVariants=[{familyRole:'original'},{familyRole:'derivative'},{familyRole:'cover'},{familyRole:'delivery-package'},{rootProductionSha256:SHA},{originalRootHash:SHA},{productionFamilyId:'family-test'},{familyId:'family-test'},{activeProductionFamily:true}];
 for(const patch of familyVariants){
  const current=asset(patch),result=plan(current);
  assert.equal(classifyAsset(current).protected,true);assert.equal(reason(result),'protected_production_family');assert.equal(result.eligible.length,0);
 }
 const original=asset({assetId:'original',providerId:'original',familyRole:'original'}),derivative=asset({assetId:'derivative',providerId:'derivative',familyRole:'derivative'});
 assert.equal(duplicateGroups([original,derivative]).length,1);assert.equal(planCleanup({assets:[original,derivative],projects:[project()],now:NOW}).eligible.length,0);
 // Eligible unrelated intermediates keep the established retention/dependency path.
 assert.equal(plan(asset()).eligible.length,1);
});
test('private mail index/generations and their encrypted custody record cannot be relabeled as disposable production waste',()=>{
 for(const patch of [{name:'GS_Canonical_Mail_Private_Review_Index_R1.json'},
  {name:'GS_Canonical_Mail_Private_Generation_example.json'},
  {name:'GS Canonical Mail Private Review Generations'},
  {name:'mail-audit.json',location:'/Grill Sergeant/Command Center/mail-audit.json'},
  {name:'mail-audit-browser-r3.json',location:'/Grill Sergeant/Command Center/mail-audit-browser-r3.json'},
  {name:'mail-audit-browser-r3-packet-mail-browser-purpose-abc-mail-browser-generation-def.json',location:'/Grill Sergeant/Command Center/mail-audit-browser-r3-packet-mail-browser-purpose-abc-mail-browser-generation-def.json'},
  {name:'renamed.json',appProperties:{gsTool:'GS-MAIL-AUDIT'}},
  {name:'renamed.json',gsMailAuditRole:'owner-private-generation'}]){
  const current=asset(patch);assert.equal(classifyAsset(current).protected,true);assert.equal(plan(current).eligible.length,0);
 }
});
