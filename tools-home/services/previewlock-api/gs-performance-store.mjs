// GS Live Performance Monitor — R1
// Durable persistence layer (Dropbox JSON store with rev-guarded CAS + local file/memory adapter for tests).
// All timestamps stored in UTC ISO-8601. Cumulative counters preserved append-only.

import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {PERFORMANCE_RESERVE} from './gs-capacity.mjs';
import {readJsonObjectStream} from './gs-json-stream.mjs';

export const CONTENT_CATEGORIES = [
  'Fatherhood',
  'Affirmations',
  'Comedy',
  'Grilling',
  'Table to Farm',
  'Patriotic',
  'Blue Angels',
  'Veteran advocacy',
  'VA educational content'
];

export const DEFAULT_STORE_PATH = '/Grill Sergeant/GS Performance Monitor/state.json';

export function emptyState() {
  return {
    schema: 1,
    updatedAtUtc: new Date().toISOString(),
    accounts: [],
    productions: [],
    publications: [],
    metricSnapshots: [],
    accountSnapshots: [],
    collectionRuns: [],
    orders: [],
    alerts: [],
    manualImports: [],
    resonanceProfiles: [],
    starsReports: [],
    creativeAnnotations: [],
    checkpoints: {},
    settings: {
      timezone: 'America/Chicago',
      quietHoursStartHour: 22,
      quietHoursEndHour: 7,
      defaultAssumedAvgWatchSeconds: 20,
      alertCooldownMinutes: 180
    }
  };
}

/**
 * Convert Central Time (America/Chicago) local date-time string on 2026-12-09 (CST = UTC-6) to UTC ISO string.
 * Uses Intl.DateTimeFormat to resolve America/Chicago offset accurately across DST/standard time.
 */
export function chicagoToUtcIso(year, month, day, hour24, minute, second = 0) {
  // Start with UTC guess assuming CST (-6)
  const approxUtc = new Date(Date.UTC(year, month - 1, day, hour24 + 6, minute, second));
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  });
  const parts = Object.fromEntries(fmt.formatToParts(approxUtc).map(p => [p.type, p.value]));
  const renderedHour = Number(parts.hour) === 24 ? 0 : Number(parts.hour);
  const diffMin = ((hour24 - renderedHour) * 60) + (minute - Number(parts.minute));
  return new Date(approxUtc.getTime() + diffMin * 60000).toISOString();
}

export function createDropboxAdapter(getToken, request = fetch, path = DEFAULT_STORE_PATH, capacity = null, minimumReserve = PERFORMANCE_RESERVE) {
  let cachedRev = null;
  return {
    async read() {
      const t = await getToken();
      const r = await request('https://content.dropboxapi.com/2/files/download', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + t,
          'dropbox-api-arg': JSON.stringify({path})
        },
        signal: AbortSignal.timeout(20000)
      });
      if (!r.ok) {
        const txt = await r.text();
        if (txt.includes('not_found')) {
          cachedRev = null;
          return {state: emptyState(), rev: null};
        }
        throw new Error('dropbox_read_failed: ' + txt.slice(0, 200));
      }
      const meta = JSON.parse(r.headers.get('dropbox-api-result') || '{}');
      cachedRev = meta.rev || null;
      if(capacity){
        // Check the provider's current byte count before hydrating a growing
        // history; a stale estimate must not turn the next read into an OOM.
        capacity.record('largestStateBytes',Number(meta.size)||0);
        try{await capacity.requireHeadroom(Math.max(minimumReserve,(Number(meta.size)||0)*6));}
        catch(error){await r.body?.cancel().catch(()=>{});throw error;}
      }
      const state = r.body ? await readJsonObjectStream(r.body) : await r.json();
      capacity?.record('upstreamReads');
      capacity?.record('upstreamBytes', Number(meta.size)||0);
      capacity?.record('largestStateBytes', Number(meta.size)||0);
      return {state, rev: cachedRev};
    },
    async write(state, expectedRev = cachedRev) {
      const t = await getToken();
      const folder = path.slice(0, path.lastIndexOf('/'));
      await request('https://api.dropboxapi.com/2/files/create_folder_v2', {
        method: 'POST',
        headers: {authorization: 'Bearer ' + t, 'content-type': 'application/json'},
        body: JSON.stringify({path: folder, autorename: false}),
        signal: AbortSignal.timeout(15000)
      }).catch(() => {});

      const mode = expectedRev ? {'.tag': 'update', update: expectedRev} : {'.tag': 'add'};
      const r = await request('https://content.dropboxapi.com/2/files/upload', {
        method: 'POST',
        headers: {
          authorization: 'Bearer ' + t,
          'content-type': 'application/octet-stream',
          'dropbox-api-arg': JSON.stringify({path, mode, autorename: false, strict_conflict: true, mute: true})
        },
        body: JSON.stringify(state),
        signal: AbortSignal.timeout(25000)
      });
      if (!r.ok) {
        const txt = await r.text();
        const err = new Error('dropbox_write_failed: ' + txt.slice(0, 200));
        err.status = r.status;
        throw err;
      }
      const receipt = await r.json();
      cachedRev = receipt.rev || null;
      return {rev: cachedRev, persisted: true};
    }
  };
}

