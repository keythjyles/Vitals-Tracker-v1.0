const $ = selector => document.querySelector(selector);
let state, busy = false, pending = null, editing = false, tasks = [], pendingTask = null;
const notice = text => { $('#notice').textContent = text; };
const messages = {
 unauthorized: 'Open your existing dashboard sign-in, then return here.',
 owner_communications_required: 'Open this page in Keyth’s dashboard browser.',
 communications_reload_required: 'The saved record changed. Refresh status, then try again.',
 participant_authorization_required: 'Read the authorization and check the box to agree.',
 participant_name_required: 'Enter the name of the person agreeing to these texts.',
 participant_phone_invalid: 'Enter a valid mobile number, using 10 U.S. digits or a country code.',
 duplicate_phone: 'This number already belongs to another saved recipient. Check the mobile number.',
 authorization_id_conflict: 'An earlier save has different details. Refresh status before changing it.'
};
async function api(path = '', body) { return request('/api/gs-comms/initiative' + path, body); }
async function request(url, body) {
 const response = await fetch(url, {method: body ? 'POST' : 'GET', credentials: 'same-origin',
  headers: body ? {'content-type': 'application/json', 'x-gs-command': '1'} : {}, ...(body ? {body: JSON.stringify(body)} : {})});
 const data = await response.json();
 if (!response.ok) {
  if (response.status === 401 || response.status === 403) { $('#workspace').hidden = true; $('#signin').hidden = false; }
  throw Object.assign(Error(data.error || 'Authorization unavailable'), {status: response.status});
 }
 return data;
}
function render() {
 const p = state.initiative, form = $('#authorization').elements;
 $('#workspace').hidden = false; $('#signin').hidden = true;
 $('#participant-intro').textContent = p.name + ' can record permission here in Keyth’s browser.';
 $('#authorization-terms').textContent = p.terms.text;
 $('#authorization-status').textContent = p.active ? 'SMS authorized for ' + p.phone + ' · saved ' + new Date(p.authorization.at).toLocaleString() :
  p.authorization ? 'Texts paused. The earlier authorization remains on record.' : 'No SMS authorization is saved yet.';
 const locked = p.active && !editing;
 $('#authorization').hidden = locked;
 $('#saved-explanation').hidden = !locked;
 $('#change-authorization').hidden = !locked;
 $('#pause-authorization').hidden = !p.active;
 if (!editing && !pending) { form.participantName.value = p.name; form.phone.value = p.phone; form.agree.checked = false; }
 approvalSource();
}
function approvalSource() {
 const ownerReport = $('#authorization').elements.approvalSource.value === 'owner-reported-participant-approval';
 $('#approval-reference-field').hidden = !ownerReport;
 $('#save-authorization').textContent = ownerReport ? 'Save reported approval' : 'Save my SMS authorization';
 $('#agreement-label').textContent = ownerReport ? 'Keyth confirms that the participant named above has approved these texts at this number.' :
  'I am the person named above. I use this number and agree to these texts.';
}
$('#authorization select[name=approvalSource]').addEventListener('change', () => { $('#authorization').elements.agree.checked = false; approvalSource(); });
async function load() { state = await api(); render(); await Promise.all([loadTasks(), loadCredits()]); }
async function run(action) {
 if (busy) return; busy = true;
 for (const button of document.querySelectorAll('button')) button.disabled = true;
 try { await action(); } catch (error) { notice(messages[error.message] || 'The result is unconfirmed. Refresh status before saving again.'); }
 finally { busy = false; for (const button of document.querySelectorAll('button')) button.disabled = false; }
}
$('#authorization').addEventListener('submit', event => {
 event.preventDefault(); run(async () => {
  const form = event.target.elements;
  const fields = {participantId: 'levi', name: form.participantName.value, phone: form.phone.value, agree: form.agree.checked, version: state.initiative.terms.version,
   approvalSource: form.approvalSource.value, approvalReference: form.approvalSource.value === 'owner-reported-participant-approval' ? form.approvalReference.value : ''};
  const signature = JSON.stringify(fields);
  if (pending && pending.signature !== signature) throw Error('authorization_id_conflict');
  pending ||= {id: 'initiative-auth-' + crypto.randomUUID(), signature};
  const operationId = pending.id;
  let result;
  try { result = await api('/authorize', {...fields, id: operationId, rev: state.rev}); }
  catch (error) {
   // Reconcile the same durable operation after an interrupted response; never invent another consent.
   try {
    const current = await api(); state = current;
    if (current.initiative.authorization?.id === operationId) {
     pending = null; editing = false; render();
     notice(current.initiative.active ? 'SMS authorization saved. No text was sent.' : 'The saved authorization is paused. No text was sent.'); return;
    }
    if ([400, 409].includes(error.status)) pending = null;
   } catch { /* Keep the original uncertain operation ID. */ }
   throw error;
  }
  state = result; pending = null; editing = false; render();
  notice(state.initiative.active ? 'SMS authorization saved. No text was sent.' : 'The authorization is paused. No text was sent.');
 });
});
$('#refresh-authorization').addEventListener('click', () => run(async () => {
 await load();
 if (pending && state.initiative.authorization?.id === pending.id) { pending = null; editing = false; render(); }
 notice('Saved authorization status refreshed.');
}));
$('#change-authorization').addEventListener('click', () => { if (!busy) { editing = true; pending = null; render(); $('#authorization input').focus(); } });
$('#pause-authorization').addEventListener('click', () => run(async () => {
 state = await api('/pause', {rev: state.rev, authorizationId: state.initiative.authorization.id});
 editing = false; pending = null; render(); notice('Texts paused. Your earlier authorization remains on record.');
}));

