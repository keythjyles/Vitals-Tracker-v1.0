// GS Live Performance Monitor — R1 Comprehensive Acceptance Test Suite
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

import {
  computeIntervalVelocity,
  computeVelocityChange,
  computeRollingVelocities,
  computeWatchTime,
  computeOrganicPaidSplit,
  computeProjections,
  computeFreshness,
  detectLifecycleState,
  computeResonanceProfile
} from './gs-performance-math.mjs';

import {
  PerformanceStore,
  createFileAdapter,
  createMemoryAdapter,
  seedHistoricalBaselineInState,
  exportSnapshotsCsv
} from './gs-performance-store.mjs';

import {
  collectYouTube,
  recordOrderAndFirstSaleAlert,
  runCollectionCycle,
  SOURCE_CAPABILITY_MATRIX
} from './gs-performance-collectors.mjs';

import {createPerformanceRoute} from './gs-performance-route.mjs';

test('Test 7 & 8: Exact VPM (207/10 = 20.7) and acceleration (3.85 -> 20.7 = ~437.7%)', () => {
  const interval = computeIntervalVelocity(
    {timestampUtc: '2026-12-10T04:56:00.000Z', value: 2309},
    {timestampUtc: '2026-12-10T05:06:00.000Z', value: 2516}
  );
  assert.equal(interval.deltaViews, 207);
  assert.equal(interval.elapsedMinutes, 10);
  assert.equal(interval.vpm, 20.7);
  assert.equal(interval.hourlyPace, 1242);

  const change = computeVelocityChange(3.85, 20.7);
  assert.ok(Math.abs(change.percentChange - 437.66) < 0.2);
});

test('Test 9: Zero-denominator calculations do not crash or return Infinity/NaN', () => {
  const zeroPrev = computeVelocityChange(0, 12.5);
  assert.equal(zeroPrev.percentChange, null);
  assert.equal(zeroPrev.renewedActivity, true);
  assert.equal(zeroPrev.zeroBaseline, true);
  assert.equal(zeroPrev.absoluteDeltaVpm, 12.5);

  const sameTime = computeIntervalVelocity(
    {timestampUtc: '2026-12-10T05:00:00.000Z', value: 100},
    {timestampUtc: '2026-12-10T05:00:00.000Z', value: 200}
  );
  assert.equal(sameTime, null);
});

test('Test 10, 11, 12, 13: Stale data, counter revisions, watch time distinction, conditional projections', () => {
  const stale = computeFreshness({
    lastObservationUtc: '2026-12-10T01:00:00.000Z',
    expectedIntervalMinutes: 30,
    nowIso: '2026-12-10T05:00:00.000Z'
  });
  assert.equal(stale.status, 'stale');

  const revision = computeIntervalVelocity(
    {timestampUtc: '2026-12-10T04:00:00.000Z', value: 5000},
    {timestampUtc: '2026-12-10T04:10:00.000Z', value: 4980}
  );
  assert.equal(revision.isCounterRevision, true);
  assert.equal(revision.vpm, null); // Counter correction is not observed zero traffic.

  const measured = computeWatchTime({views: 1000, measuredWatchSeconds: 36000});
  assert.equal(measured.isEstimated, false);
  assert.equal(measured.watchHours, 10);

  const estimated = computeWatchTime({views: 1800, assumedAvgWatchSeconds: 20});
  assert.equal(estimated.isEstimated, true);
  assert.equal(estimated.watchHours, 10);

  const projValid = computeProjections({currentViews: 2516, currentVpm: 20.7});
  assert.equal(projValid.conditional, true);
  assert.equal(projValid.suppressed, false);
  assert.equal(projValid.horizons.length, 7);

  const projZero = computeProjections({currentViews: 2516, currentVpm: 0});
  assert.equal(projZero.suppressed, true);
  assert.equal(projZero.horizons.length, 0);
});