export function createFileAdapter(filePath) {
  return {
    async read() {
      try {
        const raw = await readFile(filePath, 'utf8');
        const state = JSON.parse(raw);
        return {state, rev: String(state._rev || 1)};
      } catch (err) {
        if (err.code === 'ENOENT') return {state: emptyState(), rev: null};
        throw err;
      }
    },
    async write(state) {
      await mkdir(dirname(filePath), {recursive: true});
      const next = {...state, _rev: (Number(state._rev) || 0) + 1};
      await writeFile(filePath, JSON.stringify(next, null, 2), 'utf8');
      return {rev: String(next._rev), persisted: true};
    }
  };
}

export function createMemoryAdapter(initialState = null) {
  let stored = initialState ? JSON.parse(JSON.stringify(initialState)) : emptyState();
  let rev = initialState ? '1' : null;
  return {
    async read() {
      return {state: JSON.parse(JSON.stringify(stored)), rev};
    },
    async write(state) {
      stored = JSON.parse(JSON.stringify(state));
      rev = String((Number(rev) || 0) + 1);
      return {rev, persisted: true};
    }
  };
}

export function snapshotDedupKey({publicationId, source, observationTimestampUtc, metricName, metricScope}) {
  return createHash('sha256')
    .update(`${publicationId}|${source}|${observationTimestampUtc}|${metricName}|${metricScope}`)
    .digest('hex');
}

export function accountSnapshotDedupKey({accountId, source, observationTimestampUtc, metricName}) {
  return createHash('sha256')
    .update(`${accountId}|${source}|${observationTimestampUtc}|${metricName}`)
    .digest('hex');
}

export class PerformanceStore {
  constructor(adapter, {capacity = null, onSnapshot = null} = {}) {
    this.adapter = adapter;
    this.capacity = capacity;
    this.generation = 0;
    this.onSnapshot = onSnapshot;
    this._mutex = Promise.resolve();
    this._readPending = null;
  }

  async read() {
    // Read consumers inspect a shared in-flight snapshot. Updates always load
    // their own fresh CAS working copy and never mutate a reader's snapshot.
    if (!this._readPending) this._readPending = this._heavy('performance_read', async () => {
      const {state, rev} = await this.adapter.read();
      await this.onSnapshot?.(state);
      return {...emptyState(), ...state, _rev: rev};
    });
    const pending = this._readPending;
    try { return await pending; }
    finally { if (this._readPending === pending) this._readPending = null; }
  }

  _heavy(label, operation) { return this.capacity ? this.capacity.run(label, this.adapter.lightweight?64*1048576:PERFORMANCE_RESERVE, operation) : Promise.resolve().then(operation); }

  inspect(project) {
    // The capacity lease includes projection/serialization, so no history is
    // returned to the polling cache or retained while another load starts.
    return this._heavy('performance_projection', async () => {
      const {state, rev} = await this.adapter.read();
      await this.onSnapshot?.(state);
      return project({...emptyState(), ...state, _rev: rev});
    });
  }

