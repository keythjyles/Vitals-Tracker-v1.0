const assert = require('node:assert/strict');
const http = require('node:http');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
(async () => {
 const root = resolve(__dirname, '../../../..');
 const load = name => import(pathToFileURL(resolve(root, 'tools-home/services/previewlock-api/' + name)));
 const {createCommunications} = await load('gs-comms.mjs');
 const {emptyCommunications} = await load('gs-comms-store.mjs');
 const {CommandError} = await load('gs-command.mjs');
 const {SmsError} = await load('gs-comms-clicksend.mjs');
 let connected = false, sends = 0, revision = 1, data = emptyCommunications(); const verifications = [];
 data.contacts.keyth.phone = '+15551234567'; data.contacts.keyth.smsConsent = true;
 data.sms = {username: 'fixture', apiKey: 'synthetic-key', from: '+18005551234', enabled: true, emailGateway: false};
 for (let index = 0; index < 105; index++) data.messages.push({id: 'saved-fixture-' + index, subject: index === 104 ? '<img src=x onerror=alert(1)>' : 'Earlier message ' + index,
  text: 'Saved fixture ' + index, direction: 'incoming', at: '2026-12-04T12:00:00Z'});
 const store = {async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, rev) { if (rev !== String(revision)) throw new CommandError(409, 'communications_reload_required'); data = structuredClone(next); return String(++revision); },
  async update(change) { const current = await store.read(), next = await change(current.data); if (!next) return current; return {data: next, rev: await store.save(next, current.rev)}; }};
 const communications = createCommunications({store, authenticate: () => connected ? {kind: 'owner'} : null,
  gmail: {isConfigured: async () => false}, smsProvider: settings => ({async verify() { verifications.push(structuredClone(settings)); },
   async send() { sends++; throw new SmsError('sms_delivery_unknown', true); }})});
 const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/oauth/gs-command/start') { connected = true; res.writeHead(303, {location: '/command/messages/'}); return res.end(); }
  try { if (await communications.route(req, res, url)) return; } catch (error) { res.writeHead(500); return res.end(error.message); }
  res.writeHead(404); res.end();
 });
 await new Promise(ok => server.listen(0, '127.0.0.1', ok));
 const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); let browser;
 try {
  browser = await chromium.launch({headless: true, ...(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {}), args: ['--no-sandbox']});
  const context = await browser.newContext({viewport: {width: 390, height: 844}}), page = await context.newPage();
  const errors = [], external = []; page.on('pageerror', error => errors.push(error.message));
  page.on('request', req => { if (!req.url().startsWith('http://127.0.0.1:')) external.push(req.url()); });
  await page.goto('http://127.0.0.1:' + server.address().port + '/command/messages/');
  await page.locator('#signin').waitFor({state: 'visible'}); assert.equal(await page.locator('#workspace').isVisible(), false);
  assert.equal(await page.locator('body').innerText().then(text => text.includes('+15551234567')), false);
  await page.locator('#signin').click(); await page.getByText('Messages ready.', {exact: true}).waitFor();
  assert.equal(await page.locator('#messages img').count(), 0); assert.equal(await page.locator('#messages article').count(), 100);
  await page.getByRole('button', {name: 'Older saved messages'}).click();
  await page.getByText('Older saved messages loaded.', {exact: true}).waitFor(); assert.equal(await page.locator('#messages article').count(), 105);
  await page.locator('#settings-panel summary').click();
  for (const width of [390, 360, 320]) {
   await page.setViewportSize({width, height: 844}); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  await page.locator('input[name=smsApiKey]').fill('unsaved-clicksend-secret');
  await page.locator('select[name=smsProvider]').selectOption('clicksend');
  assert.equal(await page.locator('input[name=smsApiKey]').inputValue(), 'unsaved-clicksend-secret'); assert.equal(verifications.length, 0);
  await page.locator('select[name=smsProvider]').selectOption('textbelt');
  assert.equal(await page.locator('input[name=smsApiKey]').inputValue(), ''); assert.equal(verifications.length, 0);
  await page.locator('input[name=smsApiKey]').fill('unsaved-textbelt-secret');
  await page.locator('select[name=smsProvider]').selectOption('clicksend');
  assert.equal(await page.locator('input[name=smsApiKey]').inputValue(), ''); assert.equal(verifications.length, 0);
  await page.locator('select[name=smsProvider]').selectOption('textbelt');
  assert.equal(await page.locator('#sms-username-field').isVisible(), false); assert.equal(await page.locator('#sms-from-field').isVisible(), false);
  await page.locator('input[name=smsApiKey]').fill('synthetic-textbelt-key');
  await page.getByRole('button', {name: 'Save connections', exact: true}).click();
  await page.getByText('Connections saved. No message was sent.', {exact: true}).waitFor();
  assert.equal(verifications.length, 1); assert.equal(verifications[0].provider, 'textbelt');
  assert.equal(verifications[0].username, ''); assert.equal(verifications[0].from, '');
  assert.equal(await page.locator('input[name=smsApiKey]').inputValue(), '');
  assert.equal(await page.locator('#compose input[name=smtp]').isDisabled(), true);
  assert.equal(await page.locator('#sms-reply-help').isVisible(), false);
  for (const width of [390, 360, 320]) {
   await page.setViewportSize({width, height: 844}); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  await page.locator('#compose input[name=sms]').check(); await page.locator('#compose textarea').fill('Synthetic interrupted send');
  await page.locator('#send').click(); await page.getByText('Delivery is unconfirmed. Check the receipts before sending again.', {exact: true}).waitFor();
  assert.equal(sends, 1); await page.locator('#send').click();
  await page.getByText('Delivery is unconfirmed. Check the receipts before sending again.', {exact: true}).waitFor(); assert.equal(sends, 1);
  await page.locator('#new-message').click(); assert.equal(await page.locator('#compose textarea').inputValue(), '');
  await page.locator('#compose textarea').fill('x'.repeat(500)); await page.locator('#send').click();
  await page.getByText('Shorten this text to three SMS segments or fewer.', {exact: true}).waitFor(); assert.equal(sends, 1);
  await page.locator('#compose textarea').fill('Corrected synthetic send'); await page.locator('#send').click();
  await page.getByText('Delivery is unconfirmed. Check the receipts before sending again.', {exact: true}).waitFor(); assert.equal(sends, 2);
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  console.log('PASS: 390/360/320px private inbox, escaped content, older-message access, Textbelt private provider switch, ambiguous-send dedup, preflight correction; synthetic providers only');
 } finally { await browser?.close(); await new Promise(ok => server.close(ok)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
