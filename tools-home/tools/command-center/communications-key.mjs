const messages = {
 unauthorized: 'Open this page in the browser where you already signed into GS Messages.',
 owner_communications_required: 'This key belongs to the GS Messages owner.',
 communications_reload_required: 'Settings changed. Refresh key status before saving again.',
 key_replace_required: 'A key is already saved. Click Replace key to change it.',
 invalid_sms_credentials: 'Enter a valid API key.',
 textbelt_paid_key_required: 'Enter your paid Textbelt key; the public free key cannot send to U.S. numbers.',
 textbelt_account_unavailable: 'Textbelt could not verify this key. No saved key was changed.',
 textbelt_read_unavailable: 'Textbelt could not be reached. No saved key was changed.',
 sms_credentials_required: 'ClickSend also needs its API username.',
 sender_number_required: 'ClickSend needs an approved sending number.',
 invalid_sender_number: 'Check the sending number, including its country code.'
};
const readable = error => messages[error.message] || 'The key save is unconfirmed. Refresh key status before trying again.';
async function keyApi(body) {
 const response = await fetch('/api/gs-comms/key', {method: body ? 'POST' : 'GET', credentials: 'same-origin',
  headers: body ? {'content-type': 'application/json', 'x-gs-command': '1'} : {}, ...(body ? {body: JSON.stringify(body)} : {})});
 const result = await response.json();
 if (!response.ok) { const error = Error(result.error || 'key_save_unavailable'); error.status = response.status; throw error; }
 return result;
}
export function createKeyEditor({onSaved} = {}) {
 const form = document.querySelector('#key-editor'), fields = form.elements;
 const status = document.querySelector('#key-status'), summary = document.querySelector('#key-summary');
 const replace = document.querySelector('#replace-key'), cancel = document.querySelector('#cancel-key');
 const save = document.querySelector('#save-key'), refresh = document.querySelector('#refresh-key');
 let state = null, editing = false, busy = false, uncertain = false, editingProvider = null;
 const credentialsSaved = () => Boolean(state?.sms.credentialsSaved);
 function controls() {
  const locked = credentialsSaved() && !editing;
  fields.apiKey.disabled = busy || !state || locked || uncertain;
  for (const field of ['keyProvider', 'keyUsername', 'keyFrom', 'keyEnabled']) fields[field].disabled = busy || !state || locked || uncertain;
  replace.hidden = !credentialsSaved() || editing; replace.disabled = busy || !state || uncertain;
  cancel.hidden = !credentialsSaved() || !editing; cancel.disabled = busy || uncertain;
  save.hidden = locked; save.disabled = busy || !state || uncertain;
  refresh.disabled = busy;
  save.textContent = fields.keyEnabled.checked ? 'Save key and enable texts' : 'Save API key';
  if (state) summary.textContent = credentialsSaved() ? (editing ? 'Saved key kept · Editing replacement' : 'Saved and locked') +
   (state.sms.verifiedAt ? ' · Verified ' + new Date(state.sms.verifiedAt).toLocaleString() : '') : 'No API key is saved.';
  const textbelt = fields.keyProvider.value === 'textbelt';
  document.querySelector('#key-username-field').hidden = textbelt;
  document.querySelector('#key-from-field').hidden = textbelt;
 }
 function paint() {
  const sms = state.sms;
  fields.keyProvider.value = sms.provider || 'textbelt'; editingProvider = fields.keyProvider.value; fields.keyUsername.value = sms.username || ''; fields.keyFrom.value = sms.from || '';
  fields.keyEnabled.checked = credentialsSaved() ? sms.enabled : true;
  fields.apiKey.placeholder = credentialsSaved() && !editing ? 'Saved key is hidden' : 'Paste your API key';
  summary.textContent = credentialsSaved() ? 'Saved and locked' + (sms.verifiedAt ? ' · Verified ' + new Date(sms.verifiedAt).toLocaleString() : '') : 'No API key is saved.';
  controls();
 }
 function update(next, {force = false} = {}) {
  const old = state;
  state = {sms: next.sms, rev: next.rev};
  const changed = old && (old.sms.provider !== state.sms.provider || old.sms.verifiedAt !== state.sms.verifiedAt || old.sms.credentialsSaved !== state.sms.credentialsSaved);
  if (force || changed || !editing) {
   editing = !credentialsSaved(); uncertain = false; fields.apiKey.value = ''; paint();
  } else controls();
 }
 async function reload() {
  if (busy) return; busy = true; controls();
  try { update(await keyApi(), {force: true}); status.textContent = credentialsSaved() ? 'An API key is saved and locked. The key is never displayed.' : 'Ready for your API key.'; }
  catch (error) { status.textContent = readable(error); if (error.status === 401) document.querySelector('#signin')?.removeAttribute('hidden'); }
  finally { busy = false; controls(); }
 }
 replace.addEventListener('click', () => {
  if (busy || !state || uncertain) return; editing = true; fields.keyEnabled.checked = true; fields.apiKey.value = ''; fields.apiKey.placeholder = 'Paste the replacement API key';
  status.textContent = 'Enter the replacement key. Your saved key stays active until the new key is verified and saved.'; controls(); fields.apiKey.focus();
 });
 cancel.addEventListener('click', () => {
  if (busy) return; editing = false; uncertain = false; fields.apiKey.value = ''; paint(); status.textContent = 'Saved key kept and locked.';
 });
 fields.keyProvider.addEventListener('change', () => {
  if (fields.keyProvider.value !== editingProvider) {
   fields.apiKey.value = ''; fields.keyUsername.value = ''; fields.keyFrom.value = '';
  }
  editingProvider = fields.keyProvider.value; controls();
 });
 fields.keyEnabled.addEventListener('change', controls);
 refresh.addEventListener('click', reload);
 form.addEventListener('submit', async event => {
  event.preventDefault(); if (busy || !state || uncertain || (credentialsSaved() && !editing)) return;
  const body = {rev: state.rev, provider: fields.keyProvider.value, username: fields.keyUsername.value, from: fields.keyFrom.value,
   apiKey: fields.apiKey.value, enabled: fields.keyEnabled.checked, replace: credentialsSaved() && editing};
  busy = true; status.textContent = 'Verifying and saving…'; controls();
  try {
   const result = await keyApi(body);
   if (!result.saved || !result.sms?.credentialsSaved || !result.sms.verifiedAt) throw Error('key_save_unconfirmed');
   update(result, {force: true}); status.textContent = 'Saved and locked. No message was sent.';
   try { await onSaved?.(result); } catch { /* The key has a verified save receipt; inbox refresh is separate. */ }
  } catch (error) {
   // A lost response is not proof of either failure or success. Reconcile before a replacement retry.
   uncertain = !error.status || error.status >= 500 || error.status === 409;
   status.textContent = readable(error);
  } finally { busy = false; controls(); }
 });
 controls();
 return {update, reload, controls};
}
if (document.body.dataset.keyPage === 'true') createKeyEditor().reload();
