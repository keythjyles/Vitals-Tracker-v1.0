import {scopedViewPoints} from './gs-performance-accounting.mjs';
import {ingestBatch} from './gs-performance-ingest.mjs';
// GS Live Performance Monitor — R1
// Live data source collectors, Source Capability Matrix, Printify/Gmail commerce monitor,
// adaptive scheduler, rate-limit backoff, and deduplicated breakout/first-sale alerts.

import {
  upsertAccount,
  upsertProduction,
  upsertPublication,
  appendMetricSnapshot,
  appendAccountSnapshot,
  appendAlert
} from './gs-performance-store.mjs';
import {
  buildVelocitySeries,
  computeRollingVelocities,
  detectLifecycleState
} from './gs-performance-math.mjs';

export const SOURCE_CAPABILITY_MATRIX = [
 {platform:'youtube',source:'youtube_data_api_v3',connectionStatus:'checked_at_runtime',availableMetrics:['views','likes','comments','subscribers'],reportingScope:'platform_native',notes:'Existing owner OAuth. No new grant. Cumulative observations; provider reporting time unknown. Retention/watch time need Analytics or screenshots.'},
 {platform:'metricool',source:'metricool_mcp',connectionStatus:'connected_tool_inbox',availableMetrics:['Instagram reel organic views/engagement/watch time','TikTok views/engagement','YouTube analytics where returned'],reportingScope:'provider_defined',notes:'Actual connected MCP results imported via existing analytics/coordinator and durable inbox. No REST token assumed; provider-delayed, not real time.'},
 {platform:'facebook',source:'facebook_graph:fb_reels_total_plays:v27.0',connectionStatus:'checked_at_runtime',availableMetrics:['Reel plays including replays','watch time','average watch time','attributed follows'],reportingScope:'facebook_specific',notes:'Direct Meta Graph API after owner connection and verified Page selection. Reporting may lag; published-post inventory does not prove full history.'},
 {platform:'nextdoor',source:'native_screenshot_ocr',connectionStatus:'manual_only',availableMetrics:['visible labeled metrics'],reportingScope:'explicit_scope_required',notes:'Local OCR; no public analytics API assumed.'},
 {platform:'printify',source:'printify_api',connectionStatus:'checked_at_runtime',availableMetrics:['orders','revenue','fulfillment','refunds'],reportingScope:'commerce_storefront',notes:'Only collect if token and exact GSX shop ID configured. Visits/product clicks/Stars stay unavailable without actual evidence. Gmail auto-extraction not implemented.'}
];

export function parseIsoDurationSeconds(iso) {
  if (typeof iso !== 'string') return null;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!m) return null;
  return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
}

export function inferCategoryFromText(text = '') {
  const t = text.toLowerCase();
  if (/blue angels|fat albert|pensacola/.test(t)) return 'Blue Angels';
  if (/va |veteran|disability|claim|pact act|field guide/.test(t)) return 'VA educational content';
  if (/table to farm|turkey|pighead|fowl play/.test(t)) return 'Table to Farm';
  if (/dad joke|jokelet|comedy|funny/.test(t)) return 'Comedy';
  if (/grill|rib|brisket|smoke|bbq|bacon/.test(t)) return 'Grilling';
  if (/patriotic|flag|anthem|heroes/.test(t)) return 'Patriotic';
  if (/affirmation|encourage|worth|believe/.test(t)) return 'Affirmations';
  return 'Fatherhood';
}

/**
 * Collect live YouTube channel and video metrics using existing gs-youtube.mjs access.
 */
