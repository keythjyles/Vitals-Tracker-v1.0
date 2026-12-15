const assert = require('node:assert/strict');
const http = require('node:http');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
(async () => {
 const root = resolve(__dirname, '../../../..'), load = name => import(pathToFileURL(resolve(root, 'tools-home/services/previewlock-api/' + name)));
 const {createCommunications} = await load('gs-comms.mjs'), {emptyCommunications} = await load('gs-comms-store.mjs');
 const {createMailAuditOwnerRoute} = await load('gs-mail-audit-route.mjs'), {MailAuditError} = await load('gs-mail-audit-store.mjs');
 let connected = true, prepareFailure = false, auditRoute, statusReads = 0, steps = 0;
 const state = {rev: 'fixture-revision', prepared: false, providerExpiry: 'UNKNOWN', fileUrl: null, generation: null, health: {status: 'NOT_CONFIGURED', counts: {retrieved: 0, signedReviewAttestations: 0, incomplete: 0}}};
 const authenticate = () => connected ? {kind: 'owner'} : null;
 const runtime = {status: async () => { statusReads++; return structuredClone(state); }, prepare: async (req, input) => {
  assert.equal(input.approvalRef, 'GS-COMMS-DRIVE-AUTH-20261215-E26B55E3');
  if (prepareFailure) throw new MailAuditError(403, 'mail_packet_private_audience_unverified');
  Object.assign(state, {prepared: true, fileUrl: 'https://drive.google.com/file/d/synthetic-index-id/view'}); state.health.status = 'SCANNING'; return structuredClone(state);
 }, stop: async () => { state.health.status = 'STOPPED'; return structuredClone(state); }, run: async (input, context) => {
  assert.notEqual(context.action, 'review'); steps++; state.health.status = 'REVIEW_REQUIRED'; state.generation = 'synthetic-review-generation-001'; state.health.counts.retrieved++;
  return {persisted: true};
 }};
 const data = emptyCommunications(), communications = createCommunications({authenticate, gmail: {isConfigured: async () => true}, store: {read: async () => ({data: structuredClone(data), rev: 'fixture-revision'})}});
 const calls = [];
 const server = http.createServer(async (req, res) => {
  calls.push({path: req.url, method: req.method}); const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/api/gs-mail/connection') { res.writeHead(connected ? 200 : 401, {'content-type': 'application/json'}); return res.end(JSON.stringify({configured: true, accountVerified: connected, canConnect: true})); }
  try { if (await auditRoute(req, res, url)) return; if (await communications.route(req, res, url)) return; }
  catch (error) { res.writeHead(500); return res.end(error.message); }
  res.writeHead(404); res.end();
 });
 await new Promise(ok => server.listen(0, '127.0.0.1', ok));
 const origin = 'http://127.0.0.1:' + server.address().port; auditRoute = createMailAuditOwnerRoute({authenticate, runtime, origin});
 const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); let browser;
 try {
  browser = await chromium.launch({headless: true, ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), args: ['--no-sandbox']});
  const page = await browser.newPage({viewport: {width: 390, height: 844}}), errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message)); page.on('request', req => { if (!req.url().startsWith(origin)) external.push(req.url()); });
  await page.goto(origin + '/command/messages/'); await page.getByText('Saved messages loaded.', {exact: true}).waitFor();
  assert.equal(statusReads, 0); assert.equal(calls.some(row => row.path.includes('/api/gs-mail/audit/')), false);
  await page.locator('#mail-watch>summary').click(); await page.getByRole('button', {name: 'Load watch status', exact: true}).click();
  await page.locator('#mail-watch-status').filter({hasText: 'Private watch setup is needed'}).waitFor(); assert.equal(statusReads, 1);
  prepareFailure = true; await page.getByRole('button', {name: 'Continue recovery', exact: true}).click();
  await page.locator('#mail-watch-status').filter({hasText: 'private review audience could not be verified'}).waitFor();
  prepareFailure = false; await page.getByRole('button', {name: 'Continue recovery', exact: true}).click();
  await page.locator('#mail-watch-status').filter({hasText: 'The next bounded check is ready'}).waitFor();
  assert.match(await page.locator('#mail-watch-status').innerText(), /not supplied a grant-expiration date/);
  assert.equal(await page.locator('#mail-watch-link').getAttribute('target'), '_blank'); assert.equal(await page.locator('#mail-watch-link').getAttribute('rel'), 'noopener');
  await page.getByRole('button', {name: 'Check next batch', exact: true}).click();
  await page.locator('#mail-watch-status').filter({hasText: 'waiting for its exact review'}).waitFor(); assert.equal(steps, 1);
  for (const width of [390, 360, 320]) { await page.setViewportSize({width, height: 844}); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); }
  assert.equal(await page.getByRole('button', {name: 'Record this review', exact: true}).count(), 0);
  assert.match(await page.locator('#mail-watch').innerText(), /separate verification of the scheduled read/);
  await page.getByRole('button', {name: 'Stop this watch', exact: true}).click();
  await page.locator('#mail-watch-status').filter({hasText: 'This mail watch is stopped'}).waitFor();
  assert.equal(await page.getByRole('button', {name: 'Check next batch', exact: true}).isDisabled(), true);
  connected = false; await page.getByRole('button', {name: 'Load watch status', exact: true}).click();
  await page.locator('#mail-watch-status').filter({hasText: 'Sign in to GS Messages'}).waitFor(); assert.equal(await page.locator('#mail-watch-file').isVisible(), false);
  assert.equal(calls.some(row => /\/send|\/sync/.test(row.path) && row.method === 'POST'), false); assert.deepEqual(errors, []); assert.deepEqual(external, []);
  console.log(JSON.stringify({ownerRecoveryControls: 'PASS', noAutomaticActivation: 'PASS', safetyFailureVisible: 'PASS', noOwnerSemanticAttestation: 'PASS', stoppedAndLoggedOut: 'PASS',
   phoneWidths: [390, 360, 320], providerEffects: 'NONE_SYNTHETIC_UI_ONLY', actualScheduledRead: 'UNOBSERVED'}));
 } finally { await browser?.close(); await new Promise(ok => server.close(ok)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