  async update(mutator) {
    const run = this._mutex.then(() => this._heavy('performance_update', async () => {
      this.generation++;
      try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const {state, rev} = await this.adapter.read();
        const working = {...emptyState(), ...state};
        const result = await mutator(working);
        working.updatedAtUtc = new Date().toISOString();
        try {
          const receipt = await this.adapter.write(working, rev);
          await this.onSnapshot?.(working);
          return {state: working, result, receipt};
        } catch (err) {
          if (err.status === 409 && attempt < 2) continue;
          throw err;
        } finally {
          // A read begun before this write must not serve a later reader.
          this._readPending = null;
        }
      }
      } finally { this.generation++; this._readPending = null; }
    }));
    // Keep only a completion barrier, not the last entire metric-history result.
    this._mutex = run.then(() => undefined, () => undefined);
    return run;
  }
}

export function upsertAccount(state, account) {
  const idx = state.accounts.findIndex(a => a.accountId === account.accountId);
  if (idx >= 0) {
    state.accounts[idx] = {...state.accounts[idx], ...account};
    return state.accounts[idx];
  }
  const rec = {
    accountId: account.accountId,
    platform: account.platform,
    displayName: account.displayName,
    externalAccountId: account.externalAccountId,
    connectionStatus: account.connectionStatus || 'awaiting_owner_auth',
    timezone: account.timezone || 'America/Chicago',
    sourceProvider: account.sourceProvider || null,
    lastCheckedAtUtc: account.lastCheckedAtUtc || null,
    createdAtUtc: account.createdAtUtc || new Date().toISOString()
  };
  state.accounts.push(rec);
  return rec;
}

export function upsertProduction(state, prod) {
  const idx = state.productions.findIndex(p => p.productionId === prod.productionId);
  if (idx >= 0) {
    state.productions[idx] = {...state.productions[idx], ...prod};
    return state.productions[idx];
  }
  const rec = {
    productionId: prod.productionId,
    title: prod.title,
    category: prod.category || 'Fatherhood',
    parentProductionId: prod.parentProductionId || null,
    assetVersion: prod.assetVersion || 'Original',
    durationSeconds: prod.durationSeconds ?? null,
    releaseStatus: prod.releaseStatus || 'published',
    creativeNotes: prod.creativeNotes || '',
    createdAtUtc: prod.createdAtUtc || new Date().toISOString()
  };
  state.productions.push(rec);
  return rec;
}

export function upsertPublication(state, pub) {
  const idx = state.publications.findIndex(
    p => p.publicationId === pub.publicationId ||
      (p.platform === pub.platform && p.platformAccountId === pub.platformAccountId && p.nativePublicationId === pub.nativePublicationId)
  );
  if (idx >= 0) {
    // Preserve manual corrections to productionId/versionLabel/designation/category if already set
    const existing = state.publications[idx];
    state.publications[idx] = {
      ...existing,
      ...pub,
      publicationId: existing.publicationId,
      manualProductionOverride:existing.manualProductionOverride||pub.manualProductionOverride===true,
      manualVersionOverride:existing.manualVersionOverride||pub.manualVersionOverride===true,
      manualDesignationOverride:existing.manualDesignationOverride||pub.manualDesignationOverride===true,
      designation:existing.manualDesignationOverride?existing.designation:(pub.designation||existing.designation),
      productionId: existing.manualProductionOverride ? existing.productionId : (pub.productionId || existing.productionId),
      contentCategory: existing.manualCategoryOverride ? existing.contentCategory : (pub.contentCategory || existing.contentCategory),
      versionLabel: existing.manualVersionOverride ? existing.versionLabel : (pub.versionLabel || existing.versionLabel)
    };
    return state.publications[idx];
  }
  const rec = {
    publicationId: pub.publicationId,
    productionId: pub.productionId,
    internalAssetVersionId: pub.internalAssetVersionId || null,
    manualProductionOverride:pub.manualProductionOverride===true,
    manualVersionOverride:pub.manualVersionOverride===true,
    manualDesignationOverride:pub.manualDesignationOverride===true,
    accountId: pub.accountId,
    platform: pub.platform,
    platformAccountId: pub.platformAccountId,
    nativePublicationId: pub.nativePublicationId,
    crosspostGroupId:pub.crosspostGroupId||null,
    publicationUrl: pub.publicationUrl || null,
    publicationTitle: pub.publicationTitle,
    publishedAtUtc: pub.publishedAtUtc || null,
    durationSeconds: pub.durationSeconds ?? null,
    contentCategory: pub.contentCategory || 'Fatherhood',
    versionLabel: pub.versionLabel || 'Original',
    designation: pub.designation || 'original',
    paidPromotionStatus: pub.paidPromotionStatus || 'organic',
    dataSource: pub.dataSource,
    collectionStatus: pub.collectionStatus || 'active',
    thumbnailUrl: pub.thumbnailUrl || null,
    assumedAvgWatchSeconds: pub.assumedAvgWatchSeconds ?? 20
  };
  state.publications.push(rec);
  return rec;
}

