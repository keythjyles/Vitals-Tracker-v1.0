import {createLiveGrid} from './live-grid.mjs';
import {fourLineGraph,overviewExtras,screenshotPanel} from './enhancements.mjs';
// GS Live Performance Monitor — R1 Frontend Application
// Accessible mobile-first PWA client (zero external dependencies)

const state = {
  authenticated: false,
  summary: null,
  publications: [],
  productions: [],
  categories: [],
  accounts: null,
  catalog: null,
  commerce: null,
  alerts: [],
  selectedPubId: null,
  selectedDetail: null,
  compareData: null,
  resonanceData: null,
  resonanceCompare: null,
  filters: {
    platform: '',
    category: '',
    status: '',
    designation: '',
    sort: 'vpm'
  },
  activeTab: 'overview'
};

const $ = id => document.getElementById(id);
const liveGrid=createLiveGrid({api,onSelect:id=>{state.selectedPubId=id;switchTab('detail');}});

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtCentral(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  }).format(d) + ' CT';
}

function fmtNum(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  return Number(n).toLocaleString('en-US');
}

function fmtMoneyCents(c) {
  if (c === null || c === undefined || !Number.isFinite(Number(c))) return '—';
  return '$' + (Number(c) / 100).toFixed(2);
}

async function api(path, options = {}) {
  const headers = {'x-gs-command': '1', ...(options.headers || {})};
  const res = await fetch(path, {...options, headers, credentials: 'same-origin'});
  if (res.status === 401) {
    state.authenticated = false;
    liveGrid.clear();
    $('auth-bar').hidden = false;
    throw new Error('Authentication required');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function setStatus(msg) {
  $('status-banner').textContent = msg;
}

function initPreferences() {
  const savedTheme = localStorage.getItem('gs_perf_theme') || 'dark';
  const savedScale = localStorage.getItem('gs_perf_scale') || '1';
  document.documentElement.dataset.theme = savedTheme;
  document.documentElement.style.setProperty('--font-scale', savedScale);
  $('theme-toggle').textContent = savedTheme === 'dark' ? 'Light Mode' : 'Dark Mode';
  $('font-scale').value = savedScale;

  $('theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('gs_perf_theme', next);
    $('theme-toggle').textContent = next === 'dark' ? 'Light Mode' : 'Dark Mode';
  });

  $('font-scale').addEventListener('change', e => {
    document.documentElement.style.setProperty('--font-scale', e.target.value);
    localStorage.setItem('gs_perf_scale', e.target.value);
  });
}

function initTabs() {
  const buttons = document.querySelectorAll('nav.tabs button[data-tab]');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('nav.tabs button[data-tab]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  });
  document.querySelectorAll('main section[role="tabpanel"]').forEach(sec => {
    sec.hidden = sec.id !== 'tab-' + tab;
  });
  if (tab === 'detail' && state.selectedPubId) loadDetail(state.selectedPubId);
  if (tab === 'compare') renderCompare();
  if (tab === 'resonance') loadResonance(state.selectedPubId || state.publications[0]?.publicationId);
  if (tab === 'catalog') loadCatalogAndCommerce();
  if (tab === 'manual') renderManual();
  if (tab === 'sources') loadSourcesAndAlerts();
}

/**
 * Accessible high-contrast SVG line chart with 0-based Y-axis and actual X spacing.
 */
function renderLineChartSvg({title, seriesList, xLabel, yLabel, height = 240, numericSeconds = false, yUnit = ''}) {
  const w = 640;
  const pad = {top: 24, right: 20, bottom: 40, left: 64};
  const plotW = w - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const allPts = seriesList.flatMap(s => s.points).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y));
  if (allPts.length === 0) {
    return `<div class="chart-wrap"><h3>${escapeHtml(title)}</h3><p class="kpi-sub">No data points available yet.</p></div>`;
  }

  const minX = Math.min(...allPts.map(p => p.x));
  const maxX = Math.max(...allPts.map(p => p.x));
  const spanX = maxX > minX ? maxX - minX : 1;
  const maxY = Math.max(1, ...allPts.map(p => p.y)) * 1.1; // 0-based Y axis!

  const toX = x => pad.left + ((x - minX) / spanX) * plotW;
  const toY = y => pad.top + plotH - (Math.max(0, y) / maxY) * plotH;

  const palette = ['#ffd60a', '#4ade80', '#60a5fa', '#f472b6', '#fb923c'];
  const paths = seriesList.map((s, idx) => {
    const color = s.color || palette[idx % palette.length];
    let gap=true;const d=s.points.map(p=>{if(!Number.isFinite(p.x)||!Number.isFinite(p.y)){gap=true;return '';}const marker=gap||p.breakBefore?'M':'L';gap=false;return `${marker}${toX(p.x).toFixed(1)},${toY(p.y).toFixed(1)}`;}).join(' ');
    const dash = s.dashed ? 'stroke-dasharray="8 6"' : '';
    const dots = s.points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).map(p => `<circle cx="${toX(p.x).toFixed(1)}" cy="${toY(p.y).toFixed(1)}" r="4" fill="${color}"><title>${escapeHtml(p.label || '')}: ${fmtNum(p.y)}</title></circle>`).join('');
    return `<path d="${d}" fill="none" stroke="${color}" stroke-width="3.5" ${dash} />${dots}`;
  }).join('');

  const summaryText = seriesList.map(s => {
    const first = s.points[0];
    const last = s.points[s.points.length - 1];
    return `${s.name}: ${s.points.length} points, from ${fmtNum(first?.y)} to ${fmtNum(last?.y)}.`;
  }).join(' ');

  return `
    <div class="chart-wrap">
      <h3>${escapeHtml(title)}</h3>
      <svg viewBox="0 0 ${w} ${height}" role="img" aria-label="${escapeHtml(title)}. ${escapeHtml(summaryText)}">
        <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${pad.top + plotH}" stroke="currentColor" stroke-width="2" />
        <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${pad.left + plotW}" y2="${pad.top + plotH}" stroke="currentColor" stroke-width="2" />
        <text x="${pad.left - 8}" y="${pad.top + 12}" text-anchor="end" fill="currentColor" font-size="13">${fmtNum(yUnit?maxY:Math.round(maxY))}${escapeHtml(yUnit)}</text>
        <text x="${pad.left - 8}" y="${pad.top + plotH}" text-anchor="end" fill="currentColor" font-size="13">0${escapeHtml(yUnit)}</text>
        <text x="${pad.left}" y="${height - 10}" fill="currentColor" font-size="13">${escapeHtml(numericSeconds?fmtNum(minX)+'s':xLabel || 'Start')}</text>
        <text x="${pad.left + plotW}" y="${height - 10}" text-anchor="end" fill="currentColor" font-size="13">${escapeHtml(numericSeconds?fmtNum(maxX)+'s':yLabel || 'Latest')}</text>
        ${paths}
      </svg>
      <p class="kpi-sub">${escapeHtml(summaryText)}</p>
    </div>
  `;
}