export async function collectYouTube({store, youtubeAccess, now = () => new Date().toISOString()}) {
  const startedAt = now();
  if (!youtubeAccess) {
    return {source: 'youtube_data_api_v3', status: 'unavailable', errorCategory: 'not_configured', requestCount: 0, insertedSnapshots: 0};
  }

  let statusInfo;
  try {
    statusInfo = await youtubeAccess.status();
  } catch (err) {
    return {source: 'youtube_data_api_v3', status: 'error', errorCategory: 'status_check_failed', errorDetail: err.message, requestCount: 1, insertedSnapshots: 0};
  }

  if (!statusInfo?.credentialStored) {
    await store.update(state => {
      upsertAccount(state, {
        accountId: 'acct_yt_UCxAxAQfCu8gnDzeRb1gPNcQ',
        platform: 'youtube',
        displayName: 'Grill Sergeant (YouTube)',
        externalAccountId: 'UCxAxAQfCu8gnDzeRb1gPNcQ',
        connectionStatus: 'awaiting_owner_auth',
        sourceProvider: 'youtube_data_api_v3',
        lastCheckedAtUtc: startedAt
      });
    });
    return {source: 'youtube_data_api_v3', status: 'auth_expired', errorCategory: 'youtube_not_connected', requestCount: 1, insertedSnapshots: 0};
  }

  try {
    const inv = await (youtubeAccess.performanceInventory?youtubeAccess.performanceInventory():youtubeAccess.inventory());
    const obsAt = inv.retrievedAt || now();
    let insertedSnapshots = 0;
    let discoveredPubs = 0;

    await store.update(state => {
      const acctId = 'acct_yt_' + (inv.channelId || 'UCxAxAQfCu8gnDzeRb1gPNcQ');
      upsertAccount(state, {
        accountId: acctId,
        platform: 'youtube',
        displayName: inv.channel?.snippet?.title || 'Grill Sergeant (YouTube)',
        externalAccountId: inv.channelId,
        connectionStatus: 'connected',
        sourceProvider: 'youtube_data_api_v3',
        lastCheckedAtUtc: obsAt
      });

      const chStats = inv.channel?.statistics || {};
      for (const [metricName, rawVal] of [
        ['subscribers', chStats.subscriberCount],
        ['channel_views', chStats.viewCount],
        ['video_count', chStats.videoCount]
      ]) {
        if (rawVal !== undefined && rawVal !== null && Number.isFinite(Number(rawVal))) {
          appendAccountSnapshot(state, {
            accountId: acctId,
            observationTimestampUtc: obsAt,
            providerTimestampUtc: null,
            metricName,
            metricValue: Number(rawVal),
            source: 'youtube_data_api_v3'
          });
        }
      }

      for (const video of (inv.videos || []).filter(v=>v.status?.privacyStatus==='public')) {
        const title = video.snippet?.title || `YouTube Video ${video.id}`;
        const category = inferCategoryFromText(`${title} ${video.snippet?.description || ''}`);
        const prodId = 'prod_yt_' + video.id;
        const pubId = 'pub_yt_' + video.id;
        const durationSec = parseIsoDurationSeconds(video.contentDetails?.duration);

        // Create production if not already manually mapped
        if (!state.productions.some(p => p.productionId === prodId)) {
          upsertProduction(state, {
            productionId: prodId,
            title,
            category,
            assetVersion: 'Original',
            durationSeconds: durationSec
          });
        }

        const existed = state.publications.some(p => p.publicationId === pubId);
        upsertPublication(state, {
          publicationId: pubId,
          productionId: prodId,
          accountId: acctId,
          platform: 'youtube',
          platformAccountId: inv.channelId,
          nativePublicationId: video.id,
          publicationUrl: `https://www.youtube.com/watch?v=${video.id}`,
          publicationTitle: title,
          publishedAtUtc: video.snippet?.publishedAt || null,
          durationSeconds: durationSec,
          contentCategory: category,
          versionLabel: 'Unmapped',
          designation: 'unclassified',
          dataSource: 'youtube_data_api_v3',
          collectionStatus: 'active',
          thumbnailUrl: video.snippet?.thumbnails?.high?.url || video.snippet?.thumbnails?.default?.url || null
        });
        if (!existed) discoveredPubs++;

        const stats = video.statistics || {};
        for (const [mName, mVal] of [
          ['views', stats.viewCount],
          ['likes', stats.likeCount],
          ['comments', stats.commentCount]
        ]) {
          if (mVal !== undefined && mVal !== null && Number.isFinite(Number(mVal))) {
            const res = appendMetricSnapshot(state, {
              publicationId: pubId,
              observationTimestampUtc: obsAt,
              providerReportingTimestampUtc: null,
              source: 'youtube_data_api_v3',
              metricName: mName,
              metricValue: Number(mVal),
              metricScope: 'platform_native',
              qualityStatus: 'verified_live'
            });
            if (res.inserted) insertedSnapshots++;
          }
        }
      }
    });

    return {
      source: 'youtube_data_api_v3',
      status: 'success',
      requestCount: inv.requestCount || 3 + Math.ceil((inv.videos?.length || 0) / 50),
      discoveredPubs,
      insertedSnapshots,
      retrievedAt: obsAt
    };
  } catch (err) {
    const status = err.status === 429 ? 'rate_limited' : err.status === 401 ? 'auth_expired' : 'error';
    return {
      source: 'youtube_data_api_v3',
      status,
      errorCategory: err.code || 'youtube_collection_error',
      errorDetail: err.message,
      requestCount: 1,
      insertedSnapshots: 0
    };
  }
}