/**
 * Append-only metric snapshot insertion with strict deduplication.
 * Never overwrites existing historical values.
 */
export function appendMetricSnapshot(state, snap) {
  if(snap.metricValue===null||snap.metricValue===undefined||snap.metricValue===''||!Number.isFinite(Number(snap.metricValue)))throw Error('invalid_metric_value');
  const key = snap.dedupKey || snapshotDedupKey(snap);
  if (state.metricSnapshots.some(s => s.dedupKey === key)) {
    return {inserted: false, duplicate: true, dedupKey: key};
  }
  const rec = {
    snapshotId: snap.snapshotId || 'snap_' + key.slice(0, 16),
    publicationId: snap.publicationId,
    observationTimestampUtc: snap.observationTimestampUtc,
    providerReportingTimestampUtc: snap.providerReportingTimestampUtc || null,
    source: snap.source,
    metricName: snap.metricName,
    metricValue: Number(snap.metricValue),
    metricScope: snap.metricScope || 'platform_native',
    unit: snap.unit || 'count',
    qualityStatus: snap.qualityStatus || 'verified_live',
    sourceReference:snap.sourceReference||null,confidence:snap.confidence??null,reportingWindow:snap.reportingWindow||null,
    dedupKey: key
  };
  state.metricSnapshots.push(rec);
  return {inserted: true, duplicate: false, snapshot: rec};
}

export function appendAccountSnapshot(state, snap) {
  const key = snap.dedupKey || accountSnapshotDedupKey(snap);
  if (state.accountSnapshots.some(s => s.dedupKey === key)) {
    return {inserted: false, duplicate: true};
  }
  const rec = {
    snapshotId: snap.snapshotId || 'acct_' + key.slice(0, 16),
    accountId: snap.accountId,
    observationTimestampUtc: snap.observationTimestampUtc,
    providerTimestampUtc: snap.providerTimestampUtc || null,
    metricName: snap.metricName,
    metricValue: Number(snap.metricValue),
    source: snap.source,
    dedupKey: key
  };
  state.accountSnapshots.push(rec);
  return {inserted: true, duplicate: false, snapshot: rec};
}

export function appendAlert(state, alert) {
  if (state.alerts.some(a => a.dedupKey === alert.dedupKey)) {
    return {inserted: false, duplicate: true};
  }
  const rec = {
    alertId: alert.alertId || 'alrt_' + createHash('sha256').update(alert.dedupKey).digest('hex').slice(0, 12),
    targetId: alert.targetId,
    targetKind: alert.targetKind,
    alertType: alert.alertType,
    triggeringMeasurement: alert.triggeringMeasurement,
    createdAtUtc: alert.createdAtUtc || new Date().toISOString(),
    deliveryStatus: alert.deliveryStatus || 'pending',
    dedupKey: alert.dedupKey
  };
  state.alerts.push(rec);
  return {inserted: true, duplicate: false, alert: rec};
}

/**
 * Idempotent importer for the December 9, 2026 Historical Baseline dataset.
 */