async function loadOverview() {
  const qs = new URLSearchParams();
  if (state.filters.platform) qs.set('platform', state.filters.platform);
  if (state.filters.category) qs.set('category', state.filters.category);
  if (state.filters.status) qs.set('status', state.filters.status);
  if (state.filters.designation) qs.set('designation', state.filters.designation);
  qs.set('sort', state.filters.sort || 'vpm');

  const [sum, pubs] = await Promise.all([
    api('/api/gs-performance/summary'),
    api('/api/gs-performance/publications?' + qs.toString())
  ]);

  state.summary = sum;
  state.publications = pubs.publications || [];
  state.productions = pubs.productions || [];
  state.categories = pubs.categories || [];
  if (!state.selectedPubId && state.publications.length > 0) {
    state.selectedPubId = state.publications[0].publicationId;
  }
  renderOverview();
}

function renderOverview() {
  const s = state.summary;
  if (!s) return;
  const el = $('tab-overview');
  const healthBadge = s.connectionHealth.connected > 0
    ? `<span class="badge good">${s.connectionHealth.connected} connected</span>`
    : `<span class="badge warn">0 connected</span>`;

  el.innerHTML = `
    <div id="live-grid"></div>
    <details class="legacy-overview"><summary>More analytics and publication details</summary>
    ${overviewExtras(s)}
    <div class="kpi-grid">
      <div class="card">
        <div class="kpi-label">Last Successful Refresh</div>
        <div class="kpi-value" style="font-size:1.1rem">${escapeHtml(fmtCentral(s.lastSuccessfulRefreshUtc))}</div>
        <div class="kpi-sub">${healthBadge} · ${s.connectionHealth.awaitingAuth} awaiting auth</div>
      </div>
      <div class="card">
        <div class="kpi-label">Total Catalog Views</div>
        <div class="kpi-value">${fmtNum(s.totalCatalogViews)}</div>
        <div class="kpi-sub">${s.activePublicationCount} active / ${s.totalPublicationCount} total</div>
      </div>
      <div class="card">
        <div class="kpi-label">Aggregate Native Velocity</div>
        <div class="kpi-value">${fmtNum(s.aggregateNativeVpm)} VPM</div>
        <div class="kpi-sub">${fmtNum(s.aggregateNativeHourlyPace)} views/hr</div>
      </div>
      <div class="card">
        <div class="kpi-label">Attributed Follows</div>
        <div class="kpi-value">${fmtNum(s.attributedFollowsTotal)}</div>
        <div class="kpi-sub">Publication-attributed only</div>
      </div>
      <div class="card">
        <div class="kpi-label">Watch Time</div>
        <div class="kpi-value">${fmtNum(s.watchTime.measuredWatchHours)}h</div>
        <div class="kpi-sub">Measured · Estimate at assumed 20s: ${fmtNum(s.watchTime.estimatedWatchHours)}h</div>
      </div>
      <div class="card">
        <div class="kpi-label">GSX Store Sales</div>
        <div class="kpi-value">${fmtNum(s.commerce.ordersCount)}</div>
        <div class="kpi-sub">Revenue: ${fmtMoneyCents(s.commerce.totalRevenueCents)}</div>
      </div>
    </div>

    <div class="card">
      <h2>Filter &amp; Sort Publications</h2>
      <div class="filter-row">
        <label>Platform
          <select id="f-platform">
            <option value="">All platforms</option>
            <option value="youtube">YouTube</option>
            <option value="facebook">Facebook</option>
            <option value="instagram">Instagram</option>
            <option value="tiktok">TikTok</option>
            <option value="nextdoor">Nextdoor</option>
          </select>
        </label>
        <label>Category
          <select id="f-category">
            <option value="">All categories</option>
            ${state.categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
          </select>
        </label>
        <label>Status
          <select id="f-status">
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="dormant">Dormant</option>
          </select>
        </label>
        <label>Sort by
          <select id="f-sort">
            <option value="vpm">VPM (Velocity)</option>
            <option value="views">Total Views</option>
            <option value="growth">Recent Growth</option>
            <option value="follows">Attributed Follows</option>
            <option value="engagement">Engagement Rate</option>
          </select>
        </label>
      </div>
    </div>

    <h2>Publications (${state.publications.length})</h2>
    <div id="pub-list">
      ${state.publications.length === 0 ? '<div class="card"><p>No observations yet. Connect Facebook and use Refresh Now.</p></div>' : ''}
      ${state.publications.map(p => {
        const freshCls = p.freshness.status === 'fresh' ? 'good' : p.freshness.status === 'aging' ? 'warn' : 'bad';
        const trend = p.velocityChangePct !== null ? `${p.velocityChangePct >= 0 ? '+' : ''}${p.velocityChangePct}%` : (p.vpm > 0 ? 'Active' : 'Flat');
        return `
          <article class="card pub-row">
            <div class="pub-header">
              ${p.thumbnailUrl ? `<img class="pub-thumb" src="${escapeHtml(p.thumbnailUrl)}" alt="">` : ''}
              <div>
                <h3 style="margin:0 0 4px">${escapeHtml(p.publicationTitle)}</h3>
                <div class="kpi-sub">
                  <span class="badge info">${escapeHtml(p.platform.toUpperCase())}</span>
                  <span class="badge ${freshCls}">${escapeHtml(p.freshness.label)}</span>
                  <span>${escapeHtml(p.versionLabel)} · ${escapeHtml(p.designation)}</span>
                </div>
              </div>
            </div>
            <div class="pub-metrics">
              <div><div class="kpi-label">Views</div><strong>${fmtNum(p.currentViews)}</strong></div>
              <div><div class="kpi-label">VPM</div><strong>${fmtNum(p.vpm)}</strong></div>
              <div><div class="kpi-label">Recent Δ</div><strong>+${fmtNum(p.recentGrowth)}</strong></div>
              <div><div class="kpi-label">Trend</div><strong>${escapeHtml(trend)}</strong></div>
              <div><div class="kpi-label">Lifecycle</div><strong>${escapeHtml(p.lifecycle.label)}</strong></div>
              <div><div class="kpi-label">Age</div><strong>${p.ageHours !== null ? p.ageHours + 'h' : 'Unknown'}</strong></div>
            </div>
            <div class="controls-bar">
              <button type="button" class="primary open-detail-btn" data-pub="${escapeHtml(p.publicationId)}">Inspect Detail</button>
              <button type="button" class="open-res-btn" data-pub="${escapeHtml(p.publicationId)}">The Ovation</button>
            </div>
          </article>
        `;
      }).join('')}
    </div>
    </details>
  `;
  liveGrid.attach($('live-grid'));

  $('f-platform').value = state.filters.platform;
  $('f-category').value = state.filters.category;
  $('f-status').value = state.filters.status;
  $('f-sort').value = state.filters.sort;

  ['f-platform', 'f-category', 'f-status', 'f-sort'].forEach(id => {
    $(id).addEventListener('change', () => {
      state.filters.platform = $('f-platform').value;
      state.filters.category = $('f-category').value;
      state.filters.status = $('f-status').value;
      state.filters.sort = $('f-sort').value;
      loadOverview();
    });
  });

  el.querySelectorAll('.open-detail-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedPubId = btn.dataset.pub;
      switchTab('detail');
    });
  });
  el.querySelectorAll('.open-res-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.selectedPubId = btn.dataset.pub;
      switchTab('resonance');
    });
  });
}

