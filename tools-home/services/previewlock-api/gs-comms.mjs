import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {CommandError, fail, readJson, json, stable} from './gs-command.mjs';
import {normalizeMail, GmailError, GS_MAILBOX} from './gs-gmail.mjs';
import {createCommunicationsStore} from './gs-comms-store.mjs';
import {createClickSend, SmsError, smsSegments} from './gs-comms-clicksend.mjs';
import {createTextbelt} from './gs-comms-textbelt.mjs';
import {createTextbeltInbound, replyInbox} from './gs-comms-inbound.mjs';
import {createInitiativeDelivery, deliveryView} from './gs-initiative-delivery.mjs';
import {createInitiativeCoaching, coachingView, dailyWindowOpen} from './gs-initiative-coaching.mjs';
import {creditBinding, observeCredits, creditsView, recordCreditPurchase} from './gs-sms-credits.mjs';
import {initiativeView, authorizeInitiative, pauseInitiative, hasInitiativeSmsConsent} from './gs-initiative.mjs';
const phonePattern = /^\+[1-9][0-9]{7,14}$/;
const messagePattern = /^[a-zA-Z0-9_-]{16,80}$/;
const digest = value => createHash('sha256').update(stable(value)).digest('hex');
const at = () => new Date().toISOString();
const cleanPhone = value => String(value || '').replace(/[\s().-]/g, '');
function contactPhone(value) {
 const phone = cleanPhone(value);
 // This personal U.S. app also accepts the ordinary 10-digit display form.
 if (/^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(phone)) return '+1' + phone;
 if (/^1[2-9][0-9]{2}[2-9][0-9]{6}$/.test(phone)) return '+' + phone;
 return phone;
}
const emailPattern = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,63}$/;
const providerName = sms => sms.provider || 'clicksend';
const providerState = row => String(row.status_code) === '201' ? 'DELIVERED' : String(row.status_code) === '300' ? 'ACCEPTED' :
 String(row.status_code) === '301' || /^(failed|cancelled|cancelledafterreview|undelivered|rejected)$/i.test(row.status || '') ? 'FAILED' : 'ACCEPTED';
const safeSms = sms => ({provider: providerName(sms), username: sms.username || '', from: sms.from || '', enabled: sms.enabled === true,
 emailGateway: sms.emailGateway === true, credentialsSaved: Boolean(sms.apiKey), verifiedAt: sms.verifiedAt || null,
 repliesConnected: providerName(sms) === 'textbelt' && Boolean(sms.apiKey)});
const safeView = (data, before = data.messages.length) => ({schema: data.schema, contacts: data.contacts, sms: safeSms(data.sms),
 messages: data.messages.slice(Math.max(0, before - 100), before).reverse(), nextBefore: before > 100 ? before - 100 : null});

const receiptTarget = receipt => stable([receipt.recipient, receipt.channel, receipt.destination]);
const receiptIdentity = receipt => digest(Object.fromEntries(['channel', 'provider', 'id', 'purpose', 'recipient', 'destination', 'operationId', 'actor']
 .map(key => [key, receipt[key] ?? null])));
function receiptMessageBinding(message) {
 const {receipts, ...immutable} = message;
 return digest(immutable);
}
const receiptStrength = {SENDING: 0, UNKNOWN: 1, REJECTED: 2, ACCEPTED: 3, FAILED: 4, DELIVERED: 5, SAVED: 5};
function mergeSendReceipt(current, outcome) {
 const idConflict = current.id && outcome.id && (current.id !== outcome.id ||
  (current.provider && outcome.provider && current.provider !== outcome.provider));
 if (idConflict) {
  // A different native ID is different evidence, not a newer status for the existing ID.
  const snapshot = receipt => {
   const {receiptConflict, ...evidence} = structuredClone(receipt);
   if (evidence.error === 'provider_receipt_id_conflict') delete evidence.error;
   return evidence;
  };
  const observations = [...(current.receiptConflict?.observations || []), ...(outcome.receiptConflict?.observations || []),
   snapshot(current), snapshot(outcome)];
  const unique = new Map(observations.map(evidence => [stable(evidence), evidence]));
  return {...current, receiptConflict: {kind: 'provider_receipt_id_mismatch', observations: [...unique.values()]},
   error: 'provider_receipt_id_conflict'};
 }
 // Prefer the latest saved receipt at equal strength: sync may have added verified metadata.
 const currentWins = (receiptStrength[current.status] ?? -1) >= (receiptStrength[outcome.status] ?? -1);
 const strongest = currentWins ? current : outcome, weakest = currentWins ? outcome : current;
 const merged = {...weakest, ...strongest};
 if (['ACCEPTED', 'FAILED', 'DELIVERED', 'SAVED'].includes(strongest.status) && !strongest.error) delete merged.error;
 return merged;
}
function mergeSendReceipts(current, outcomes) {
 const remaining = new Map(outcomes.map(receipt => [receiptTarget(receipt), receipt]));
 if (remaining.size !== outcomes.length) fail(409, 'message_receipt_conflict');
 const merged = current.map(receipt => {
  const key = receiptTarget(receipt), outcome = remaining.get(key);
  if (!outcome) return receipt;
  remaining.delete(key); return mergeSendReceipt(receipt, outcome);
 });
 if (remaining.size) fail(409, 'message_receipt_conflict');
 return merged;
}

