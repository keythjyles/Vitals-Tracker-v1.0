const $ = selector => document.querySelector(selector);
let state, busy = false, pending = null, editing = false, tasks = [], pendingTask = null, profileState, operations = {}, previousUrgent = {};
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
Object.assign(messages, {
 invalid_initiative_goal: 'Starting ideas stay in Exploring. Choose your own source when adopting or completing a goal.',
 initiative_goal_changed: 'This goal changed elsewhere. Refresh status before editing it.',
 initiative_routine_changed: 'The daily preference changed elsewhere. Refresh status before saving it.',
 initiative_log_empty: 'Enter something you want to record; the other fields can stay blank.',
 invalid_initiative_log_time: 'Choose a valid time when this happened.',
 invalid_initiative_weight: 'Check the reported weight and units.',
 invalid_initiative_dose: 'Check the actual dose and its units.',
 initiative_network_limit: 'Choose up to three people for the network.',
 network_recipient_not_ready: 'That person needs a saved SMS number and notification agreement.',
 initiative_network_not_configured: 'Choose the people in your network first.',
 network_recipient_agreement_required: 'Record this person’s agreement to these network notices.',
 network_contact_invalid: 'Enter the contact’s name and a valid mobile number.',
 delivery_sms_too_long: 'Shorten this message; it exceeds the SMS length limit.',
 initiative_operation_conflict: 'The earlier operation has different details. Check its saved result before starting another.'
});
Object.assign(messages, {purchase_receipt_required: 'Record the approval and, for a completed purchase, the actual merchant reference.', invalid_credit_purchase_record: 'Check the refill amount, credits and evidence source.', initiative_network_changed: 'The selected network changed. Review the current recipients before sending.', network_already_acknowledged: 'A person has already acknowledged this request. Remaining unsent notices are stopped.'});
messages.participant_network_request_required = 'Choose a real participant request source, or keep both the harmless test source and Keyth-only test mode.';
messages.network_previous_request_reconcile = 'Review the saved earlier network request, then use Start a new network request if another message is needed.';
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
async function load() { state = await api(); render(); await Promise.all([loadTasks(), loadCredits(), loadProfile()]); }
async function run(action) {
 if (busy) return; busy = true;
 $('#coaching-profile').disabled = true;
 for (const button of document.querySelectorAll('button')) button.disabled = true;
 try { await action(); } catch (error) { notice(messages[error.message] || 'The result is unconfirmed. Refresh status before saving again.'); }
 finally { busy = false; $('#coaching-profile').disabled = false; for (const button of document.querySelectorAll('button')) button.disabled = false; }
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
 const purchases = $('#credit-purchases'); purchases.replaceChildren();
 for (const p of c.purchases) purchases.append(paragraph(p.status + ' · $' + p.amount.toFixed(2) + ' ' + p.currency + ' · ' + p.credits + ' credits · ' + p.source.replaceAll('-', ' ') + (p.reference ? ' · ' + p.reference : '')));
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
  for (const receipt of task.receipts) { const p = document.createElement('p'); p.className = 'receipt'; p.textContent = receipt.recipient + ' · ' + receipt.status + (receipt.id ? ' · provider ' + receipt.id : '') + (receipt.error ? ' · ' + receipt.error.replaceAll('_', ' ') : ''); card.append(p); }
  const actions = document.createElement('div'); actions.className = 'actions';
  const button = (label, action) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.addEventListener('click', () => run(async () => {
   const result = await api('/tasks', {action, id: task.id, runtime: $('#delivery-runtime').value, claimId: task.lease?.id, leaseSeconds: task.testOnly && $('#short-test-claim').checked ? 15 : 300});
   tasks = result.tasks; renderTasks(); await loadCredits(); notice(result.error ? result.error.replaceAll('_', ' ') : 'Delivery task status saved.');
  })); actions.append(b); };
  if (['READY', 'MISSED', 'FAILED'].includes(task.status)) button('Claim as ' + runtime, 'claim');
  if (task.status === 'CLAIMED' && task.lease.runtime === runtime) button('Deliver claimed task', 'deliver');
  if (task.receipts.length) button('Reconcile receipts', 'reconcile');
  else if (!['CANCELLED', 'DELIVERED', 'ACCEPTED'].includes(task.status)) button('Cancel before send', 'cancel');
  card.append(actions); root.append(card);
 }
 const acknowledgmentTasks = $('#coaching-ack').elements.taskId, previous = acknowledgmentTasks.value; acknowledgmentTasks.replaceChildren();
 for (const task of tasks.filter(t => t.id.startsWith('initiative-urgent-'))) acknowledgmentTasks.append(Object.assign(document.createElement('option'), {value: task.id, textContent: task.text.slice(0, 90) + ' · ' + task.status}));
 if (tasks.some(t => t.id === previous)) acknowledgmentTasks.value = previous;
 const urgent = tasks.find(t => t.id.startsWith('initiative-urgent-') && t.request?.operationId), key = 'levi:urgent';
 if (urgent && !operations[key] && previousUrgent.levi !== urgent.id) operations[key] = {id: urgent.request.operationId, restored: true, recorded: true, result: {tasks}};
 $('#network-current').textContent = urgent ? 'Saved request: ' + urgent.status + ' · ' + urgent.id + '. Use Start a new network request for another message after checking its receipt.' : 'No network message has been requested.';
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
const profileId = () => $('#coaching-profile').value;
const paragraph = text => { const p = document.createElement('p'); p.textContent = text; return p; };
function localInput(date = new Date()) { return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }
async function loadProfile() { const requestedId = profileId(), result = await api('/profile?id=' + requestedId); if (result.profile.id !== requestedId) throw Error('initiative_profile_changed'); profileState = result.profile; $('#coaching-profile').value = requestedId; renderProfile(); }
function renderProfile() {
 const p = profileState, goalForm = $('#coaching-goal').elements, previousGoal = goalForm.goalId.value;
 $('#coaching-privacy').textContent = p.accountVisibility;
 const goals = $('#coaching-goals'); goals.replaceChildren();
 goalForm.goalId.replaceChildren(Object.assign(document.createElement('option'), {value: '', textContent: 'Add a goal'}));
 for (const goal of p.goals) {
  const card = document.createElement('article'), heading = document.createElement('h3'); heading.textContent = goal.title;
  card.append(heading, paragraph(goal.status + (goal.source === 'owner-seed' ? ' · Keyth’s starting idea; choose what fits you' : ' · ' + goal.source.replaceAll('-', ' '))));
  if (goal.why) card.append(paragraph(goal.why));
  if (goal.nextStep) card.append(paragraph('Next step: ' + goal.nextStep));
  if (goal.when) card.append(paragraph('When: ' + goal.when)); goals.append(card);
  goalForm.goalId.append(Object.assign(document.createElement('option'), {value: goal.id, textContent: goal.title}));
 }
 if (!p.goals.length) goals.append(paragraph('A fresh start. Choose one thing you would like to make easier.'));
 goalForm.goalId.value = p.goals.some(g => g.id === previousGoal) ? previousGoal : '';
 const logForm = $('#coaching-log').elements; if (!logForm.occurredAt.value) logForm.occurredAt.value = localInput();
 const logs = $('#coaching-logs'); logs.replaceChildren();
 for (const log of p.logs.slice(-20).reverse()) {
  const card = document.createElement('article'); card.append(paragraph(new Date(log.occurredAt).toLocaleString() + ' · ' + log.source.replaceAll('-', ' ')));
  if (log.actualDoseTaken) card.append(paragraph('Actual dose reported: ' + log.actualDoseTaken.amount + ' ' + log.actualDoseTaken.unit));
  if (log.weight) card.append(paragraph('Weight: ' + log.weight.value + ' ' + log.weight.unit));
  for (const field of ['symptoms', 'mood', 'note']) if (log[field]) card.append(paragraph(field + ': ' + log[field])); logs.append(card);
 }
 const r = $('#coaching-routine').elements; r.enabled.checked = p.routine.enabled; r.time.value = p.routine.time;
 $('#coaching-routine-status').textContent = (p.routine.enabled ? 'Daily check-in enabled at ' + p.routine.time + ' Central; starts ' + p.routine.startsOn : 'Daily check-in paused.') + ' ' + p.scheduling;
 for (const panel of ['coaching-routine-panel', 'coaching-network-panel']) $('#' + panel).hidden = p.id !== 'levi';
 for (const name of ['keyth', 'timmy']) $('#coaching-network').elements[name].checked = p.network.some(n => n.contactId === name);
 const extra = $('#coaching-extra-network'); extra.replaceChildren();
 for (const n of p.availableNetwork.filter(n => !['keyth', 'timmy'].includes(n.contactId))) {
  const label = document.createElement('label'); label.className = 'check'; const input = document.createElement('input'); input.type = 'checkbox'; input.name = n.contactId; input.checked = p.network.some(member => member.contactId === n.contactId); input.disabled = !n.ready;
  const text = document.createElement('span'); text.textContent = 'Include ' + n.name + '; notification agreement is on record.'; label.append(input, text); extra.append(label);
 }
 const acknowledgments = $('#coaching-acknowledgments'); acknowledgments.replaceChildren();
 for (const a of p.acknowledgments.slice(-10)) acknowledgments.append(paragraph(a.who + ' · reported human acknowledgment · ' + new Date(a.at).toLocaleString() + (a.note ? ' · ' + a.note : '')));
}
async function saveProfile(action, fields, urgent = false) {
 if (profileState?.id !== profileId()) throw Error('initiative_profile_changed');
 const body = {...fields, action, profileId: profileId(), ...(urgent && previousUrgent[profileId()] ? {previousTaskId: previousUrgent[profileId()]} : {})}, signature = JSON.stringify(body), key = body.profileId + ':' + (urgent ? 'urgent' : action);
 if (urgent && operations[key]?.restored) { try { await loadTasks(); } catch { /* The saved server intent remains locked. */ } return operations[key].result; }
 if (operations[key] && operations[key].signature !== signature) throw Error('initiative_operation_conflict');
 operations[key] ||= {id: 'initiative-op-' + crypto.randomUUID(), signature}; const operation = operations[key];
 if (urgent && operation.recorded) { try { await loadTasks(); } catch { /* The confirmed earlier intent remains retained. */ } return operation.result; }
 try {
  const result = await api(urgent ? '/urgent' : '/profile', {...body, id: operation.id});
  if (urgent) { operation.recorded = true; operation.result = result; } else delete operations[key];
  if (result.profile) { profileState = result.profile; renderProfile(); }
  if (result.tasks) { tasks = result.tasks; renderTasks(); try { await loadCredits(); } catch { /* A secondary balance read never changes send certainty or its retained ID. */ } }
  return result;
 } catch (error) {
  try {
   if (urgent) {
    const current = await api('/tasks'); const task = current.tasks.find(t => t.request?.operationId === operation.id);
    if (task) { tasks = current.tasks; renderTasks(); operation.recorded = true; operation.result = current; return current; }
   }
   const result = await api('/profile?id=' + body.profileId);
   if (result.profile.operations.some(o => o.id === operation.id)) { delete operations[key]; profileState = result.profile; renderProfile(); return {saved: true}; }
   if ([400, 413].includes(error.status) || !urgent && error.status === 409) delete operations[key];
  } catch { /* Keep the exact uncertain operation. Urgent delivery also keeps its deterministic task identity. */ }
  throw error;
 }
}
$('#coaching-profile').addEventListener('change', () => {
 if (busy) { $('#coaching-profile').value = profileState?.id || 'levi'; return; }
 $('#coaching-goal').reset(); $('#coaching-log').reset(); run(loadProfile);
});
$('#coaching-goal').elements.goalId.addEventListener('change', () => {
 const form = $('#coaching-goal').elements, goal = profileState.goals.find(g => g.id === form.goalId.value);
 for (const field of ['title', 'why', 'nextStep', 'when']) form[field].value = goal?.[field] || '';
 form.status.value = goal?.status || 'exploring'; form.source.value = goal?.source || 'owner-seed';
});
$('#coaching-goal').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const f = event.target.elements, current = profileState.goals.find(g => g.id === f.goalId.value);
 const result = await saveProfile('goal', {goalId: f.goalId.value, title: f.title.value, why: f.why.value, nextStep: f.nextStep.value, when: f.when.value, status: f.status.value, source: f.source.value, expectedVersion: current?.version || 0});
 if (!current && result.profile) f.goalId.value = result.profile.goals.at(-1).id;
 notice('Goal saved. One small step is enough.');
}); });
$('#coaching-log').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const f = event.target.elements; await saveProfile('log', {
  occurredAt: new Date(f.occurredAt.value).toISOString(), doseAmount: f.doseAmount.value, doseUnit: f.doseUnit.value, weight: f.weight.value, weightUnit: f.weightUnit.value,
  symptoms: f.symptoms.value, mood: f.mood.value, note: f.note.value, source: f.source.value
 });
 event.target.reset(); f.occurredAt.value = localInput(); notice('Your reported entry is saved.');
}); });
$('#coaching-routine').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const f = event.target.elements; await saveProfile('routine', {enabled: f.enabled.checked, time: f.time.value, source: 'owner-seed', expectedVersion: profileState.routine.version || 0});
 notice('Daily preference saved. The next check-in is a shared task for the existing executor.');
}); });
$('#prepare-daily').addEventListener('click', () => run(async () => {
 const result = await api('/profile', {action: 'prepare-daily', profileId: profileId(), runtime: $('#delivery-runtime').value});
 await loadTasks(); notice(result.prepared ? 'Today’s shared task is saved. Saving does not send it.' : 'No daily task is due now.');
}));
$('#coaching-network').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const contacts = profileState.availableNetwork.map(n => n.contactId).filter(id => event.target.elements[id]?.checked).map(contactId => ({contactId, willing: true}));
 await saveProfile('network', {contacts, source: event.target.elements.source.value, expectedVersion: profileState.networkVersion || 0}); notice('Your selected network is saved. No message was sent.');
}); });
$('#coaching-network-contact').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const f = event.target.elements; await saveProfile('network-contact', {name: f.name.value, phone: f.phone.value, willing: f.willing.checked, source: f.source.value});
 event.target.reset(); notice('Network contact and reported agreement saved. No message was sent.');
}); });
$('#coaching-urgent').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const f = event.target.elements; const result = await saveProfile('urgent', {text: f.text.value, location: f.location.value, source: f.source.value, testOnly: f.testOnly.checked, runtime: $('#delivery-runtime').value}, true);
 notice('Network message result saved. Check each delivery receipt; a person answering is separate.');
}); });
$('#new-network-request').addEventListener('click', () => run(async () => {
 const key = profileId() + ':urgent', operation = operations[key];
 if (operation) {
  const current = await api('/tasks'), task = current.tasks.find(t => t.request?.operationId === operation.id);
  if (!task || !['ACCEPTED', 'DELIVERED', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(task.status)) { notice('Check the current request’s receipt before starting another network message.'); return; }
 }
 if (operation) { const previous = tasks.find(t => t.request?.operationId === operation.id); if (previous) previousUrgent[profileId()] = previous.id; }
 delete operations[key]; $('#coaching-urgent').reset(); notice('A new network request is ready. The earlier receipt remains saved.');
}));
$('#coaching-ack').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const f = event.target.elements; await saveProfile('acknowledge', {taskId: f.taskId.value, who: f.who.value, note: f.note.value, source: f.source.value});
 event.target.reset(); notice('Reported human acknowledgment saved separately from delivery receipts.');
}); });
$('#credit-purchase').addEventListener('submit', event => { event.preventDefault(); run(async () => {
 const f = event.target.elements, fields = {amount: Number(f.amount.value), credits: Number(f.credits.value), currency: 'USD', status: f.status.value, source: f.source.value, reference: f.reference.value, authorizationRef: f.authorizationRef.value};
 const signature = JSON.stringify(fields); if (operations.purchase && operations.purchase.signature !== signature) throw Error('initiative_operation_conflict');
 operations.purchase ||= {id: 'initiative-purchase-' + crypto.randomUUID(), signature};
 try { await request('/api/gs-comms/credits/purchase', {...fields, id: operations.purchase.id}); }
 catch (error) {
  const saved = await request('/api/gs-comms/credits');
  if (!saved.credits.purchases.some(p => p.id === operations.purchase.id)) { if ([400,413].includes(error.status)) delete operations.purchase; throw error; }
 }
 delete operations.purchase; await loadCredits(); notice('Refill record saved. No purchase was submitted by this form.');
}); });
run(async () => { await load(); notice('SMS authorization ready.'); });