async function loadDetail(pubId) {
  if (!pubId) return;
  const data = await api('/api/gs-performance/publications/' + encodeURIComponent(pubId));
  state.selectedDetail = data;
  renderDetail();
}

function renderDetail() {
  const d = state.selectedDetail;
  const el = $('tab-detail');
  if (!d) {
    el.innerHTML = '<div class="card"><p>Select a publication from Overview to view detailed analytics.</p></div>';
    return;
  }
  const p = d.publication;
  const viewPts = (d.viewSeries || []).map(s => ({
    x: Date.parse(s.observationTimestampUtc),
    y: Number(s.metricValue),
    label: fmtCentral(s.observationTimestampUtc)
  }));
  const velPts = (d.velocitySeries || []).map(v => ({
    x: Date.parse(v.currTimestampUtc),
    y: Number(v.vpm),
    label: fmtCentral(v.currTimestampUtc)
  }));

  const projSeries = [];
  if (!p.projections.suppressed && viewPts.length > 0) {
    const lastPt = viewPts[viewPts.length - 1];
    projSeries.push({
      name: 'Conditional Projection (Constant Rate)',
      dashed: true,
      color: '#60a5fa',
      points: [
        lastPt,
        ...p.projections.horizons.slice(0, 4).map(h => ({
          x: lastPt.x + h.horizonMinutes * 60000,
          y: h.projectedViews,
          label: `+${h.horizonMinutes}m (Conditional)`
        }))
      ]
    });
  }

  el.innerHTML = `
    <div class="card">
      <label>Select Publication
        <select id="detail-pub-select">
          ${state.publications.map(pub => `<option value="${escapeHtml(pub.publicationId)}" ${pub.publicationId === p.publicationId ? 'selected' : ''}>${escapeHtml(pub.publicationTitle)} (${escapeHtml(pub.platform)})</option>`).join('')}
        </select>
      </label>
      <h2 style="margin-top:8px">${escapeHtml(p.publicationTitle)}</h2>
      <p class="kpi-sub">Source: <strong>${escapeHtml(p.dataSource)}</strong> · Scope: <strong>${escapeHtml(p.metricScope)}</strong> · ${escapeHtml(p.freshness.label)}</p>
      ${p.publicationUrl ? `<p><a class="btn" href="${escapeHtml(p.publicationUrl)}" target="_blank" rel="noopener noreferrer">Open Native Post</a></p>` : ''}
    </div>

    <div class="kpi-grid">
      <div class="card"><div class="kpi-label">Current Views</div><div class="kpi-value">${fmtNum(p.currentViews)}</div></div>
      <div class="card"><div class="kpi-label">Current VPM</div><div class="kpi-value">${fmtNum(p.vpm)}</div><div class="kpi-sub">${fmtNum(p.hourlyPace)} / hr</div></div>
      <div class="card"><div class="kpi-label">Attributed Follows</div><div class="kpi-value">${fmtNum(p.attributedFollows)}</div></div>
      <div class="card"><div class="kpi-label">${escapeHtml(p.watchTime.label)}</div><div class="kpi-value">${p.watchTime.watchHours ?? 'Unavailable'}h</div></div>
    </div>

    ${renderLineChartSvg({
      title: 'Cumulative Views & Conditional Projection',
      seriesList: [{name: 'Observed Views', points: viewPts, color: '#ffd60a'}, ...projSeries],
      xLabel: fmtCentral(viewPts[0]?.x ? new Date(viewPts[0].x).toISOString() : null),
      yLabel: p.projections.suppressed ? 'Latest Observed' : 'Latest + Projection'
    })}

    ${renderLineChartSvg({
      title: 'Velocity (Views Per Minute)',
      seriesList: [{name: 'VPM', points: velPts, color: '#4ade80'}],
      xLabel: 'Earlier',
      yLabel: 'Latest'
    })}

    <div class="card">
      <h3>Rolling Velocity Windows</h3>
      <div class="pub-metrics">
        ${['5', '15', '30', '60', '1440'].map(w => {
          const r = p.rolling?.[w];
          return `<div><div class="kpi-label">${w === '1440' ? '24h' : w + 'm'}</div><strong>${r ? r.vpm + ' VPM' : 'Insufficient span'}</strong></div>`;
        }).join('')}
      </div>
    </div>

    <div class="card">
      <h3>Engagement &amp; Conversion (Explicit Denominators)</h3>
      <div class="pub-metrics">
        <div><div class="kpi-label">Likes / View</div><strong>${p.engagement.likesPerView ? p.engagement.likesPerView.percentage + '%' : 'Unavailable'}</strong></div>
        <div><div class="kpi-label">Shares / View</div><strong>${p.engagement.sharesPerView ? p.engagement.sharesPerView.percentage + '%' : 'Unavailable'}</strong></div>
        <div><div class="kpi-label">Comments / View</div><strong>${p.engagement.commentsPerView ? p.engagement.commentsPerView.percentage + '%' : 'Unavailable'}</strong></div>
        <div><div class="kpi-label">Saves / View</div><strong>${p.engagement.savesPerView ? p.engagement.savesPerView.percentage + '%' : 'Unavailable'}</strong></div>
        <div><div class="kpi-label">Follows / View</div><strong>${p.engagement.followsPerView ? p.engagement.followsPerView.percentage + '%' : 'Unavailable'}</strong></div>
      </div>
    </div>

    <div class="card">
      <h3>Milestone Projections</h3>
      ${p.projections.suppressed
        ? '<p class="kpi-sub">Projections suppressed: current velocity is zero or non-positive.</p>'
        : `<p class="kpi-sub">${escapeHtml(p.projections.disclaimer)}</p>
           <div class="table-scroll"><table><thead><tr><th scope="col">Target Views</th><th scope="col">Remaining</th><th scope="col">Est. Minutes (Conditional)</th></tr></thead><tbody>
           ${p.projections.nextMilestones.map(m => `<tr><td>${fmtNum(m.targetViews)}</td><td>${fmtNum(m.remainingViews)}</td><td>${m.estimatedMinutes} min</td></tr>`).join('')}
           </tbody></table></div>`
      }
    </div>
  `;

  $('detail-pub-select').addEventListener('change', e => {
    state.selectedPubId = e.target.value;
    loadDetail(e.target.value);
  });
}