/**
 * Collect Printify orders via Printify API v1 (if PRINTIFY_API_TOKEN is set)
 * and/or GS Gmail order notifications (via gsMailbox).
 */
export async function collectPrintify({store, env = process.env, gsMailbox = null, request = fetch, now = () => new Date().toISOString()}) {
  const token = env.PRINTIFY_API_TOKEN || '';
  const shopId = env.PRINTIFY_SHOP_ID || '';
  let insertedOrders = 0;
  let newAlerts = 0;
  let status = 'awaiting_owner_auth';
  let requestCount = 0;

  if (token) {
    try {
      let resolvedShopId = shopId;
      if (!resolvedShopId) {
        requestCount++;
        const shopsRes = await request('https://api.printify.com/v1/shops.json', {
          headers: {authorization: 'Bearer ' + token, 'user-agent': 'GS-Performance-Monitor/1.0'},
          signal: AbortSignal.timeout(15000)
        });
        if (shopsRes.status === 429) return {source: 'printify_api', status: 'rate_limited', requestCount, insertedOrders: 0};
        if (shopsRes.status === 401) return {source: 'printify_api', status: 'auth_expired', requestCount, insertedOrders: 0};
        if (shopsRes.ok) {
          const shops = await shopsRes.json();
          resolvedShopId = ''; // A shop must be explicitly bound; never select the first shop.
        }
      }
      if (resolvedShopId) {
        requestCount++;
        const ordersRes = await request(`https://api.printify.com/v1/shops/${encodeURIComponent(resolvedShopId)}/orders.json`, {
          headers: {authorization: 'Bearer ' + token, 'user-agent': 'GS-Performance-Monitor/1.0'},
          signal: AbortSignal.timeout(15000)
        });
        if (ordersRes.status === 429) return {source: 'printify_api', status: 'rate_limited', requestCount, insertedOrders: 0};
        if (ordersRes.ok) {
          const payload = await ordersRes.json();
          const list = Array.isArray(payload?.data) ? payload.data : (Array.isArray(payload) ? payload : []);
          status = 'connected';
          await store.update(state => {
            upsertAccount(state, {
              accountId: 'acct_printify_gsx',
              platform: 'printify',
              displayName: 'Grill Sergeant Exchange (Printify)',
              externalAccountId: resolvedShopId,
              connectionStatus: 'connected',
              sourceProvider: 'printify_api',
              lastCheckedAtUtc: now()
            });
            for (const o of list) {
              const res = recordOrderAndFirstSaleAlert(state, {
                externalOrderId: String(o.id),
                orderTimestampUtc: o.created_at || now(),
                productName: o.line_items?.[0]?.metadata?.title || 'Printify Item',
                quantity: (o.line_items || []).reduce((s, li) => s + (Number(li.quantity) || 1), 0),
                revenueCents:o.total_price!==null&&o.total_price!==undefined?Number(o.total_price):null, // Official Orders API: retail price in cents.
                confirmedSale:o.status==='fulfilled',
                productionCostCents:null,
                shippingCostCents:null,
                fulfillmentStatus: o.status || 'pending',
                refundStatus: o.status === 'canceled' ? 'refunded' : 'none',
                source: 'printify_api'
              });
              if (res.inserted) insertedOrders++;
              if (res.firstSaleAlertInserted) newAlerts++;
            }
          });
        }
      }
    } catch (err) {
      return {source: 'printify_api', status: 'error', errorCategory: 'printify_request_failed', errorDetail: err.message, requestCount, insertedOrders: 0};
    }
  }

  return {source: 'printify_api', status, requestCount, insertedOrders, newAlerts};
}

/**
 * Record an order idempotently and trigger the First Confirmed Sale alert if none has been recorded yet.
 */