async function loadCredits() {
 const result = await request('/api/gs-comms/credits'), c = result.credits;
 $('#credit-status').textContent = c.remaining === null ? 'Credit balance unknown. Check the provider balance.' :
  c.remaining + ' SMS credits remaining' + (c.low ? ' · Low balance' : '') + ' · checked ' + new Date(c.observedAt).toLocaleString();
 $('#credit-usage').textContent = c.usage.recordedAcceptedSms + ' recorded accepted SMS; ' + c.usage.estimatedSegments + ' estimated segments. ' + c.usage.coverage;
}
async function loadTasks() { const result = await api('/tasks'); tasks = result.tasks; renderTasks(); }
function renderTasks() {
 const root = $('#delivery-tasks'); root.replaceChildren();
 $('#delivery-status').textContent = tasks.length ? tasks.length + ' saved delivery tasks.' : 'No delivery tasks are saved.';
 const runtime = $('#delivery-runtime').value;
 for (const task of tasks) {
  const card = document.createElement('article'); card.className = 'message';
  const heading = document.createElement('h3'); heading.textContent = task.status + ' · ' + (task.testOnly ? 'Owner-only test' : task.recipients.join(', '));
  const reference = document.createElement('p'); reference.className = 'muted'; reference.textContent = task.id;
  const body = document.createElement('p'); body.textContent = task.text;
  const detail = document.createElement('p'); detail.textContent = 'Due ' + new Date(task.dueAt).toLocaleString() + (task.lease ? ' · claimed by ' + task.lease.runtime + ' until ' + new Date(task.lease.until).toLocaleTimeString() : '') + ' · attempt ' + task.attempt;
  card.append(heading, reference, body, detail);
  for (const handover of task.handovers) { const p = document.createElement('p'); p.textContent = 'Handoff: ' + handover.from + ' → ' + handover.to + ' · ' + new Date(handover.at).toLocaleString(); card.append(p); }
  for (const receipt of task.receipts) { const p = document.createElement('p'); p.className = 'receipt'; p.textContent = receipt.recipient + ' · ' + receipt.status + (receipt.error ? ' · ' + receipt.error.replaceAll('_', ' ') : ''); card.append(p); }
  const actions = document.createElement('div'); actions.className = 'actions';
  const button = (label, action) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', () => run(async () => {
   const result = await api('/tasks', {action, id: task.id, runtime: $('#delivery-runtime').value, claimId: task.lease?.id, leaseSeconds: task.testOnly ? 15 : 300});
   tasks = result.tasks; renderTasks(); await loadCredits(); notice(result.error ? result.error.replaceAll('_', ' ') : 'Delivery task status saved.');
  })); actions.append(b); };
  if (['READY', 'MISSED', 'FAILED'].includes(task.status)) button('Claim as ' + runtime, 'claim');
  if (task.status === 'CLAIMED' && task.lease.runtime === runtime) button('Deliver claimed task', 'deliver');
  if (task.receipts.length) button('Reconcile receipts', 'reconcile');
  else if (!['CANCELLED', 'DELIVERED', 'ACCEPTED'].includes(task.status)) button('Cancel before send', 'cancel');
  card.append(actions); root.append(card);
 }
}
$('#delivery-runtime').addEventListener('change', renderTasks);
$('#refresh-deliveries').addEventListener('click', () => run(async () => { await loadTasks(); notice('Saved delivery tasks refreshed.'); }));
$('#refresh-credits').addEventListener('click', () => run(async () => { await request('/api/gs-comms/credits/refresh', {}); await loadCredits(); notice('Provider credit balance checked.'); }));
$('#delivery-create').addEventListener('submit', event => {
 event.preventDefault(); run(async () => {
  const form = event.target.elements, testOnly = form.testOnly.checked;
  const fields = {runtime: $('#delivery-runtime').value, recipients: testOnly ? ['keyth'] : [form.recipient.value], testOnly,
   text: form.text.value, subject: testOnly ? 'Initiative owner-only delivery test' : 'Initiative',
   dueAt: form.dueAt.value ? new Date(form.dueAt.value).toISOString() : null};
  const signature = JSON.stringify(fields);
  if (pendingTask && pendingTask.signature !== signature) throw Error('delivery_task_id_conflict');
  pendingTask ||= {id: 'initiative-task-' + crypto.randomUUID(), signature, dueAt: fields.dueAt || new Date().toISOString()};
  const result = await api('/tasks', {...fields, action: 'create', id: pendingTask.id, dueAt: pendingTask.dueAt});
  tasks = result.tasks; pendingTask = null; renderTasks(); notice('Delivery task saved. It has not been sent.');
 });
});
run(async () => { await load(); notice('SMS authorization ready.'); });