async function renderCompare() {
  const el = $('tab-compare');
  const prods = state.productions;
  if (prods.length === 0) {
    el.innerHTML = '<div class="card"><p>No productions loaded yet.</p></div>';
    return;
  }
  const p1 = $('cmp-p1')?.value || prods[0].productionId;
  const p2 = $('cmp-p2')?.value || (prods[1]?.productionId || '');
  const align = $('cmp-align')?.value || 'elapsed';

  const data = await api(`/api/gs-performance/productions/${encodeURIComponent(p1)}/compare?against=${encodeURIComponent(p2)}&align=${align}`);
  state.compareData = data;

  const seriesList = (data.series || []).map((s, idx) => ({
    name: `${s.summary.publicationTitle} (${s.summary.platform})`,
    points: s.points
      .filter(pt => align === 'elapsed' ? pt.elapsedMinutes !== null : true)
      .map(pt => ({
        x: align === 'elapsed' ? pt.elapsedMinutes : Date.parse(pt.timestampUtc),
        y: pt.views,
        label: align === 'elapsed' ? `+${pt.elapsedMinutes}m` : fmtCentral(pt.timestampUtc)
      }))
  }));

  el.innerHTML = `
    <div class="card">
      <h2>Production &amp; Version Comparison</h2>
      <div class="filter-row">
        <label>Primary Production
          <select id="cmp-p1">${prods.map(p => `<option value="${escapeHtml(p.productionId)}" ${p.productionId === p1 ? 'selected' : ''}>${escapeHtml(p.title)}</option>`).join('')}</select>
        </label>
        <label>Compare Against
          <select id="cmp-p2"><option value="">(Versions/Derivatives only)</option>${prods.map(p => `<option value="${escapeHtml(p.productionId)}" ${p.productionId === p2 ? 'selected' : ''}>${escapeHtml(p.title)}</option>`).join('')}</select>
        </label>
        <label>X-Axis Alignment
          <select id="cmp-align">
            <option value="elapsed" ${align === 'elapsed' ? 'selected' : ''}>Elapsed Minutes Since Publication</option>
            <option value="timestamp" ${align === 'timestamp' ? 'selected' : ''}>Clock Timestamp (CT)</option>
          </select>
        </label>
      </div>
      <button type="button" id="cmp-run" class="primary">Update Comparison</button>
    </div>

    ${renderLineChartSvg({
      title: 'Comparative Cumulative Views',
      seriesList,
      xLabel: align === 'elapsed' ? 'Minutes Since Publish' : 'Earlier',
      yLabel: 'Latest'
    })}

    <div class="card table-scroll">
      <table>
        <thead><tr><th scope="col">Publication</th><th scope="col">Platform</th><th scope="col">Version</th><th scope="col">Views</th><th scope="col">VPM</th></tr></thead>
        <tbody>
          ${(data.series || []).map(s => `<tr><td>${escapeHtml(s.summary.publicationTitle)}</td><td>${escapeHtml(s.summary.platform)}</td><td>${escapeHtml(s.summary.versionLabel)}</td><td>${fmtNum(s.summary.currentViews)}</td><td>${s.summary.vpm}</td></tr>`).join('')}
        </tbody>
      </table>
    </div>
  `;

  $('cmp-run').addEventListener('click', () => renderCompare());
}

