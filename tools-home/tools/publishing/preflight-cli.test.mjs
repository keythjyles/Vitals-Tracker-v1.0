import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {run} from './preflight-cli.mjs';
import {inspectPublication, gitBlobSha} from './preflight.mjs';
const source = new URL('./registry.json', import.meta.url);
const seed = () => JSON.parse(readFileSync(source, 'utf8'));

test('canonical seed has referential integrity and preserves distinct audio revisions plus Turkey rendition identity', () => {
 const result = run(['validate']); assert.equal(result.valid, true); assert.ok(result.publications > 400); assert.ok(result.assets > 300);
 const r = seed(), prior = r.assets['pighead-owner-prior-score-v01'], corrected = r.assets['pighead-owner-corrected-v02'];
 assert.equal(prior.fingerprints.decodedFrameSequenceSha256, corrected.fingerprints.decodedFrameSequenceSha256);
 assert.notEqual(prior.fingerprints.audioPcmSha256, corrected.fingerprints.audioPcmSha256);
 const turkey = r.assets['turkey-owner-v12'];
 assert.ok(turkey.aliases.sha256.includes('64c60df200de9c7a57d6131b84654a54e88f855ba732735ef31250dadd6575b1'));
 assert.ok(turkey.aliases.sha256.includes('32e8d41daade65374ce2fac727fab398514ca265cbbab74151f32b904405bf2a'));
 for (const [platform, accountId] of [['youtube', 'UCxAxAQfCu8gnDzeRb1gPNcQ'], ['facebook', '1375923085607491']]) {
  const report = inspectPublication(r, {platform, accountId, kind: 'organic', contentKey: 'turkey-owner-v12',
   assetHash: turkey.aliases.sha256[0], batchId: 'fixture-seed-inspection', approvalRef: 'Fixture only', plannedAt: '2026-12-02T06:00:00Z'}, {now: '2026-12-02T06:00:00Z'});
  assert.equal(report.allowed, false); assert.ok(report.reasons.some(reason => reason.code === 'SAME_CONTENT_COOLDOWN'));
 }
});
test('CLI stages local policy activation honestly, retains source and ads, and rejects a stale source SHA', () => {
 const dir = mkdtempSync(join(tmpdir(), 'gs-publication-fixture-'));
 try {
  const registry = join(dir, 'registry.json'), input = seed(); input.policy.status = 'proposed';
  // Current hold is a test setup; this assertion does not make future registry data immutable.
  input.policy.ads.status = 'ON_HOLD'; const before = JSON.stringify(input) + '\n'; writeFileSync(registry, before);
  const event = join(dir, 'event.json'), actor = join(dir, 'actor.json'), output = join(dir, 'candidate.json');
  writeFileSync(event, JSON.stringify({id: 'fixture-activation-0001', type: 'activate_policy', authorizationRef: 'Fixture owner delegated process implementation'}));
  writeFileSync(actor, JSON.stringify({sessionId: 'fixture-registered-command', role: '00'}));
  const args = ['stage-event', '--registry', registry, '--event', event, '--actor', actor, '--output', output, '--expected-sha'];
  assert.throws(() => run([...args, '0'.repeat(40)]), /REGISTRY_SOURCE_SHA_MISMATCH/); assert.equal(existsSync(output), false);
  const receipt = run([...args, gitBlobSha(before), '--now', '2026-12-02T06:00:00Z']);
  assert.equal(receipt.mode, 'LOCAL_CANDIDATE_ONLY'); assert.equal(receipt.persisted, false); assert.equal(receipt.dispatchReady, false);
  assert.equal(readFileSync(registry, 'utf8'), before);
  const candidateBytes = readFileSync(output, 'utf8'), candidate = JSON.parse(candidateBytes);
  assert.equal(candidateBytes, JSON.stringify(candidate) + '\n'); assert.ok(Buffer.byteLength(candidateBytes) < 1024 * 1024);
  assert.deepEqual(candidate.assets, input.assets); assert.deepEqual(candidate.publications, input.publications);
  assert.equal(candidate.policy.status, 'active'); assert.equal(candidate.policy.ads.status, 'ON_HOLD');
  assert.equal(Object.keys(candidate.publications).length, Object.keys(input.publications).length);
  assert.equal(Object.values(candidate.queueChecks).filter(check => check.complete).length, Object.values(input.queueChecks).filter(check => check.complete).length);
  assert.throws(() => run([...args, gitBlobSha(before)]), /EEXIST/);
 } finally { rmSync(dir, {recursive: true, force: true}); }
});