export function recordOrderAndFirstSaleAlert(state,input) {
  const extId=String(input.externalOrderId||'').trim();if(!extId)throw Error('externalOrderId required');
  const existing=state.orders.find(o=>o.externalOrderId===extId);
  const number=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
  const revenue=number(input.revenueCents)??existing?.revenueCents??null;
  const production=number(input.productionCostCents)??existing?.productionCostCents??null;
  const shipping=number(input.shippingCostCents)??existing?.shippingCostCents??null;
  const confirmed=input.confirmedSale===false?false:input.confirmedSale===true?revenue!==null&&revenue>0:existing?.confirmedSale??(revenue!==null&&revenue>0);
  const order={...existing,orderId:existing?.orderId||'ord_'+extId.replace(/[^a-zA-Z0-9_-]/g,'_'),externalOrderId:extId,orderTimestampUtc:input.orderTimestampUtc||existing?.orderTimestampUtc||new Date().toISOString(),productName:input.productName||existing?.productName||'Printify Product',quantity:number(input.quantity)??existing?.quantity??1,revenueCents:revenue,confirmedSale:confirmed,productionCostCents:production,shippingCostCents:shipping,estimatedProfitCents:revenue!==null&&production!==null&&shipping!==null?revenue-production-shipping:null,actualProfitCents:number(input.actualProfitCents)??existing?.actualProfitCents??null,fulfillmentStatus:input.fulfillmentStatus||existing?.fulfillmentStatus||'confirmed',refundStatus:input.refundStatus||existing?.refundStatus||'none',source:input.source||existing?.source||'printify_api',firstSaleNotified:existing?.firstSaleNotified||false};
  const changed=existing&&Object.entries(order).some(([k,v])=>k!=='revisions'&&JSON.stringify(v)!==JSON.stringify(existing[k]));
  if(existing){if(changed){order.revisions=[...(existing.revisions||[]),{atUtc:new Date().toISOString(),fulfillmentStatus:order.fulfillmentStatus,refundStatus:order.refundStatus,confirmedSale:order.confirmedSale,revenueCents:order.revenueCents}];Object.assign(existing,order);}}
  else state.orders.push(order);
  let firstSaleAlertInserted=false;
  if(order.confirmedSale&&order.refundStatus==='none'){
    const alert=appendAlert(state,{targetId:order.orderId,targetKind:'order',alertType:'first_confirmed_sale',triggeringMeasurement:`First confirmed GSX sale: ${order.productName} ($${(revenue/100).toFixed(2)}) [${order.source}]`,createdAtUtc:new Date().toISOString(),deliveryStatus:'pending',dedupKey:'first_confirmed_sale'});
    firstSaleAlertInserted=alert.inserted;if(alert.inserted)(existing||order).firstSaleNotified=true;
  }
  return {inserted:!existing,duplicate:!!existing&&!changed,updated:!!changed,order:existing||order,firstSaleAlertInserted};
}

/**
 * Evaluate all active publications for breakout / milestone / renewed distribution alerts
 * using cooldowns and deduplication keys.
 */
export function evaluateAlertsInState(state, nowIso = new Date().toISOString()) {
  const cooldownMin = Number(state.settings?.alertCooldownMinutes) || 180;
  const newAlerts = [];

  for (const pub of state.publications) {
    const {points:snaps,scope}=scopedViewPoints(pub,state,nowIso);
    if (snaps.length < 2||!['platform_native','facebook_specific','instagram_specific'].includes(scope)) continue;
    const series = buildVelocitySeries(snaps, scope);
    if (series.length === 0) continue;
    const rolling = computeRollingVelocities(snaps, scope);
    const latestSnap = snaps.filter(s => s.metricScope === scope).sort((a, b) => Date.parse(a.observationTimestampUtc) - Date.parse(b.observationTimestampUtc)).pop();
    const currentViews = Number(latestSnap?.metricValue) || 0;

    const lifecycle = detectLifecycleState({
      currentViews,
      velocitySeries: series,
      rolling,
      publishedAtUtc: pub.publishedAtUtc,
      nowIso
    });

    if (lifecycle.isBreakout) {
      const bucket = Math.floor(Date.parse(nowIso) / (cooldownMin * 60000));
      const dedupKey = `breakout|${pub.publicationId}|${lifecycle.state}|${bucket}`;
      const res = appendAlert(state, {
        targetId: pub.publicationId,
        targetKind: 'publication',
        alertType: lifecycle.state === 'renewed_distribution' ? 'renewed_distribution' : 'breakout',
        triggeringMeasurement: `${pub.publicationTitle} (${pub.platform}): ${lifecycle.reason}`,
        createdAtUtc: nowIso,
        dedupKey
      });
      if (res.inserted) newAlerts.push(res.alert);
    }

    // Milestone alerts (1K, 10K, 25K, 50K, 100K, 250K, 500K, 1M)
    const milestones = [1000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000];
    for (const m of milestones) {
      if (currentViews >= m) {
        const dedupKey = `milestone|${pub.publicationId}|${m}`;
        const res = appendAlert(state, {
          targetId: pub.publicationId,
          targetKind: 'publication',
          alertType: 'milestone',
          triggeringMeasurement: `${pub.publicationTitle} (${pub.platform}) crossed ${m.toLocaleString()} views (${currentViews.toLocaleString()})`,
          createdAtUtc: nowIso,
          dedupKey
        });
        if (res.inserted) newAlerts.push(res.alert);
      }
    }
  }
  return newAlerts;
}