async function loadResonance(pubId) {
  if (!pubId) return;
  const [resData, cmpData] = await Promise.all([
    api('/api/gs-performance/resonance/' + encodeURIComponent(pubId)+'?smooth='+(state.smoothing||0)),
    api('/api/gs-performance/resonance/compare')
  ]);
  if(!resData.profile&&!state.resonanceDefaulted&&cmpData.profiles?.length){state.resonanceDefaulted=true;return loadResonance(cmpData.profiles[0].publicationId);}
  state.resonanceDefaulted=true;
  state.resonanceData = resData;
  state.resonanceCompare = cmpData;
  renderResonance(pubId);
}

function renderResonance(pubId) {
  const el = $('tab-resonance');
  const prof = state.resonanceData?.profile;
  const anns = state.resonanceData?.annotations || [];
  const allProfs = state.resonanceCompare?.profiles || [];

  const bins = prof?.bins || [];
  const retPts = bins.map(b => ({x: b.startSec, y: b.retentionPct, label: `${b.startSec}s`}));
  const likePts = bins.map(b => ({x: b.startSec, y: b.likeSharePct, label: `${b.startSec}s`}));
  const resPts = bins.map(b => ({x: b.startSec, y: b.resonanceIndex ?? 0, label: `${b.startSec}s`}));

  const cmpSeries = allProfs.map(p => ({
    name: p.publicationTitle,
    points: (p.bins || []).map((b,i,list) => ({x: b.startSec, y: b.resonanceIndex,breakBefore:i>0&&b.startSec>list[i-1].endSec+.01, label: `${b.startSec}s`}))
  }));

  el.innerHTML = `
    <div class="card">
      <h2>Creative Resonance</h2>
      <p class="kpi-sub">Four synchronized lines retain original observations and absolute watch time. Ovation compares likes with remaining audience; Fan Score adds elapsed-duration weighting. Relative indices and actual matched-cohort percentages use explicit scales.</p>
      <label>Publication
        <select id="res-pub-select">
          ${[...state.publications,...allProfs.filter(p=>!state.publications.some(pub=>pub.publicationId===p.publicationId)).map(p=>({publicationId:p.publicationId,publicationTitle:p.title||'Unassigned screenshot reference',platform:'source reference'}))].map(pub => `<option value="${escapeHtml(pub.publicationId)}" ${pub.publicationId === pubId ? 'selected' : ''}>${escapeHtml(pub.publicationTitle)} (${escapeHtml(pub.platform)})</option>`).join('')}
        </select>
      </label>
      <label>Smoothing<select id="res-smoothing">${[0,3,7,11].map(w=>`<option value="${w}" ${Number(state.smoothing||0)===w?'selected':''}>${w?w+' seconds':'Raw'}</option>`).join('')}</select></label>
    </div>

    ${prof ? `
      <div class="kpi-grid">
        <div class="card"><div class="kpi-label">Sample Size</div><div class="kpi-value">${fmtNum(prof.sampleSize)}</div><div class="kpi-sub">Confidence: ${escapeHtml(prof.globalSampleConfidence)}</div></div>
        <div class="card"><div class="kpi-label">Mean relative like-share index (×)</div><div class="kpi-value">${prof.meanResonanceIndex ?? 'N/A'}</div></div>
        <div class="card"><div class="kpi-label">Peak relative like-share index (×)</div><div class="kpi-value">${prof.peakReliableBin ? prof.peakReliableBin.resonanceIndex + 'x' : 'N/A'}</div><div class="kpi-sub">${prof.peakReliableBin ? prof.peakReliableBin.startSec + 's–' + prof.peakReliableBin.endSec + 's' : ''}</div></div>
      </div>

      ${prof.publicationId?.startsWith('reference_')?'<p class="badge warn">Unassigned screenshot reference. Approximate digitized curve; exact post/cohort not verified. Not included in catalog totals.</p>':''}
      ${fourLineGraph(prof)}
    ` : '<div class="card"><p>No timestamped retention/like bins entered for this publication yet. Enter native analytics measurements below.</p></div>'}

    ${cmpSeries.length > 0 ? renderLineChartSvg({title: 'Production comparison: relative Ovation index, absolute watch seconds', seriesList: cmpSeries, numericSeconds:true, yUnit:'×'}) : ''}

    <div class="card">
      <h3>Creative Beat Annotations (${anns.length})</h3>
      ${anns.length === 0 ? '<p class="kpi-sub">No annotations yet.</p>' : `<ul>${anns.map(a => `<li><strong>${a.timestampSeconds}s · ${escapeHtml(a.beatType)}</strong>: ${escapeHtml(a.label)}</li>`).join('')}</ul>`}
      <form id="ann-form">
        <div class="filter-row">
          <label>Timestamp (seconds)<input name="timestampSeconds" type="number" step="0.1" required></label>
          <label>Beat Type
            <select name="beatType">
              <option value="opening_hook">Opening hook</option>
              <option value="lesson_reveal">Lesson reveal</option>
              <option value="musical_accent">Musical accent</option>
              <option value="vocal_emphasis">Vocal emphasis</option>
              <option value="camera_movement">Camera movement</option>
              <option value="b_roll_transition">B-roll transition</option>
              <option value="emotional_climax">Emotional climax</option>
              <option value="comedic_punchline">Comedic punchline</option>
              <option value="closing_sequence">Closing sequence</option>
            </select>
          </label>
          <label>Label<input name="label" required placeholder="e.g. Fatherhood vow beat"></label>
        </div>
        <button type="submit" class="primary">Add Annotation</button>
      </form>
    </div>

    <div class="card">
      <h3>Enter / Import Retention &amp; Like Bins (JSON)</h3>
      <form id="res-bins-form">
        <div class="filter-row">
          <label>Audience cohort size<input name="totalViews" type="number" required value="${prof?.totalViews ?? ''}"></label>
          <label>Total Likes<input name="totalLikes" type="number" required value="${prof?.totalLikes ?? ''}"></label>
          <label>Duration (s)<input name="durationSeconds" type="number" step="0.1" required value="${prof?.durationSeconds ?? ''}"></label>
        </div>
        <label><input type="checkbox" name="cohortCompatible" ${prof?.cohortCompatible?'checked':''}> Estimate response assuming counts and retention share the same audience cohort</label>
        <label>Bins JSON ([{startSec, endSec, retentionPct, likeCount}])
          <textarea name="binsJson" rows="4" required>[{"startSec":0,"endSec":10,"retentionPct":65,"likeCount":14},{"startSec":10,"endSec":20,"retentionPct":42,"likeCount":21},{"startSec":20,"endSec":30,"retentionPct":23,"likeCount":23}]</textarea>
        </label>
        <button type="submit" class="primary">Save Ovation Profile</button>
      </form>
    </div>
  `;

  $('res-smoothing').addEventListener('change',e=>{state.smoothing=Number(e.target.value);loadResonance(pubId);});
  $('res-pub-select').addEventListener('change', e => {
    state.selectedPubId = e.target.value;
    loadResonance(e.target.value);
  });

  $('ann-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    await api('/api/gs-performance/resonance/' + encodeURIComponent(pubId), {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        annotation: {
          timestampSeconds: Number(fd.get('timestampSeconds')),
          beatType: fd.get('beatType'),
          label: fd.get('label')
        }
      })
    });
    setStatus('Creative beat annotation saved.');
    loadResonance(pubId);
  });

  $('res-bins-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const bins = JSON.parse(fd.get('binsJson'));
    await api('/api/gs-performance/resonance/' + encodeURIComponent(pubId), {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({
        cohortCompatible:fd.get('cohortCompatible')==='on',
        totalViews: Number(fd.get('totalViews')),
        totalLikes: Number(fd.get('totalLikes')),
        sampleSize: Number(fd.get('totalViews')),
        durationSeconds: Number(fd.get('durationSeconds')),
        bins
      })
    });
    setStatus('The Ovation profile computed and saved.');
    loadResonance(pubId);
  });
}

