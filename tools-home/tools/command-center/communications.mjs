const $ = selector => document.querySelector(selector);
const notice = text => { $('#notice').textContent = text; };
let state = null, pending = null, busy = false, settingsProvider = null;
async function api(path = '', body) {
 const response = await fetch('/api/gs-comms' + path, {method: body ? 'POST' : 'GET', credentials: 'same-origin',
  headers: body ? {'content-type': 'application/json', 'x-gs-command': '1'} : {}, ...(body ? {body: JSON.stringify(body)} : {})});
 const result = await response.json();
 if (!response.ok) {
  if (response.status === 401) { $('#signin').hidden = false; $('#workspace').hidden = true; }
  const error = Error(result.error || 'Connection unavailable'); error.status = response.status; throw error;
 }
 return result;
}
const errorMessage = error => ({communications_reload_required: 'Messages changed. Refresh before sending again.',
 recipient_sms_consent_required: 'Save the recipient’s mobile number and texting consent first.',
 sms_not_enabled: 'Connect your SMS provider and enable text sending first.',
 new_account_key_required: 'Enter the matching API key when changing providers or accounts.',
 textbelt_paid_key_required: 'Enter a paid Textbelt key. The public free key cannot send to U.S. numbers.',
 email_to_sms_requires_clicksend: 'Email to text is available through ClickSend only.',
 email_to_sms_not_enabled: 'Enable email to text in Connections first.',
 sms_exceeds_three_segments: 'Shorten this text to three SMS segments or fewer.',
 recipient_email_required: 'Save an email address for this recipient first.',
 unauthorized: 'Sign in with your existing Google connection to open your messages.'}[error.message] || error.message.replaceAll('_', ' '));
function targets() {
 if (!state) return;
 const form = $('#compose').elements;
 $('#destinations').textContent = ['keyth', 'timmy'].filter(id => form[id].checked).map(id => {
  const person = state.contacts[id]; return person.name + ': ' + [person.phone, person.email].filter(Boolean).join(' · ');
 }).join(' | ');
 const text = form.text.value;
 $('#segments').textContent = text ? text.length + ' characters. Texts are limited to three SMS segments; emoji and accented text may use more segments.' : '';
}
function renderMessages() {
 const root = $('#messages'); root.replaceChildren();
 if (!state.messages.length) { const p = document.createElement('p'); p.textContent = 'Your messages will appear here.'; root.append(p); }
 for (const message of state.messages) {
  const card = document.createElement('article'); card.className = 'message';
  const title = document.createElement('h3'); title.textContent = message.subject;
  const meta = document.createElement('small'); meta.textContent = message.direction + ' · ' + new Date(message.at).toLocaleString();
  const body = document.createElement('p'); body.textContent = message.text; card.append(title, meta, body);
  for (const receipt of message.receipts || []) {
   const line = document.createElement('p'); line.className = 'receipt';
   const status = {SAVED: 'Saved in app', SENDING: 'Unconfirmed — check before resending', ACCEPTED: 'Accepted by provider',
    DELIVERED: 'Delivery confirmed by provider', FAILED: 'Not delivered', UNKNOWN: 'Delivery unconfirmed — check before resending', REJECTED: 'Rejected by provider'}[receipt.status] || receipt.status;
   const detail = receipt.receiptConflict ? 'Delivery receipts disagree; check before resending' : receipt.error?.replaceAll('_', ' ');
   line.textContent = [receipt.recipient, receipt.channel === 'smtp' ? 'email to text' : receipt.channel, status, detail].filter(Boolean).join(' · '); card.append(line);
  }
  root.append(card);
 }
 $('#older').hidden = state.nextBefore === null;
}
function renderSettings() {
 const form = $('#settings').elements;
 for (const id of ['keyth', 'timmy']) {
  form[id + 'Email'].value = state.contacts[id].email; form[id + 'Phone'].value = state.contacts[id].phone; form[id + 'Consent'].checked = state.contacts[id].smsConsent;
 }
 form.smsProvider.value = state.sms.provider || 'clicksend';
 settingsProvider = form.smsProvider.value;
 form.smsUsername.value = state.sms.username; form.smsApiKey.value = ''; form.smsFrom.value = state.sms.from;
 form.smsEnabled.checked = state.sms.enabled; form.smtpEnabled.checked = state.sms.emailGateway;
 providerFields();
}
function providerFields() {
 const form = $('#settings').elements, textbelt = form.smsProvider.value === 'textbelt';
 $('#sms-username-field').hidden = textbelt; $('#sms-from-field').hidden = textbelt; $('#smtp-setting-field').hidden = textbelt;
 form.smtpEnabled.disabled = textbelt;
 if (textbelt) form.smtpEnabled.checked = false;
 form.smsApiKey.placeholder = form.smsProvider.value === (state?.sms.provider || 'clicksend') ? 'Leave blank to keep the saved key' : 'Enter this provider’s API key';
 $('#provider-help').textContent = textbelt ? 'Textbelt uses prepaid SMS credits and its own sending numbers. No new business number is needed here. Text reply import is not connected.' :
  'ClickSend supports business messaging and requires an approved U.S. sending number. Email to text uses the same account.';
}
async function load({settings = true} = {}) {
 state = await api(); $('#workspace').hidden = false; $('#signin').hidden = true;
 $('#connections').textContent = 'App inbox: connected · Email: ' + (state.emailConnected ? 'connected' : 'connection needed') +
  ' · SMS: ' + (state.sms.enabled && state.sms.credentialsSaved ? 'configured' : 'setup needed') + ' · Cloud events: authenticated';
 $('#webhook').textContent = location.origin + '/api/gs-comms/clicksend';
 const textbelt = state.sms.provider === 'textbelt', compose = $('#compose').elements;
 compose.smtp.disabled = textbelt; if (textbelt) compose.smtp.checked = false;
 $('#sms-reply-help').hidden = textbelt;
 $('#sync').textContent = textbelt ? 'Check delivery receipts and email replies' : 'Get text and email replies';
 if (settings) renderSettings(); renderMessages(); targets();
}
async function run(action) {
 if (busy) return; busy = true;
 const buttons = [...document.querySelectorAll('button')]; buttons.forEach(button => { button.disabled = true; });
 try { await action(); } catch (error) { notice(errorMessage(error)); }
 finally { busy = false; buttons.forEach(button => { button.disabled = false; }); }
}
 $('#refresh').addEventListener('click', () => run(async () => {
  await load();
  if (pending) {
   const saved = state.messages.find(message => message.id === pending.id);
   if (saved && !saved.receipts.some(receipt => receipt.receiptConflict || ['UNKNOWN', 'SENDING'].includes(receipt.status))) {
    pending = null; $('#compose').elements.text.value = ''; targets();
   }
  }
  notice('Messages refreshed.');
 }));