export function createCommunications({authenticate, getToken, gmail, env = process.env, request = fetch, clock = Date.now,
 store = createCommunicationsStore(getToken, {env, request}),
 smsProvider = settings => providerName(settings) === 'textbelt' ? createTextbelt(settings, request) : createClickSend(settings, request)} = {}) {
 let syncing = null, lastWebhook = 0;
 const deliveries = createInitiativeDelivery({store, dispatch: dispatchMessage, reconcile: syncSms, clock});
 const coaching = createInitiativeCoaching({store, deliveries, clock});
 const inbound = createTextbeltInbound({store, gmail, env, clock});
 async function syncTextbelt(current) {
  const sms = current.data.sms;
  if (!sms.apiKey) return {imported: 0, connected: false, provider: 'textbelt', repliesConnected: false};
  const provider = smsProvider(sms);
  let quota = null, quotaObservedAt = null;
  if (provider.quota) { try { quota = await provider.quota(); quotaObservedAt = new Date(clock()).toISOString(); } catch { /* Preserve the last observed balance as stale evidence. */ } }
  const pending = [...new Set(current.data.messages.flatMap(message => message.receipts || [])
   .filter(receipt => receipt.channel === 'sms' && receipt.provider === 'textbelt' && receipt.id &&
    ['SENDING', 'UNKNOWN', 'ACCEPTED'].includes(receipt.status)).map(receipt => receipt.id))].sort();
  const cursor = current.data.textbeltReceiptCursor || '';
  const ordered = [...pending.filter(id => id > cursor), ...pending.filter(id => id <= cursor)], updates = [];
  for (const id of ordered.slice(0, 20)) {
   try { updates.push(await provider.receipt(id)); } catch { /* Retain the last known evidence; never resend. */ }
  }
  await store.update(data => {
   if (providerName(data.sms) !== 'textbelt' || data.sms.apiKey !== sms.apiKey) fail(409, 'communications_reload_required');
   let changed = false;
   if (quota !== null) { observeCredits(data, quota, 'textbelt-quota', quotaObservedAt); changed = true; }
   for (const row of updates) for (const message of data.messages) for (const receipt of message.receipts || []) {
    if (receipt.channel !== 'sms' || receipt.provider !== 'textbelt' || receipt.id !== row.message_id ||
        ['DELIVERED', 'FAILED'].includes(receipt.status)) continue;
    if (receipt.status !== row.status || receipt.providerStatusCode !== row.providerStatusCode) {
     Object.assign(receipt, {status: row.status, providerStatusCode: row.providerStatusCode, verifiedAt: at()}); changed = true;
    }
   }
   if (ordered.length > 20) { data.textbeltReceiptCursor = ordered[19]; changed = true; }
   return changed ? data : null;
  });
  return {imported: 0, connected: true, provider: 'textbelt', repliesConnected: true,
   receiptsChecked: updates.length, receiptsUnconfirmed: Math.min(20, ordered.length) - updates.length};
 }
 async function syncSms(requiredProvider = null) {
  const current = await store.read(), sms = current.data.sms;
  if (requiredProvider && providerName(sms) !== requiredProvider) return {imported: 0, connected: false};
  if (providerName(sms) === 'textbelt') return syncTextbelt(current);
  if (!sms.username || !sms.apiKey || !sms.from) return {imported: 0, connected: false};
  const account = digest({username: sms.username, from: sms.from});
  const previous = current.data.smsSync?.account === account ? current.data.smsSync : null;
  const window = previous?.dateTo ? previous : {account, dateFrom: Math.max(0, (previous?.completedThrough || 0) - 60),
   dateTo: Math.floor(Date.now() / 1000), page: 1};
  const provider = smsProvider(sms), history = []; let more = false, page = window.page;
  for (let count = 0; count < 3; count++, page++) {
   const batch = await provider.history(page, window); history.push(...batch.messages); more = batch.hasMore;
   if (!more) break;
  }
  const pendingReceipts = current.data.messages.flatMap(message => message.receipts || [])
   .filter(receipt => receipt.channel === 'sms' && receipt.provider === 'clicksend' && receipt.id && receipt.status === 'ACCEPTED')
   .map(receipt => receipt.id).sort();
  const cursor = current.data.smsReceiptCursor || '', ordered = [...pendingReceipts.filter(id => id > cursor), ...pendingReceipts.filter(id => id <= cursor)];
  const deliveryUpdates = [];
  if (provider.receipt) for (const id of ordered.slice(0, 20)) {
   try { deliveryUpdates.push(await provider.receipt(id)); } catch { /* Retain uncertainty; never resend. */ }
  }
  let imported = 0;
  await store.update(data => {
   imported = 0; let changed = false;
   // Never import a history read made under a different account/number configuration.
   if (providerName(data.sms) !== 'clicksend' || data.sms.username !== sms.username || data.sms.apiKey !== sms.apiKey || data.sms.from !== sms.from ||
       stable(data.smsSync || null) !== stable(current.data.smsSync || null)) fail(409, 'communications_reload_required');
   for (const row of history) {
    if (row.direction === 'in' && cleanPhone(row.to) === sms.from && typeof row.body === 'string' && row.body.length <= 1600 && typeof row.message_id === 'string') {
     const entry = Object.entries(data.contacts).find(([, person]) => person.phone && person.phone === cleanPhone(row.from));
     if (!entry) continue;
     const id = 'clicksend-' + createHash('sha256').update(row.message_id).digest('hex');
     if (data.messages.some(message => message.id === id)) continue;
     const [recipient, contact] = entry;
     data.messages.push({id, direction: 'incoming', recipient, source: 'sms', text: row.body,
      subject: 'Text from ' + contact.name, at: Number.isFinite(Number(row.date)) && Number(row.date) > 0 ? new Date(Number(row.date) * 1000).toISOString() : at(),
      receivedAt: at(), providerId: row.message_id, instructionAuthority: false});
     if (/^(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT)$/i.test(row.body.trim())) contact.smsConsent = false;
     imported++; changed = true;
    }
    if (row.direction === 'out' && cleanPhone(row.from) === sms.from) {
     for (const message of data.messages) for (const receipt of message.receipts || []) {
      const identified = receipt.provider === 'clicksend' && receipt.id === row.message_id;
      const recovered = receipt.channel === 'sms' && (!receipt.provider || receipt.provider === 'clicksend') && ['SENDING', 'UNKNOWN'].includes(receipt.status) && row.custom_string === message.id &&
       cleanPhone(row.to) === receipt.destination && row.body === message.text && typeof row.message_id === 'string';
      const status = receipt.status === 'DELIVERED' ? 'DELIVERED' : providerState(row);
      if ((identified || recovered) && (receipt.status !== status || receipt.id !== row.message_id)) {
       Object.assign(receipt, {provider: 'clicksend', id: row.message_id, status, providerStatusCode: String(row.status_code || ''), verifiedAt: at()}); changed = true;
      }
     }
    }
   }
   for (const row of deliveryUpdates) for (const message of data.messages) for (const receipt of message.receipts || []) {
    if (receipt.provider !== 'clicksend' || receipt.id !== row.message_id || receipt.status === 'DELIVERED') continue;
    const status = providerState(row), code = String(row.status_code || '');
    if (receipt.status !== status || receipt.providerStatusCode !== code) {
     Object.assign(receipt, {status, providerStatusCode: code, verifiedAt: at()}); changed = true;
    }
   }
   if (ordered.length > 20) { data.smsReceiptCursor = ordered[19]; changed = true; }
   // Empty webhook hints must not invalidate the owner's settings/compose revision every few seconds.
   if (!changed && !more && !previous?.dateTo && window.dateTo - (previous?.completedThrough || 0) < 3600) return null;
   data.smsSync = more ? {...window, page} : {account, completedThrough: window.dateTo}; return data;
  });
  return {imported, connected: true, hasMore: more};
 }
 async function syncEmail() {
  if (!(await gmail.isConfigured())) return {imported: 0, connected: false};
  const snapshot = await store.read(), pageToken = snapshot.data.emailSyncPage || null;
  const list = await gmail.list('00', pageToken), messages = [];
  for (const item of list.messages) messages.push(await gmail.read('00', item.id));
  let imported = 0;
  await store.update(data => {
   imported = 0;
   if ((data.emailSyncPage || null) !== pageToken) fail(409, 'communications_reload_required');
   for (const message of messages) {
    const from = message.headers.find(header => header.name.toLowerCase() === 'from')?.value || '';
    const addresses = from.toLowerCase().match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+/g) || [];
    const contact = Object.entries(data.contacts).find(([, person]) => person.email && addresses.includes(person.email));
    if (!contact || data.messages.some(saved => saved.id === 'gmail-' + message.id)) continue;
    data.messages.push({id: 'gmail-' + message.id, direction: 'incoming', recipient: contact[0], source: 'email',
     text: (message.bodies.find(body => body.mimeType === 'text/plain')?.text || message.snippet).slice(0, 12000),
     subject: (message.headers.find(header => header.name.toLowerCase() === 'subject')?.value || 'Email').slice(0, 300),
     at: Number.isFinite(Number(message.internalDate)) && Number(message.internalDate) > 0 ? new Date(Number(message.internalDate)).toISOString() : at(),
     receivedAt: at(), providerId: message.id, instructionAuthority: false}); imported++;
   }
   data.emailSyncPage = list.nextPageToken || null;
   return imported || pageToken !== data.emailSyncPage ? data : null;
  });
  return {imported, connected: true, hasMore: Boolean(list.nextPageToken)};
 }
 async function refreshSmsReceipts(input) {
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(input.id || '') || Object.keys(input).some(key => !['id', 'rev'].includes(key))) fail(400, 'invalid_receipt_refresh_id');
  const current = await store.read(), prior = current.data.receiptRefreshes?.[input.id];
  if (prior?.status === 'COMPLETE') return {idempotent: true, ...prior.result};
  if (prior) return {idempotent: true, providerReadUnconfirmed: true, retryAllowed: false};
  if (input.rev !== current.rev) fail(409, 'communications_reload_required');
  const snapshots = current.data.messages.flatMap(message => (message.receipts || []).map((receipt, index) => ({messageId: message.id, index, receipt,
   messageBinding: receiptMessageBinding(message), messageActor: message.actor ?? null, receiptIdentity: receiptIdentity(receipt)})))
   .filter(row => row.receipt.channel === 'sms' && ['SENDING', 'UNKNOWN', 'ACCEPTED'].includes(row.receipt.status))
   .map(row => ({...row, receipt: structuredClone(row.receipt)}));
  const reserved = structuredClone(current.data); reserved.receiptRefreshes ||= {};
  reserved.receiptRefreshes[input.id] = {status: 'READING', actor: 'owner', intentAt: at(), snapshots,
   scope: 'Provider status/history reads only. No sending, email sync or reply relay drain.'};
  await store.save(reserved, current.rev); // Preserve original UNKNOWN history before any status transition.
  let observed = null;
  try { observed = await syncSms(); } catch { /* Original receipts and read intent remain available; never resend. */ }
  const saved = await store.update(data => {
   const operation = data.receiptRefreshes?.[input.id];
   if (!operation || operation.status !== 'READING') fail(409, 'communications_reload_required');
   const observations = operation.snapshots.map(row => {
    const messages = data.messages.filter(message => message.id === row.messageId && receiptMessageBinding(message) === row.messageBinding);
    const identified = typeof row.receipt.id === 'string' && Boolean(row.receipt.id) && typeof row.receipt.provider === 'string' && Boolean(row.receipt.provider);
    const matches = messages.length === 1 ? (messages[0].receipts || []).filter(receipt => receiptIdentity(receipt) === row.receiptIdentity) : [];
    const same = identified && matches.length === 1;
    return {messageId: row.messageId, index: row.index, messageBinding: row.messageBinding, messageActor: row.messageActor,
     before: row.receipt, after: same ? structuredClone(matches[0]) : null,
     ...(!same ? {unresolvedReason: !identified ? 'native_identity_missing' : messages.length !== 1 ? 'message_identity_changed' : 'receipt_identity_changed'} : {})};
   });
   const result = {providerReadConfirmed: Boolean(observed?.connected), receiptsChecked: observed?.receiptsChecked ?? null,
    remainingUncertain: observations.filter(row => !row.after || ['SENDING', 'UNKNOWN', 'ACCEPTED'].includes(row.after.status)).length,
    withoutProviderId: observations.filter(row => !row.before.id).length, retryAllowed: false, messagesSent: 0, emailRelaysSent: 0};
   Object.assign(operation, {status: 'COMPLETE', completedAt: at(), observations, result}); return data;
  });
  return {persisted: true, ...saved.data.receiptRefreshes[input.id].result};
 }
 async function dispatchMessage(input, cloud = false) {
   if (!messagePattern.test(input.id || '') || typeof input.text !== 'string' || !input.text.trim() || input.text.length > 12000 || input.text.includes('\0')) fail(400, 'invalid_message');
   const subject = input.subject || 'GS message';
   if (typeof subject !== 'string' || !subject.trim() || subject.length > 300 || /[\r\n\0]/.test(subject)) fail(400, 'invalid_subject');
   const recipients = [...new Set(input.recipients || [])], channels = [...new Set(input.channels || [])].sort();
   if (!recipients.length || recipients.length > 3 || recipients.some(id => !['keyth', 'timmy', 'levi'].includes(id) && !/^initiative-net-[a-f0-9]{24}$/.test(id)) ||
       !channels.length || channels.some(channel => !['inapp', 'email', 'sms', 'smtp'].includes(channel)) ||
       (channels.includes('sms') && channels.includes('smtp'))) fail(400, 'invalid_message_route');
   if (cloud && (channels.length !== 1 || channels[0] !== 'inapp')) fail(403, 'cloud_events_are_inapp_only');
   const payload = {recipients, channels, subject, text: input.text}, fingerprint = digest(payload), current = await store.read();
   const prior = current.data.messages.find(message => message.id === input.id);
   if (prior) {
    if (prior.fingerprint !== fingerprint) fail(409, 'message_id_conflict');
    return {status: 200, body: {message: prior, idempotent: true, retryAllowed: false}};
   }
   if (input.rev !== current.rev) fail(409, 'communications_reload_required');
   const initiativeTask = current.data.initiative?.deliveryTasks?.find(t => t.messageId === input.id);
   if (initiativeTask?.expiresAt && Date.parse(initiativeTask.expiresAt) <= clock()) fail(409, 'delivery_expired');
   if (initiativeTask?.id.startsWith('initiative-daily-') && !dailyWindowOpen(current.data, clock())) fail(409, 'daily_checkin_paused_or_not_due');
   if (initiativeTask?.request && !initiativeTask.testOnly && recipients.some(id => !current.data.initiative?.profiles?.levi?.network?.some(n => n.contactId === id))) fail(409, 'initiative_network_changed');
   if (initiativeTask?.request && current.data.initiative?.profiles?.levi?.acknowledgments?.some(a => a.taskId === initiativeTask.id)) fail(409, 'network_already_acknowledged');
   const data = structuredClone(current.data), receipts = [];
   for (const recipient of recipients) for (const channel of channels) {
    const person = data.contacts[recipient];
    if (!person) fail(400, 'recipient_not_configured');
    if (recipient.startsWith('initiative-net-') && !data.initiative?.profiles?.levi?.network?.some(n => n.contactId === recipient)) fail(400, 'network_recipient_not_ready');
    if (channel === 'email' && !person.email) fail(400, 'recipient_email_required');
    if (['sms', 'smtp'].includes(channel) && (!person.phone || !person.smsConsent)) fail(400, 'recipient_sms_consent_required');
    if (['sms', 'smtp'].includes(channel) && recipient === 'levi' && !hasInitiativeSmsConsent(data)) fail(400, 'recipient_sms_consent_required');
    if (['sms', 'smtp'].includes(channel) && smsSegments(channel === 'smtp' ? subject + '\n' + input.text : input.text).segments > 3) fail(400, 'sms_exceeds_three_segments');
    if (channel === 'sms' && (!data.sms.enabled || !data.sms.apiKey ||
        (providerName(data.sms) === 'clicksend' && (!data.sms.from || !data.sms.username)))) fail(409, 'sms_not_enabled');
    if (channel === 'smtp' && (providerName(data.sms) !== 'clicksend' || !data.sms.emailGateway)) fail(409, 'email_to_sms_not_enabled');
    if (['smtp', 'email'].includes(channel) && !(await gmail.isConfigured())) fail(409, 'email_not_connected');
    receipts.push({recipient, channel, destination: channel === 'email' ? person.email : ['sms', 'smtp'].includes(channel) ? person.phone : person.name,
     status: channel === 'inapp' ? 'SAVED' : 'SENDING', ...(channel === 'sms' ? {provider: providerName(data.sms),
      ...(providerName(data.sms) === 'textbelt' ? {repliesEnabled: true} : {})} : {})});
   }
   const message = {id: input.id, ...payload, fingerprint, direction: cloud ? 'cloud' : 'outgoing',
    at: at(), receipts, instructionAuthority: false};
   data.messages.push(message);
   await store.save(data, current.rev); // Reserve all external sends durably before the first provider call.
   for (let index = 0; index < receipts.length; index++) {
    const receipt = receipts[index]; if (receipt.channel === 'inapp') continue;
    try {
     if (['sms', 'smtp'].includes(receipt.channel)) {
      const latest = await store.read();
      if (!latest.data.contacts[receipt.recipient]?.smsConsent || latest.data.contacts[receipt.recipient]?.phone !== receipt.destination || receipt.recipient === 'levi' && !hasInitiativeSmsConsent(latest.data)) throw new SmsError('recipient_sms_consent_required');
      if (initiativeTask?.id.startsWith('initiative-daily-') && !dailyWindowOpen(latest.data, clock())) throw new SmsError('daily_checkin_paused_or_not_due');
      if (initiativeTask?.expiresAt && Date.parse(initiativeTask.expiresAt) <= clock()) throw new SmsError('delivery_expired');
      if ((receipt.recipient.startsWith('initiative-net-') || initiativeTask?.request && !initiativeTask.testOnly) && !latest.data.initiative?.profiles?.levi?.network?.some(n => n.contactId === receipt.recipient)) throw new SmsError('initiative_network_changed');
      if (initiativeTask?.request && latest.data.initiative?.profiles?.levi?.acknowledgments?.some(a => a.taskId === initiativeTask.id)) throw new SmsError('network_already_acknowledged');
     }
     if (receipt.channel === 'sms') {
      const outcome = await smsProvider(data.sms).send(receipt.destination, message.text, message.id);
      Object.assign(receipt, outcome, Number.isSafeInteger(outcome.quotaRemaining) ? {quotaObservedAt: new Date(clock()).toISOString()} : {});
     }
     else {
      const to = receipt.channel === 'smtp' ? receipt.destination + '@sms.clicksend.com' : receipt.destination;
      const mail = normalizeMail({to: [to], subject: message.subject, text: message.text}, '00');
      Object.assign(receipt, await gmail.send(mail, 'comms-' + message.id + '-' + index));
      if (receipt.channel === 'smtp') receipt.gateway = 'clicksend'; // Gmail acceptance does not establish SMS delivery.
     }
    } catch (error) {
     const known = error instanceof SmsError || error instanceof GmailError;
     Object.assign(receipt, {status: known && !error.uncertain ? 'REJECTED' : 'UNKNOWN', error: known ? error.message : 'delivery_unknown'});
     if (error instanceof SmsError && receipt.provider === 'textbelt') {
      if (typeof error.providerReason === 'string') receipt.providerReason = error.providerReason;
      if (error.providerReasonCode === 'textbelt_url_permission_required') receipt.providerReasonCode = error.providerReasonCode;
      if (Number.isInteger(error.providerHttpStatus)) receipt.providerHttpStatus = error.providerHttpStatus;
     }
    }
   }
   let persisted;
   try {
    persisted = await store.update(latest => {
     const saved = latest.messages.find(item => item.id === message.id);
     if (!saved || saved.fingerprint !== fingerprint) fail(409, 'message_receipt_conflict');
     saved.receipts = mergeSendReceipts(saved.receipts, receipts);
     if (creditBinding(latest.sms) === creditBinding(data.sms)) {
      const observation = receipts.findLast(receipt => Number.isSafeInteger(receipt.quotaRemaining));
      if (observation) observeCredits(latest, observation.quotaRemaining, 'textbelt-send-response', observation.quotaObservedAt);
     }
     return latest;
    });
   } catch { return {status: 502, body: {error: 'communications_receipt_not_persisted', message, retryAllowed: false}}; }
   const saved = persisted.data.messages.find(item => item.id === message.id);
   return {status: 200, body: {message: saved, persisted: true, retryAllowed: false}};
 }
 async function route(req, res, url) {
  const files = {'/command/messages/': ['communications.html', 'text/html; charset=utf-8'],
   '/command/messages/app.mjs': ['communications.mjs', 'text/javascript; charset=utf-8'],
   '/command/messages/mail.mjs': ['owner-mail.mjs', 'text/javascript; charset=utf-8'],
   '/command/messages/mail-watch.mjs': ['mail-watch.mjs', 'text/javascript; charset=utf-8'],
   '/command/messages/style.css': ['communications.css', 'text/css; charset=utf-8'],
   '/command/messages/key/': ['communications-key.html', 'text/html; charset=utf-8'],
   '/command/messages/key.mjs': ['communications-key.mjs', 'text/javascript; charset=utf-8'],
   '/command/initiative/': ['initiative.html', 'text/html; charset=utf-8'],
   '/command/initiative/app.mjs': ['initiative.mjs', 'text/javascript; charset=utf-8']};
  if (Object.hasOwn(files, url.pathname) && ['GET', 'HEAD'].includes(req.method)) {
   const [name, type] = files[url.pathname], body = await readFile(new URL('../../tools/command-center/' + name, import.meta.url));
   res.writeHead(200, {'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"});
   res.end(req.method === 'HEAD' ? undefined : body); return true;
  }
  if (!url.pathname.startsWith('/api/gs-comms')) return false;
  try {
   if (url.pathname === '/api/gs-comms/textbelt-reply' && req.method === 'POST')
    return json(res, 200, await inbound.receive(req));
   // The public callback is only a refresh hint. Its message content is never trusted or saved.
   if (url.pathname === '/api/gs-comms/clicksend' && req.method === 'POST') {
    if (Date.now() - lastWebhook < 15000) return json(res, 429, {error: 'refresh_rate_limited'});
    lastWebhook = Date.now(); let size = 0;
    for await (const chunk of req) { size += chunk.length; if (size > 8192) fail(413, 'request_too_large'); }
    syncing ||= syncSms('clicksend').finally(() => { syncing = null; }); await syncing;
    return json(res, 200, {accepted: true});
   }
   const actor = authenticate?.(req);
   if (!actor) return json(res, 401, {error: 'unauthorized'});
   if (actor.kind !== 'owner') return json(res, 403, {error: 'owner_communications_required'});
   if (url.pathname === '/api/gs-comms/credits' && req.method === 'GET') {
    const current = await store.read(); return json(res, 200, {credits: creditsView(current.data), rev: current.rev});
   }
   if (url.pathname === '/api/gs-comms/initiative/tasks' && req.method === 'GET') {
    const current = await store.read(); return json(res, 200, {tasks: deliveryView(current.data, clock()), rev: current.rev});
   }
   if (url.pathname === '/api/gs-comms/initiative/profile' && req.method === 'GET') {
    const current = await store.read(); return json(res, 200, {profile: coachingView(current.data, url.searchParams.get('id') || 'levi', clock()), rev: current.rev});
   }
   if (url.pathname === '/api/gs-comms/initiative' && req.method === 'GET') {
    const current = await store.read();
    return json(res, 200, {initiative: initiativeView(current.data), rev: current.rev, version: 1});
   }
   if (url.pathname === '/api/gs-comms/key' && req.method === 'GET') {
    const current = await store.read(); return json(res, 200, {sms: safeSms(current.data.sms), rev: current.rev});
   }
   if (url.pathname === '/api/gs-comms' && req.method === 'GET') {
    const current = await store.read();
    const before = url.searchParams.has('before') ? Number(url.searchParams.get('before')) : current.data.messages.length;
    if (!Number.isSafeInteger(before) || before < 0 || before > current.data.messages.length) fail(400, 'invalid_message_page');
    return json(res, 200, {...safeView(current.data, before), rev: current.rev, mailbox: GS_MAILBOX,
     emailConnected: await gmail.isConfigured(), cloudEvents: 'owner-authenticated', version: 1.7,
     replyRouting: {mode: 'email-preferred', relayConfigured: Boolean(replyInbox(env)), monitorExecution: 'external-event-watch'}});
   }
   if (req.method !== 'POST') return json(res, 405, {error: 'method_not_allowed'});
   const input = await readJson(req, 24000);
   if (url.pathname === '/api/gs-comms/receipts/refresh') return json(res, 200, await refreshSmsReceipts(input));
   if (url.pathname === '/api/gs-comms/credits/purchase') {
    const saved = await store.update(data => recordCreditPurchase(data, input, new Date(clock()).toISOString()) ? data : null);
    return json(res, 200, {credits: creditsView(saved.data), rev: saved.rev, saved: true});
   }
   if (url.pathname === '/api/gs-comms/credits/refresh') {
    const current = await store.read();
    if (providerName(current.data.sms) !== 'textbelt' || !current.data.sms.apiKey) fail(409, 'textbelt_account_not_connected');
    const binding = creditBinding(current.data.sms), quota = await smsProvider(current.data.sms).quota(), observedAt = new Date(clock()).toISOString();
    const saved = await store.update(data => {
     if (creditBinding(data.sms) !== binding) fail(409, 'communications_reload_required');
     observeCredits(data, quota, 'textbelt-quota', observedAt); return data;
    });
    return json(res, 200, {credits: creditsView(saved.data), rev: saved.rev});
   }
   if (url.pathname === '/api/gs-comms/initiative/tasks') return json(res, 200, await deliveries.command(input));
   if (url.pathname === '/api/gs-comms/initiative/profile') return json(res, 200, await coaching.command(input));
   if (url.pathname === '/api/gs-comms/initiative/urgent') return json(res, 200, await coaching.urgent(input));
   if (url.pathname === '/api/gs-comms/initiative/authorize') {
    const current = await store.read(), data = structuredClone(current.data), phone = contactPhone(input.phone);
    if (!phonePattern.test(phone)) fail(400, 'participant_phone_invalid');
    const result = authorizeInitiative(data, input, phone, new Date(clock()).toISOString());
    if (!result.changed) return json(res, 200, {initiative: initiativeView(current.data), rev: current.rev, idempotent: true});
    if (input.rev !== current.rev) fail(409, 'communications_reload_required');
    const rev = await store.save(data, current.rev);
    return json(res, 200, {initiative: initiativeView(data), rev, saved: true, readbackVerified: true});
   }
   if (url.pathname === '/api/gs-comms/initiative/pause') {
    const current = await store.read(), data = structuredClone(current.data);
    if (input.rev !== current.rev) fail(409, 'communications_reload_required');
    const changed = pauseInitiative(data, input, new Date(clock()).toISOString());
    const rev = changed ? await store.save(data, current.rev) : current.rev;
    return json(res, 200, {initiative: initiativeView(data), rev, saved: true});
   }
   if (url.pathname === '/api/gs-comms/key') {
    const current = await store.read(); if (input.rev !== current.rev) fail(409, 'communications_reload_required');
    const data = structuredClone(current.data), selectedProvider = input.provider;
    if (!['clicksend', 'textbelt'].includes(selectedProvider)) fail(400, 'invalid_sms_provider');
    if (data.sms.apiKey && input.replace !== true) fail(409, 'key_replace_required');
    if (typeof input.apiKey !== 'string' || !input.apiKey.trim() || input.apiKey.length > 512 || /[\r\n\0]/.test(input.apiKey)) fail(400, 'invalid_sms_credentials');
    const apiKey = input.apiKey.trim(), sameProvider = selectedProvider === providerName(data.sms);
    const username = selectedProvider === 'textbelt' ? '' : String(input.username ?? (sameProvider ? data.sms.username : '')).trim();
    const from = selectedProvider === 'textbelt' ? '' : contactPhone(input.from ?? (sameProvider ? data.sms.from : ''));
    if (username.length > 254 || /[\r\n:]/.test(username)) fail(400, 'invalid_sms_credentials');
    if (selectedProvider === 'clicksend' && !username) fail(400, 'sms_credentials_required');
    if (from && !phonePattern.test(from)) fail(400, 'invalid_sender_number');
    if (selectedProvider === 'clicksend' && input.enabled !== false && !from) fail(400, 'sender_number_required');
    try { await smsProvider({provider: selectedProvider, username, apiKey, from}).verify(); }
    catch (error) { if (error instanceof SmsError) fail(400, error.message); throw error; }
    data.sms = {...data.sms, provider: selectedProvider, username, apiKey, from,
     enabled: input.enabled !== false, emailGateway: sameProvider && selectedProvider === 'clicksend' && data.sms.emailGateway === true,
     verifiedAt: at()};
    const rev = await store.save(data, current.rev);
    return json(res, 200, {saved: true, rev, sms: safeSms(data.sms)});
   }
   if (url.pathname === '/api/gs-comms/settings') {
    const current = await store.read(); if (input.rev !== current.rev) fail(409, 'communications_reload_required');
    const data = structuredClone(current.data);
    for (const id of ['keyth', 'timmy']) {
     const person = input.contacts?.[id]; if (!person) fail(400, 'contacts_required');
     const email = String(person.email || '').trim().toLowerCase(), phone = contactPhone(person.phone);
     if ((email && !emailPattern.test(email)) || email.length > 254) fail(400, id + '_email_invalid');
     if (phone && !phonePattern.test(phone)) fail(400, id + '_phone_invalid');
     data.contacts[id] = {name: id === 'keyth' ? 'Keyth' : 'Timmy', email, phone, smsConsent: person.smsConsent === true && Boolean(phone)};
    }
    const phones = Object.values(data.contacts).map(person => person.phone).filter(Boolean);
    if (new Set(phones).size !== phones.length) fail(400, 'duplicate_phone');
    const sms = input.sms || {}, selectedProvider = sms.provider || providerName(data.sms);
    if (!['clicksend', 'textbelt'].includes(selectedProvider)) fail(400, 'invalid_sms_provider');
    const changedProvider = selectedProvider !== providerName(data.sms), from = selectedProvider === 'textbelt' ? '' : cleanPhone(sms.from);
    if (from && !phonePattern.test(from)) fail(400, 'invalid_sender_number');
    const username = selectedProvider === 'textbelt' ? '' : String(sms.username || '').trim();
    if (username.length > 254 || /[\r\n:]/.test(username) || (sms.apiKey && (typeof sms.apiKey !== 'string' || sms.apiKey.length > 512 || /[\r\n]/.test(sms.apiKey)))) fail(400, 'invalid_sms_credentials');
    if ((changedProvider || username !== data.sms.username) && !sms.apiKey && data.sms.apiKey) fail(400, 'new_account_key_required');
    const apiKey = sms.apiKey || (changedProvider ? '' : data.sms.apiKey);
    if (selectedProvider === 'textbelt' && sms.emailGateway === true) fail(400, 'email_to_sms_requires_clicksend');
    if (selectedProvider === 'clicksend' && (sms.enabled === true || sms.emailGateway === true) && !from) fail(400, 'sender_number_required');
    if (sms.enabled === true && (!apiKey || (selectedProvider === 'clicksend' && !username))) fail(400, 'sms_credentials_required');
    if (sms.apiKey || (sms.enabled === true && !data.sms.enabled)) await smsProvider({provider: selectedProvider, username, apiKey, from}).verify();
    data.sms = {provider: selectedProvider, username, apiKey, from, enabled: sms.enabled === true, emailGateway: selectedProvider === 'clicksend' && sms.emailGateway === true,
     verifiedAt: sms.apiKey || (sms.enabled === true && !data.sms.enabled) ? at() : changedProvider ? null : data.sms.verifiedAt || null};
    const rev = await store.save(data, current.rev); return json(res, 200, {saved: true, rev});
   }
   if (url.pathname === '/api/gs-comms/sync') {
    const results = {};
    for (const [name, fn] of [['sms', syncSms], ['email', syncEmail], ['replyRelay', inbound.drainRelays]]) {
     try { results[name] = await fn(); } catch { results[name] = {error: name + '_sync_unavailable'}; }
    }
    return json(res, 200, results);
   }
   if (!['/api/gs-comms/send', '/api/gs-comms/events'].includes(url.pathname)) return json(res, 404, {error: 'not_found'});
   const outcome = await dispatchMessage(input, url.pathname.endsWith('/events'));
   return json(res, outcome.status, outcome.body);
  } catch (error) {
   return json(res, error instanceof CommandError ? error.status : 502,
    {error: error instanceof CommandError || error instanceof SmsError ? error.message : 'communications_unavailable'});
  }
 }
 return {route, syncSms};
}