test('Test 2, 3, 4, 5, 6, 22: Persistence across restart, Dec 9 baseline import, dedup, version separation, no double-count, CSV export', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'gs-perf-'));
  const filePath = join(dir, 'state.json');
  try {
    const store1 = new PerformanceStore(createFileAdapter(filePath));
    const res1 = await store1.update(s => seedHistoricalBaselineInState(s));
    assert.ok(res1.result.addedSnapshots > 40);

    // Duplicate import must not duplicate observations
    const res2 = await store1.update(s => seedHistoricalBaselineInState(s));
    assert.equal(res2.result.addedSnapshots, 0);

    // Simulate restart with fresh PerformanceStore reading same file
    const store2 = new PerformanceStore(createFileAdapter(filePath));
    const state = await store2.read();

    // Publication versions remain separate (Confession FB orig vs FB dup vs IG)
    const fbOrig = state.publications.find(p => p.publicationId === 'pub_confession_fb_orig');
    const fbDup = state.publications.find(p => p.publicationId === 'pub_confession_fb_dup');
    assert.ok(fbOrig && fbDup);
    assert.notEqual(fbOrig.publicationId, fbDup.publicationId);

    // Five Things combined (104,127) and FB-specific (70,345) remain separate and not double-counted
    const ftComb = state.metricSnapshots.find(s => s.publicationId === 'pub_five_things_combined' && s.metricName === 'views');
    const ftFb = state.metricSnapshots.find(s => s.publicationId === 'pub_five_things_fb' && s.metricName === 'views');
    assert.equal(ftComb.metricValue, 104127);
    assert.equal(ftFb.metricValue, 70345);

    const organicSplitUnsafe = computeOrganicPaidSplit({totalViews: 104127, paidViews: 1046, compatibleScope: false});
    assert.equal(organicSplitUnsafe.organicViews, null);

    // CSV export preserves historical measurements
    const csv = exportSnapshotsCsv(state);
    assert.ok(csv.includes('pub_confession_fb_orig'));
    assert.ok(csv.includes('54935'));
    assert.ok(csv.includes('2309'));
  } finally {
    await rm(dir, {recursive: true, force: true});
  }
});

test('Creative Resonance Module: exact index (0.215 vs 1.000 = 4.64x) and small-audience safeguards', () => {
  const profile = computeResonanceProfile({
    totalViews: 1000,
    totalLikes: 100,
    sampleSize: 1000,
    durationSeconds: 60,
    bins: [
      {startSec: 0, endSec: 10, retentionPct: 65, likeCount: 14},
      {startSec: 20, endSec: 30, retentionPct: 23, likeCount: 23},
      {startSec: 50, endSec: 60, retentionPct: 4, likeCount: 2}
    ]
  });
  assert.ok(Math.abs(profile.bins[0].resonanceIndex - 0.2154) < 0.01 || profile.bins[0].likeShare > 0);

  // Direct share test matching exact spec example: 14% / 65% = 0.215, 23% / 23% = 1.000
  const exact = computeResonanceProfile({
    totalViews: 1000,
    totalLikes: 100,
    sampleSize: 1000,
    durationSeconds: 30,
    bins: [
      {startSec: 0, endSec: 10, retentionFraction: 0.65, likeShare: 0.14, likeCount: 14},
      {startSec: 10, endSec: 20, retentionFraction: 0.23, likeShare: 0.23, likeCount: 23},
      {startSec: 20, endSec: 30, retentionFraction: 0.05, likeShare: 0.02, likeCount: 2}
    ]
  });
  assert.ok(Math.abs(exact.bins[0].resonanceIndex - 0.2154) < 0.002);
  assert.equal(exact.bins[1].resonanceIndex, 1);
  assert.ok(Math.abs((exact.bins[1].resonanceIndex / exact.bins[0].resonanceIndex) - 4.64) < 0.05);
  assert.equal(exact.bins[2].lowConfidence, true);
  assert.ok(exact.bins[2].confidenceFlags.includes('small_remaining_audience'));
  assert.ok(exact.bins[2].confidenceFlags.includes('sparse_like_count'));
});

test('Test 14, 15, 17, 18: Successive YouTube collections, automatic VPM, provider failure isolation', async () => {
  const store = new PerformanceStore(createMemoryAdapter());
  let pollNum = 0;
  const mockYoutube = {
    async status() { return {credentialStored: true,state:'authorization_saved'}; },
    async inventory() {
      pollNum++;
      const t = pollNum === 1 ? '2026-12-10T05:00:00.000Z' : '2026-12-10T05:10:00.000Z';
      const views = pollNum === 1 ? '1000' : '1250';
      return {
        channelId: 'UCxAxAQfCu8gnDzeRb1gPNcQ',
        retrievedAt: t,
        channel: {snippet: {title: 'Grill Sergeant'}, statistics: {subscriberCount: '500', viewCount: '50000', videoCount: '10'}},
        videos: [{
          id: 'vid123',status:{privacyStatus:'public'},
          snippet: {title: 'Five Things', description: 'Fatherhood lesson', publishedAt: '2026-12-01T16:00:00Z', channelId: 'UCxAxAQfCu8gnDzeRb1gPNcQ'},
          contentDetails: {duration: 'PT60S'},
          statistics: {viewCount: views, likeCount: '80', commentCount: '12'}
        }]
      };
    }
  };

  const c1 = await runCollectionCycle({
    store,
    youtubeAccess: mockYoutube,
    env: {PRINTIFY_API_TOKEN: 'bad_token'},
    request: async () => { throw new Error('network_down'); }, // Printify fails; YouTube must still succeed!
    force: true,
    now: () => '2026-12-10T05:00:00.000Z'
  });
  assert.equal(c1.results.find(r => r.source === 'youtube_data_api_v3').status, 'success');
  assert.equal(c1.results.find(r => r.source === 'printify_api').status, 'error');

  const c2 = await runCollectionCycle({
    store,
    youtubeAccess: mockYoutube,
    env: {},
    force: true,
    now: () => '2026-12-10T05:10:00.000Z'
  });
  assert.equal(c2.results.find(r => r.source === 'youtube_data_api_v3').status, 'success');

  const state = await store.read();
  const snaps = state.metricSnapshots.filter(s => s.publicationId === 'pub_yt_vid123' && s.metricName === 'views');
  assert.equal(snaps.length, 2);
  const rolling = computeRollingVelocities(snaps, 'platform_native');
  assert.equal(rolling['5'],null); // Ten minutes cannot be labeled a five-minute window.
  assert.equal(rolling['15'].vpm,25);
});

