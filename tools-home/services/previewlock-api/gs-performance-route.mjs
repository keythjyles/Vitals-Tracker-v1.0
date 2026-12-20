import {performanceGrid} from './gs-performance-grid.mjs';
import {currentGrid} from './gs-current-performance.mjs';
// GS Live Performance Monitor — R1
// Authenticated HTTP API router and static PWA server for /tools/gs-performance/

import {widgetSummary,scopedViewPoints,dailyDelta} from './gs-performance-accounting.mjs';
import {readFile} from 'node:fs/promises';
import {
  CONTENT_CATEGORIES,
  upsertPublication,
  appendMetricSnapshot,
  exportSnapshotsCsv,
  seedHistoricalBaselineInState
} from './gs-performance-store.mjs';
import {
  buildVelocitySeries,
  computeRollingVelocities,
  computeEngagementRates,
  computeWatchTime,
  computeOrganicPaidSplit,
  computeProjections,
  computeFreshness,
  detectLifecycleState,
  computeResonanceProfile,validateResonanceInput,
  round
} from './gs-performance-math.mjs';
import {
  SOURCE_CAPABILITY_MATRIX,
  runCollectionCycle,
  evaluateAlertsInState
} from './gs-performance-collectors.mjs';

const STATIC_FILES = {
  '/tools/service-health/':['capacity.html','text/html; charset=utf-8'],
  '/tools/service-health/capacity.mjs':['capacity.mjs','text/javascript; charset=utf-8'],
  '/tools/gs-performance/continuity-guide.html':['continuity-guide.html','text/html; charset=utf-8'],
  '/tools/gs-performance/cockpit/':['cockpit.html','text/html; charset=utf-8'],
  '/tools/gs-performance/cockpit/cockpit.mjs':['cockpit.mjs','text/javascript; charset=utf-8'],
  '/tools/gs-performance/cockpit/cockpit-refresh.mjs':['cockpit-refresh.mjs','text/javascript; charset=utf-8'],
  '/tools/gs-performance/cockpit/cockpit-grid.mjs':['cockpit-grid.mjs','text/javascript; charset=utf-8'],
  '/tools/gs-performance/ocr/core/tesseract-core-simd-lstm.wasm':['@node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm','application/wasm'],
  '/tools/gs-performance/ocr/core/tesseract-core-lstm.wasm':['@node_modules/tesseract.js-core/tesseract-core-lstm.wasm','application/wasm'],
  '/tools/gs-performance/ocr/core/tesseract-core-simd-lstm.wasm.js':['@node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js','text/javascript; charset=utf-8'],
  '/tools/gs-performance/ocr/core/tesseract-core-lstm.wasm.js':['@node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js','text/javascript; charset=utf-8'],
  '/tools/gs-performance/ocr/tesseract.min.js':['@node_modules/tesseract.js/dist/tesseract.min.js','text/javascript; charset=utf-8'],
  '/tools/gs-performance/ocr/worker.min.js':['@node_modules/tesseract.js/dist/worker.min.js','text/javascript; charset=utf-8'],
  '/tools/gs-performance/ocr/lang/eng.traineddata':['@ocr-data/eng.traineddata','application/octet-stream'],
  '/tools/gs-performance/': ['index.html', 'text/html; charset=utf-8'],
  '/tools/gs-performance/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/tools/gs-performance/live-grid.mjs':['live-grid.mjs','text/javascript; charset=utf-8'],
  '/tools/gs-performance/app.mjs': ['app.mjs', 'text/javascript; charset=utf-8'],
  '/tools/gs-performance/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/tools/gs-performance/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  '/tools/gs-performance/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
  '/tools/gs-performance/enhancements.mjs': ['enhancements.mjs','text/javascript; charset=utf-8'],
  '/tools/gs-performance/pair.html': ['pair.html','text/html; charset=utf-8'],
  '/tools/gs-performance/pair.mjs': ['pair.mjs','text/javascript; charset=utf-8'],
  '/tools/gs-performance/android/install.html': ['android/install.html','text/html; charset=utf-8'],
  '/tools/gs-performance/android/dist/gs-floating-monitor-v2.apk': ['android/dist/gs-floating-monitor-v2.apk','application/vnd.android.package-archive'],
  '/tools/gs-performance/android/dist/gs-performance-v3.apk': ['android/dist/gs-performance-v3.apk','application/vnd.android.package-archive'],
  '/tools/gs-performance/android/dist/gs-performance-v4.apk': ['android/dist/gs-performance-v4.apk','application/vnd.android.package-archive'],
  '/tools/gs-performance/android/dist/gs-performance-v5.apk': ['android/dist/gs-performance-v5.apk','application/vnd.android.package-archive'],
  '/tools/gs-performance/guide.html': ['guide.html','text/html; charset=utf-8'],
  '/tools/gs-performance/gs-performance.apk': ['android/dist/gs-performance-v5.apk','application/vnd.android.package-archive'],
  '/tools/gs-performance/icon.svg': ['icon.svg', 'image/svg+xml; charset=utf-8']
};

