const assert = require('node:assert/strict');
const http = require('node:http');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
(async () => {
 const root = resolve(__dirname, '../../../..');
 const load = name => import(pathToFileURL(resolve(root, 'tools-home/services/previewlock-api/' + name)));
 const {createCommunications} = await load('gs-comms.mjs');
 const {emptyCommunications} = await load('gs-comms-store.mjs');
 const {createGsGmail, GS_MAILBOX} = await load('gs-gmail.mjs');
 const {handleGsGmailOwner} = await load('gs-gmail-owner-route.mjs');
 let connected = false, failContinuation = false, holdBody = false, releaseBody;
 const requests = [], provider = [];
 const text = value => ({mimeType: 'text/plain', body: {data: Buffer.from(value).toString('base64url')}});
 const mail = id => ({id, threadId: 'thread-' + id, labelIds: id.startsWith('draft') ? ['DRAFT'] : ['INBOX'], internalDate: '1797348478000',
  payload: {mimeType: 'multipart/mixed', headers: [{name: 'Subject', value: id === 'email01' ? 'Untrusted <img src=x onerror=alert(1)>' : 'Subject ' + id},
   {name: 'From', value: 'sender@example.test'}, {name: 'To', value: GS_MAILBOX}, {name: 'Message-ID', value: '<MiXeD-' + id + '@example.TEST>'}],
   parts: id === 'draft02' ? [{mimeType: 'text/plain', body: {attachmentId: 'synthetic-large-text', size: 1000}}] :
    id === 'email01' ? [{mimeType: 'text/html', body: {data: Buffer.from('<img src="https://invalid.test/track"><script>window.evil=1</script>Body email01').toString('base64url')}}] : [text('Body ' + id)]}});
 const gmail = createGsGmail({GS_GMAIL_CLIENT_ID: 'synthetic-client', GS_GMAIL_CLIENT_SECRET: 'synthetic-secret', GS_GMAIL_REFRESH_TOKEN: 'synthetic-refresh'}, async (value, options = {}) => {
  const url = new URL(value); provider.push({path: url.pathname, query: Object.fromEntries(url.searchParams), method: options.method || 'GET'});
  if (url.pathname.endsWith('/token')) return Response.json({access_token: 'synthetic-token'});
  if (url.pathname.endsWith('/profile')) return Response.json({emailAddress: GS_MAILBOX});
  if (url.pathname.endsWith('/messages')) {
   const continuation = url.searchParams.get('pageToken');
   if (continuation && failContinuation) return Response.json({error: 'synthetic provider failure'}, {status: 503});
   return Response.json({messages: (continuation ? ['email03'] : url.searchParams.has('labelIds') ? [url.searchParams.get('labelIds').toLowerCase() + '01'] : ['email01', 'email02'])
    .map(id => ({id, threadId: 'thread-' + id})), ...(!continuation && !url.searchParams.has('labelIds') ? {nextPageToken: 'mail-page2'} : {})});
  }
  if (url.pathname.endsWith('/drafts')) return Response.json({drafts: ['draft01', 'draft02'].map(id => ({id: 'r-' + id, message: {id, threadId: 'thread-' + id}}))});
  const id = url.pathname.split('/').at(-1);
  if (url.pathname.includes('/drafts/')) return Response.json({id, message: mail(id.slice(2))});
  if (holdBody && id === 'email01' && url.searchParams.get('format') === 'full') await new Promise(ok => { releaseBody = ok; });
  return Response.json(mail(id));
 });
 const data = emptyCommunications();
 const authenticate = () => connected ? {kind: 'owner'} : null;
 const communications = createCommunications({authenticate, gmail, store: {read: async () => ({data: structuredClone(data), rev: 'fixture'})}});
 const server = http.createServer(async (req, res) => {
  requests.push({url: req.url, method: req.method});
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
   if (url.pathname === '/oauth/gs-command/start') { connected = true; res.writeHead(303, {location: '/command/messages/'}); return res.end(); }
   if (url.pathname === '/api/gs-mail/connection') { res.writeHead(connected ? 200 : 401, {'content-type': 'application/json'}); return res.end(JSON.stringify({configured: true, accountVerified: connected, canConnect: true})); }
   if (await handleGsGmailOwner(req, res, url, {authenticate, gmail})) return;
   if (await communications.route(req, res, url)) return;
   res.writeHead(404); res.end();
  } catch (error) { res.writeHead(500); res.end(error.message); }
 });
 await new Promise(ok => server.listen(0, '127.0.0.1', ok));
 const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); let browser;
 try {
  browser = await chromium.launch({headless: true, ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), args: ['--no-sandbox']});
  const page = await browser.newPage({viewport: {width: 390, height: 844}}), errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => { if (!req.url().startsWith('http://127.0.0.1:')) external.push(req.url()); });
  await page.goto('http://127.0.0.1:' + server.address().port + '/command/messages/');
  await page.locator('#signin').waitFor({state: 'visible'}); assert.equal(await page.locator('#mail-reader').isVisible(), false);
  assert.equal(requests.some(request => request.url.startsWith('/api/gs-mail/owner/')), false);
  await page.locator('#signin').click(); await page.getByText('Saved messages loaded.', {exact: true}).waitFor();
  assert.equal(await page.locator('#mail-reader').getAttribute('open'), null);
  await page.locator('#mail-reader summary').click();
  await page.getByRole('button', {name: 'Load email', exact: true}).click();
  await page.locator('#mail-status').filter({hasText: '2 listed. More pages remain.'}).waitFor();
  await page.locator('#mail-items button').filter({hasText: 'Untrusted <img'}).waitFor();
  assert.equal(await page.locator('#mail-items img').count(), 0);
  await page.locator('#mail-items button').filter({hasText: 'Untrusted <img'}).click();
  await page.locator('#mail-detail').filter({hasText: 'Body email01'}).waitFor();
  assert.equal(await page.locator('#mail-detail img,#mail-detail script').count(), 0);
  assert.equal(await page.evaluate(() => window.evil), undefined); assert.deepEqual(external, []);
  assert.match(await page.locator('#mail-status').innerText(), /labels are unchanged/);
  for (const width of [390, 360, 320]) {
   await page.setViewportSize({width, height: 844});
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
   const sizes = await page.locator('#mail-reader button').evaluateAll(buttons => buttons.filter(button => !button.hidden).map(button => button.getBoundingClientRect().height));
   assert.equal(sizes.every(size => size >= 44), true);
  }
  failContinuation = true;
  await page.getByRole('button', {name: 'More email', exact: true}).click();
  await page.locator('#mail-status').filter({hasText: 'Google could not complete this read'}).waitFor();
  assert.equal(await page.locator('#mail-items button').count(), 2);
  assert.equal(await page.getByRole('button', {name: 'More email', exact: true}).isVisible(), true);
  failContinuation = false;
  await page.getByRole('button', {name: 'More email', exact: true}).click();
  await page.locator('#mail-status').filter({hasText: '3 listed. The last page was reached.'}).waitFor();
  assert.equal(await page.getByRole('button', {name: 'More email', exact: true}).isVisible(), false);
  for (const [view, label] of [['SPAM', 'Spam'], ['TRASH', 'Trash'], ['DRAFTS', 'Drafts']]) {
   await page.locator('#mail-view').selectOption(view); await page.getByRole('button', {name: 'Load email', exact: true}).click();
   await page.locator('#mail-status').filter({hasText: label + ':'}).waitFor();
   const rows = view === 'DRAFTS' ? 2 : 1;
   assert.equal(await page.locator('#mail-items button').count(), rows);
   await page.locator('#mail-items button').first().click();
   await page.locator('#mail-detail').waitFor({state: 'visible'});
   assert.match(await page.locator('#mail-detail').innerText(), new RegExp('Body ' + (view === 'DRAFTS' ? 'draft01' : view.toLowerCase() + '01')));
  }
  await page.locator('#mail-items button').last().click();
  await page.locator('#mail-detail .mail-incomplete').waitFor({state: 'visible'});
  assert.match(await page.locator('#mail-status').innerText(), /incomplete/);
  assert.match(await page.locator('#mail-detail').innerText(), /Unsent draft/);
  // A delayed old body cannot replace a later view or its draft selection.
  await page.locator('#mail-view').selectOption('ALL'); await page.getByRole('button', {name: 'Load email', exact: true}).click();
  await page.locator('#mail-items button').filter({hasText: 'Untrusted <img'}).waitFor();
  holdBody = true; await page.locator('#mail-items button').first().click();
  await page.locator('#mail-status').filter({hasText: 'Reading selected email'}).waitFor();
  await page.locator('#mail-view').selectOption('DRAFTS'); await page.getByRole('button', {name: 'Load email', exact: true}).click();
  await page.locator('#mail-items button').filter({hasText: 'Subject draft01'}).waitFor();
  await page.locator('#mail-items button').first().click();
  await page.locator('#mail-status').filter({hasText: 'Draft read. It remains unsent.'}).waitFor();
  releaseBody?.(); holdBody = false;
  assert.match(await page.locator('#mail-detail').innerText(), /Body draft01/);
  connected = false;
  await page.getByRole('button', {name: 'Load email', exact: true}).click();
  await page.locator('#mail-status').filter({hasText: 'Sign in to GS Messages'}).waitFor();
  assert.equal(await page.locator('#mail-items').textContent(), ''); assert.equal(await page.locator('#mail-detail').isVisible(), false);
  assert.equal(requests.some(request => request.method !== 'GET'), false);
  assert.equal(provider.some(request => request.method !== 'GET' && !request.path.endsWith('/token')), false);
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  console.log(JSON.stringify({ownerOnlyReader: 'PASS', allSpamTrashDrafts: 'PASS', exactPagingAndFailure: 'PASS', bodyAndDraftRead: 'PASS',
   readOnly: 'PASS', htmlAsText: 'PASS', delayedViewIsolation: 'PASS', logoutClearsPrivateView: 'PASS', phoneWidths: [390, 360, 320],
   providerReadsAreSynthetic: true, unattendedCoverage: 'UNOBSERVED'}));
 } finally { releaseBody?.(); await browser?.close(); await new Promise(ok => server.close(ok)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