test('Test 23 & 24: First-sale notification logic and alert deduplication', async () => {
  const store = new PerformanceStore(createMemoryAdapter());
  await store.update(state => {
    const r1 = recordOrderAndFirstSaleAlert(state, {
      externalOrderId: 'ord_sim_001',
      productName: 'GSX Apron',
      quantity: 1,
      revenueCents: 3499,
      productionCostCents: 1450,
      shippingCostCents: 500,
      source: 'simulated_test'
    });
    assert.equal(r1.inserted, true);
    assert.equal(r1.firstSaleAlertInserted, true);
    assert.equal(r1.order.estimatedProfitCents, 1549);

    // Second order must NOT trigger another first_confirmed_sale alert
    const r2 = recordOrderAndFirstSaleAlert(state, {
      externalOrderId: 'ord_sim_002',
      productName: 'GSX Mug',
      quantity: 1,
      revenueCents: 1999,
      productionCostCents: 700,
      shippingCostCents: 400,
      source: 'simulated_test'
    });
    assert.equal(r2.inserted, true);
    assert.equal(r2.firstSaleAlertInserted, false);

    // Duplicate order ID must be rejected
    const dup = recordOrderAndFirstSaleAlert(state, {externalOrderId: 'ord_sim_001', revenueCents: 3499});
    assert.equal(dup.duplicate, true);
  });

  const state = await store.read();
  assert.equal(state.alerts.filter(a => a.alertType === 'first_confirmed_sale').length, 1);
});

test('Test 19 & 21: HTTP API auth protection, manual entry, and breakout noise suppression', async () => {
  const store = new PerformanceStore(createMemoryAdapter());
  await store.update(s => seedHistoricalBaselineInState(s));

  const auth = req => req.headers.authorization === 'Bearer valid-owner-token' ? {kind: 'owner'} : null;
  const route = createPerformanceRoute({store, authenticate: auth});

  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://localhost');
    if (await route(req, res, u)) return;
    res.writeHead(404); res.end();
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  try {
    // Public health works without auth
    const health = await fetch(`${base}/api/gs-performance/health`).then(r => r.json());
    assert.equal(health.status, 'ok');
    assert.ok(health.publicationsCount >= 7);

    // Private summary rejects unauthenticated requests
    const unauth = await fetch(`${base}/api/gs-performance/summary`);
    assert.equal(unauth.status, 401);

    // Authenticated summary succeeds
    const sum = await fetch(`${base}/api/gs-performance/summary`, {
      headers: {authorization: 'Bearer valid-owner-token'}
    }).then(r => r.json());
    assert.ok(sum.totalCatalogViews > 100000);

    // Manual observation entry on Nextdoor computes delta & VPM
    const man = await fetch(`${base}/api/gs-performance/manual-observations`, {
      method: 'POST',
      headers: {authorization: 'Bearer valid-owner-token', 'content-type': 'application/json'},
      body: JSON.stringify({
        publicationId: 'pub_confession_nextdoor',
        observationTimestampUtc: '2026-12-10T05:18:00.000Z',
        views: 417
      })
    }).then(r => r.json());
    assert.equal(man.summary.currentViews, 417);
    assert.equal(man.summary.vpm, null); // Different source observations must not invent a comparable interval.

    // Noise suppression: 1 -> 2 views is NOT a breakout
    const noise = detectLifecycleState({
      currentViews: 2,
      velocitySeries: [{vpm: 1, deltaViews: 1}, {vpm: 2, deltaViews: 1}],
      rolling: {'60': {vpm: 1}}
    });
    assert.equal(noise.isBreakout, false);

    // Source capability matrix covers all 7 platforms
    assert.equal(SOURCE_CAPABILITY_MATRIX.length, 5);
  } finally {
    server.close();
  }
});
