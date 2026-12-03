/* Actual public R43 acceptance. --prepare is offline and never opens a browser.
 * Execution requires the parent's observed successful Pages run and merge SHA.
 * Only public static GET/HEAD is permitted; disposable local media never uploads. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || '/opt/codex/cua_node/lib/node_modules/playwright');
const repo = path.resolve(__dirname, '../../..');
const data = process.env.QC_DATA || '/tmp/gs-media-qc';
const root = 'https://keythjyles.github.io/Vitals-Tracker-v1.0/';
const prior = JSON.parse(fs.readFileSync(path.join(__dirname, 'MEDIA_INSERT_QC_20261203.json')));
const localR43 = JSON.parse(fs.readFileSync(path.join(__dirname, 'ASPECTLOCK_R43_QC_20261203.json')));
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const fileHash = file => hash(fs.readFileSync(file));
const expected = {...prior.sourceSha256, ...localR43.protectedSourceSha256, ...localR43.aspectCandidateSha256};
for (const [file, blobId] of Object.entries(localR43.vendorGitBlobIds)) {
  const body = fs.readFileSync(path.join(repo, file));
  assert.equal(crypto.createHash('sha1').update(Buffer.from('blob ' + body.length + '\0')).update(body).digest('hex'), blobId);
  expected[file] = hash(body);
}
const requiredFixtures = [path.join(data, 'qc-bed.mp4'), path.join(data, 'qc-video.mp4'),
  '/tmp/caplock-fixtures/key-bed.mp4', '/tmp/caplock-fixtures/full-range-alpha.webm'];
const relativeURL = (relative, stamp) => root + relative + (relative.includes('?') ? '&' : '?') + 'deploymentQC=' + stamp;
const nativeRecipe = page => page.locator('#spec').textContent().then(JSON.parse);
const restoreRecipe = checkpoint => ({...checkpoint.nativeRecipe, key: checkpoint.backgroundTreatment, playbackRate: checkpoint.sourceRate});
const near = (actual, target) => target.every((value, i) => Math.abs(actual[i] - value) < 12);

function prerequisites() {
  assert.equal(localR43.status, 'passed');
  for (const file of requiredFixtures) assert.ok(fs.existsSync(file), 'Missing disposable fixture: ' + file);
  for (const [file, digest] of Object.entries(localR43.aspectCandidateSha256)) assert.equal(fileHash(path.join(repo, file)), digest);
}

function capture(context, report, bodies) {
  context.on('page', page => {
    page.on('pageerror', error => report.applicationErrors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    page.on('response', response => {
      const u = new URL(response.url());
      if (!u.href.startsWith(root)) return;
      let name = u.pathname.slice('/Vitals-Tracker-v1.0/'.length);
      if (name.endsWith('/')) name += 'index.html';
      if (!expected[name]) return;
      bodies.push((async () => {
        const actual = hash(await response.body());
        const result = {sha256: actual, expected: expected[name], status: response.status(), match: actual === expected[name]};
        report.loadedReviewedSources[name] = result;
        if (!result.match) report.hashMismatches.push({path: name, ...result});
      })().catch(error => report.hashMismatches.push({path: name, error: error.message})));
    });
  });
}

async function fresh(report, bodies) {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_EXECUTABLE || '/tmp/chromium', headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--no-zygote', '--single-process', '--autoplay-policy=no-user-gesture-required'],
    ...(process.env.HTTPS_PROXY ? {proxy: {server: process.env.HTTPS_PROXY}} : {}),
  });
  const context = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, ignoreHTTPSErrors: true});
  capture(context, report, bodies);
  await context.route('**/*', route => {
    const request = route.request(), u = new URL(request.url());
    if (!['GET', 'HEAD'].includes(request.method()) || u.origin !== new URL(root).origin || !u.pathname.startsWith('/Vitals-Tracker-v1.0/') || request.headers().authorization) {
      report.blockedRequests.push({method: request.method(), origin: u.origin, path: u.pathname});
      return route.fulfill({status: 503, headers: {'access-control-allow-origin': '*'}, json: {error: 'Live QA permits only public static reads'}});
    }
    return route.continue();
  });
  return {browser, context};
}

