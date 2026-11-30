const assert = require('node:assert/strict');
const http = require('node:http');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
(async () => {
 const root = resolve(__dirname, '../../../..');
 const load = name => import(pathToFileURL(resolve(root, 'tools-home/services/previewlock-api/' + name)));
 const {createCommandAuth} = await load('gs-command-auth.mjs');
 const {applyEvent, emptyLedger, handleCommand, CommandError} = await load('gs-command.mjs');
 const {handleGsGmail} = await load('gs-gmail-route.mjs');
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
 const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/api/gs-command/session') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({connected, signInAvailable: true, version: 2})); }
  const options = {authenticate: () => connected ? owner : null, store, gmail};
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
  console.log('PASS: 390/360px owner entry, distinct sessions, stale-draft retry, stored message, inert inbound HTML and explicit email authorization; synthetic provider only.');
 } finally { await browser?.close(); await new Promise(ok => server.close(ok)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
