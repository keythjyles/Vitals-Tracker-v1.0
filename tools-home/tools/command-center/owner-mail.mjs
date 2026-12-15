// This reader never calls a message mutation or the communications reply relay.
const $ = selector => document.querySelector(selector);
const form = $('#mail-read-form'), status = $('#mail-status'), items = $('#mail-items'), detail = $('#mail-detail');
let view = 'ALL', continuation = null, epoch = 0, selectedEpoch = 0, busy = false, controller = null;
const labels = {ALL: 'All email', INBOX: 'Inbox', SPAM: 'Spam', TRASH: 'Trash', DRAFTS: 'Drafts', SENT: 'Sent'};
function messageHeader(message, name) { return message.headers?.find(header => header.name.toLowerCase() === name)?.value || ''; }
function describe(message) {
 return [messageHeader(message, 'subject') || '(No subject)', messageHeader(message, 'from') || messageHeader(message, 'to')].filter(Boolean).join(' · ');
}
function errorText(error) {
 return {unauthorized: 'Sign in to GS Messages to read this mailbox.', owner_mailbox_required: 'This mailbox view requires the GS Messages owner.',
  gmail_not_configured: 'Connect the existing GS mailbox from Command Center.', gmail_account_mismatch: 'The connected account is not the Grill Sergeant mailbox.',
  gmail_refresh_failed: 'Google could not renew the GS mailbox connection.', gmail_read_failed: 'Google could not complete this read. Load the same view again.',
  gmail_invalid_page: 'The email page could not be verified. The scan is incomplete.', invalid_page_token: 'The saved page is no longer valid. Load this view again.'}[error.message] || 'Email could not be loaded. The current view is incomplete.';
}
async function api(operation, parameters = {}, signal) {
 const response = await fetch('/api/gs-mail/owner/' + operation + '?' + new URLSearchParams(parameters), {credentials: 'same-origin', signal});
 const data = await response.json();
 if (!response.ok) {
  if (response.status === 401 || response.status === 403) { items.replaceChildren(); detail.replaceChildren(); detail.hidden = true; }
  throw Error(data.error || 'gmail_read_failed');
 }
 return data.result;
}
function element(tag, text, className) {
 const node = document.createElement(tag); node.textContent = text;
 if (className) node.className = className;
 return node;
}
function renderMessage(message, isDraft) {
 detail.replaceChildren(element('h3', describe(message)));
 const facts = [isDraft ? 'Unsent draft' : '', (message.labelIds || []).join(', '),
  message.internalDate ? new Date(Number(message.internalDate)).toLocaleString() : ''].filter(Boolean).join(' · ');
 detail.append(element('p', facts, 'muted'));
 for (const name of ['to', 'cc', 'bcc']) if (messageHeader(message, name)) detail.append(element('p', name.toUpperCase() + ': ' + messageHeader(message, name)));
 if (!message.bodyComplete) {
  const alert = element('p', 'This message has not been read completely: ' + (message.incompleteReasons || []).join(', ').replaceAll('_', ' ') + '.', 'mail-incomplete');
  alert.setAttribute('role', 'alert'); detail.append(alert);
 }
 const plain = (message.bodies || []).filter(body => body.mimeType === 'text/plain');
 const bodies = plain.length ? plain : message.bodies || [];
 if (!bodies.length) detail.append(element('p', 'No inline text body is available.'));
 for (const body of bodies) detail.append(element('pre', body.text, 'mail-body'));
 for (const attachment of message.attachments || []) detail.append(element('p', 'Attachment: ' + (attachment.filename || attachment.mimeType || 'Unnamed') +
  (attachment.size === null ? '' : ' · ' + attachment.size + ' bytes') + ' · contents not opened', 'muted'));
 detail.hidden = false;
}
async function select(item, pageEpoch, selectedView) {
 const requestEpoch = ++selectedEpoch;
 detail.hidden = true; status.textContent = 'Reading selected ' + (selectedView === 'DRAFTS' ? 'draft' : 'email') + '…';
 try {
  const result = await api(selectedView === 'DRAFTS' ? 'draft' : 'message', {id: item.id}, controller?.signal);
  if (pageEpoch !== epoch || requestEpoch !== selectedEpoch) return;
  const message = selectedView === 'DRAFTS' ? result.message : result;
  renderMessage(message, selectedView === 'DRAFTS');
  status.textContent = message.bodyComplete ? (selectedView === 'DRAFTS' ? 'Draft read. It remains unsent.' : 'Email read. Mailbox labels are unchanged.') : 'Selected message is incomplete. See the reading limit below.';
  detail.focus({preventScroll: true});
 } catch (error) { if (pageEpoch === epoch && requestEpoch === selectedEpoch && error.name !== 'AbortError') status.textContent = errorText(error); }
}
async function metadata(rows, pageEpoch, selectedView, signal) {
 let next = 0;
 async function worker() {
  while (next < rows.length) {
   const row = rows[next++];
   try {
    const message = await api('message', {id: selectedView === 'DRAFTS' ? row.item.message.id : row.item.id, format: 'metadata'}, signal);
    if (pageEpoch !== epoch) return;
    row.button.textContent = describe(message);
   } catch (error) {
    if (pageEpoch !== epoch || error.name === 'AbortError') return;
    row.button.textContent += ' · Preview unavailable; open to read';
   }
  }
 }
 await Promise.all([worker(), worker(), worker()]);
}
async function load(more = false) {
 if (busy) return;
 busy = true; form.querySelector('button').disabled = true; $('#mail-more').disabled = true;
 if (!more) {
  controller?.abort(); controller = new AbortController(); ++epoch; ++selectedEpoch;
  view = $('#mail-view').value; continuation = null; items.replaceChildren(); detail.replaceChildren(); detail.hidden = true;
 }
 const pageEpoch = epoch, selectedView = view;
 status.textContent = 'Loading ' + labels[selectedView].toLowerCase() + '…';
 try {
  const parameters = selectedView === 'DRAFTS' ? {} : {view: selectedView};
  if (more && continuation) parameters.pageToken = continuation;
  const page = await api(selectedView === 'DRAFTS' ? 'drafts' : 'messages', parameters, controller.signal);
  if (pageEpoch !== epoch) return;
  const rows = [];
  for (const item of page[selectedView === 'DRAFTS' ? 'drafts' : 'messages'] || []) {
   const button = element('button', (selectedView === 'DRAFTS' ? 'Draft ' : 'Email ') + item.id, 'mail-item'); button.type = 'button';
   button.addEventListener('click', () => select(item, pageEpoch, selectedView)); items.append(button); rows.push({item, button});
  }
  continuation = page.nextPageToken; $('#mail-more').hidden = !continuation;
  status.textContent = labels[selectedView] + ': ' + items.childElementCount + ' listed. ' + (continuation ? 'More pages remain.' : 'The last page was reached.') + ' Open an item to read its body.';
  void metadata(rows, pageEpoch, selectedView, controller.signal);
 } catch (error) {
  if (pageEpoch === epoch && error.name !== 'AbortError') status.textContent = errorText(error);
 } finally { busy = false; form.querySelector('button').disabled = false; $('#mail-more').disabled = false; }
}
detail.tabIndex = -1;
form.addEventListener('submit', event => { event.preventDefault(); void load(false); });
$('#mail-more').addEventListener('click', () => { if (continuation) void load(true); });