async function acceptSource(page, label, sourceFile, spec, seconds, report) {
  const popup = page.waitForEvent('popup');
  await page.locator('.gs-media-insert-dialog').getByRole('button', {name: label, exact: true}).click();
  const cap = await popup;
  await cap.waitForURL(/mediaInsert=/);
  await cap.waitForFunction(() => document.querySelector('#toolboxDialog')?.open && JSON.parse(localStorage.getItem(document.documentElement.dataset.caplockDraftKey) || '{}').mediaInsertOrigin);
  assert.match(await cap.title(), /GS-TOOL-CAPLOCK · R39/);
  const result = await cap.evaluate(async () => {
    const {readMediaInsert} = await import(new URL('../../shared/media-insert.mjs', location.href).href);
    const handoff = await readMediaInsert(new URL(location.href).searchParams.get('mediaInsert'));
    const key = document.documentElement.dataset.caplockDraftKey;
    return {sha256: handoff.sha256, size: handoff.size, seconds: handoff.seconds, frame: handoff.frame, fps: handoff.fps,
      origin: handoff.origin, checkpoint: handoff.checkpoint, received: handoff.received, draftKey: key,
      provenance: JSON.parse(localStorage.getItem(key)).mediaInsertOrigin, compositionClock: document.querySelector('#clock').textContent};
  });
  report.handoffs.push({source: label, sourceFilename: path.basename(sourceFile), ...result});
  assert.equal(result.sha256, fileHash(sourceFile));
  assert.equal(result.size, fs.statSync(sourceFile).size);
  assert.equal(result.origin.toolId, 'GS-TOOL-ASPECTLOCK');
  assert.equal(result.origin.release, 'R43');
  assert.equal(result.origin.sourceKind, 'original');
  assert.equal(result.received.toolId, 'GS-TOOL-CAPLOCK');
  assert.ok(Number.isFinite(Date.parse(result.received.at)));
  // The ordinary paused-source cases use an independently read stable clock.
  // A positive-PTS source can finish its native seek while the chooser opens;
  // for that extra post-render case its captured checkpoint is the raw clock.
  if (seconds === null) {
    seconds = result.checkpoint.paused.overlaySourceSeconds;
    result.expectedSecondsFrom = 'Chooser checkpoint captured during metadata-ready native seek';
  } else result.expectedSecondsFrom = 'Independent stable native clock read before handoff';
  assert.equal(result.seconds, seconds);
  assert.equal(result.frame, Math.floor(seconds * 25 + 1e-5));
  assert.deepEqual(result.checkpoint.nativeRecipeFieldMap, {backgroundTreatment: 'key', sourceRate: 'playbackRate'});
  assert.deepEqual(restoreRecipe(result.checkpoint), spec);
  assert.deepEqual(result.provenance.checkpoint, result.checkpoint);
  const commonFrame = Math.round(seconds * 25);
  assert.match(result.compositionClock, new RegExp('^F' + commonFrame + ' '));
  result.compositionFrame = commonFrame;
  result.navigationRoundingSeconds = commonFrame / 25 - seconds;
  assert.ok(Math.abs(result.navigationRoundingSeconds) <= .020001);
  assert.ok(result.draftKey.startsWith('gs_caplock_media_insert_'));
  for (const width of [320, 390]) {
    await cap.setViewportSize({width, height: 844});
    assert.equal(await cap.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
  }
  Object.assign(report.handoffs.at(-1), result);
  return result;
}

async function inspectRender(page) {
  return page.evaluate(async () => {
    const {Input, ALL_FORMATS, BlobSource, VideoSampleSink, EncodedPacketSink, AudioBufferSink} = await import(new URL('../sxlock/vendor/mediabunny-1.62.1-gs1.mjs', location.href).href);
    const video = document.querySelector('#resultVideo');
    const blob = await (await fetch(video.currentSrc)).blob();
    const input = new Input({formats: ALL_FORMATS, source: new BlobSource(blob)});
    try {
      const track = await input.getPrimaryVideoTrack(), sink = new VideoSampleSink(track), samples = {};
      let frames = 0, audioPeak = 0;
      for await (const packet of new EncodedPacketSink(track).packets(undefined, undefined, {metadataOnly: true})) frames++;
      for (const time of [0, .28, .32, .36]) {
        const sample = await sink.getSample(time), canvas = new OffscreenCanvas(540, 960), g = canvas.getContext('2d');
        if (!sample) throw Error('Missing exported picture at ' + time);
        sample.draw(g, 0, 0); sample.close();
        samples[time] = {bed: [...g.getImageData(400, 300, 1, 1).data], transparent: [...g.getImageData(20, 630, 1, 1).data], paint: [...g.getImageData(150, 630, 1, 1).data]};
      }
      const audio = await input.getPrimaryAudioTrack();
      if (audio) for await (const {buffer} of new AudioBufferSink(audio).buffers()) for (const value of buffer.getChannelData(0)) audioPeak = Math.max(audioPeak, Math.abs(value));
      return {frames, duration: await track.computeDuration(), width: video.videoWidth, height: video.videoHeight, samples, audioPeak};
    } finally { input.dispose(); }
  });
}

async function download(page, name) {
  const pending = page.waitForEvent('download');
  await page.locator('#downloadVideo').click();
  const file = path.join(data, name);
  await (await pending).saveAs(file);
  return {path: file, bytes: fs.statSync(file).size, sha256: fileHash(file)};
}

async function renderPhase(report, bodies, stamp) {
  const {browser, context} = await fresh(report, bodies);
  let page;
  try {
    // Reuse the shipped native regression's real source remux and UI. Its page
    // comes from the guarded live context and stays open for independent checks.
    const fixtureBrowser = {newPage: async () => {
      page = await context.newPage();
      const goto = page.goto.bind(page);
      page.goto = (value, options) => {const u = new URL(value); u.searchParams.set('deploymentQC', stamp); return goto(u.href, options);};
      page.close = async () => {};
      return page;
    }};
    await require('../../tools/aspectlock/first-pts-browser.cjs')(fixtureBrowser, relativeURL('tools-home/tools/caplock/', stamp));
    assert.equal(await page.title(), 'AspectLock R43');
    assert.match(await page.locator('h1').textContent(), /GS-TOOL-ASPECTLOCK · R43/);
    assert.equal(await page.locator('#railToolbox').textContent(), 'Overlay');
    assert.equal(await page.locator('.gs-insert-media').textContent(), 'Insert media');
    report.nativeFirstPTS = await inspectRender(page);
    assert.equal(report.nativeFirstPTS.frames, 11);
    assert.deepEqual([report.nativeFirstPTS.width, report.nativeFirstPTS.height], [540, 960]);
    assert.ok(report.nativeFirstPTS.audioPeak > .05 && report.nativeFirstPTS.audioPeak < .2);
    for (const picture of Object.values(report.nativeFirstPTS.samples)) {
      assert.ok(near(picture.transparent, [34, 51, 68]));
      assert.ok(near(picture.paint, [206, 134, 73]));
    }
    report.outputs.firstPTS = await download(page, 'live-aspect-r43-positive-pts.webm');
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('aspectlock-saved-edit'));
      saved.spec.outFrame = 8; localStorage.setItem('aspectlock-saved-edit', JSON.stringify(saved));
    });
    await page.locator('#restoreEdit').click();
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Saved edit restored.');
    await page.locator('#render').click();
    await page.waitForFunction(() => /^Render ready|^Render failed/.test(document.querySelector('#status').textContent), null, {timeout: 45000});
    assert.equal(await page.locator('#status').textContent(), 'Render ready to download.');
    report.nativeExclusiveOut = await inspectRender(page);
    assert.ok(near(report.nativeExclusiveOut.samples['0.28'].paint, [206, 134, 73]));
    assert.ok(near(report.nativeExclusiveOut.samples['0.32'].paint, [34, 51, 68]));
    report.outputs.exclusiveOut = await download(page, 'live-aspect-r43-exclusive-out.webm');
    await page.locator('#opacity').evaluate(element => {element.value = 61; element.dispatchEvent(new Event('input', {bubbles: true}));});
    assert.equal(await page.locator('#renderResult').isVisible(), true);
    await page.locator('.gs-insert-media').click();
    assert.deepEqual(await page.locator('.gs-media-insert-dialog button').allTextContents(), ['Use original bed video', 'Use original overlay video', 'Cancel']);
    report.afterRenderSourceReadiness = await page.locator('#bv,#ov').evaluateAll(videos => videos.map(v => ({id: v.id, readyState: v.readyState, seeking: v.seeking, seconds: v.currentTime, sourcePresent: !!v.currentSrc, error: v.error?.message || null})));
    await acceptSource(page, 'Use original overlay video', '/tmp/caplock-fixtures/first-pts-alpha.webm', await nativeRecipe(page), null, report);
    report.staleRenderNeverOffered = true;
    const screenshot = path.join(data, 'live-aspect-r43-render.png');
    await page.screenshot({path: screenshot, fullPage: true});
    report.screenshots.push({path: screenshot, sha256: fileHash(screenshot)});
    report.checks.push('Deployed native positive-PTS/alpha rendering and exclusive OUT8 pass; post-render original source transfers with full native R33 checkpoint; stale render unavailable.');
  } finally { await Promise.all(bodies); await browser.close(); }
}