async function loadCatalogAndCommerce() {
  const [cat, com] = await Promise.all([
    api('/api/gs-performance/catalog'),
    api('/api/gs-performance/commerce/summary')
  ]);
  state.catalog = cat;
  state.commerce = com;
  renderCatalogAndCommerce();
}

function renderCatalogAndCommerce() {
  const el = $('tab-catalog');
  const c = state.commerce;
  const cats = state.catalog?.categories || [];

  el.innerHTML = `
    <div class="card">
      <h2>GSX Commercial Storefront (Printify)</h2>
      <p class="kpi-sub"><a href="${escapeHtml(c.storefrontUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.storefrontUrl)}</a> · ${escapeHtml(c.supplier)}</p>
      <div class="kpi-grid">
        <div class="card"><div class="kpi-label">Storefront Visits</div><div class="kpi-value" style="font-size:1.1rem">Unavailable</div><div class="kpi-sub">Not exposed by Printify API</div></div>
        <div class="card"><div class="kpi-label">Confirmed Orders</div><div class="kpi-value">${fmtNum(c.confirmedOrdersCount)}</div></div>
        <div class="card"><div class="kpi-label">Revenue</div><div class="kpi-value">${fmtMoneyCents(c.revenueCents)}</div></div>
        <div class="card"><div class="kpi-label">Estimated Profit</div><div class="kpi-value">${fmtMoneyCents(c.estimatedProfitCents)}</div></div>
        <div class="card"><div class="kpi-label">First-Sale Alert</div><div class="kpi-value" style="font-size:1.1rem">${escapeHtml(c.firstSaleAlertStatus)}</div></div>
      </div>
    </div>

    <h2>Content Catalog by Category (${cats.length})</h2>
    <div class="kpi-grid">
      ${cats.map(cat => `
        <div class="card">
          <div class="kpi-label">${escapeHtml(cat.category)}</div>
          <div class="kpi-value">${fmtNum(cat.totalViews)}</div>
          <div class="kpi-sub">${cat.publicationCount} pubs · ${cat.activeVpm} VPM · ${cat.residualTrafficCount} residual</div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderManual() {
  const el = $('tab-manual');
  el.innerHTML = `
    <div class="card">
      <h2>Rapid Manual Observation Entry</h2>
      <p class="kpi-sub">For Nextdoor, TikTok Studio, or screenshot-derived observations. Automatically computes delta &amp; VPM against prior observations.</p>
      <form id="manual-form">
        <div class="filter-row">
          <label>Existing Publication (optional)
            <select name="publicationId" id="man-pub">
              <option value="">Create new manual publication…</option>
              ${state.publications.map(p => `<option value="${escapeHtml(p.publicationId)}">${escapeHtml(p.publicationTitle)} (${escapeHtml(p.platform)})</option>`).join('')}
            </select>
          </label>
          <label>Platform (if new)
            <select name="platform">
              <option value="nextdoor">Nextdoor</option>
              <option value="facebook">Facebook</option>
              <option value="instagram">Instagram</option>
              <option value="tiktok">TikTok</option>
              <option value="youtube">YouTube</option>
            </select>
          </label>
          <label>Title (if new)<input name="publicationTitle" placeholder="e.g. Nextdoor Post"></label>
        </div>
        <div class="filter-row">
          <label>Observation Time (UTC or ISO)<input name="observationTimestampUtc" required value="${new Date().toISOString()}"></label>
          <label>Cumulative Views<input name="views" type="number" min="0" required></label>
          <label>Likes (optional)<input name="likes" type="number" min="0"></label>
          <label>Attributed Follows (optional)<input name="attributedFollows" type="number" min="0"></label>
        </div>
        <button type="submit" class="primary">Save Observation</button>
      </form>
    </div>

    <div class="card">
      <h2>Historical Baseline &amp; CSV Export</h2>
      <div class="controls-bar">
        <button hidden disabled type="button" id="seed-baseline-btn">Import Dec 9, 2026 Historical Baseline</button>
        <a class="btn" href="/api/gs-performance/export">Download Historical CSV</a>
      </div>
    </div>
  `;

  screenshotPanel({target:el,api,publications:state.publications});
  $('manual-form').addEventListener('submit', async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    if (!payload.publicationId) delete payload.publicationId;
    if (!payload.likes) delete payload.likes;
    if (!payload.attributedFollows) delete payload.attributedFollows;
    const res = await api('/api/gs-performance/manual-observations', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify(payload)
    });
    setStatus(`Saved observation (${res.insertedCount} metrics). Current VPM: ${res.summary.vpm}`);
    await loadOverview();
  });

  $('seed-baseline-btn').addEventListener('click', async () => {
    const res = await api('/api/gs-performance/import', {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({seedHistoricalBaseline: true})
    });
    setStatus(`Historical baseline imported (${res.addedSnapshots} new snapshots).`);
    await loadOverview();
  });
}