const SEC_HEADERS = {
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'self'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:;  base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
};

function sendJson(res, status, data, extra = {}) {
  res.writeHead(status, {...SEC_HEADERS, 'content-type': 'application/json; charset=utf-8', ...extra});
  res.end(JSON.stringify(data));
  return true;
}

async function readJsonBody(req, maxBytes = 512 * 1024) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk.toString();
    if (raw.length > maxBytes) {
      const err = new Error('request_too_large');
      err.status = 413;
      throw err;
    }
  }
  try {
    return JSON.parse(raw || '{}');
  } catch {
    const err = new Error('invalid_json');
    err.status = 400;
    throw err;
  }
}

function summarizePublication(pub, state, nowIso) {
  const pubSnaps = state.metricSnapshots.filter(s => s.publicationId === pub.publicationId);
  const {scope:preferredScope,points:scopedViews}=scopedViewPoints(pub,state,nowIso);
  const viewSnaps=scopedViews;
  const latestViewSnap = scopedViews[scopedViews.length - 1] || null;
  const prevViewSnap = scopedViews.length >= 2 ? scopedViews[scopedViews.length - 2] : null;
  const currentViews = latestViewSnap ? Number(latestViewSnap.metricValue) : null;
  const velocitySeries = buildVelocitySeries(viewSnaps, preferredScope);
  const latestInterval = velocitySeries[velocitySeries.length - 1] || null;
  const rolling = computeRollingVelocities(viewSnaps, preferredScope);

  const latestMetric = name => {
    const matches = pubSnaps.filter(s => s.metricName === name&&s.metricScope===preferredScope&&s.source===latestViewSnap?.source&&Date.parse(s.observationTimestampUtc)<=Date.parse(nowIso)).sort((a, b) => Date.parse(a.observationTimestampUtc) - Date.parse(b.observationTimestampUtc));
    return matches.length ? Number(matches[matches.length - 1].metricValue) : null;
  };

  const likes = latestMetric('likes');
  const shares = latestMetric('shares');
  const comments = latestMetric('comments');
  const saves = latestMetric('saves');
  const reach = latestMetric('reach');
  const interactions = latestMetric('interactions');
  const attributedFollows = latestMetric('attributed_follows');
  const paidViews = latestMetric('paid_views');
  const measuredWatchSeconds = latestMetric('watch_time_seconds');

  const freshness = computeFreshness({
    lastObservationUtc: latestViewSnap?.observationTimestampUtc || null,
    providerTimestampUtc: latestViewSnap?.providerReportingTimestampUtc || null,
    expectedIntervalMinutes: pub.collectionStatus === 'dormant' ? 1440 : 30,
    nowIso
  });

  const lifecycle = detectLifecycleState({
    currentViews,
    velocitySeries,
    rolling,
    publishedAtUtc: pub.publishedAtUtc,
    nowIso,
    freshness
  });

  const currentVpm = latestInterval ? latestInterval.vpm : null;
  const watchTime = computeWatchTime({
    views: currentViews,
    measuredWatchSeconds,
    assumedAvgWatchSeconds: pub.assumedAvgWatchSeconds || state.settings?.defaultAssumedAvgWatchSeconds || 20
  });

  const ageHours = pub.publishedAtUtc ? round((Date.parse(nowIso) - Date.parse(pub.publishedAtUtc)) / 3600000, 1) : null;

  return {
    ...pub,
    metricScope: preferredScope,
    currentViews,
    recentGrowth: prevViewSnap ? currentViews - Number(prevViewSnap.metricValue) : null,
    daily:dailyDelta(viewSnaps,nowIso),
    vpm: currentVpm,
    hourlyPace: currentVpm===null?null:round(currentVpm * 60, 2),
    velocityChangePct: latestInterval?.velocityChangePct ?? null,
    isCounterRevision: latestInterval?.isCounterRevision || false,
    rolling,
    likes,
    shares,
    comments,
    saves,
    reach,
    interactions,
    attributedFollows,
    paidViews,
    engagement: computeEngagementRates({views: currentViews, reach, likes, shares, comments, saves, interactions, attributedFollows}),
    watchTime,
    organicPaid: computeOrganicPaidSplit({totalViews: currentViews, paidViews, compatibleScope:false}),
    projections: computeProjections({currentViews, currentVpm}),
    freshness,
    lifecycle,
    ageHours,
    snapshotCount: pubSnaps.length,
    lastObservationUtc: latestViewSnap?.observationTimestampUtc || null
  };
}