async function handoffPhase(report, bodies, stamp) {
  const {browser, context} = await fresh(report, bodies);
  try {
    const page = await context.newPage();
    await page.goto(relativeURL('tools-home/tools/aspectlock/?source=device', stamp), {waitUntil: 'domcontentloaded'});
    assert.equal(await page.title(), 'AspectLock R43');
    assert.match(await page.locator('h1').textContent(), /GS-TOOL-ASPECTLOCK · R43/);
    await page.getByRole('button', {name: 'Choose bed', exact: true}).click();
    await page.locator('#deviceVideo').setInputFiles(path.join(data, 'qc-bed.mp4'));
    await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('Loaded from device:'));
    assert.equal(await page.locator('#railToolbox').textContent(), 'Overlay');
    await page.locator('#railToolbox').click();
    await page.locator('#toolboxFiles').setInputFiles(path.join(data, 'qc-video.mp4'));
    await page.getByRole('button', {name: 'Overlay qc-video.mp4 at current frame', exact: true}).click();
    await page.waitForFunction(() => document.querySelector('#addedName').textContent === 'qc-video.mp4');
    await page.locator('#aspectExport').evaluate(panel => panel.open = true);
    await page.locator('#save').click();
    await page.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem('aspectlock-saved-edit'));
      saved.frame = 32;
      Object.assign(saved.spec, {startFrame: 7, outFrame: 54, playbackRate: .75,
        portraitPerspective: {x: -13, y: 21, width: 620, finalOutput: 'fixed 9:16 viewport'},
        overlayTransform: {x: 47, y: 530, width: 330, aspectRatio: 2}, blueRemoval: 'custom', opacity: .73,
        audio: {source: 'on', cartoonSfx: 'on', bed: {volume: .65, previousVolume: .65, fadeIn: .12, fadeOut: .16}, volume: .3, previousVolume: .3, fadeIn: .04, fadeOut: .08},
        picture: {bed: {fadeIn: .08, fadeOut: .12}, overlay: {fadeIn: .04, fadeOut: .16}}, overlayTrim: {inFrame: 5, outFrame: 40, frameRate: 25},
        key: {mode: 'custom', enabled: true, color: '#03cc11', similarity: .23, blend: .07, backgroundOpacity: .42, tolerance: 61, replacement: {enabled: true, color: '#210f43'}}});
      localStorage.setItem('aspectlock-saved-edit', JSON.stringify(saved));
    });
    await page.locator('#restoreEdit').click();
    await page.waitForFunction(() => document.querySelector('#status').textContent === 'Saved edit restored.');
    await page.waitForFunction(() => !document.querySelector('#bv').seeking && !document.querySelector('#ov').seeking);
    await page.locator('#save').click();
    const spec = await nativeRecipe(page), saved = await page.evaluate(() => localStorage.getItem('aspectlock-saved-edit'));
    assert.equal(spec.version, 'R33'); assert.equal(spec.playbackRate, .75);
    const sourceSeconds = await page.locator('#ov').evaluate(v => v.currentTime);
    const rail = await page.locator('#stageNav').evaluate(nav => [...nav.querySelectorAll('button')].map(b => ({id: b.id, width: b.offsetWidth, height: b.offsetHeight})));
    for (const [label, file, seconds] of [['Use original bed video', 'qc-bed.mp4', 32 / 25], ['Use original overlay video', 'qc-video.mp4', sourceSeconds]]) {
      await page.locator('.gs-insert-media').click();
      assert.deepEqual(await page.locator('.gs-media-insert-dialog button').allTextContents(), ['Use original bed video', 'Use original overlay video', 'Cancel']);
      await page.locator('.gs-media-insert-dialog').getByRole('button', {name: 'Cancel', exact: true}).click();
      assert.deepEqual(await nativeRecipe(page), spec);
      assert.equal(await page.locator('#position').evaluate(n => Number(n.dataset.frame)), 32);
      await page.locator('.gs-insert-media').click();
      const result = await acceptSource(page, label, path.join(data, file), spec, seconds, report);
      assert.equal(result.checkpoint.paused.compositionFrame, 32);
      assert.equal(result.checkpoint.paused.overlaySourceSeconds, sourceSeconds);
      assert.equal(await page.evaluate(() => localStorage.getItem('aspectlock-saved-edit')), saved);
      assert.deepEqual(await nativeRecipe(page), spec);
      assert.deepEqual(await page.locator('#stageNav').evaluate(nav => [...nav.querySelectorAll('button')].map(b => ({id: b.id, width: b.offsetWidth, height: b.offsetHeight}))), rail);
    }
    await page.locator('#railToolbox').click();
    assert.equal(await page.locator('#aspectToolbox').evaluate(panel => panel.open), true);
    await page.locator('#aspectToolbox').evaluate(panel => panel.open = false);
    for (const width of [320, 390]) {
      await page.setViewportSize({width, height: 844});
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1), false);
    }
    const screenshot = path.join(data, 'live-aspect-r43-handoff.png');
    await page.screenshot({path: screenshot, fullPage: true});
    report.screenshots.push({path: screenshot, sha256: fileHash(screenshot)});
    report.checks.push('Deployed R43 title/Insert media/native Overlay, both original byte/time/recipe handoffs and recipient acknowledgments, Cancel/source isolation, unchanged rail geometry and 320/390px layouts pass.');
  } finally { await Promise.all(bodies); await browser.close(); }
}

