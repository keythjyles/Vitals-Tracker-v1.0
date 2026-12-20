import {createKeyEditor} from './key.mjs';
const $ = selector => document.querySelector(selector);
const notice = text => { $('#notice').textContent = text; };
let state = null, pending = null, busy = false, mailConnection = null, mailCheckEpoch = 0;
const keyEditor = createKeyEditor({onSaved: async () => {
 await load({settings: false}); const fields = $('#settings').elements;
 fields.smsEnabled.checked = state.sms.enabled; fields.smtpEnabled.checked = state.sms.emailGateway; providerFields();
 notice('API key saved and locked. No message was sent.');
}});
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
 keyth_email_invalid: 'Check Keyth’s email address in Connections. The API key has its own save control.',
 timmy_email_invalid: 'Check Timmy’s email address in Connections, or leave it empty.',
 keyth_phone_invalid: 'Check Keyth’s mobile number. Use 10 U.S. digits or include the country code.',
 timmy_phone_invalid: 'Check Timmy’s mobile number, or leave it empty.',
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
 $('#destinations').textContent = ['keyth', 'timmy', 'levi'].filter(id => state.contacts[id] && form[id].checked).map(id => {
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
   const detail = receipt.receiptConflict ? 'Delivery receipts disagree; check before resending' :
    [receipt.error?.replaceAll('_', ' '), receipt.providerReason,
     receipt.providerReasonCode === 'textbelt_url_permission_required' ? 'Textbelt requires permission to send links. Send the link by email and keep the text link-free until activation is verified.' : '']
     .filter(Boolean).join(' · ');
   line.textContent = [receipt.recipient, receipt.channel === 'smtp' ? 'email to text' : receipt.channel, status, detail].filter(Boolean).join(' · '); card.append(line);
  }
  for (const response of message.assistantResponses || []) {
   const line = document.createElement('p'); line.className = 'receipt';
   line.textContent = response.status === 'NO_REPLY_REQUIRED' ? 'Recorded: no reply required · ' + response.reason :
    'Response sent via ' + response.channel + ' · ' + new Date(response.sentAt).toLocaleString() + ' · ' +
     (response.source === 'native-communications-receipt' ? 'native receipt checked' : 'provider receipt recorded by operator');
   card.append(line);
  }
  root.append(card);
 }
 const select = $('#reply-receipt').elements.inboundId, chosen = select.value; select.replaceChildren();
 for (const message of state.messages.filter(m => m.direction === 'incoming' && m.source === 'sms')) {
  const option = document.createElement('option'); option.value = message.id;
  option.textContent = message.subject + ' · ' + new Date(message.at).toLocaleString(); select.append(option);
 }
 if ([...select.options].some(o => o.value === chosen)) select.value = chosen;
 $('#older').hidden = state.nextBefore === null;
}
function renderSettings() {
 const form = $('#settings').elements;
 for (const id of ['keyth', 'timmy']) {
  form[id + 'Email'].value = state.contacts[id].email; form[id + 'Phone'].value = state.contacts[id].phone; form[id + 'Consent'].checked = state.contacts[id].smsConsent;
 }
 form.smsEnabled.checked = state.sms.enabled; form.smtpEnabled.checked = state.sms.emailGateway;
 providerFields();
}
function providerFields() {
 const form = $('#settings').elements, textbelt = state.sms.provider === 'textbelt';
 $('#smtp-setting-field').hidden = textbelt; form.smtpEnabled.disabled = textbelt;
 if (textbelt) form.smtpEnabled.checked = false;
}
function emailRepliesReady() {
 return state?.sms.repliesConnected === true && state?.replyRouting?.relayConfigured === true && mailConnection?.accountVerified === true;
}
function renderConnections() {
 const mail = mailConnection === null ? 'checking' : mailConnection.accountVerified === true ? 'verified' :
  mailConnection.unavailable ? 'unverified' : mailConnection.configured ? 'reconnect needed' : 'connection needed';
 $('#connections').textContent = 'SMS: ' + (state.sms.enabled && state.sms.credentialsSaved ? 'configured' : 'setup needed') +
  ' · Email: ' + mail + ' · App inbox: ready' + (emailRepliesReady() ? ' · Replies: email' : '');
 $('#reply-routing-help').textContent = replyExplanation();
 const failed = state.messages.some(message => message.direction === 'incoming' && message.receipts?.some(receipt =>
  receipt.purpose === 'sms_reply_relay' && ['REJECTED', 'FAILED', 'UNKNOWN', 'SENDING'].includes(receipt.status)));
 const broken = mailConnection !== null && mailConnection.accountVerified !== true && state.emailConnected;
 $('#reply-health').hidden = !broken && !failed;
 $('#reply-health').textContent = broken ? 'SMS replies reach this inbox, but email forwarding is unavailable. ' +
  (mailConnection.unavailable ? 'The email connection could not be verified.' : 'Reconnect GS Gmail.') :
  'Earlier SMS replies failed or remain unconfirmed. Their receipts are saved below; reconnecting does not resend them.';
 $('#mail-reconnect').hidden = !broken || mailConnection.canConnect !== true;
}
async function checkMailConnection(epoch) {
 let result;
 try {
  const response = await fetch('/api/gs-mail/connection', {credentials: 'same-origin', signal: AbortSignal.timeout(25000)});
  if (!response.ok) throw Error('mail_check_unavailable');
  result = await response.json();
  if (typeof result?.configured !== 'boolean' || typeof result.accountVerified !== 'boolean' ||
      result.accountVerified && !result.configured) throw Error('mail_check_invalid');
 } catch { result = {accountVerified: false, unavailable: true}; }
 if (epoch !== mailCheckEpoch) return;
 mailConnection = result;
 renderConnections();
}
function replyExplanation() {
 const initiative = ' See KeythChat replies above for the hosted SMS route and budget. Other conversations use the existing monitored inbox.';
 if (state.sms.provider !== 'textbelt') return 'Check replies retrieves messages and delivery receipts from your connected providers.' + initiative;
 if (emailRepliesReady()) return 'New SMS replies are saved here. When enabled, eligible hosted replies are answered directly; other replies are forwarded for an agent response. SMS accepts text; send voice attachments by email.' + initiative;
 if (state.sms.repliesConnected === true) return 'New SMS replies are saved here. Email forwarding ' +
  (mailConnection === null ? 'is being checked' : 'needs a verified connection') + '. Replies work on messages sent after this update.' + initiative;
 return 'SMS reply setup is needed. Check replies can still check delivery receipts and email replies.' + initiative;
}
async function load({settings = true} = {}) {
 state = await api(); $('#workspace').hidden = false; $('#signin').hidden = true;
 mailConnection = null;
 $('#levi-recipient').hidden = !state.contacts.levi;
 if (state.contacts.levi) $('#levi-recipient-name').textContent = state.contacts.levi.name;
 else $('#compose').elements.levi.checked = false;
 renderConnections();
 $('#webhook').textContent = location.origin + '/api/gs-comms/clicksend';
 const textbelt = state.sms.provider === 'textbelt', compose = $('#compose').elements;
 compose.smtp.disabled = textbelt; if (textbelt) compose.smtp.checked = false;
 $('#sms-reply-help').hidden = textbelt;
 $('#email-reply-help').textContent = state.replyRouting?.inbox ? 'Email replies and voice attachments can be sent to ' + state.replyRouting.inbox + '. SMS accepts text only.' : 'A monitored reply inbox is not configured. SMS accepts text only.';
 $('#sync').textContent = 'Check replies';
 keyEditor.update(state); if (settings) renderSettings(); renderMessages(); targets();
 // A provider outage must not disable the independent SMS/app composer.
 void checkMailConnection(++mailCheckEpoch);
 document.dispatchEvent(new Event('gs-messages-loaded'));
}
async function run(action) {
 if (busy) return; busy = true;
 const buttons = [...document.querySelectorAll('button')].filter(button => !button.closest('#key-editor')); buttons.forEach(button => { button.disabled = true; });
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
 if (Object.values(result).some(value => value?.error)) return notice('Saved messages refreshed. A provider could not be checked.');
 const lines = [result.sms?.receiptsUnconfirmed ? 'Some delivery receipts remain unconfirmed.' : 'Replies and delivery receipts checked.'];
 if (Object.values(result).some(value => value?.hasMore)) lines.push('More provider history remains.');
 if (result.replyRelay?.unconfirmed) lines.push('Some forwarded replies remain unconfirmed; they will not be sent again automatically.');
 if (state.sms.provider === 'textbelt') lines.push('See the forwarding status above. A saved reply is not an assistant response.');
 notice(lines.join(' '));
}));
$('#older').addEventListener('click', () => run(async () => {
 const older = await api('?before=' + state.nextBefore), known = new Set(state.messages.map(message => message.id));
 state.messages.push(...older.messages.filter(message => !known.has(message.id))); state.nextBefore = older.nextBefore;
 renderMessages(); notice('Older saved messages loaded.');
}));
$('#settings').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const fields = event.target.elements, contacts = {};
 for (const id of ['keyth', 'timmy']) contacts[id] = {email: fields[id + 'Email'].value, phone: fields[id + 'Phone'].value, smsConsent: fields[id + 'Consent'].checked};
 await api('/settings', {rev: state.rev, contacts, sms: {provider: state.sms.provider, username: state.sms.username,
  from: state.sms.from, enabled: fields.smsEnabled.checked, emailGateway: fields.smtpEnabled.checked}});
 await load(); notice('Connections saved. No message was sent.');
 }); });
$('#compose').addEventListener('input', event => {
 const fields = $('#compose').elements;
 if (event.target.name === 'email' && fields.email.checked) $('#message-options').open = true;
 if (event.target.name === 'sms' && fields.sms.checked) fields.smtp.checked = false;
 if (event.target.name === 'smtp' && fields.smtp.checked) fields.sms.checked = false;
 targets();
});
$('#compose').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const fields = event.target.elements, payload = {recipients: ['keyth', 'timmy', 'levi'].filter(id => state.contacts[id] && fields[id].checked),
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
$('#reply-receipt').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const fields = event.target.elements;
 await api('/reply-receipt', Object.fromEntries(['inboundId', 'provider', 'channel', 'messageId', 'sentAt', 'reason'].map(key => [key, fields[key].value])));
 await load({settings: false}); notice('Actual response receipt recorded. No message was sent.');
}); });
$('#reply-receipt').elements.provider.addEventListener('change', event => {
 if (event.target.value === 'agentmail') $('#reply-receipt').elements.channel.value = 'email';
});
run(async () => { await load(); notice('Saved messages loaded.'); });