export function seedHistoricalBaselineInState(state) {
  let addedSnapshots = 0;

  // 1. Accounts
  const accounts = [
    {accountId: 'acct_fb_916969164776205', platform: 'facebook', displayName: 'Grill Sergeant (Facebook Page)', externalAccountId: '916969164776205', connectionStatus: 'awaiting_owner_auth', sourceProvider: 'meta_graph_api'},
    {accountId: 'acct_ig_the_grill_sergeant', platform: 'instagram', displayName: '@the.grill.sergeant / @sergeant_grill', externalAccountId: 'the.grill.sergeant', connectionStatus: 'awaiting_owner_auth', sourceProvider: 'meta_graph_api'},
    {accountId: 'acct_yt_UCxAxAQfCu8gnDzeRb1gPNcQ', platform: 'youtube', displayName: 'Grill Sergeant (YouTube)', externalAccountId: 'UCxAxAQfCu8gnDzeRb1gPNcQ', connectionStatus: 'connected', sourceProvider: 'youtube_data_api_v3'},
    {accountId: 'acct_tt_the_grill_sergeant', platform: 'tiktok', displayName: '@the.grill.sergeant (TikTok)', externalAccountId: 'the.grill.sergeant', connectionStatus: 'awaiting_owner_auth', sourceProvider: 'tiktok_display_api_v2'},
    {accountId: 'acct_nd_grill_sergeant', platform: 'nextdoor', displayName: 'Grill Sergeant (Nextdoor)', externalAccountId: 'nextdoor_manual', connectionStatus: 'manual_only', sourceProvider: 'manual_entry'},
    {accountId: 'acct_metricool_7457339', platform: 'metricool', displayName: 'Metricool Brand 7457339', externalAccountId: '7457339', connectionStatus: 'unavailable', sourceProvider: 'metricool_api'},
    {accountId: 'acct_printify_gsx', platform: 'printify', displayName: 'Grill Sergeant Exchange (Printify)', externalAccountId: 'grill-sergeant-exchange', connectionStatus: 'awaiting_owner_auth', sourceProvider: 'printify_api_and_gmail'}
  ];
  for (const a of accounts) upsertAccount(state, a);

  // 2. Productions
  const productions = [
    {productionId: 'prod_five_things', title: 'Before I Drop Dead, Son — Five Things', category: 'Fatherhood', assetVersion: 'Original', durationSeconds: 60.28},
    {productionId: 'prod_five_things_b', title: 'Five Things — Version B', category: 'Fatherhood', parentProductionId: 'prod_five_things', assetVersion: 'Version B'},
    {productionId: 'prod_unconditional_love', title: 'Five Things — Unconditional Love', category: 'Fatherhood', parentProductionId: 'prod_five_things', assetVersion: 'Derivative Lesson'},
    {productionId: 'prod_confession', title: "DROP DEAD GUILTY — A Father's Confession", category: 'Fatherhood', assetVersion: 'Original', durationSeconds: 60.96},
    {productionId: 'prod_confession_b', title: "A Father's Confession — Version B", category: 'Fatherhood', parentProductionId: 'prod_confession', assetVersion: 'Version B'}
  ];
  for (const p of productions) upsertProduction(state, p);

  // 3. Publications (strictly separated per platform, version, and duplicate)
  const pubs = [
    {
      publicationId: 'pub_confession_fb_orig',
      productionId: 'prod_confession',
      internalAssetVersionId: '23698.mp4',
      accountId: 'acct_fb_916969164776205',
      platform: 'facebook',
      platformAccountId: '916969164776205',
      nativePublicationId: 'fb_confession_orig_20261209',
      publicationTitle: "A Father's Confession — Facebook Original",
      publishedAtUtc: chicagoToUtcIso(2026, 12, 9, 17, 0),
      durationSeconds: 60.96,
      contentCategory: 'Fatherhood',
      versionLabel: 'Original',
      designation: 'original',
      dataSource: 'manual_historical_baseline',
      collectionStatus: 'active'
    },
    {
      publicationId: 'pub_confession_ig',
      productionId: 'prod_confession',
      internalAssetVersionId: '23698.mp4',
      accountId: 'acct_ig_the_grill_sergeant',
      platform: 'instagram',
      platformAccountId: 'the.grill.sergeant',
      nativePublicationId: 'ig_confession_20261209',
      publicationTitle: "A Father's Confession — Instagram Listing",
      publishedAtUtc: chicagoToUtcIso(2026, 12, 9, 17, 0),
      durationSeconds: 60.96,
      contentCategory: 'Fatherhood',
      versionLabel: 'Original',
      designation: 'cross_post',
      dataSource: 'manual_historical_baseline',
      collectionStatus: 'active'
    },
    {
      publicationId: 'pub_confession_fb_dup',
      productionId: 'prod_confession',
      internalAssetVersionId: '23698.mp4',
      accountId: 'acct_fb_916969164776205',
      platform: 'facebook',
      platformAccountId: '916969164776205',
      nativePublicationId: 'fb_confession_dup_20261209',
      publicationTitle: "A Father's Confession — Duplicate Facebook Publication",
      publishedAtUtc: chicagoToUtcIso(2026, 12, 9, 22, 30),
      durationSeconds: 60.96,
      contentCategory: 'Fatherhood',
      versionLabel: 'Duplicate FB',
      designation: 'duplicate',
      dataSource: 'manual_historical_baseline',
      collectionStatus: 'active'
    },
    {
      publicationId: 'pub_five_things_combined',
      productionId: 'prod_five_things',
      internalAssetVersionId: '22524.mp4',
      accountId: 'acct_ig_the_grill_sergeant',
      platform: 'instagram',
      platformAccountId: 'the.grill.sergeant',
      nativePublicationId: 'five_things_combined_insights',
      publicationTitle: 'Before I Drop Dead, Son — Five Things (Combined Insights)',
      publishedAtUtc: chicagoToUtcIso(2026, 12, 1, 10, 0),
      durationSeconds: 60.28,
      contentCategory: 'Fatherhood',
      versionLabel: 'Original',
      designation: 'original',
      paidPromotionStatus: 'mixed',
      dataSource: 'manual_historical_baseline',
      collectionStatus: 'active',
      assumedAvgWatchSeconds: 24
    },
    {
      publicationId: 'pub_five_things_fb',
      productionId: 'prod_five_things',
      internalAssetVersionId: '22524.mp4',
      accountId: 'acct_fb_916969164776205',
      platform: 'facebook',
      platformAccountId: '916969164776205',
      nativePublicationId: 'five_things_fb_specific',
      publicationTitle: 'Before I Drop Dead, Son — Five Things (Facebook-Specific)',
      publishedAtUtc: chicagoToUtcIso(2026, 12, 1, 10, 0),
      durationSeconds: 60.28,
      contentCategory: 'Fatherhood',
      versionLabel: 'Original',
      designation: 'cross_post',
      dataSource: 'manual_historical_baseline',
      collectionStatus: 'active',
      assumedAvgWatchSeconds: 24
    },
    {
      publicationId: 'pub_unconditional_love_ig',
      productionId: 'prod_unconditional_love',
      accountId: 'acct_ig_the_grill_sergeant',
      platform: 'instagram',
      platformAccountId: 'the.grill.sergeant',
      nativePublicationId: 'ig_unconditional_love_20261209',
      publicationTitle: 'Unconditional Love — Instagram',
      publishedAtUtc: chicagoToUtcIso(2026, 12, 9, 22, 0),
      contentCategory: 'Fatherhood',
      versionLabel: 'Derivative',
      designation: 'derivative',
      dataSource: 'manual_historical_baseline',
      collectionStatus: 'active'
    },
    {
      publicationId: 'pub_confession_nextdoor',
      productionId: 'prod_confession',
      accountId: 'acct_nd_grill_sergeant',
      platform: 'nextdoor',
      platformAccountId: 'nextdoor_manual',
      nativePublicationId: 'nd_confession_20261209',
      publicationTitle: "A Father's Confession — Nextdoor",
      publishedAtUtc: chicagoToUtcIso(2026, 12, 9, 18, 0),
      contentCategory: 'Fatherhood',
      versionLabel: 'Original',
      designation: 'cross_post',
      dataSource: 'manual_historical_baseline',
      collectionStatus: 'manual_only'
    }
  ];
  for (const p of pubs) upsertPublication(state, p);

  const add = (pubId, h, m, metricName, value, scope = 'platform_native') => {
    const res = appendMetricSnapshot(state, {
      publicationId: pubId,
      observationTimestampUtc: chicagoToUtcIso(2026, 12, 9, h, m),
      source: 'manual_historical_baseline',
      metricName,
      metricValue: value,
      metricScope: scope,
      qualityStatus: 'manual_reported'
    });
    if (res.inserted) addedSnapshots++;
  };

  // A Father's Confession — Facebook original (Dec 9, 2026 CT)
  const fbConfession = [
    [18, 10, 24716], [18, 17, 26655], [18, 20, 27175], [18, 21, 27795],
    [18, 31, 30216], [18, 46, 36132], [18, 55, 39123], [18, 59, 39654],
    [19, 13, 42804], [19, 22, 44569], [19, 28, 46529], [19, 38, 48829],
    [19, 45, 50419], [19, 55, 52788], [20, 3, 53306], [21, 20, 54431],
    [21, 26, 54476], [22, 15, 54731], [22, 33, 54805], [22, 54, 54868],
    [23, 13, 54935]
  ];
  for (const [h, m, v] of fbConfession) add('pub_confession_fb_orig', h, m, 'views', v, 'platform_native');
  add('pub_confession_fb_orig', 21, 20, 'attributed_follows', 326, 'platform_native');

  // A Father's Confession — Instagram listing (preserve reported scope; may include FB cross-post views)
  const igConfession = [
    [18, 19, 1472], [18, 26, 1485], [18, 29, 1487], [19, 27, 1725],
    [19, 37, 1778], [19, 49, 1852], [20, 6, 1921], [21, 19, 2040],
    [22, 20, 2174], [22, 30, 2209], [22, 56, 2309], [23, 6, 2516],
    [23, 13, 2548]
  ];
  for (const [h, m, v] of igConfession) add('pub_confession_ig', h, m, 'views', v, 'ig_reported_may_include_fb');

  // Confession — duplicate Facebook publication
  add('pub_confession_fb_dup', 23, 1, 'views', 1038, 'platform_native');
  add('pub_confession_fb_dup', 23, 4, 'views', 1077, 'platform_native');
  add('pub_confession_fb_dup', 23, 13, 'views', 1113, 'platform_native');

  // Five Things — Combined insights at ~10:37 PM CT
  add('pub_five_things_combined', 22, 37, 'views', 104127, 'cross_post_combined');
  add('pub_five_things_combined', 22, 37, 'paid_views', 1046, 'paid');
  add('pub_five_things_combined', 22, 37, 'shares', 1668, 'cross_post_combined');
  add('pub_five_things_combined', 22, 37, 'likes', 1771, 'cross_post_combined');
  add('pub_five_things_combined', 22, 37, 'saves', 326, 'cross_post_combined');
  add('pub_five_things_combined', 22, 37, 'interactions', 3906, 'cross_post_combined');
  add('pub_five_things_combined', 22, 37, 'attributed_follows', 430, 'cross_post_combined');

  // Five Things — Facebook-specific listing at 11:13 PM CT (kept separate; never added to combined)
  add('pub_five_things_fb', 23, 13, 'views', 70345, 'platform_native');

  // Unconditional Love — Instagram
  const igLove = [
    [22, 20, 87], [22, 30, 231], [22, 56, 319], [23, 6, 331], [23, 13, 337]
  ];
  for (const [h, m, v] of igLove) add('pub_unconditional_love_ig', h, m, 'views', v, 'platform_native');

  // Nextdoor — Confession
  add('pub_confession_nextdoor', 22, 58, 'views', 357, 'platform_native');

  return {addedSnapshots};
}

export function exportSnapshotsCsv(state) {
  const header = [
    'snapshot_id',
    'publication_id',
    'publication_title',
    'platform',
    'observation_timestamp_utc',
    'provider_reporting_timestamp_utc',
    'source',
    'metric_name',
    'metric_value',
    'metric_scope',
    'unit',
    'quality_status'
  ].join(',');

  const pubMap = new Map(state.publications.map(p => [p.publicationId, p]));
  const escape = v => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const rows = state.metricSnapshots
    .slice()
    .sort((a, b) => Date.parse(a.observationTimestampUtc) - Date.parse(b.observationTimestampUtc))
    .map(s => {
      const pub = pubMap.get(s.publicationId);
      return [
        s.snapshotId,
        s.publicationId,
        pub?.publicationTitle || '',
        pub?.platform || '',
        s.observationTimestampUtc,
        s.providerReportingTimestampUtc || '',
        s.source,
        s.metricName,
        s.metricValue,
        s.metricScope,
        s.unit,
        s.qualityStatus
      ].map(escape).join(',');
    });

  return [header, ...rows].join('\n');
}
