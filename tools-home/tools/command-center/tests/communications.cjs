const assert = require('node:assert/strict');
const http = require('node:http');
const {pathToFileURL} = require('node:url');
const {resolve} = require('node:path');
const {mkdirSync} = require('node:fs');
(async () => {
 const root = resolve(__dirname, '../../../..');
 const load = name => import(pathToFileURL(resolve(root, 'tools-home/services/previewlock-api/' + name)));
 const {createCommunications} = await load('gs-comms.mjs');
 const {emptyCommunications} = await load('gs-comms-store.mjs');
 const {CommandError} = await load('gs-command.mjs');
 const {SmsError} = await load('gs-comms-clicksend.mjs');
 let connected = false, sends = 0, revision = 1, rejectKey = false, mailReady = false, mailVerified = true, mailCheckFails = false, holdNextMailCheck = false, heldMailCheck = null, mailReadFails = false, failAuthorizationReadback = false, deliverySucceeds = false, testNow = Date.now(), data = emptyCommunications(); const verifications = [], env = {};
 data.contacts.keyth.phone = '+15551234567'; data.contacts.keyth.smsConsent = true;
 data.sms = {username: 'fixture', apiKey: 'synthetic-key', from: '+18005551234', enabled: true, emailGateway: false};
 for (let index = 0; index < 105; index++) data.messages.push({id: 'saved-fixture-' + index, subject: index === 104 ? '<img src=x onerror=alert(1)>' : 'Earlier message ' + index,
  text: 'Saved fixture ' + index, direction: 'incoming', at: '2026-12-04T12:00:00Z', ...(index === 104 ? {receipts: [{recipient: 'keyth', channel: 'sms', status: 'REJECTED',
   error: 'textbelt_send_rejected', providerReason: 'URLs require permission. <img src=x onerror=alert(1)>', providerReasonCode: 'textbelt_url_permission_required'}]} : {})});
 const store = {async read() { return {data: structuredClone(data), rev: String(revision)}; },
  async save(next, rev) { if (rev !== String(revision)) throw new CommandError(409, 'communications_reload_required'); data = structuredClone(next); ++revision;
   if (failAuthorizationReadback) { failAuthorizationReadback = false; throw Error('Synthetic interrupted authorization response after durable save'); } return String(revision); },
  async update(change) { const current = await store.read(), next = await change(current.data); if (!next) return current; return {data: next, rev: await store.save(next, current.rev)}; }};
 const communications = createCommunications({store, env, clock: () => testNow, authenticate: () => connected ? {kind: 'owner'} : null,
  gmail: {isConfigured: async () => mailReady, list: async () => { if (mailReadFails) throw Error('synthetic mail read unavailable'); return {messages: []}; }}, smsProvider: settings => ({async verify() { verifications.push(structuredClone(settings)); if (rejectKey) throw new SmsError('textbelt_account_unavailable'); },
   quota: async () => 97, async send() { sends++; if (deliverySucceeds) return {provider: 'textbelt', id: 'fixture-task-native', status: 'ACCEPTED', quotaRemaining: 97}; throw new SmsError('sms_delivery_unknown', true); }})});
 const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (url.pathname === '/oauth/gs-command/start') { connected = true; res.writeHead(303, {location: '/command/messages/'}); return res.end(); }
  if (url.pathname === '/api/gs-mail/connection') {
   const status = !connected ? 401 : mailCheckFails ? 502 : 200;
   const body = JSON.stringify({configured: mailReady, accountVerified: connected && mailReady && mailVerified, canConnect: true,
    ...(!mailVerified ? {error: 'gmail_refresh_failed'} : {})});
   const respond = () => { res.writeHead(status, {'content-type': 'application/json'}); res.end(body); };
   if (holdNextMailCheck) { holdNextMailCheck = false; heldMailCheck = respond; return; }
   return respond();
  }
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
  await page.locator('#signin').click(); await page.getByText('Saved messages loaded.', {exact: true}).waitFor();
  // Everyday sending comes first; setup stays closed until explicitly requested.
  for (const width of [390, 360, 320]) {
   await page.setViewportSize({width, height: 844});
   const layout = await page.evaluate(() => {
    const composer = document.querySelector('#composer-panel'), settings = document.querySelector('#settings-panel'), inbox = document.querySelector('#inbox-panel');
    const send = document.querySelector('#send').getBoundingClientRect(), text = document.querySelector('#compose textarea').getBoundingClientRect();
    return {first: document.querySelector('main>section').id, settingsClosed: !settings.open,
     composerBeforeSettings: Boolean(composer.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING),
     inboxOutsideSettings: !inbox.closest('details'),
     fits: document.documentElement.scrollWidth <= innerWidth, sendInView: send.top >= 0 && send.bottom <= innerHeight,
     messageInView: text.top >= 0 && text.bottom <= innerHeight};
   });
   layout.keyVisible = await page.locator('#key-editor input[name=apiKey]').isVisible();
   assert.deepEqual(layout, {first: 'composer-panel', settingsClosed: true, composerBeforeSettings: true,
    inboxOutsideSettings: true, keyVisible: false, fits: true, sendInView: true, messageInView: true});
   assert.equal(await page.locator('#compose textarea').isEditable(), true);
  }
  await page.locator('#compose textarea').fill('Unsent composer draft');
  assert.equal(await page.locator('#messages img').count(), 0); assert.equal(await page.locator('#messages article').count(), 100);
  assert.match(await page.locator('#messages .receipt').innerText(), /URLs require permission\. <img src=x onerror=alert\(1\)>/);
  assert.match(await page.locator('#messages .receipt').innerText(), /Send the link by email and keep the text link-free/);
  await page.getByRole('button', {name: 'Older saved messages'}).click();
  await page.getByText('Older saved messages loaded.', {exact: true}).waitFor(); assert.equal(await page.locator('#messages article').count(), 105);
  await page.locator('#settings-panel summary').click();
  for (const width of [390, 360, 320]) {
   await page.setViewportSize({width, height: 844}); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  const keyInput = page.locator('#key-editor input[name=apiKey]');
  assert.equal(await keyInput.isDisabled(), true); assert.match(await page.locator('#key-summary').innerText(), /^Saved and locked/);
  await page.getByRole('button', {name: 'Replace key', exact: true}).click();
  assert.equal(await keyInput.isDisabled(), false); assert.match(await page.locator('#key-summary').innerText(), /Editing replacement/);
  await keyInput.fill('unsaved-clicksend-secret');
  await page.locator('select[name=keyProvider]').selectOption('clicksend');
  assert.equal(await keyInput.inputValue(), 'unsaved-clicksend-secret'); assert.equal(verifications.length, 0);
  await page.locator('select[name=keyProvider]').selectOption('textbelt');
  assert.equal(await keyInput.inputValue(), ''); assert.equal(verifications.length, 0);
  await keyInput.fill('unsaved-textbelt-secret');
  await page.locator('select[name=keyProvider]').selectOption('clicksend');
  assert.equal(await keyInput.inputValue(), ''); assert.equal(verifications.length, 0);
  await page.locator('select[name=keyProvider]').selectOption('textbelt');
  assert.equal(await page.locator('#key-username-field').isVisible(), false); assert.equal(await page.locator('#key-from-field').isVisible(), false);
  // A bad contact draft must not prevent the independent key save, or be discarded by it.
  await page.locator('input[name=timmyPhone]').fill('not a phone'); await keyInput.fill('synthetic-textbelt-key');
  await page.getByRole('button', {name: 'Save key and enable texts', exact: true}).click();
  await page.getByText('API key saved and locked. No message was sent.', {exact: true}).waitFor();
  assert.equal(verifications.length, 1); assert.equal(verifications[0].provider, 'textbelt');
  assert.equal(verifications[0].username, ''); assert.equal(verifications[0].from, ''); assert.equal(sends, 0);
  assert.equal(await keyInput.inputValue(), ''); assert.equal(await keyInput.isDisabled(), true);
  assert.equal(await page.locator('input[name=timmyPhone]').inputValue(), 'not a phone');
  assert.equal(data.contacts.timmy.phone, ''); assert.equal(data.sms.enabled, true);
  assert.equal(await page.locator('#compose textarea').inputValue(), 'Unsent composer draft');
  await page.getByRole('button', {name: 'Save connections', exact: true}).click();
  await page.getByText('Check Timmy’s mobile number, or leave it empty.', {exact: true}).waitFor();
  assert.equal(await keyInput.isDisabled(), true); assert.equal(verifications.length, 1);
  await page.locator('input[name=timmyPhone]').fill('');
  await page.getByRole('button', {name: 'Save connections', exact: true}).click();
  await page.getByText('Connections saved. No message was sent.', {exact: true}).waitFor();
  assert.equal(await keyInput.isDisabled(), true);
  await page.getByRole('button', {name: 'Replace key', exact: true}).click(); await keyInput.fill('invalid-replacement-fixture'); rejectKey = true;
  await page.getByRole('button', {name: 'Save key and enable texts', exact: true}).click();
  await page.getByText('Textbelt could not verify this key. No saved key was changed.', {exact: true}).waitFor();
  assert.equal(await keyInput.inputValue(), 'invalid-replacement-fixture'); assert.equal(await keyInput.isDisabled(), false);
  assert.equal(data.sms.apiKey, 'synthetic-textbelt-key'); rejectKey = false;
  await page.getByRole('button', {name: 'Cancel replacement', exact: true}).click();
  assert.equal(await keyInput.inputValue(), ''); assert.equal(await keyInput.isDisabled(), true);
  assert.equal(await page.locator('#compose input[name=smtp]').isDisabled(), true);
  assert.equal(await page.locator('#sms-reply-help').isVisible(), false);
  assert.equal((await page.locator('#connections').innerText()).includes('Replies: email'), false);
  assert.match(await page.locator('#reply-routing-help').innerText(), /Email forwarding needs a verified connection/);
  // Actual routing state, rather than a key or an old reply, controls conversation guidance.
  env.GS_COMMS_REPLY_INBOX = 'monitored@example.invalid'; mailReady = true;
  await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await page.getByText('Messages refreshed.', {exact: true}).waitFor();
  await page.locator('#connections').filter({hasText: 'Email: verified'}).waitFor();
  assert.match(await page.locator('#connections').innerText(), /Replies: email/);
  const readyHelp = 'New SMS replies are saved here. When enabled, eligible hosted replies are answered directly; other replies are forwarded for an agent response. SMS accepts text; send voice attachments by email. See KeythChat replies above for the hosted SMS route and budget. Other conversations use the existing monitored inbox.';
  assert.equal(await page.locator('#reply-routing-help').innerText(), readyHelp);
  await page.getByRole('button', {name: 'Check replies', exact: true}).click();
  await page.getByText('Replies and delivery receipts checked. See the forwarding status above. A saved reply is not an assistant response.', {exact: true}).waitFor();
  assert.equal(sends, 0);
  // Recording a real external reply must not send another message. The source
  // and native receipt remain explicit, and the operator form fits a phone.
  data.messages.push({id: 'current-receipt-source', direction: 'incoming', source: 'sms', recipient: 'keyth',
   subject: 'Current reply receipt fixture', text: 'Please email this detail.', at: new Date(testNow - 1000).toISOString(), receipts: []});
  await page.getByRole('button', {name: 'Refresh', exact: true}).click(); await page.getByText('Messages refreshed.', {exact: true}).waitFor();
  await page.getByText('Record a reply already sent', {exact: true}).click();
  const replyForm = page.locator('#reply-receipt');
  await replyForm.locator('[name=inboundId]').selectOption('current-receipt-source');
  await replyForm.locator('[name=provider]').selectOption('agentmail');
  assert.equal(await replyForm.locator('[name=channel]').inputValue(), 'email');
  await replyForm.locator('[name=messageId]').fill('<synthetic-external-native@example.invalid>');
  await replyForm.locator('[name=sentAt]').fill(new Date(testNow).toISOString());
  await replyForm.locator('[name=reason]').selectOption('participant-preference');
  for (const width of [390, 360, 320]) {
   await page.setViewportSize({width, height: 844});
   assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
   assert.equal(await replyForm.getByRole('button', {name: 'Save response receipt'}).isEnabled(), true);
   if (process.env.GS_COMMS_PROOF_DIR) {
    mkdirSync(process.env.GS_COMMS_PROOF_DIR, {recursive: true});
    await replyForm.scrollIntoViewIfNeeded();
    await page.screenshot({path: resolve(process.env.GS_COMMS_PROOF_DIR, 'reply-receipt-' + width + '.png')});
   }
  }
  await replyForm.getByRole('button', {name: 'Save response receipt'}).click();
  await page.getByText('Actual response receipt recorded. No message was sent.', {exact: true}).waitFor();
  assert.equal(sends, 0);
  const recorded = data.messages.find(m => m.id === 'current-receipt-source').assistantResponses;
  assert.equal(recorded.length, 1); assert.equal(recorded[0].status, 'RECORDED_SENT'); assert.equal(recorded[0].channel, 'email');
  assert.equal(recorded[0].source, 'operator-recorded-external-native-sent');
  await page.getByText('Record a reply already sent', {exact: true}).click();
  // A saved grant with a failed refresh must never advertise working email/replies.
  mailVerified = false;
  data.messages.push({id: 'failed-owner-relay-fixture', direction: 'incoming', source: 'sms', subject: 'Saved reply', text: 'Still waiting',
   at: new Date(testNow).toISOString(), receipts: [{recipient: 'assistant', channel: 'email', purpose: 'sms_reply_relay', status: 'REJECTED', error: 'gmail_refresh_failed'}]});
  await page.getByRole('button', {name: 'Refresh', exact: true}).click();
  await page.getByText('Messages refreshed.', {exact: true}).waitFor();
  await page.locator('#connections').filter({hasText: 'Email: reconnect needed'}).waitFor();
  assert.match(await page.locator('#connections').innerText(), /Email: reconnect needed/);
  assert.doesNotMatch(await page.locator('#connections').innerText(), /Replies: email|Email: ready|SMS: ready/);
  assert.match(await page.locator('#reply-health').innerText(), /email forwarding is unavailable/);
  assert.equal(await page.locator('#mail-reconnect').isVisible(), true);
  assert.equal(await page.locator('#mail-reconnect a').getAttribute('href'), '/oauth/gs-gmail/start');
  assert.equal(await page.locator('#mail-reconnect a').getAttribute('target'), '_blank');
  assert.equal(await page.locator('#mail-reconnect a').getAttribute('rel'), 'noopener');
  assert.equal(await page.locator('#compose textarea').inputValue(), 'Unsent composer draft');
  assert.equal(sends, 0);
  for (const width of [390, 360, 320]) {
   await page.setViewportSize({width, height: 844}); await page.evaluate(() => scrollTo(0, 0));
   const layout = await page.evaluate(() => {
    const send = document.querySelector('#send').getBoundingClientRect(), text = document.querySelector('#compose textarea').getBoundingClientRect();
    return {fits: document.documentElement.scrollWidth <= innerWidth, sendInView: send.top >= 0 && send.bottom <= innerHeight,
     messageInView: text.top >= 0 && text.bottom <= innerHeight};
   });
   assert.deepEqual(layout, {fits: true, sendInView: true, messageInView: true});
  }
  // A stalled old healthy check neither disables sending nor overwrites a newer failure.
  mailVerified = true; holdNextMailCheck = true;
  await page.getByRole('button', {name: 'Refresh', exact: true}).click(); await page.getByText('Messages refreshed.', {exact: true}).waitFor();
  await page.locator('#connections').filter({hasText: 'Email: checking'}).waitFor();
  assert.equal(await page.locator('#send').isEnabled(), true); assert.equal(await page.locator('#compose textarea').isEditable(), true);
  assert.equal(typeof heldMailCheck, 'function');
  mailVerified = false;
  await page.getByRole('button', {name: 'Refresh', exact: true}).click(); await page.getByText('Messages refreshed.', {exact: true}).waitFor();
  await page.locator('#connections').filter({hasText: 'Email: reconnect needed'}).waitFor();
  const staleResponse = page.waitForResponse(response => response.url().endsWith('/api/gs-mail/connection'));
  heldMailCheck(); heldMailCheck = null; await staleResponse; await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.match(await page.locator('#connections').innerText(), /Email: reconnect needed/);
  assert.doesNotMatch(await page.locator('#connections').innerText(), /Replies: email/); assert.equal(sends, 0);
  mailCheckFails = true;
  await page.getByRole('button', {name: 'Refresh', exact: true}).click(); await page.getByText('Messages refreshed.', {exact: true}).waitFor();
  await page.locator('#connections').filter({hasText: 'Email: unverified'}).waitFor();
  assert.match(await page.locator('#connections').innerText(), /Email: unverified/);
  assert.equal(await page.locator('#mail-reconnect').isVisible(), false);
  mailCheckFails = false; mailVerified = true;
  await page.getByRole('button', {name: 'Refresh', exact: true}).click(); await page.getByText('Messages refreshed.', {exact: true}).waitFor();
  await page.locator('#connections').filter({hasText: 'Email: verified'}).waitFor();
  assert.match(await page.locator('#connections').innerText(), /Email: verified.*Replies: email/);
  assert.match(await page.locator('#reply-health').innerText(), /Earlier SMS replies failed or remain unconfirmed/);
  assert.equal(await page.locator('#mail-reconnect').isVisible(), false);
  assert.equal(data.messages.at(-1).receipts[0].status, 'REJECTED'); assert.equal(sends, 0);
  mailReadFails = true; await page.getByRole('button', {name: 'Check replies', exact: true}).click();
  await page.getByText('Saved messages refreshed. A provider could not be checked.', {exact: true}).waitFor(); mailReadFails = false;

  for (const width of [390, 360, 320]) {
   await page.setViewportSize({width, height: 844}); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  // The direct key page reads only sanitized connection status and survives a real reload locked.
  const keyPage = await context.newPage(), keyRequests = [];
  keyPage.on('pageerror', error => errors.push(error.message));
  keyPage.on('request', request => keyRequests.push(request.url()));
  await keyPage.goto('http://127.0.0.1:' + server.address().port + '/command/messages/key/');
  await keyPage.getByText('An API key is saved and locked. The key is never displayed.', {exact: true}).waitFor();
  assert.equal(await keyPage.locator('input[name=apiKey]').isDisabled(), true);
  assert.equal(await keyPage.locator('input[name=apiKey]').inputValue(), '');
  assert.equal(keyRequests.some(url => /\/api\/gs-comms$/.test(url)), false);
  assert.equal(keyRequests.some(url => url.includes('synthetic-textbelt-key')), false);
  for (const width of [390, 360, 320]) {
   await keyPage.setViewportSize({width, height: 844}); assert.equal(await keyPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  }
  await keyPage.getByRole('button', {name: 'Replace key', exact: true}).click();
  await keyPage.locator('input[name=apiKey]').fill('discard-on-reload-fixture'); await keyPage.reload();
  await keyPage.getByText('An API key is saved and locked. The key is never displayed.', {exact: true}).waitFor();
  assert.equal(await keyPage.locator('input[name=apiKey]').isDisabled(), true); assert.equal(await keyPage.locator('input[name=apiKey]').inputValue(), '');
  assert.equal(await keyPage.evaluate(() => localStorage.length + sessionStorage.length), 0); await keyPage.close();
  await page.locator('#settings-panel > summary').click();
  assert.equal(await page.locator('#settings-panel').getAttribute('open'), null);
  assert.equal(await page.locator('#compose textarea').inputValue(), 'Unsent composer draft');
  assert.equal(await page.locator('#messages').isVisible(), true);
  // An empty optional subject inside a closed disclosure must not silently block SMS submission.
  await page.locator('#message-options > summary').click();
  await page.locator('#compose input[name=subject]').fill('');
  await page.locator('#message-options > summary').click();
  assert.equal(await page.locator('#message-options').getAttribute('open'), null);
  await page.locator('#compose input[name=sms]').check(); await page.locator('#compose textarea').fill('Synthetic interrupted send');
  await page.locator('#send').click(); await page.getByText('Delivery is unconfirmed. Check the receipts before sending again.', {exact: true}).waitFor();
  assert.equal(sends, 1); assert.equal(data.messages.at(-1).subject, 'GS message'); await page.locator('#send').click();
  await page.getByText('Delivery is unconfirmed. Check the receipts before sending again.', {exact: true}).waitFor(); assert.equal(sends, 1);
  await page.locator('#new-message').click(); assert.equal(await page.locator('#compose textarea').inputValue(), '');
  await page.locator('#compose textarea').fill('x'.repeat(500)); await page.locator('#send').click();
  await page.getByText('Shorten this text to three SMS segments or fewer.', {exact: true}).waitFor(); assert.equal(sends, 1);
  await page.locator('#compose textarea').fill('Corrected synthetic send'); await page.locator('#send').click();
  await page.getByText('Delivery is unconfirmed. Check the receipts before sending again.', {exact: true}).waitFor(); assert.equal(sends, 2);
  // Participant completes one real form action; reload and subsequent messaging reuse that saved authorization.
  const participantPage = await context.newPage(); participantPage.on('pageerror', error => errors.push(error.message));
  const participantUrl = 'http://127.0.0.1:' + server.address().port + '/command/initiative/';
  connected = false; await participantPage.goto(participantUrl);
  await participantPage.locator('#signin').waitFor({state: 'visible'}); assert.equal(await participantPage.locator('#workspace').isVisible(), false);
  connected = true; await participantPage.reload(); await participantPage.getByText('SMS authorization ready.', {exact: true}).waitFor();
  const agreement = participantPage.locator('input[name=agree]'); assert.equal(await agreement.isChecked(), false);
  for (const width of [390, 360, 320]) {
   await participantPage.setViewportSize({width, height: 844});
   assert.equal(await participantPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, JSON.stringify(await participantPage.evaluate(() => [...document.querySelectorAll('body *')].map(el => ({tag:el.tagName,id:el.id,x:el.getBoundingClientRect().x,right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width})).filter(el => el.width > 0 && el.right > innerWidth))));
   assert.equal(await participantPage.locator('#save-authorization').evaluate(el => el.getBoundingClientRect().height >= 44), true);
  }
  await participantPage.locator('input[name=participantName]').fill('Participant Fixture');
  await participantPage.locator('#authorization input[name=phone]').fill('202-555-0123');
  await participantPage.locator('#save-authorization').click(); assert.equal(data.contacts.levi, undefined);
  await agreement.check(); const sendsBeforeConsent = sends; failAuthorizationReadback = true;
  await participantPage.locator('#save-authorization').click();
  await participantPage.getByText('SMS authorization saved. No text was sent.', {exact: true}).waitFor();
  assert.equal(data.initiative.smsAuthorizations.length, 1); assert.equal(data.contacts.levi.smsConsent, true);
  assert.equal(data.contacts.levi.phone, '+12025550123'); assert.equal(sends, sendsBeforeConsent);
  await participantPage.reload(); await participantPage.getByText('SMS authorization ready.', {exact: true}).waitFor();
  assert.equal(await participantPage.locator('#authorization').isVisible(), false);
  assert.match(await participantPage.locator('#authorization-status').innerText(), /SMS authorized for \+12025550123/);
  assert.match(await participantPage.locator('#saved-explanation').innerText(), /without asking you again/);
  const beforeCoaching = sends;
  await participantPage.getByText('Choose or adjust a goal', {exact: true}).click();
  await participantPage.locator('#coaching-goal select[name=goalId]').selectOption('seed-driving');
  await participantPage.locator('#coaching-goal input[name=title]').fill('Drive independently');
  await participantPage.locator('#coaching-goal textarea[name=why]').fill('More freedom');
  await participantPage.locator('#coaching-goal input[name=nextStep]').fill('Find my identification');
  await participantPage.locator('#coaching-goal select[name=status]').selectOption('active');
  await participantPage.locator('#coaching-goal select[name=source]').selectOption('participant-in-owner-browser');
  await participantPage.getByRole('button', {name: 'Save goal', exact: true}).click();
  await participantPage.getByText('Goal saved. One small step is enough.', {exact: true}).waitFor();
  assert.equal(data.initiative.profiles.levi.goals[0].why, 'More freedom');
  await participantPage.locator('#coaching-log-panel > summary').click();
  await participantPage.locator('#coaching-log input[name=occurredAt]').fill(new Date(testNow - 60000).toISOString().slice(0,16));
  await participantPage.locator('#coaching-log input[name=doseAmount]').fill('0.25');
  await participantPage.locator('#coaching-log textarea[name=mood]').fill('Fixture mood, not live participant data');
  await participantPage.getByRole('button', {name: 'Save entry', exact: true}).click();
  await participantPage.getByText('Your reported entry is saved.', {exact: true}).waitFor();
  assert.equal(data.initiative.profiles.levi.logs[0].actualDoseTaken.amount, 0.25); assert.equal(sends, beforeCoaching);
  let releaseGrace; const graceGate = new Promise(resolve => { releaseGrace=resolve; });
  await participantPage.route('**/api/gs-comms/initiative/profile?id=grace',async route=>{await graceGate;await route.continue();});
  const graceRequest=participantPage.waitForRequest(request=>request.url().endsWith('/initiative/profile?id=grace'));
  await participantPage.locator('#coaching-profile').selectOption('grace'); await graceRequest;
  assert.equal(await participantPage.locator('#coaching-profile').isDisabled(),true);releaseGrace();
  await participantPage.getByText('A fresh start. Choose one thing you would like to make easier.', {exact: true}).waitFor();
  await participantPage.unroute('**/api/gs-comms/initiative/profile?id=grace');
  assert.equal(await participantPage.locator('#coaching-profile').inputValue(),'grace');
  assert.equal(await participantPage.locator('#coaching-logs').innerText(), '');
  assert.equal(await participantPage.locator('#coaching-routine-panel').isVisible(), false);
  await participantPage.locator('#coaching-log textarea[name=note]').fill('Grace fixture own record');
  await participantPage.getByRole('button',{name:'Save entry',exact:true}).click();await participantPage.getByText('Your reported entry is saved.',{exact:true}).waitFor();
  assert.equal(data.initiative.profiles.grace.logs.length,1);assert.equal(data.initiative.profiles.levi.logs.length,1);
  await participantPage.locator('#coaching-profile').selectOption('levi');
  await participantPage.getByRole('heading', {name: 'Drive independently', exact: true}).waitFor();
  assert.match(await participantPage.locator('#coaching-logs').innerText(), /Fixture mood/); assert.equal(sends, beforeCoaching);
  await participantPage.locator('#coaching-network-panel > summary').click();
  await participantPage.locator('#coaching-urgent textarea[name=text]').fill('Harmless owner fixture, no participant request');
  let failedQuotaRead=false;
  await participantPage.route('**/api/gs-comms/credits',async route=>{if(!failedQuotaRead){failedQuotaRead=true;await route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'synthetic_secondary_read_failure'})});}else await route.continue();});
  deliverySucceeds=true;const beforeUrgent=sends;
  await participantPage.getByRole('button',{name:'Send requested network message',exact:true}).click();
  await participantPage.getByText('Network message result saved. Check each delivery receipt; a person answering is separate.',{exact:true}).waitFor();
  assert.equal(sends,beforeUrgent+1);assert.equal(failedQuotaRead,true);
  await participantPage.locator('#coaching-profile').selectOption('grace');await participantPage.getByText('A fresh start. Choose one thing you would like to make easier.',{exact:true}).waitFor();
  await participantPage.locator('#coaching-profile').selectOption('levi');await participantPage.getByRole('heading',{name:'Drive independently',exact:true}).waitFor();
  await participantPage.getByRole('button',{name:'Send requested network message',exact:true}).click();
  await participantPage.getByText('Network message result saved. Check each delivery receipt; a person answering is separate.',{exact:true}).waitFor();
  assert.equal(sends,beforeUrgent+1);await participantPage.unroute('**/api/gs-comms/credits');deliverySucceeds=false;
  await participantPage.getByRole('button',{name:'Start a new network request',exact:true}).click();
  await participantPage.getByText('A new network request is ready. The earlier receipt remains saved.',{exact:true}).waitFor();
  await participantPage.locator('#coaching-urgent textarea[name=text]').fill('Second harmless fixture, lost response');
  let failedTaskRead=false;
  await participantPage.route('**/api/gs-comms/initiative/tasks',async route=>{if(route.request().method()==='GET'&&!failedTaskRead){failedTaskRead=true;await route.fulfill({status:500,contentType:'application/json',body:JSON.stringify({error:'synthetic_reconciliation_read_failure'})});}else await route.continue();});
  await participantPage.route('**/api/gs-comms/initiative/urgent',async route=>{await route.fetch();await route.abort('failed');});
  deliverySucceeds=true;
  await participantPage.getByRole('button',{name:'Send requested network message',exact:true}).click();
  await participantPage.getByText('The result is unconfirmed. Refresh status before saving again.',{exact:true}).waitFor();
  assert.equal(sends,beforeUrgent+2);assert.equal(failedTaskRead,true);
  await participantPage.reload();await participantPage.getByText('SMS authorization ready.',{exact:true}).waitFor();
  await participantPage.unroute('**/api/gs-comms/initiative/urgent');await participantPage.unroute('**/api/gs-comms/initiative/tasks');
  await participantPage.locator('#coaching-network-panel > summary').click();
  await participantPage.locator('#coaching-urgent textarea[name=text]').fill('Second harmless fixture, lost response');
  await participantPage.getByRole('button',{name:'Send requested network message',exact:true}).click();
  await participantPage.getByText('Network message result saved. Check each delivery receipt; a person answering is separate.',{exact:true}).waitFor();
  assert.equal(sends,beforeUrgent+2);assert.equal(data.initiative.deliveryTasks.filter(t=>t.id.startsWith('initiative-urgent-')).length,2);deliverySucceeds=false;
  await participantPage.getByRole('button', {name: 'Pause texts', exact: true}).click();
  await participantPage.getByText('Texts paused. Your earlier authorization remains on record.', {exact: true}).waitFor();
  assert.equal(data.contacts.levi.smsConsent, false); assert.equal(await agreement.isChecked(), false);
  assert.equal(data.initiative.smsAuthorizations.length, 1);
  await participantPage.reload(); await participantPage.getByText('SMS authorization ready.', {exact: true}).waitFor();
  assert.equal(await agreement.isChecked(), false); assert.equal(data.contacts.levi.smsConsent, false);
  await participantPage.locator('#delivery-panel > summary').click();
  await participantPage.locator('#delivery-create textarea').fill('KeythChat owner-only takeover fixture');
  await participantPage.locator('#short-test-claim').check();
  testNow = Date.now() + 2000;
  await participantPage.locator('#create-delivery').click();
  await participantPage.getByText('Delivery task saved. It has not been sent.', {exact: true}).waitFor();
  await participantPage.getByRole('button', {name: 'Claim as work', exact: true}).click();
  await participantPage.getByText('Delivery task status saved.', {exact: true}).waitFor();
  testNow += 16000;
  await participantPage.getByRole('button', {name: 'Refresh task status', exact: true}).click();
  await participantPage.getByText('Saved delivery tasks refreshed.', {exact: true}).waitFor();
  await participantPage.locator('#delivery-runtime').selectOption('gemini');
  await participantPage.getByRole('button', {name: 'Claim as gemini', exact: true}).click();
  await participantPage.getByText('Delivery task status saved.', {exact: true}).waitFor();
  deliverySucceeds = true; const beforeTaskSend = sends;
  await participantPage.getByRole('button', {name: 'Deliver claimed task', exact: true}).click();
  await participantPage.getByText('Delivery task status saved.', {exact: true}).waitFor();
  assert.equal(sends, beforeTaskSend + 1); assert.equal(data.initiative.deliveryTasks.find(task=>task.text==='KeythChat owner-only takeover fixture').handovers.length, 1);
  assert.equal(data.messages.at(-1).recipients[0], 'keyth');
  await participantPage.reload(); await participantPage.getByText('SMS authorization ready.', {exact: true}).waitFor();
  await participantPage.locator('#delivery-panel > summary').click();
  assert.match(await participantPage.locator('#delivery-tasks').innerText(), /ACCEPTED/);
  assert.match(await participantPage.locator('#delivery-tasks').innerText(), /work → gemini/);
  assert.equal(await participantPage.getByRole('button', {name: 'Deliver claimed task', exact: true}).count(), 0);
  assert.equal(sends, beforeTaskSend + 1);
  await participantPage.getByRole('button', {name: 'Check credit balance', exact: true}).click();
  await participantPage.getByText('Provider credit balance checked.', {exact: true}).waitFor();
  assert.match(await participantPage.locator('#credit-status').innerText(), /97 SMS credits remaining/);
  for (const summary of await participantPage.locator('details > summary').all()) if (!await summary.evaluate(el => el.parentElement.open)) await summary.click();
  for (const width of [390,360,320]) { await participantPage.setViewportSize({width, height:844}); assert.equal(await participantPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); }
  await participantPage.locator('html').evaluate(el => { el.style.fontSize = '200%'; });
  assert.equal(await participantPage.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, JSON.stringify(await participantPage.evaluate(() => [...document.querySelectorAll('body *')].map(el => ({tag:el.tagName,id:el.id,x:el.getBoundingClientRect().x,right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width})).filter(el => el.width > 0 && el.right > innerWidth))));
  assert.equal(await participantPage.evaluate(() => localStorage.length + sessionStorage.length), 0);
  await participantPage.close();
  await page.getByRole('button', {name: 'Refresh', exact: true}).click(); await page.getByText('Messages refreshed.', {exact: true}).waitFor();
  assert.equal(await page.locator('#levi-recipient').isVisible(), true);
  assert.equal(await page.locator('#levi-recipient-name').innerText(), 'Participant Fixture');
  assert.match(await page.locator('#reply-routing-help').innerText(), /See KeythChat replies above for the hosted SMS route and budget/);
  assert.deepEqual(errors, []); assert.deepEqual(external, []);
  console.log('PASS: 390/360/320px send-first composer in view, collapsed settings with retained draft, visible private inbox, escaped content, older-message access, separate key save with invalid contact, saved-key lock/replacement/cancel/reload, Textbelt provider draft isolation, ambiguous-send dedup, preflight correction; synthetic providers only');
 } finally { await browser?.close(); await new Promise(ok => server.close(ok)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