(async () => {
  prerequisites();
  if (process.argv.includes('--prepare')) {
    console.log(JSON.stringify({status: 'prepared, not executed', networkRequests: 0, appHashes: localR43.aspectCandidateSha256, fixtures: requiredFixtures,
      executionRequires: ['GS_R43_PAGES_SUCCESS=<observed successful Pages run ID>', 'GS_R43_DEPLOYED_COMMIT=<actual deployed merge SHA>']}, null, 2));
    return;
  }
  assert.match(process.env.GS_R43_PAGES_SUCCESS || '', /^\d+$/, 'Wait for observed successful Pages deployment before running live QA.');
  assert.match(process.env.GS_R43_DEPLOYED_COMMIT || '', /^[a-f0-9]{40}$/, 'Record the actual deployed merge SHA.');
  const stamp = process.env.GS_R43_DEPLOYED_COMMIT + '-' + Date.now(), bodies = [];
  const report = {schema: 'GS-AspectLock-R43-LiveAcceptance-1', at: new Date().toISOString(), reviewer: '/root/independent_qc',
    deployedCommit: process.env.GS_R43_DEPLOYED_COMMIT, pagesRunId: process.env.GS_R43_PAGES_SUCCESS, cacheBust: stamp,
    checks: [], handoffs: [], outputs: {}, screenshots: [], loadedReviewedSources: {}, hashMismatches: [], blockedRequests: [], applicationErrors: [],
    limitations: ['Fresh headless Chromium with phone viewports and synthetic local files; no physical Android/iOS or subjective audio listening.',
      'Only public static GET/HEAD permitted. No authentication, production cloud writes, paid request or publication. Prior CapLock/SxLock live proof remains in its separate receipt.']};
  try {
    await renderPhase(report, bodies, stamp);
    await handoffPhase(report, bodies, stamp);
    await Promise.all(bodies);
    for (const file of ['tools-home/tools/aspectlock/index.html', 'tools-home/tools/aspectlock/editor.mjs', 'tools-home/tools/aspectlock/export.mjs',
      'tools-home/tools/aspectlock/composition.mjs', 'tools-home/tools/aspectlock/media-source.mjs', 'tools-home/tools/aspectlock/toolbox.mjs',
      'tools-home/shared/media-insert.mjs', 'tools-home/tools/caplock/index.html', 'tools-home/tools/caplock/caplock.mjs',
      'tools-home/tools/sxlock/vendor/mediabunny-1.62.1-gs1.mjs']) assert.equal(report.loadedReviewedSources[file]?.match, true, 'Missing/mismatched live source: ' + file);
    assert.deepEqual(report.hashMismatches, []);
    assert.deepEqual(report.applicationErrors, []);
    report.status = 'passed';
  } catch (error) { report.status = 'failed'; report.error = error.stack; process.exitCode = 1; }
  finally {
    await Promise.all(bodies);
    const receipt = path.join(__dirname, 'LIVE_ASPECTLOCK_R43_20261203.json');
    fs.writeFileSync(receipt, JSON.stringify(report, null, 2) + '\n');
    console.log(JSON.stringify({status: report.status, receipt, sha256: fileHash(receipt), checks: report.checks, loadedSourceCount: Object.keys(report.loadedReviewedSources).length, error: report.error}, null, 2));
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
