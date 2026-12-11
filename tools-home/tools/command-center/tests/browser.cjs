const assert = require('node:assert/strict');
const http = require('node:http');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const {createHash} = require('node:crypto');
(async () => {
 const root = resolve(__dirname, '../../../..');
 const load = name => import(pathToFileURL(resolve(root, 'tools-home/services/previewlock-api/' + name)));
 const {createCommandAuth} = await load('gs-command-auth.mjs');
 const {applyEvent, emptyLedger, handleCommand, CommandError} = await load('gs-command.mjs');
 const {handleGsGmail} = await load('gs-gmail-route.mjs');
 const {handleCommandImport} = await load('gs-command-import.mjs');
 const {createGithubBoardBridge} = await load('gs-command-github.mjs');
 const {createGsMailboxAuth} = await load('gs-gmail-auth.mjs');
 const {createYouTubeRoute, previewYouTubeChange} = await load('gs-youtube.mjs');
 const {createYouTubeExecutor} = await load('gs-youtube-executor.mjs');
 const owner = {kind: 'owner'}, auth = createCommandAuth({env: {}});
 const actors = ['chat', 'scheduled'].map((workerType, i) => ({kind: 'worker', role: '03', workerType, scopes: ['command.read', 'command.write'],
  sessionId: 'GS-A3-20261130T160000000Z-ABCDEFG' + (i ? 'I' : 'H')}));
 let state = emptyLedger(), sequence = 0, revision = 'r0', connected = false, sends = 0;
 for (const actor of actors) state = applyEvent(state, {id: 'register-' + actor.sessionId, type: 'register', sessionId: actor.sessionId, role: actor.role,
  workerType: actor.workerType, sessionRef: 'fixture-' + actor.workerType, label: actor.workerType === 'chat' ? '<img src=x onerror=alert(1)>' : 'Scheduled support'}, actor);
 state = applyEvent(state, {id: 'assignment-fixture-01', type: 'assign', task: 'GS-003', ownerId: actors[0].sessionId, reason: 'Browser fixture'}, owner);
 state.sessions[actors[0].sessionId].lastCheckin = '2026-01-01T00:00:00.000Z';
 const store = {async read() { return {ledger: structuredClone(state), rev: revision}; }, async save(next, rev) {
  if (rev !== revision) throw new CommandError(409, 'reload_required');
  state = structuredClone(next); return revision = 'r' + ++sequence;
 }};
 const gmail = {configured: true, async list() { return {messages: [{id: 'fixture-message', threadId: 'fixture-thread'}], nextPageToken: null}; },
  async read() { return {headers: [{name: 'Subject', value: 'Untrusted mail'}], bodies: [{mimeType: 'text/html', text: '<img src="https://invalid.test/track"><script>alert(1)</script>'}], attachments: []}; },
  async send() { sends++; return {id: 'fixture-accepted', threadId: 'fixture-thread', status: 'ACCEPTED'}; }};
 const mailboxAuth = createGsMailboxAuth({env: {}, authenticate: () => connected ? owner : null, gmail: {...gmail, isConfigured: async () => false}});
 let youtubeComplete = true, youtubeCredentialStored = true, youtubeWrites = 0, youtubeUncertain = false;
 let youtubeStatus = {privacyStatus: 'public', embeddable: false};
 const channelId = 'UC' + 'A'.repeat(22);
 const youtubeSnapshot = () => ({complete: youtubeComplete, paginationExhausted: true, channelId,
  retrievedAt: '2026-01-01T00:00:00Z', channel: {id: channelId, snippet: {title: 'Synthetic channel'}},
  videos: [{id: 'fixture-video', etag: 'etag-video', snippet: {channelId}, status: structuredClone(youtubeStatus)}],
  playlists: [{id: 'fixture-list', snippet: {channelId, title: '<img src=x onerror=alert(1)>'}, items: [], duplicateVideoIds: []}]});
 let youtubeJournal = null, youtubeRevision = null, youtubeSequence = 0;
 const youtubeVersions = new Map(), youtubeExecutor = createYouTubeExecutor({channelId,
  store: {async read(selector) { return structuredClone(selector ? youtubeVersions.get(selector.slice(4)) : {record: youtubeJournal, rev: youtubeRevision}); },
   async save(record, rev) { if (rev !== youtubeRevision) throw Error('Fixture CAS conflict');
    youtubeJournal = structuredClone(record); youtubeRevision = 'y' + ++youtubeSequence;
    youtubeVersions.set(youtubeRevision, {record: structuredClone(record), rev: youtubeRevision}); return youtubeRevision; }},
  inventory: async () => youtubeSnapshot(), preview: previewYouTubeChange,
  mutate: async plan => { youtubeWrites++; youtubeStatus = structuredClone(plan.after); if (youtubeUncertain) throw Error('Synthetic lost response'); return {httpStatus: 200, id: 'fixture-video'}; },
 });
 const youtubeRoute = createYouTubeRoute({authenticate: () => connected ? owner : null, access: {
  get origin() { return 'http://127.0.0.1:' + server.address().port; },
  status: async () => ({configured: true, credentialStored: youtubeCredentialStored, liveVerified: false}),
  inventory: async () => youtubeSnapshot(), preview: async change => previewYouTubeChange(youtubeSnapshot(), change),
  authorize: youtubeExecutor.authorize, execute: youtubeExecutor.execute, reconcile: youtubeExecutor.reconcile, operation: youtubeExecutor.operation,
 }});
 const bridge=createGithubBoardBridge(null,{store,getInstructions:async()=> 'Fixture operating instructions'});
 const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/api/gs-command/session') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({connected, signInAvailable: true, version: 3})); }
  const options = {authenticate: () => connected ? owner : null, store, gmail};
  if (await bridge(req,res,u)) return;
  if (await handleCommandImport(req, res, u, null, options)) return;
  if (await mailboxAuth.route(req, res, u)) return;
  if (await youtubeRoute(req, res, u)) return;
  if (await handleCommand(req, res, u, null, options)) return;
  if (await handleGsGmail(req, res, u, options)) return;
  if (await auth.route(req, res, u)) return;
  res.writeHead(404); res.end();
 });
 await new Promise(ok => server.listen(0, '127.0.0.1', ok));
 const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
 let browser;
 try {
  browser = await chromium.launch({headless: true, ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), args: ['--no-sandbox']});
  const context = await browser.newContext({viewport: {width: 390, height: 844}}), page = await context.newPage();
  const errors = [], outsideRequests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', req => { if (!req.url().startsWith('http://127.0.0.1:')) outsideRequests.push(req.url()); });
  const url = 'http://127.0.0.1:' + server.address().port + '/command/';
  await page.goto(url);
  await page.getByText('Sign in with your Grill Sergeant Google account.').waitFor();
  assert.equal(await page.locator('#workspace').isVisible(), false);
  assert.equal(await page.locator('#public-board').isVisible(),true);
  assert.equal(await page.locator('#public-agents img').count(),0);
  assert.match(await page.locator('#public-agents').innerText(),/Scheduled support/);
  await page.locator('#methods-panel > summary').click();
  for(const title of ['Completion and verified delivery','Readable portrait thumbnails and crop verification','Preserve the complete narration take'])await page.getByRole('heading',{name:title,exact:true}).waitFor();
  assert.match(await page.locator('#methods-status').innerText(),/Rollout verification/);
  await page.locator('#methods-panel > details > summary').click();
  assert.match(await page.locator('#methods-coverage').innerText(),/0 recorded uses, 0 independently verified/);
  for(const width of [390,360,320]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  connected = true; await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await page.locator('#workspace').waitFor({state: 'visible'});
  assert.equal(await page.locator('#agents article').count(), 6);
  assert.equal(await page.locator('#agents img').count(), 0);
  assert.match(await page.locator('#agents').innerText(), /Scheduled support/);
  assert.match(await page.locator('#agents').innerText(), /Old check-in/);
  for (const width of [390, 360]) {
   await page.setViewportSize({width, height: 844});
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  const message = page.locator('#message textarea[name=text]');
  await message.fill('Synthetic durable message');
  // A competing write must preserve the draft. Refresh/retry saves it once.
  revision = 'r-stale';
  await page.locator('#message button').click();
  await page.getByText('The board changed. Refresh before saving again.').waitFor();
  assert.equal(await message.inputValue(), 'Synthetic durable message');
  await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await page.locator('#refresh:not([disabled])').waitFor({state: 'visible'});
  await page.locator('#message button').click();
  await page.locator('#messages').getByText('Synthetic durable message', {exact: true}).waitFor();
  assert.equal(state.events.filter(e => e.input.text === 'Synthetic durable message').length, 1);
  await page.getByText('GS mailbox', {exact: true}).click();
  await page.getByRole('button', {name: 'Load inbox', exact: true}).click();
  await page.getByRole('button', {name: 'fixture-message', exact: true}).click();
  await page.locator('#mail-body').waitFor({state: 'visible'});
  assert.equal(await page.locator('#mail-body img,#mail-body script').count(), 0);
  assert.match(await page.locator('#mail-body').innerText(), /<script>alert/);
  await page.locator('#compose input[name=to]').fill('fixture@example.test');
  await page.locator('#compose input[name=subject]').fill('Fixture email');
  await page.locator('#compose textarea').fill('Fixture body');
  await page.locator('#compose input[type=checkbox]').check();
  await page.getByRole('button', {name: 'Authorize email', exact: true}).click();
  await page.locator('#mail-send').waitFor({state: 'visible'});
  assert.equal(sends, 0);
  await page.locator('#compose textarea').fill('Changed fixture body');
  assert.equal(await page.locator('#mail-send').isVisible(), false);
  assert.equal(sends, 0);
  assert.deepEqual(errors, []); assert.deepEqual(outsideRequests, []);
  assert.equal(await page.evaluate(() => Object.keys(localStorage).length), 0);
  state = emptyLedger(); revision = 'r-empty'; await page.reload();
  await page.locator('#import-panel').waitFor({state: 'visible'});
  await page.getByText('Import saved board history', {exact: true}).click();
  await page.locator('#import-file').setInputFiles({name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{')});
  await page.getByText('The saved board file could not be read.', {exact: true}).waitFor();
  assert.equal(state.events.length, 0);
  const pageId = 'page_0123456789abcdef0123456789abcdef';
  const markdown = 'GS-003 owner ' + actors[0].sessionId + '; scheduled support ' + actors[1].sessionId;
  const block = {id: 'fixture-import-block', markdown, hash: 'provider-fixture-hash'};
  const payload = {id: 'browser-import-fixture-001', authorizationRef: 'Explicit synthetic import',
   snapshot: {content: {page_id: pageId, blocks: [block]}, metadata: {page_id: pageId, url: 'https://chatgpt.com/space/' + pageId}},
   sourceDigests: {[block.id]: {providerHash: block.hash, sha256: createHash('sha256').update(markdown).digest('hex')}},
   sessions: actors.map(a => ({id: a.sessionId, role: a.role, workerType: a.workerType, sessionRef: 'import-fixture-' + a.workerType,
    status: 'PAUSED', label: a.workerType === 'chat' ? 'Imported chat' : 'Imported support', sourceBlockId: block.id})),
   tasks: [{id: 'GS-003', ownerId: actors[0].sessionId, sourceBlockId: block.id}]};
  await page.locator('#import-file').setInputFiles({name: 'board.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload))});
  await page.getByText('2 sessions · 1 assignments · 1 source blocks. Original IDs and history will be retained.', {exact: true}).waitFor();
  revision = 'r-import-competing'; await page.locator('#import-save').click();
  await page.getByText('Import was not verified: reload_required', {exact: true}).waitFor();
  assert.equal(state.events.length, 0);
  await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await page.locator('#refresh:not([disabled])').waitFor({state: 'visible'});
  await page.locator('#import-save').click();
  await page.getByText('Imported chat · chat · PAUSED (reported)', {exact: true}).waitFor();
  assert.equal(state.tasks['GS-003'].ownerId, actors[0].sessionId);
  assert.deepEqual(state.imports[0].snapshot, payload.snapshot);
  assert.equal(await page.locator('#import-panel').isVisible(), false);
  await page.getByText('GS mailbox', {exact: true}).click();
  await page.getByRole('button', {name: 'Check connection', exact: true}).click();
  await page.getByText('Connect grill.sergeant.collection@gmail.com to read mail. Sending still requires approval of each exact email.', {exact: true}).waitFor();
  assert.equal(sends, 0); assert.deepEqual(errors, []); assert.deepEqual(outsideRequests, []);
  await page.getByText('YouTube connection', {exact: true}).click();
  await page.getByRole('button', {name: 'Check YouTube connection', exact: true}).click();
  await page.getByText('Saved YouTube authorization found. Load inventory to verify current access.', {exact: true}).waitFor();
  await page.getByRole('button', {name: 'Load channel inventory', exact: true}).click();
  await page.getByText('Synthetic channel · 1 videos · 1 playlists', {exact: true}).waitFor();
  assert.equal(await page.locator('#youtube-inventory img').count(), 0);
  await page.locator('#youtube-preview select[name=type]').selectOption('video.visibility');
  await page.locator('#youtube-preview input[name=videoId]').fill('fixture-video');
  await page.getByRole('button', {name: 'Preview exact change', exact: true}).click();
  await page.getByText('Exact preview only. No YouTube change was made.', {exact: true}).waitFor();
  const plan = JSON.parse(await page.locator('#youtube-plan').innerText());
  assert.equal(plan.before.privacyStatus, 'public'); assert.equal(plan.after.privacyStatus, 'unlisted');
  assert.equal(plan.after.embeddable, false); assert.equal(plan.executionImplemented, true);
  await page.locator('#youtube-authorize input[name=authorizationRef]').fill('Owner-approved fixture cleanup');
  await page.locator('#youtube-authorize input[name=confirmed]').check();
  await page.getByRole('button', {name: 'Authorize this change', exact: true}).click();
  await page.getByText('Exact YouTube change authorized for 15 minutes. Select Apply to make it.', {exact: true}).waitFor();
  await page.locator('#youtube-preview input[name=videoId]').fill('changed');
  assert.equal(await page.locator('#youtube-plan').isVisible(), false);
  assert.equal(await page.locator('#youtube-apply').isVisible(), false); assert.equal(youtubeWrites, 0);
  await page.locator('#youtube-preview input[name=videoId]').fill('fixture-video');
  await page.getByRole('button', {name: 'Preview exact change', exact: true}).click();
  await page.locator('#youtube-authorize').waitFor({state: 'visible'});
  await page.locator('#youtube-authorize input[name=authorizationRef]').fill('Owner-approved fixture cleanup');
  await page.locator('#youtube-authorize input[name=confirmed]').check();
  await page.getByRole('button', {name: 'Authorize this change', exact: true}).click();
  await page.locator('#youtube-apply').waitFor({state: 'visible'});
  await page.getByRole('button', {name: 'Apply authorized change', exact: true}).click();
  await page.getByText('YouTube change saved and independently verified.', {exact: true}).waitFor();
  assert.equal(youtubeWrites, 1); assert.equal(JSON.parse(await page.locator('#youtube-result').innerText()).operation.status, 'COMPLETED');
  youtubeUncertain = true;
  await page.locator('#youtube-preview select[name=privacyStatus]').selectOption('public');
  await page.getByRole('button', {name: 'Preview exact change', exact: true}).click();
  await page.locator('#youtube-authorize').waitFor({state: 'visible'});
  await page.locator('#youtube-authorize input[name=authorizationRef]').fill('Owner-approved second fixture cleanup');
  await page.locator('#youtube-authorize input[name=confirmed]').check();
  await page.getByRole('button', {name: 'Authorize this change', exact: true}).click();
  await page.locator('#youtube-apply').waitFor({state: 'visible'});
  await page.getByRole('button', {name: 'Apply authorized change', exact: true}).click();
  await page.getByText('YouTube result needs verification. Do not submit a replacement operation.', {exact: true}).waitFor();
  assert.equal(youtubeWrites, 2); assert.equal(await page.locator('#youtube-apply').isVisible(), false);
  await page.getByRole('button', {name: 'Verify saved result', exact: true}).click();
  await page.getByText('YouTube change saved and independently verified.', {exact: true}).waitFor();
  assert.equal(youtubeWrites, 2); youtubeUncertain = false;
  await page.evaluate(() => localStorage.removeItem('gs-youtube-operation'));
  youtubeComplete = false;
  await page.getByRole('button', {name: 'Preview exact change', exact: true}).click();
  await page.getByText('The inventory is incomplete. Resolve missing items before previewing changes.', {exact: true}).waitFor();
  assert.equal(await page.locator('#youtube-plan').isVisible(), false);
  for (const width of [390, 360]) {
   await page.setViewportSize({width, height: 844});
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  assert.equal(sends, 0); assert.deepEqual(errors, []); assert.deepEqual(outsideRequests, []);
  await page.goto(url + '?mail=gmail-api-disabled');
  await page.getByText('Google accepted the permissions, but Gmail API is disabled in the existing Google project. Enable Gmail API there, then reconnect.', {exact: true}).waitFor();
  youtubeCredentialStored = false;
  const disabled = 'Google accepted the permission, but YouTube Data API is disabled in the existing Google project. Enable it there, then reconnect.';
  await page.goto(url + '?youtube=youtube_api_not_enabled');
  await page.getByText(disabled, {exact: true}).waitFor();
  assert.equal(await page.locator('#youtube-panel').getAttribute('open'), '');
  youtubeCredentialStored = true;
  await page.getByRole('button', {name: 'Check YouTube connection', exact: true}).click();
  await page.getByText(disabled + ' The earlier saved connection is retained.', {exact: true}).waitFor();
  await page.goto(url + '?youtube=' + encodeURIComponent('<img src="https://invalid.test/track" onerror="alert(1)">'));
  await page.getByText('YouTube authorization was not verified. Check the saved connection before retrying. The earlier saved connection is retained.', {exact: true}).waitFor();
  assert.equal(await page.locator('#youtube-notice img,#youtube-notice script').count(), 0);
  await page.goto(url + '?youtube=connected');
  await page.getByText('Saved YouTube authorization found. Load inventory to verify current access.', {exact: true}).waitFor();
  for (const width of [390, 360]) {
   await page.setViewportSize({width, height: 844});
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  assert.equal(sends, 0); assert.deepEqual(errors, []); assert.deepEqual(outsideRequests, []);
  console.log('PASS: 390/360px owner entry, stale-draft retry, inert mail, guarded import, exact YouTube authorization/apply/read-only reconciliation and actionable OAuth callback failure; synthetic providers only.');
 } finally { await browser?.close(); await new Promise(ok => server.close(ok)); }
})().catch(error => { console.error(error); process.exitCode = 1; });