/**
 * Compute adaptive polling interval in minutes for a publication.
 */
export function computeAdaptivePollMinutes(pub, lifecycleState = 'sustained_circulation', nowIso = new Date().toISOString()) {
  if (pub.collectionStatus === 'manual_only' || pub.collectionStatus === 'paused') return null;
  if (lifecycleState === 'accelerating' || lifecycleState === 'initial_distribution' || lifecycleState === 'renewed_distribution') {
    return 5;
  }
  const ageHours = pub.publishedAtUtc ? Math.max(0, (Date.parse(nowIso) - Date.parse(pub.publishedAtUtc)) / 3600000) : 999;
  if (ageHours < 24) return 5;
  if (ageHours < 168) return 20; // 15-30 min for normal active
  if (lifecycleState === 'dormant' || pub.collectionStatus === 'dormant') return 1440; // daily
  return 120; // 1-6 hours for established catalog
}

/**
 * Orchestrate a full collection cycle across all providers with failure isolation,
 * exponential backoff, and persistent collection_runs checkpoints.
 */
export async function runCollectionCycle({
  store,
  youtubeAccess = null,
  facebookSource = null,
  gsMailbox = null,
  env = process.env,
  request = fetch,
  force = false,
  facebookOnly = false,
  now = () => new Date().toISOString()
}) {
  const cycleStart = now();
  const results = [];
  if(facebookSource)results.push(await facebookSource.collect({force}));
  // The foreground scheduler must finish even when an unrelated provider stalls.
  // Ordinary manual/all-source callers keep the existing default behavior.
  if(facebookOnly)return {cycleStart,results,newAlerts:[]};
  const {checkpoints = {}} = await store.read();

  const shouldPollSource = (sourceKey, minIntervalMin = 5) => {
    if (force) return true;
    const cp = checkpoints[sourceKey];
    if (!cp?.nextEligibleUtc) return true;
    return Date.parse(cycleStart) >= Date.parse(cp.nextEligibleUtc);
  };

  // 1. YouTube
  if (shouldPollSource('youtube_data_api_v3', 5)) {
    const ytRes = await collectYouTube({store, youtubeAccess, now});
    results.push(ytRes);
  } else {
    results.push({source: 'youtube_data_api_v3', status: 'skipped_checkpoint', nextEligibleUtc: checkpoints.youtube_data_api_v3.nextEligibleUtc});
  }

  // 2. Printify
  if (shouldPollSource('printify_api', 60)) {
    const prRes = await collectPrintify({store, env, gsMailbox, request, now});
    results.push(prRes);
  } else {
    results.push({source: 'printify_api', status: 'skipped_checkpoint'});
  }

  if(results.every(r=>r.status==='skipped_checkpoint'))return {cycleStart,results,newAlerts:[]};
  // 3. Record collection_runs, checkpoints with exponential backoff, and evaluate alerts
  let newAlerts = [];
  await store.update(draft => {
    const doneAt = now();
    for (const r of results) {
      if (r.status === 'skipped_checkpoint'||r.source?.startsWith('facebook_graph:')) continue;
      const prevCp = draft.checkpoints[r.source] || {failures: 0};
      const isFailure = ['error', 'rate_limited', 'auth_expired'].includes(r.status);
      const failures = isFailure ? (prevCp.failures || 0) + 1 : 0;
      const latest=draft.publications.filter(p=>p.platform==='youtube').map(p=>{const snaps=draft.metricSnapshots.filter(s=>s.publicationId===p.publicationId&&s.metricName==='views');const series=buildVelocitySeries(snaps);return series.at(-1)?.vpm;});
      const baseMin=r.source==='youtube_data_api_v3'?(latest.some(x=>x>=2)?5:30):60;
      const backoffMin = isFailure ? Math.min(360, baseMin * (2 ** Math.min(failures, 5))) : baseMin;
      const nextEligibleUtc = new Date(Date.parse(doneAt) + backoffMin * 60000).toISOString();

      draft.checkpoints[r.source] = {
        lastRunUtc: doneAt,
        lastStatus: r.status,
        failures,
        nextEligibleUtc
      };

      draft.collectionRuns.push({
        runId: 'run_' + Date.now() + '_' + r.source.slice(0, 8),
        source: r.source,
        executionTimestampUtc: cycleStart,
        completionTimestampUtc: doneAt,
        requestCount: r.requestCount || 0,
        resultStatus: r.status,
        errorCategory: r.errorCategory || null,
        errorDetail: r.errorDetail || null,
        nextEligibleCollectionTimeUtc: nextEligibleUtc
      });

      // Keep collectionRuns bounded to last 500 runs
      if (draft.collectionRuns.length > 500) {
        draft.collectionRuns = draft.collectionRuns.slice(-500);
      }
    }

    newAlerts = evaluateAlertsInState(draft, doneAt);
  });

  return {cycleStart, results, newAlerts};
}