$('#sync').addEventListener('click', () => run(async () => {
 const result = await api('/sync', {}); await load();
 notice(Object.values(result).some(value => value.error) ? 'Saved messages refreshed. A provider could not be checked.' : result.sms?.provider === 'textbelt' ?
  (result.sms.receiptsUnconfirmed ? 'Some delivery receipts remain unconfirmed. Textbelt reply import is not connected.' : 'Delivery receipts and email replies checked. Textbelt reply import is not connected.') :
  Object.values(result).some(value => value.hasMore) ? 'Recent replies retrieved. More provider history remains.' : 'Replies and receipts checked.');
}));
$('#older').addEventListener('click', () => run(async () => {
 const older = await api('?before=' + state.nextBefore), known = new Set(state.messages.map(message => message.id));
 state.messages.push(...older.messages.filter(message => !known.has(message.id))); state.nextBefore = older.nextBefore;
 renderMessages(); notice('Older saved messages loaded.');
}));
$('#settings').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const fields = event.target.elements, contacts = {};
 for (const id of ['keyth', 'timmy']) contacts[id] = {email: fields[id + 'Email'].value, phone: fields[id + 'Phone'].value, smsConsent: fields[id + 'Consent'].checked};
 await api('/settings', {rev: state.rev, contacts, sms: {provider: fields.smsProvider.value, username: fields.smsUsername.value, apiKey: fields.smsApiKey.value,
  from: fields.smsFrom.value, enabled: fields.smsEnabled.checked, emailGateway: fields.smtpEnabled.checked}});
 fields.smsApiKey.value = ''; await load(); notice('Connections saved. No message was sent.');
 }); });
$('#settings').elements.smsProvider.addEventListener('change', () => {
 // A typed key belongs to the provider selected when it was entered; never carry it to another host.
 const fields = $('#settings').elements;
 if (fields.smsProvider.value !== settingsProvider) fields.smsApiKey.value = '';
 settingsProvider = fields.smsProvider.value; providerFields();
});
$('#compose').addEventListener('input', event => {
 const fields = $('#compose').elements;
 if (event.target.name === 'sms' && fields.sms.checked) fields.smtp.checked = false;
 if (event.target.name === 'smtp' && fields.smtp.checked) fields.sms.checked = false;
 targets();
});
$('#compose').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const fields = event.target.elements, payload = {recipients: ['keyth', 'timmy'].filter(id => fields[id].checked),
  channels: ['inapp', 'email', 'sms', 'smtp'].filter(channel => fields[channel].checked), subject: fields.subject.value, text: fields.text.value};
 if (!payload.recipients.length || !payload.channels.length) throw Error('Choose a recipient and at least one channel.');
 const signature = JSON.stringify(payload);
 if (!pending) pending = {id: 'gs-comms-' + crypto.randomUUID(), signature};
 if (pending.signature !== signature) throw Error('The previous send is unresolved. Refresh and check its receipt before starting another message.');
 let result;
 try { result = await api('/send', {...payload, id: pending.id, rev: state.rev}); }
 catch (error) {
  // A definite preflight rejection can be corrected. An interrupted request keeps its operation ID.
  if ([400, 403, 409].includes(error.status) && error.message !== 'message_id_conflict') {
   try { await load({settings: false}); if (!state.messages.some(message => message.id === pending.id)) pending = null; } catch { /* Keep uncertain reservation. */ }
  }
  throw error;
 }
 const uncertain = result.message.receipts.some(receipt => receipt.receiptConflict || ['UNKNOWN', 'SENDING'].includes(receipt.status));
 const rejected = result.message.receipts.some(receipt => receipt.status === 'REJECTED');
 if (!uncertain) { pending = null; fields.text.value = ''; }
 await load({settings: false});
 notice(uncertain ? 'Delivery is unconfirmed. Check the receipts before sending again.' : rejected ? 'A provider rejected this message. See its receipt.' : 'Message saved. See each channel’s receipt below.');
 }); });
$('#new-message').addEventListener('click', () => {
 if (busy) return;
 pending = null; $('#compose').elements.text.value = ''; targets();
 notice('New message. Earlier sends and their receipts remain in your inbox.');
});
run(async () => { await load(); notice('Messages ready.'); });