export function createPerformanceRoute({
  store,
  authenticate,
  youtubeAccess = null,
  facebookSource = null,
  views = null,
  gsMailbox = null,
  env = process.env,
  now = () => new Date().toISOString()
}) {
  let lastManualRefreshMs = 0;

  return async function route(req, res, url) {
    const path = url.pathname;

    // 1. Static PWA assets
    if (path === '/tools/gs-performance' && req.method === 'GET') {
      res.writeHead(303, {...SEC_HEADERS, location: '/tools/gs-performance/'});
      res.end();
      return true;
    }
    if (Object.hasOwn(STATIC_FILES, path) && ['GET', 'HEAD'].includes(req.method)) {
      try {
        const [file, type] = STATIC_FILES[path];
        const bytes = await readFile(file.startsWith('@')?new URL('./'+file.slice(1),import.meta.url):new URL('../../tools/gs-performance/' + file, import.meta.url));
        res.writeHead(200, {...SEC_HEADERS, 'content-type': type,...(file.startsWith('@')?{'cache-control':'public, max-age=604800'}:{})});
        res.end(req.method === 'HEAD' ? undefined : bytes);
        return true;
      } catch {
        return sendJson(res, 503, {error: 'performance_ui_unavailable'});
      }
    }

    if (!path.startsWith('/api/gs-performance')) return false;

    // 2. Public non-sensitive health endpoint
    if (path === '/api/gs-performance/health' && req.method === 'GET') {
      if(views)return sendJson(res,200,await views.read('health'));
      const state = await store.read();
      const connectedCount = state.accounts.filter(a => a.connectionStatus === 'connected').length;
      return sendJson(res, 200, {
        service: 'gs-performance-monitor',
        version: 1,
        status: 'ok',
        accountsTotal: state.accounts.length,
        accountsConnected: connectedCount,
        publicationsCount: state.publications.length,
        snapshotsCount: state.metricSnapshots.length,
        updatedAtUtc: state.updatedAtUtc
      });
    }

    // All remaining endpoints require owner or authorized worker authentication
    const actor = await authenticate(req);
    if (!actor) return sendJson(res, 401, {error: 'unauthorized'});
    if(actor.kind!=='owner')return sendJson(res,403,{error:'owner_required'});
    if(!['GET','HEAD'].includes(req.method)&&actor.kind!=='owner')return sendJson(res,403,{error:'owner_required'});

    const nowIso = now();

    if(path==='/api/gs-performance/grid'&&req.method==='GET')return sendJson(res,200,views?await views.read('grid',{platform:url.searchParams.get('platform')||''}):currentGrid(await store.read(),nowIso,url.searchParams.get('platform')||''));

    // 3. Accounts & Source Capability Matrix
    if (path === '/api/gs-performance/accounts' && req.method === 'GET') {
      const state = await store.read();
      return sendJson(res, 200, {
        accounts: state.accounts,
        capabilityMatrix: SOURCE_CAPABILITY_MATRIX,
        facebook:facebookSource?await facebookSource.status():null,
        checkpoints: state.checkpoints,
        recentRuns: state.collectionRuns.slice(-25).reverse()
      });
    }

    // 4. Dashboard Summary
    if (path === '/api/gs-performance/summary' && req.method === 'GET') {
      const state = await store.read();
      const summaries = state.publications.map(p => summarizePublication(p, state, nowIso));
      const activeCount = summaries.filter(s => s.lifecycle.state !== 'dormant').length;
      const accounting=widgetSummary(state,nowIso);
      const totalViewsAll=accounting.totalCatalogViews;
      const countedIds=new Set(accounting.items.map(x=>x.publicationId));
      const knownFollows=summaries.filter(s=>countedIds.has(s.publicationId)&&s.attributedFollows!==null);
      const totalNewFollows=knownFollows.length?knownFollows.reduce((a,s)=>a+s.attributedFollows,0):null;

      // Aggregate velocity only across compatible platform_native active publications
      const nativeActive = summaries.filter(s => s.metricScope === 'platform_native' && s.vpm > 0);
      const aggregateVpm=accounting.vpm;

      const measured=summaries.filter(s=>countedIds.has(s.publicationId)&&!s.watchTime.isEstimated&&s.watchTime.watchHours!==null);
      const measuredWatchHours=measured.length?round(measured.reduce((a,s)=>a+s.watchTime.watchHours,0),2):null;
      const estimatedWatchHours = round(summaries.filter(s => countedIds.has(s.publicationId)&&s.watchTime.isEstimated).reduce((a, s) => a + (s.watchTime.watchHours || 0), 0), 2);

      const confirmedOrders = state.orders.filter(o => o.refundStatus === 'none'&&o.confirmedSale===true);
      const totalRevenueCents = confirmedOrders.reduce((a, o) => a + o.revenueCents, 0);

      const lastSuccessRun = state.collectionRuns.slice().reverse().find(r => r.resultStatus === 'success');

      return sendJson(res, 200, {
        timezone: 'America/Chicago',
        lastSuccessfulRefreshUtc: lastSuccessRun?.completionTimestampUtc || accounting.observedAtUtc,
        accounting,
        connectionHealth: {
          connected: state.accounts.filter(a => a.connectionStatus === 'connected').length,
          awaitingAuth: state.accounts.filter(a => a.connectionStatus === 'awaiting_owner_auth').length,
          manualOnly: state.accounts.filter(a => a.connectionStatus === 'manual_only').length,
          unavailable: state.accounts.filter(a => a.connectionStatus === 'unavailable').length
        },
        totalCatalogViews: totalViewsAll,
        activePublicationCount: activeCount,
        totalPublicationCount: summaries.length,
        aggregateNativeVpm: aggregateVpm,
        aggregateNativeHourlyPace: aggregateVpm===null?null:round(aggregateVpm * 60, 1),
        attributedFollowsTotal: totalNewFollows,
        watchTime: {
          measuredWatchHours,
          estimatedWatchHours
        },
        commerce: {
          ordersCount:state.accounts.some(a=>a.platform==='printify'&&a.connectionStatus==='connected')?confirmedOrders.length:null,
          totalRevenueCents:state.accounts.some(a=>a.platform==='printify'&&a.connectionStatus==='connected')&&confirmedOrders.every(o=>o.revenueCents!==null)?totalRevenueCents:null,
          storefrontVisits: null,
          storefrontVisitsLabel: 'Unavailable'
        },
        unreadAlertsCount: state.alerts.filter(a => a.deliveryStatus === 'pending').length
      });
    }

    // 5. Publications List (sortable & filterable)
    if (path === '/api/gs-performance/publications' && req.method === 'GET') {
      const state = await store.read();
      let items = state.publications.map(p => summarizePublication(p, state, nowIso));

      const platform = url.searchParams.get('platform');
      const category = url.searchParams.get('category');
      const productionId = url.searchParams.get('productionId');
      const designation = url.searchParams.get('designation');
      const status = url.searchParams.get('status'); // active | dormant
      const sort = url.searchParams.get('sort') || 'vpm';

      if (platform) items = items.filter(i => i.platform === platform);
      if (category) items = items.filter(i => i.contentCategory === category);
      if (productionId) items = items.filter(i => i.productionId === productionId);
      if (designation) items = items.filter(i => i.designation === designation);
      if (status === 'active') items = items.filter(i => i.lifecycle.state !== 'dormant');
      if (status === 'dormant') items = items.filter(i => i.lifecycle.state === 'dormant');

      items.sort((a, b) => {
        if (sort === 'views') return b.currentViews - a.currentViews;
        if (sort === 'growth') return b.recentGrowth - a.recentGrowth;
        if (sort === 'follows') return (b.attributedFollows || 0) - (a.attributedFollows || 0);
        if (sort === 'engagement') return (b.engagement.interactionsPerView?.rate || 0) - (a.engagement.interactionsPerView?.rate || 0);
        return b.vpm - a.vpm;
      });

      return sendJson(res, 200, {publications: items, productions: state.productions, categories: CONTENT_CATEGORIES});
    }

    // 6. Publication Detail & History
    const pubDetailMatch = path.match(/^\/api\/gs-performance\/publications\/([^/]+)$/);
    if (pubDetailMatch && req.method === 'GET') {
      const pubId = decodeURIComponent(pubDetailMatch[1]);
      const state = await store.read();
      const pub = state.publications.find(p => p.publicationId === pubId);
      if (!pub) return sendJson(res, 404, {error: 'publication_not_found'});
      const summary = summarizePublication(pub, state, nowIso);
      const viewSnaps = state.metricSnapshots.filter(s => s.publicationId === pubId && s.metricName === 'views' && s.metricScope === summary.metricScope)
        .sort((a, b) => Date.parse(a.observationTimestampUtc) - Date.parse(b.observationTimestampUtc));
      const velocitySeries = buildVelocitySeries(viewSnaps, summary.metricScope);
      return sendJson(res, 200, {publication: summary, viewSeries: viewSnaps, velocitySeries});
    }

    const pubHistMatch = path.match(/^\/api\/gs-performance\/publications\/([^/]+)\/history$/);
    if (pubHistMatch && req.method === 'GET') {
      const pubId = decodeURIComponent(pubHistMatch[1]);
      const state = await store.read();
      const pub = state.publications.find(p => p.publicationId === pubId);
      if (!pub) return sendJson(res, 404, {error: 'publication_not_found'});
      const snapshots = state.metricSnapshots
        .filter(s => s.publicationId === pubId)
        .sort((a, b) => Date.parse(a.observationTimestampUtc) - Date.parse(b.observationTimestampUtc));
      return sendJson(res, 200, {publication: pub, snapshots});
    }

    // 7. Production Comparison
    const prodCompareMatch = path.match(/^\/api\/gs-performance\/productions\/([^/]+)\/compare$/);
    if (prodCompareMatch && req.method === 'GET') {
      const prodId = decodeURIComponent(prodCompareMatch[1]);
      const againstId = url.searchParams.get('against');
      const align = url.searchParams.get('align') || 'timestamp'; // timestamp | elapsed
      const state = await store.read();

      const targetIds = new Set([prodId]);
      if (againstId) targetIds.add(againstId);
      // Also include child derivative/version productions of prodId
      for (const p of state.productions) {
        if (p.parentProductionId === prodId || (againstId && p.parentProductionId === againstId)) {
          targetIds.add(p.productionId);
        }
      }

      const pubs = state.publications.filter(p => targetIds.has(p.productionId));
      const seriesList = pubs.map(pub => {
        const sum = summarizePublication(pub, state, nowIso);
        const pubTimeMs = pub.publishedAtUtc ? Date.parse(pub.publishedAtUtc) : null;
        const viewSnaps = state.metricSnapshots
          .filter(s => s.publicationId === pub.publicationId && s.metricName === 'views' && s.metricScope === sum.metricScope)
          .sort((a, b) => Date.parse(a.observationTimestampUtc) - Date.parse(b.observationTimestampUtc))
          .map(s => ({
            timestampUtc: s.observationTimestampUtc,
            elapsedMinutes: pubTimeMs ? round((Date.parse(s.observationTimestampUtc) - pubTimeMs) / 60000, 1) : null,
            views: Number(s.metricValue)
          }));
        return {summary: sum, points: viewSnaps};
      });

      return sendJson(res, 200, {align, productions: state.productions.filter(p => targetIds.has(p.productionId)), series: seriesList});
    }

    // 8. Catalog View (All 9 categories)
    if (path === '/api/gs-performance/catalog' && req.method === 'GET') {
      const state = await store.read();
      const summaries = state.publications.map(p => summarizePublication(p, state, nowIso));
      const categories = CONTENT_CATEGORIES.map(cat => {
        const catPubs = summaries.filter(s => s.contentCategory === cat);
        const accounting=widgetSummary({...state,publications:state.publications.filter(p=>p.contentCategory===cat)},nowIso);
        const countedIds=new Set(accounting.items.map(x=>x.publicationId));
        const residualPubs = catPubs.filter(s=>countedIds.has(s.publicationId)).filter(s => (s.ageHours || 0) >= 72 && s.vpm > 0);
        return {
          category: cat,
          publicationCount: catPubs.length,
          totalViews:accounting.totalCatalogViews,
          accountingCoverage:accounting.coverage,
          activeVpm:accounting.vpm,
          residualTrafficCount: residualPubs.length,
          publications: catPubs
        };
      });
      return sendJson(res, 200, {categories});
    }

    // 9. Commerce View
    if (path === '/api/gs-performance/commerce/summary' && req.method === 'GET') {
      const state = await store.read();
      const orders = state.orders.slice().sort((a, b) => Date.parse(b.orderTimestampUtc) - Date.parse(a.orderTimestampUtc));
      const nonRefunded = orders.filter(o => o.refundStatus === 'none'&&o.confirmedSale===true);
      const refunded = orders.filter(o => o.refundStatus !== 'none');
      const revenueCents = nonRefunded.reduce((a, o) => a + o.revenueCents, 0);
      const costsCents = nonRefunded.reduce((a, o) => a + (o.productionCostCents || 0) + (o.shippingCostCents || 0), 0);
      const estimatedProfitCents = nonRefunded.reduce((a, o) => a + (o.estimatedProfitCents || 0), 0);

      const productMap = new Map();
      for (const o of nonRefunded) {
        const prev = productMap.get(o.productName) || {productName: o.productName, quantity: 0, revenueCents: 0};
        prev.quantity += o.quantity;
        prev.revenueCents += o.revenueCents;
        productMap.set(o.productName, prev);
      }

      const firstSaleAlert = state.alerts.find(a => a.alertType === 'first_confirmed_sale') || null;
      return sendJson(res, 200, {
        storefrontUrl: 'https://grill-sergeant-exchange.printify.me/',
        supplier: 'Printify (exclusive supplier)',
        storefrontVisits: null,
        conversionRate: null,
        unavailableNote: 'Storefront visits and conversion rate are Unavailable via Printify API.',
        ordersCount:state.accounts.some(a=>a.platform==='printify'&&a.connectionStatus==='connected')?orders.length:null,
        confirmedOrdersCount:state.accounts.some(a=>a.platform==='printify'&&a.connectionStatus==='connected')?nonRefunded.length:null,
        refundedCount:state.accounts.some(a=>a.platform==='printify'&&a.connectionStatus==='connected')?refunded.length:null,
        revenueCents:state.accounts.some(a=>a.platform==='printify'&&a.connectionStatus==='connected')&&nonRefunded.every(o=>o.revenueCents!==null)?revenueCents:null,
        costsCents:nonRefunded.length&&nonRefunded.every(o=>o.productionCostCents!==null&&o.shippingCostCents!==null)?costsCents:null,
        estimatedProfitCents:nonRefunded.length&&nonRefunded.every(o=>o.estimatedProfitCents!==null)?estimatedProfitCents:null,
        firstSaleAlertStatus:!state.accounts.some(a=>a.platform==='printify'&&a.connectionStatus==='connected')?'unavailable':firstSaleAlert ? firstSaleAlert.deliveryStatus : 'no_confirmed_sale_yet',
        bestSellingProducts: [...productMap.values()].sort((a, b) => b.revenueCents - a.revenueCents),
        orders
      });
    }

    // 10. Alerts
    if (path === '/api/gs-performance/alerts' && req.method === 'GET') {
      const state = await store.read();
      return sendJson(res, 200, {alerts: state.alerts.slice().reverse()});
    }

    // 11. Manual Observation Entry
    if (path === '/api/gs-performance/manual-observations' && req.method === 'POST') {
      let body;
      try { body = await readJsonBody(req); } catch (err) { return sendJson(res, err.status || 400, {error: err.message}); }

      const {
        publicationId,
        platform,
        publicationTitle,
        productionId,
        observationTimestampUtc,
        views,
        likes,
        comments,
        shares,
        saves,
        attributedFollows,
        watchTimeSeconds,
        metricScope = 'platform_native',
        screenshotReference = ''
      } = body;

      if (!observationTimestampUtc || !Number.isFinite(Date.parse(observationTimestampUtc))) {
        return sendJson(res, 400, {error: 'invalid_observation_timestamp'});
      }
      if (views === undefined || views === null || !Number.isFinite(Number(views)) || Number(views) < 0) {
        return sendJson(res, 400, {error: 'invalid_views_count'});
      }

      const resolvedPubId = publicationId || `pub_manual_${platform || 'unknown'}_${Date.now()}`;
      let resultInfo;

      await store.update(state => {
        if (!state.publications.some(p => p.publicationId === resolvedPubId)) {
          if (!platform || !publicationTitle) {
            throw Object.assign(new Error('platform_and_title_required_for_new_publication'), {status: 400});
          }
          upsertPublication(state, {
            publicationId: resolvedPubId,
            productionId: productionId || 'prod_unassigned',
            accountId: `acct_manual_${platform}`,
            platform,
            platformAccountId: 'manual',
            nativePublicationId: resolvedPubId,
            publicationTitle,
            dataSource: 'manual_entry',
            collectionStatus: platform === 'nextdoor' ? 'manual_only' : 'active'
          });
        }

        const obsUtc = new Date(observationTimestampUtc).toISOString();
        const metrics = [['views', views]];
        if (likes!==null&&likes!==undefined&&Number.isFinite(Number(likes))) metrics.push(['likes', likes]);
        if (comments!==null&&comments!==undefined&&Number.isFinite(Number(comments))) metrics.push(['comments', comments]);
        if (shares!==null&&shares!==undefined&&Number.isFinite(Number(shares))) metrics.push(['shares', shares]);
        if (saves!==null&&saves!==undefined&&Number.isFinite(Number(saves))) metrics.push(['saves', saves]);
        if (attributedFollows!==null&&attributedFollows!==undefined&&Number.isFinite(Number(attributedFollows))) metrics.push(['attributed_follows', attributedFollows]);
        if (watchTimeSeconds!==null&&watchTimeSeconds!==undefined&&Number.isFinite(Number(watchTimeSeconds))) metrics.push(['watch_time_seconds', watchTimeSeconds]);

        let insertedCount = 0;
        for (const [mName, mVal] of metrics) {
          const r = appendMetricSnapshot(state, {
            publicationId: resolvedPubId,
            observationTimestampUtc: obsUtc,
            source: 'manual_entry',
            metricName: mName,
            metricValue: Number(mVal),
            metricScope,
            qualityStatus: 'manual_reported'
          });
          if (r.inserted) insertedCount++;
        }

        state.manualImports.push({
          importId: 'imp_' + Date.now(),
          sourcePlatform: platform || 'unknown',
          screenshotTimestampUtc: obsUtc,
          publicationId: resolvedPubId,
          enteredMetrics: Object.fromEntries(metrics),
          verificationStatus: 'manual_reported',
          sourceReference: screenshotReference || null,
          importedAtUtc: nowIso
        });

        evaluateAlertsInState(state, nowIso);
        const pub = state.publications.find(p => p.publicationId === resolvedPubId);
        resultInfo = {insertedCount, summary: summarizePublication(pub, state, nowIso)};
      });

      return sendJson(res, 201, resultInfo);
    }

    // 12. Batch Import (JSON observations or seed baseline)
    if (path === '/api/gs-performance/import' && req.method === 'POST') {
      let body;
      try { body = await readJsonBody(req); } catch (err) { return sendJson(res, err.status || 400, {error: err.message}); }

      if (body.seedHistoricalBaseline === true) {
        return sendJson(res,409,{error:'unverified_historical_seed_disabled',message:'Import exact source-bound screenshot observations instead.'});
      }
      if (false) {
        const {result} = await store.update(state => seedHistoricalBaselineInState(state));
        return sendJson(res, 200, {seeded: true, ...result});
      }

      const rows = Array.isArray(body.observations) ? body.observations : [];
      if (rows.length === 0) return sendJson(res, 400, {error: 'no_observations_provided'});

      let inserted = 0;
      let duplicates = 0;
      await store.update(state => {
        for (const row of rows) {
          if (!row.publicationId || !row.observationTimestampUtc || !Number.isFinite(Date.parse(row.observationTimestampUtc)) || !Number.isFinite(Number(row.metricValue))) {
            continue;
          }
          const r = appendMetricSnapshot(state, {
            publicationId: row.publicationId,
            observationTimestampUtc: new Date(row.observationTimestampUtc).toISOString(),
            source: row.source || 'csv_import',
            metricName: row.metricName || 'views',
            metricValue: Number(row.metricValue),
            metricScope: row.metricScope || 'platform_native',
            qualityStatus: row.qualityStatus || 'manual_reported'
          });
          if (r.inserted) inserted++;
          else duplicates++;
        }
      });

      return sendJson(res, 200, {inserted, duplicates, totalProcessed: rows.length});
    }

    // 13. CSV Export
    if (path === '/api/gs-performance/export' && req.method === 'GET') {
      const state = await store.read();
      const csv = exportSnapshotsCsv(state);
      res.writeHead(200, {
        ...SEC_HEADERS,
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': 'attachment; filename="gs-performance-snapshots.csv"'
      });
      res.end(csv);
      return true;
    }

    // 14. Admin Manual/Cron Refresh (Rate-limited: 60s cooldown unless test/force)
    if (path === '/api/gs-performance/admin/refresh' && req.method === 'POST') {
      const nowMs = Date.now();
      if (nowMs - lastManualRefreshMs < 60000) {
        return sendJson(res, 429, {error: 'rate_limited', retryAfterSeconds: Math.ceil((60000 - (nowMs - lastManualRefreshMs)) / 1000)});
      }
      lastManualRefreshMs = nowMs;
      const result = await runCollectionCycle({store, youtubeAccess, facebookSource, gsMailbox, env, force: true, now});
      return sendJson(res, 200, result);
    }

    // 15. Creative Resonance Module
    if (path === '/api/gs-performance/resonance/compare' && req.method === 'GET') {
      const state = await store.read();
      const profiles = state.resonanceProfiles.map(rp => {
        const pub = state.publications.find(p => p.publicationId === rp.publicationId);
        const annotations = state.creativeAnnotations.filter(a => a.publicationId === rp.publicationId);
        return {
          ...rp,
          publicationTitle: pub?.publicationTitle || rp.publicationId,
          contentCategory: pub?.contentCategory || 'Fatherhood',
          versionLabel: pub?.versionLabel || 'Original',
          annotations
        };
      });
      return sendJson(res, 200, {profiles});
    }

    const resMatch = path.match(/^\/api\/gs-performance\/resonance\/([^/]+)$/);
    if (resMatch && req.method === 'GET') {
      const pubId = decodeURIComponent(resMatch[1]);
      const state = await store.read();
      const profile = state.resonanceProfiles.find(r => r.publicationId === pubId) || null;
      const annotations = state.creativeAnnotations
        .filter(a => a.publicationId === pubId)
        .sort((a, b) => a.timestampSeconds - b.timestampSeconds);
      const pub = state.publications.find(p => p.publicationId === pubId) || null;
      const smooth=Number(url.searchParams.get('smooth')||0);
      const rendered=profile?.rawBins?{...profile,...computeResonanceProfile({...profile,bins:profile.rawBins,smoothingSeconds:smooth})}:profile;
      return sendJson(res, 200, {publication: pub, profile:rendered, annotations});
    }

    if (resMatch && req.method === 'POST') {
      const pubId = decodeURIComponent(resMatch[1]);
      let body;
      try { body = await readJsonBody(req); } catch (err) { return sendJson(res, err.status || 400, {error: err.message}); }

      let saved;
      await store.update(state => {
        if (Array.isArray(body.bins)) {
          validateResonanceInput(body);
          const computed = computeResonanceProfile({
            bins: body.bins,
            totalViews: body.totalViews,
            totalLikes: body.totalLikes,
            sampleSize: body.sampleSize,
            durationSeconds: body.durationSeconds,cohortCompatible:body.cohortCompatible===true,cohortStatus:body.cohortStatus||'unverified',cohortEvidence:body.cohortEvidence||null,smoothingSeconds:body.smoothingSeconds||0
          });
          const rec = {
            profileId: 'res_' + pubId,
            publicationId: pubId,
            platform: body.platform || 'unknown',
            reportingScope: body.reportingScope || 'manual_native_analytics',
            ...computed,
            source: body.source || 'manual_entry',
            recordedAtUtc: nowIso
          };
          state.resonanceHistory||=[];
          state.resonanceHistory.push({...rec,rawInput:structuredClone(body)});
          const idx = state.resonanceProfiles.findIndex(r => r.publicationId === pubId);
          if (idx >= 0) state.resonanceProfiles[idx] = rec;
          else state.resonanceProfiles.push(rec);
          saved = rec;
        }
        if (body.annotation && Number.isFinite(Number(body.annotation.timestampSeconds)) && body.annotation.label) {
          state.creativeAnnotations.push({
            annotationId: 'ann_' + Date.now(),
            publicationId: pubId,
            timestampSeconds: Number(body.annotation.timestampSeconds),
            beatType: body.annotation.beatType || 'emotional_climax',
            label: String(body.annotation.label).slice(0, 120),
            notes: String(body.annotation.notes || '').slice(0, 500),
            createdAtUtc: nowIso
          });
        }
      });

      return sendJson(res, 201, {saved: saved || true});
    }

    return sendJson(res, 404, {error: 'not_found'});
  };
}