export function createPerformanceScheduler({store, youtubeAccess, gsMailbox, facebookSource=null, env = process.env, evidence=null, driveSource=null, onTick=null, intervalMs = 5 * 60 * 1000, clock = Date.now}) {
  let timer = null;
  let running = false;
  let active = false;
  let auxiliaryRunning = false;
  let dueCheckRunning = false;

  async function auxiliary(processedInboxFiles) {
    if (!active || auxiliaryRunning) return;
    auxiliaryRunning = true;
    try {
      try {
        if(evidence)for(const item of await evidence.readInbox(processedInboxFiles||[])){
          try{await store.update(s=>{const result=ingestBatch(s,item.batch);s.processedInboxFiles||=[];s.processedInboxFiles.push(item.version);return result;});}catch{ /* retain bad evidence for review */ }
        }
      } catch { console.error('GS Performance optional evidence import unavailable'); }
      try {
        if(facebookSource)await runCollectionCycle({store,youtubeAccess,gsMailbox,env,now:()=>new Date(clock()).toISOString()});
      } catch { console.error('GS Performance optional provider collection unavailable'); }
      if(driveSource)void driveSource.collect().catch(()=>{});
    } finally { auxiliaryRunning = false; }
  }

  function schedule(at) {
    if (!active) return;
    timer = setTimeout(() => { timer = null; return tick(); }, Math.max(0, at - clock()));
    if (typeof timer.unref === 'function') timer.unref();
  }

  async function tick() {
    if (running) return;
    if (timer !== null) { clearTimeout(timer); timer = null; }
    running = true;
    let nextAt = clock() + intervalMs;
    // The existing clock also serves covered household due work, independently
    // of analytics settings, store failures, providers and optional imports.
    if (onTick && !dueCheckRunning) {
      dueCheckRunning = true;
      void Promise.resolve().then(onTick).catch(() => {
        console.error('GS household due check unavailable');
      }).finally(() => { dueCheckRunning = false; });
    }
    try {
      const {settings,processedInboxFiles}=await store.read();if(settings.autoCollect===false)return;
      const cycle = await runCollectionCycle({store, youtubeAccess, gsMailbox, facebookSource, facebookOnly:Boolean(facebookSource), env, now: () => new Date(clock()).toISOString()});
      const facebook = cycle.results.find(r => r.source?.startsWith('facebook_graph:'));
      const due = Date.parse(facebook?.nextEligibleUtc);
      if (Number.isFinite(due) && due > clock()) {
        // A fixed interval can arrive just before the source checkpoint after
        // variable store/provider latency, then miss an entire five-minute tick.
        // Follow Facebook's actual due time after success; during backoff retain
        // ordinary checks for the other sources, waking sooner if Facebook is due.
        nextAt = ['success', 'partial', 'no_observations'].includes(facebook.status) ? Math.max(nextAt, due) : Math.min(nextAt, due);
      }
      // One bounded auxiliary flight preserves the existing imports and other
      // providers, without holding the single Facebook timer or overlapping itself.
      void auxiliary(processedInboxFiles);
    } catch (err) {
      console.error('GS Performance scheduler error:', err?.message || err);
    } finally {
      running = false;
      schedule(nextAt);
    }
  }

  return {
    start() {
      if (active) return;
      active = true;
      return tick();
    },
    stop() {
      active = false;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
    tick
  };
}