async function loadSourcesAndAlerts() {
  const [accts, alrts, driveSource] = await Promise.all([
    api('/api/gs-performance/accounts'),
    api('/api/gs-performance/alerts'),
    api('/api/gs-performance/drive-source/status').catch(()=>({configured:false,lastError:'Source connection unavailable'}))
  ]);
  state.accounts = accts;
  state.alerts = alrts.alerts || [];
  state.driveSource = driveSource;
  renderSourcesAndAlerts();
}

function renderSourcesAndAlerts() {
  const el = $('tab-sources');
  const matrix = state.accounts?.capabilityMatrix || [];
  const ds=state.driveSource||{};
  el.innerHTML = `
    <div class="card"><h2>Private metrics inbox</h2><p>The existing scheduled collector saves original Metricool responses in your private Drive inbox. This service reads those documents and preserves their actual observation times.</p><p>Google connection: ${ds.credentialStored?'Saved':'Needs connection'} · imported documents ${fmtNum(ds.processedDocuments??null)} · held ${fmtNum(ds.heldDocuments??null)}.</p><p>${escapeHtml(ds.lastError||ds.lastRun?.errors?.[0]?.error||'Provider counters may be delayed.')}</p><p>Google grants read-only access across Drive. This collector restricts itself to the designated private metrics inbox.</p><button type="button" id="drive-source-connect" class="primary">Connect private metrics inbox</button> <button type="button" id="drive-source-import">Import saved metrics now</button><p id="drive-source-result" role="status" aria-live="polite"></p></div>
    <div class="card">
      <h2>Verified Source Capability Matrix</h2>
      <div class="table-scroll">
        <table>
          <thead><tr><th scope="col">Platform</th><th scope="col">Status</th><th scope="col">Refresh &amp; Freshness</th><th scope="col">Available Metrics &amp; Notes</th></tr></thead>
          <tbody>
            ${matrix.map(m => `
              <tr>
                <td><strong>${escapeHtml(m.platform.toUpperCase())}</strong><br><small>${escapeHtml(m.accountIdentity)}</small></td>
                <td><span class="badge ${m.connectionStatus === 'connected' ? 'good' : m.connectionStatus === 'manual_only' ? 'info' : 'warn'}">${escapeHtml(m.connectionStatus)}</span></td>
                <td>${escapeHtml(m.nativeRefreshFrequency)}<br><small>${escapeHtml(m.apiRateLimits)}</small></td>
                <td>${escapeHtml(m.availableMetrics.join(', '))}<br><small>${escapeHtml(m.notes)}</small></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <h2>Deduplicated Alerts (${state.alerts.length})</h2>
      ${state.alerts.length === 0 ? '<p class="kpi-sub">No alerts triggered yet.</p>' : `<ul>${state.alerts.map(a => `<li><strong>[${escapeHtml(a.alertType)}]</strong> ${escapeHtml(a.triggeringMeasurement)} <small>(${escapeHtml(fmtCentral(a.createdAtUtc))})</small></li>`).join('')}</ul>`}
    </div>
  `;
  $('drive-source-connect').onclick=async()=>{try{const r=await api('/api/gs-performance/drive-source/connect',{method:'POST'});location.assign(r.authorizationUrl);}catch(e){$('drive-source-result').textContent=e.message;}};
  $('drive-source-import').onclick=async()=>{const b=$('drive-source-import');b.disabled=true;try{const r=await api('/api/gs-performance/drive-source/import',{method:'POST'});await loadSourcesAndAlerts();$('drive-source-result').textContent=r.state==='ok'?'Saved source import checked. '+r.documents.length+' document(s) processed.':r.errors?.[0]?.error||r.error||r.state;}catch(e){$('drive-source-result').textContent=e.message;}finally{b.disabled=false;}};
}

async function boot() {
  initPreferences();
  initTabs();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/tools/gs-performance/sw.js').catch(() => {});
  }

  $('refresh-btn').addEventListener('click', async () => {
    try {
      setStatus('Running live collection cycle…');
      const result=await liveGrid.refresh();
      await loadOverview();
      const fb=result.results?.find(r=>r.source?.startsWith('facebook_graph:'));
      setStatus(fb?.observedAtUtc?'Facebook readings: '+fmtCentral(fb.observedAtUtc):'Saved readings retained · Facebook '+(fb?.errorCategory||fb?.status||'connection needed'));
    } catch (err) {
      setStatus('Refresh error: ' + err.message);
    }
  });

  try {
    const sess = await fetch('/api/gs-command/session', {credentials: 'same-origin'}).then(r => r.json());
    if (!sess.connected) {
      liveGrid.clear();
      $('auth-bar').hidden = false;
      setStatus('Sign in required to view private Grill Sergeant analytics.');
      return;
    }
    state.authenticated = true;
    liveGrid.restore();
    $('tab-overview').innerHTML='<div id="live-grid"></div>';
    liveGrid.attach($('live-grid'));
    await Promise.all([loadOverview(),liveGrid.load()]);
    setInterval(()=>{if(!document.hidden&&state.authenticated)liveGrid.load().catch(()=>{});},30000);
    setStatus('Performance readings loaded · measurement times are shown in the grid.');
    if(new URL(location.href).searchParams.get('connect')==='facebook')await liveGrid.connectionPanel();
    const fbOutcome=new URL(location.href).searchParams.get('facebook');
    if(fbOutcome){history.replaceState(null,'',location.pathname);setStatus('Facebook connection: '+fbOutcome);if(fbOutcome==='choose_page')await liveGrid.connectionPanel();if(fbOutcome==='connected')liveGrid.refresh().catch(()=>{});}
    const driveOutcome=new URL(location.href).searchParams.get('drive_source');
    if(driveOutcome){document.querySelector('[data-tab="sources"]').click();setStatus(driveOutcome==='connected'?'Private metrics connection saved. Import the preserved source when ready.':'Private metrics connection: '+driveOutcome);}
  } catch (err) {
    setStatus('Connection check failed: ' + err.message);
  }
}

boot();
