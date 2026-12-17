import {createHash} from 'node:crypto';
import {fail, stable} from './gs-command.mjs';
import {hasInitiativeSmsConsent} from './gs-initiative.mjs';
import {deliveryState, deliveryView, INITIATIVE_SERVICE_RUNTIME} from './gs-initiative-delivery.mjs';

const idPattern = /^[A-Za-z0-9_-]{16,80}$/;
const sources = new Set(['participant-in-owner-browser', 'owner-reported-participant', 'owner-seed']);
const clean = (value, limit = 1000) => typeof value === 'string' && value.length <= limit && !value.includes('\0') ? value.trim() : fail(400, 'invalid_initiative_field');
const hash = value => createHash('sha256').update(stable(value)).digest('hex');
const profileId = value => ['levi', 'grace'].includes(value) ? value : fail(400, 'invalid_initiative_profile');
const local = now => {
 const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(now).map(p => [p.type, p.value]));
 return {day: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`};
};
const nextDay = day => new Date(Date.parse(day + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
export const INITIATIVE_INTRODUCTION = "Hi Levi, I'm KeythChat, an AI assistant. Your dad, Keyth, asked me to introduce myself and help you get started with Initiative. A little encouragement, one small step, at your pace. You can message anytime; replies may take time. What would you like to make easier? Reply STOP to pause.";
const seeds = id => id === 'levi' ? [
 {id: 'seed-driving', title: "Get a Florida driver's license", nextStep: 'Check what documents and driving requirements are already complete.'},
 {id: 'seed-education', title: 'Explore school, training and benefits', nextStep: 'Pick one program or type of work worth exploring.'},
 {id: 'seed-routine', title: 'Build a routine that helps', nextStep: 'Choose one small habit that fits an ordinary day.'}
].map(g => ({...g, status: 'exploring', source: 'owner-seed', why: '', when: ''})) : [];
function profile(data, id) {
 return data.initiative?.profiles?.[id] || {id, goals: seeds(id), logs: [], network: [], networkVersion: 0, acknowledgments: [], operations: [], routine: {enabled: false, version: 0, time: '10:00', timezone: 'America/Chicago', startsOn: null}};
}
function put(data, id, p) {
 data.initiative = {...data.initiative, profiles: {...data.initiative?.profiles, [id]: p}};
}
export function dailyWindowOpen(data, now) {
 const routine = profile(data, 'levi').routine, today = local(now);
 return Boolean(routine.enabled && routine.startsOn && today.day >= routine.startsOn && today.time >= routine.time && today.time < '20:00' && hasInitiativeSmsConsent(data));
}
export function coachingView(data, id, now) {
 id = profileId(id); const p = profile(data, id);
 return {...p, id, today: local(now), accountVisibility: 'Keyth and his authorized operators can see records saved in this account.',
  network: p.network.map(n => ({...n, contact: data.contacts[n.contactId] || null})),
  availableNetwork: Object.entries(data.contacts).filter(([key, c]) => ['keyth', 'timmy'].includes(key) || c.initiativeProfile === id).map(([contactId, c]) => ({contactId, name: c.name, ready: Boolean(c.smsConsent && c.phone)})),
  smsAuthorized: id === 'levi' && hasInitiativeSmsConsent(data), scheduling: 'Delivery depends on the connected routine runner. The delivery log shows what was actually sent.'};
}
export function createInitiativeCoaching({store, deliveries, clock = Date.now}) {
 async function prepare(input) {
  const id = profileId(input.profileId), current = await store.read(), p = profile(current.data, id), now = clock(), today = local(now);
  if (!['work', 'gemini', INITIATIVE_SERVICE_RUNTIME].includes(input.runtime)) fail(400, 'delivery_runtime_required');
  if (id !== 'levi' || !p.routine.enabled || !hasInitiativeSmsConsent(current.data)) return {prepared: false, reason: 'paused-or-not-authorized'};
  if (today.day < p.routine.startsOn || today.time < p.routine.time || today.time >= '20:00') return {prepared: false, reason: 'not-due'};
  const taskId = 'initiative-daily-' + id + '-' + today.day;
  const existing = current.data.initiative?.deliveryTasks?.find(t => t.id === taskId);
  if (existing) return {prepared: true, idempotent: true, task: {...existing, status: deliveryState(current.data, existing, now)}};
  const prompts = [
   'Hey Levi, KeythChat here. How is your day going? We can talk about whatever is on your mind.',
   'Hey Levi. Anything you are looking forward to, or would like a hand with? - KeythChat',
   'Hey Levi, want to talk about school, getting your Florida ID, or something else entirely? Your call. - KeythChat',
   'Hey Levi. Is there something you would enjoy getting out to do this week? We can think of ideas together. - KeythChat',
   'Checking in, Levi. How have you been feeling lately? I am here to talk things through at your pace. - KeythChat',
   'Hey Levi, anything good lately, big or small? I would be glad to hear about it. - KeythChat',
   'KeythChat here, Levi. What would you like to talk about today? Replies may take time.',
   'Hey Levi. Any hobby, activity or place you would like to try? It can be a simple way to meet people who enjoy the same things. - KeythChat',
   'Hey Levi, how is your week shaping up? We can chat, explore an idea or make a plan if you want. - KeythChat'
  ];
  const introduction = !current.data.messages.some(message => message.direction === 'outgoing' && message.subject === 'Initiative introduction' &&
   message.receipts?.some(receipt => receipt.recipient === 'levi' && receipt.channel === 'sms' && (receipt.id || !['REJECTED', 'FAILED'].includes(receipt.status))));
  const text = introduction ? INITIATIVE_INTRODUCTION : prompts[Math.floor(Date.parse(today.day + 'T12:00:00Z') / 86400000) % prompts.length] + ' Reply STOP to pause.';
  let end = Math.floor(now / 3600000) * 3600000;
  do { end += 3600000; } while (local(end).day === today.day && local(end).time < '20:00');
  const result = await deliveries.command({action: 'create', id: taskId, runtime: input.runtime, recipients: ['levi'], testOnly: false,
   subject: introduction ? 'Initiative introduction' : 'Initiative daily check-in', text, dueAt: new Date(now).toISOString(), expiresAt: new Date(end).toISOString()});
  return {prepared: true, task: result.tasks.find(t => t.id === taskId)};
 }
 async function command(input) {
  if (input.action === 'prepare-daily') return prepare(input);
  const id = profileId(input.profileId);
  if (!idPattern.test(input.id || '')) fail(400, 'invalid_initiative_operation');
  if (!sources.has(input.source)) fail(400, 'initiative_source_required');
  const now = clock(), at = new Date(now).toISOString(), fingerprint = hash(input);
  const result = await store.update(data => {
   const p = structuredClone(profile(data, id)), previous = p.operations.find(o => o.id === input.id);
   if (previous) { if (previous.fingerprint !== fingerprint) fail(409, 'initiative_operation_conflict'); return null; }
   if (p.operations.length >= 2000) fail(413, 'initiative_archive_required');
   if (input.action === 'goal') {
    const goal = {id: clean(input.goalId || input.id, 80), title: clean(input.title, 160), why: clean(input.why || ''), nextStep: clean(input.nextStep || '', 500), when: clean(input.when || '', 200), status: input.status, source: input.source, updatedAt: at};
    if (!goal.title || !['exploring', 'active', 'paused', 'done'].includes(goal.status) || input.source === 'owner-seed' && ['active', 'done'].includes(goal.status)) fail(400, 'invalid_initiative_goal');
    const index = p.goals.findIndex(g => g.id === goal.id);
    if (index >= 0 && input.expectedVersion !== (p.goals[index].version || 0)) fail(409, 'initiative_goal_changed');
    goal.version = index < 0 ? 1 : (p.goals[index].version || 0) + 1;
    if (index < 0) { if (p.goals.length >= 50) fail(413, 'initiative_goal_limit'); p.goals.push(goal); } else p.goals[index] = goal;
   } else if (input.action === 'log') {
    if (input.source === 'owner-seed') fail(400, 'reported_entry_source_required');
    const occurredAt = new Date(input.occurredAt);
    if (!Number.isFinite(occurredAt.getTime()) || occurredAt.getTime() > now + 300000) fail(400, 'invalid_initiative_log_time');
    const entry = {id: input.id, occurredAt: occurredAt.toISOString(), savedAt: at, source: input.source, note: clean(input.note || '', 2000)};
    for (const name of ['symptoms', 'mood']) if (input[name]) entry[name] = clean(input[name], 1000);
    if (input.weight !== '' && input.weight !== undefined && input.weight !== null) {
     const weight = Number(input.weight); if (!(weight > 0 && weight <= 1500) || !['lb', 'kg'].includes(input.weightUnit)) fail(400, 'invalid_initiative_weight');
     entry.weight = {value: weight, unit: input.weightUnit};
    }
    if (input.doseAmount !== '' && input.doseAmount !== undefined && input.doseAmount !== null) {
     const amount = Number(input.doseAmount); if (!(amount > 0 && amount <= 100000) || !['mg', 'mcg', 'mL', 'units'].includes(input.doseUnit)) fail(400, 'invalid_initiative_dose');
     entry.actualDoseTaken = {amount, unit: input.doseUnit};
    }
    if (!entry.note && !entry.symptoms && !entry.mood && !entry.weight && !entry.actualDoseTaken) fail(400, 'initiative_log_empty');
    if (p.logs.length >= 1000) fail(413, 'initiative_log_archive_required'); p.logs.push(entry);
   } else if (input.action === 'routine') {
    if (id !== 'levi') fail(400, 'profile_sms_not_configured');
    if (typeof input.enabled !== 'boolean' || !/^([01][0-9]|19):[0-5][0-9]$/.test(input.time || '') || input.time < '08:00') fail(400, 'invalid_initiative_routine');
    if (input.enabled && !hasInitiativeSmsConsent(data)) fail(409, 'recipient_sms_consent_required');
    if (input.expectedVersion !== (p.routine.version || 0)) fail(409, 'initiative_routine_changed');
    p.routine = {...p.routine, version: (p.routine.version || 0) + 1, enabled: input.enabled, time: input.time, timezone: 'America/Chicago', startsOn: input.enabled && !p.routine.enabled ? nextDay(local(now).day) : p.routine.startsOn, updatedAt: at, source: input.source};
   } else if (input.action === 'network') {
    if (id !== 'levi') fail(400, 'profile_sms_not_configured');
    if (input.source === 'owner-seed') fail(400, 'participant_network_request_required');
    if (input.expectedVersion !== (p.networkVersion || 0)) fail(409, 'initiative_network_changed');
    if (!Array.isArray(input.contacts) || input.contacts.length > 3) fail(400, 'initiative_network_limit');
    p.network = input.contacts.map(n => {
     if (!['keyth', 'timmy'].includes(n.contactId) && !/^initiative-net-[a-f0-9]{24}$/.test(n.contactId || '') || n.willing !== true || !data.contacts[n.contactId]?.phone || !data.contacts[n.contactId]?.smsConsent) fail(400, 'network_recipient_not_ready');
     return {contactId: n.contactId, source: input.source, agreedAt: at};
    });
    if (new Set(p.network.map(n => n.contactId)).size !== p.network.length) fail(400, 'duplicate_network_recipient');
    p.networkVersion = (p.networkVersion || 0) + 1;
   } else if (input.action === 'network-contact') {
    if (id !== 'levi' || input.source === 'owner-seed' || input.willing !== true) fail(400, 'network_recipient_agreement_required');
    const name = clean(input.name, 100); let phone = clean(input.phone, 30).replace(/[\s().-]/g, '');
    if (/^[0-9]{10}$/.test(phone)) phone = '+1' + phone; else if (/^1[0-9]{10}$/.test(phone)) phone = '+' + phone;
    if (!name || !/^\+[1-9][0-9]{7,14}$/.test(phone)) fail(400, 'network_contact_invalid');
    if (Object.values(data.contacts).some(c => c.phone === phone)) fail(400, 'duplicate_phone');
    const contactId = 'initiative-net-' + hash([id, phone]).slice(0, 24);
    if (p.network.length >= 3) fail(400, 'initiative_network_limit');
    data.contacts[contactId] = {name, phone, email: '', smsConsent: true, initiativeProfile: id, agreement: {source: input.source, at, scope: 'requested-urgent-network-notices', version: 'initiative-network-r1', evidence: 'reported-contact-agreement', text: 'This person has agreed to receive my requested urgent network notices at this number.'}};
    p.network.push({contactId, source: input.source, agreedAt: at});
    p.networkVersion = (p.networkVersion || 0) + 1;
   } else if (input.action === 'acknowledge') {
    if (id !== 'levi' || !input.taskId?.startsWith('initiative-urgent-') || !data.initiative?.deliveryTasks?.some(t => t.id === input.taskId)) fail(400, 'network_task_required');
    const who = clean(input.who, 100); if (!who || input.source === 'owner-seed') fail(400, 'reported_acknowledgment_required');
    p.acknowledgments.push({id: input.id, taskId: input.taskId, who, note: clean(input.note || '', 1000), at, source: input.source, evidence: 'reported-human-acknowledgment'});
   } else fail(400, 'invalid_initiative_action');
   p.operations.push({id: input.id, fingerprint, action: input.action, at}); put(data, id, p); return data;
  });
  return {profile: coachingView(result.data, id, now), rev: result.rev, saved: true};
 }
 async function urgent(input) {
  const testRequest = input.testOnly === true && input.source === 'owner-authorized-test';
  if (input.profileId !== 'levi' || !idPattern.test(input.id || '') || (!testRequest && (!sources.has(input.source) || input.source === 'owner-seed')) || input.testOnly === true && !testRequest) fail(400, 'participant_network_request_required');
  const current = await store.read(), p = profile(current.data, 'levi');
  if (!hasInitiativeSmsConsent(current.data)) fail(409, 'recipient_sms_consent_required');
  const text = clean(input.text, 350), location = clean(input.location || '', 150);
  if (!text) fail(400, 'urgent_message_required');
  const recipients = input.testOnly === true ? ['keyth'] : p.network.map(n => n.contactId);
  if (!recipients.length) fail(400, 'initiative_network_not_configured');
  const taskId = 'initiative-urgent-' + hash(input.id).slice(0, 32), existing = current.data.initiative?.deliveryTasks?.find(t => t.id === taskId);
  const previous = current.data.initiative?.deliveryTasks?.filter(t => t.id.startsWith('initiative-urgent-') && t.request?.operationId).at(-1);
  if (!existing && previous && (input.previousTaskId !== previous.id || !['ACCEPTED', 'DELIVERED', 'FAILED', 'CANCELLED', 'EXPIRED'].includes(deliveryState(current.data, previous, clock())))) fail(409, 'network_previous_request_reconcile');
  const body = (testRequest ? 'Initiative TEST to Keyth only: ' : 'Initiative urgent message from Levi: ') + text + (location ? '\nLocation supplied for this request: ' + location : '');
  let task = existing;
  if (!task) {
   const created = await deliveries.command({action: 'create', id: taskId, runtime: input.runtime, recipients, testOnly: input.testOnly === true, previousTaskId: input.previousTaskId,
    text: body, subject: 'Initiative urgent network message', dueAt: new Date(clock()).toISOString(), request: {source: input.source, operationId: input.id, locationSource: location ? 'supplied-for-this-request' : null, requestAt: new Date(clock()).toISOString()}});
   task = created.tasks.find(t => t.id === taskId);
  } else if (task.text !== body || task.testOnly !== (input.testOnly === true)) fail(409, 'initiative_operation_conflict');
  const latest = await store.read(), status = deliveryState(latest.data, task, clock());
  if (status !== 'READY' && status !== 'MISSED') return {tasks: deliveryView(latest.data, clock()), reason: status};
  const claimed = await deliveries.command({action: 'claim', id: taskId, runtime: input.runtime});
  return deliveries.command({action: 'deliver', id: taskId, runtime: input.runtime, claimId: claimed.task.lease.id});
 }
 return {command, urgent};
}
