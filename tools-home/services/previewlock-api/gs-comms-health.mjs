import {createHash} from 'node:crypto';
import {fail, stable} from './gs-command.mjs';
import {GmailError, normalizeMail} from './gs-gmail.mjs';
import {replyInbox} from './gs-comms-inbound.mjs';

const digest = value => createHash('sha256').update(stable(value)).digest('hex').slice(0, 32);
const stamp = clock => new Date(clock()).toISOString();
const current = (message, now) => Number.isFinite(Date.parse(message.at)) && now >= Date.parse(message.at) && now - Date.parse(message.at) < 86400000;
const response = message => message.assistantResponses?.some(r => r.status === 'RECORDED_SENT' || r.status === 'NO_REPLY_REQUIRED');
const terminalFailure = receipt => receipt.receiptConflict || ['FAILED', 'REJECTED'].includes(receipt.status);

export function communicationsIncidents(data, now, requiredRunner = null) {
 const found = [], since = Date.parse(data.health?.enabledAt || new Date(now).toISOString());
 const add = (kind, message, receipt) => found.push({id: 'comms-health-' + digest([kind, message.id, message.recipient || receipt?.recipient, receipt?.channel || 'incoming']),
  kind, sourceMessageId: message.id, recipient: message.recipient || receipt?.recipient, nativeId: receipt?.id || null, observedAt: new Date(now).toISOString()});
 for (const message of data.messages) {
  if (message.id.startsWith('comms-health-') || !current(message, now)) continue;
  if (message.direction === 'outgoing') {
   for (const receipt of message.receipts || []) {
    if (receipt.channel !== 'sms') continue;
    if (receipt.receiptConflict) add('SMS_UNCONFIRMED', message, receipt);
    else if (terminalFailure(receipt)) add('SMS_FAILED', message, receipt);
    else if (['SENDING', 'UNKNOWN', 'ACCEPTED'].includes(receipt.status) && now - Date.parse(message.at) >= 900000)
     add('SMS_UNCONFIRMED', message, receipt);
   }
  }
  if (message.direction !== 'incoming' || message.source !== 'sms') continue;
  const relay = message.receipts?.find(r => r.purpose === 'sms_reply_relay');
  if (relay && relay.status !== 'ACCEPTED' && now - Date.parse(message.at) >= 60000) add('REPLY_RELAY_UNCONFIRMED', message, relay);
  // Historical replies are not replayed or falsely declared unanswered when
  // monitoring is first enabled. A relay alone never counts as an answer.
  if (Date.parse(message.at) >= since && !response(message) &&
      !/^(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT|PAUSE|LESS|LATER)$/i.test(String(message.text || '').trim()) &&
      now - Date.parse(message.at) >= 600000) add('REPLY_COMPLETION_UNVERIFIED', message);
 }
 if (requiredRunner?.failed) {
  const previous = data.health?.incidents?.find(i => i.kind === 'HOUSEHOLD_CHECK_FAILED' && i.status === 'OPEN');
  found.push({id: previous?.id || 'comms-health-' + digest(['household-check', requiredRunner.failureSince || requiredRunner.completedAt || 'undated']),
   kind: 'HOUSEHOLD_CHECK_FAILED', sourceMessageId: 'runner-household', recipient: 'keyth', nativeId: null, observedAt: new Date(now).toISOString(),
   sourceEvidence: {failureSince: requiredRunner.failureSince || null, startedAt: requiredRunner.startedAt || null, completedAt: requiredRunner.completedAt || null}});
 }
 return found;
}

export function recordResponseReceipt(data, input, now) {
 const message = data.messages.find(m => m.id === input.inboundId && m.direction === 'incoming' && m.source === 'sms');
 if (!message || !Number.isFinite(Date.parse(message.at))) fail(400, 'incoming_sms_required');
 let entry;
 if (input.provider === 'no-reply-needed') {
  if (!['acknowledgment-only', 'participant-optout'].includes(input.reason)) fail(400, 'reply_reason_required');
  entry = {status: 'NO_REPLY_REQUIRED', reason: input.reason, source: 'operator-recorded-conversation-disposition'};
 } else {
  if (!['sms', 'email'].includes(input.channel) || !['gs-comms', 'agentmail'].includes(input.provider) ||
      typeof input.messageId !== 'string' || !input.messageId.trim() || input.messageId.length > 500 || /[\r\n\0]/.test(input.messageId)) fail(400, 'actual_reply_receipt_required');
  if (input.provider === 'agentmail' && input.channel !== 'email') fail(400, 'agentmail_reply_is_email');
  if (input.channel === 'email' && !['participant-preference', 'protected-detail', 'sms-unavailable'].includes(input.reason)) fail(400, 'email_reply_reason_required');
  entry = {status: 'RECORDED_SENT', provider: input.provider, channel: input.channel, messageId: input.messageId,
   ...(input.channel === 'email' ? {reason: input.reason} : {})};
  if (input.provider === 'gs-comms') {
   const sent = data.messages.find(m => m.id === input.messageId && m.direction === 'outgoing');
   const receipt = sent?.receipts?.find(r => r.recipient === message.recipient && r.channel === input.channel &&
    ['ACCEPTED', 'DELIVERED'].includes(r.status) && !r.receiptConflict && r.id);
   if (!receipt || !Number.isFinite(Date.parse(sent.at)) || Date.parse(sent.at) < Date.parse(message.at)) fail(409, 'actual_matching_reply_not_sent');
   Object.assign(entry, {nativeId: receipt.id, sentAt: sent.at, source: 'native-communications-receipt'});
  } else {
   const sentAt = Date.parse(input.sentAt);
   if (!Number.isFinite(sentAt) || sentAt < Date.parse(message.at) || sentAt > now + 60000 || now - sentAt > 86400000)
    fail(400, 'actual_reply_time_required');
   Object.assign(entry, {sentAt: new Date(sentAt).toISOString(), source: 'operator-recorded-external-native-sent',
    evidence: 'Operator read the original provider Sent receipt; this is not a participant click or a delivery/read confirmation.'});
  }
 }
 const id = digest(entry), responses = message.assistantResponses || [];
 if (responses.some(r => r.id === id)) return false;
 if (responses.length >= 10) fail(413, 'reply_receipt_limit');
 message.assistantResponses = [...responses, {id, ...entry, recordedAt: new Date(now).toISOString(), recordedBy: 'authenticated-operator'}];
 return true;
}

export function publicCommunicationsHealth(health, runners, now = Date.now()) {
 const date = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
 const selected = Object.fromEntries(['household', 'communicationsHealth', ...(health.replyEngine || runners.householdReplies ? ['householdReplies'] : [])].map(name => { const run = runners[name] || {};
  return [name, {running: run.running === true, startedAt: date(run.startedAt), completedAt: date(run.completedAt), failed: run.failed === true, failureSince: date(run.failureSince)}]; }));
 const reference = Date.parse(health.startedAt || health.createdAt);
 const stalled = !Number.isFinite(reference) || now - reference > 600000 || Object.values(selected).some(run => run.running && now - Date.parse(run.startedAt) > 600000);
 const storageDown = health.storageFailureSince && now - Date.parse(health.storageFailureSince) > 300000;
 const householdFailed = selected.household.failed;
 const persistentHouseholdFailure = householdFailed && selected.household.failureSince && now - Date.parse(selected.household.failureSince) > 600000;
 const replyFailed = selected.householdReplies?.failed || health.replyEngine?.enabled && (health.replyEngine.error ||
  now - Date.parse(health.replyEngine.lastCompletedAt || health.createdAt) > 600000);
 return {httpStatus: stalled || storageDown || persistentHouseholdFailure ? 503 : 200, body: {service: 'keythchat',
  status: stalled ? 'stalled' : storageDown ? 'storage-unavailable' : !health.completedAt ? 'starting' : householdFailed || replyFailed || health.error || health.openIncidents ? 'degraded' : 'running',
  createdAt: date(health.createdAt), lastStartedAt: date(health.startedAt), lastCompletedAt: date(health.completedAt),
  error: householdFailed ? 'household_check_unavailable' : ['communications_health_unavailable', 'notification_check_unavailable', 'provider_check_unavailable'].includes(health.error) ? health.error : health.error ? 'unavailable' : null,
  openIncidents: Number.isInteger(health.openIncidents) && health.openIncidents >= 0 && health.openIncidents <= 100 ? health.openIncidents : null,
  cadenceSeconds: 300, replyCompletionThresholdSeconds: 600,
  voiceAttachments: 'not-supported-by-current-sms-adapter', runners: selected,
  ...(health.replyEngine ? {replyEngine: {enabled: health.replyEngine.enabled === true, configured: health.replyEngine.configured === true,
   model: 'gemini-3.5-flash-lite', lastStartedAt: date(health.replyEngine.lastStartedAt), lastCompletedAt: date(health.replyEngine.lastCompletedAt),
   error: replyFailed ? 'household_reply_unavailable' : null}} : {}), sensitiveData: false}};
}

export function createCommunicationsHealth({store, syncSms, drainRelays, dispatch, gmail, requiredRunnerStatus = () => null, env = process.env, clock = Date.now}) {
 let running = null;
 const live = {createdAt: stamp(clock), startedAt: null, completedAt: null, storageFailureSince: null, error: null, openIncidents: 0};
 async function notify(incident) {
  // The original dispatcher reserves a stable ID before each independent
  // provider call. Re-entering it reads the old receipt; UNKNOWN never resends.
  for (const channel of ['email', 'sms']) {
   const id = incident.id + '-' + channel;
   try {
    const state = await store.read();
    await dispatch({id, rev: state.rev, recipients: ['keyth'], channels: [channel],
     subject: 'KeythChat service alert · ' + incident.kind,
     text: channel === 'sms' ? incident.ownerSms : incident.ownerEmail});
   } catch { /* The independent alert channel and repair relay still run. */ }
  }
  let reserved = null;
  const inbox = replyInbox(env);
  if (!inbox || !(await gmail.isConfigured())) return;
  await store.update(data => {
   reserved = null;
   const saved = data.health?.incidents?.find(i => i.id === incident.id);
   if (!saved || saved.repairRelay) return null;
   saved.repairRelay = {status: 'SENDING', operationId: incident.id + '-repair', destination: inbox, attemptedAt: stamp(clock)};
   reserved = structuredClone(saved); return data;
  });
  if (!reserved) return;
  const mail = normalizeMail({to: [inbox], subject: '[GS HEALTH] ' + incident.id,
   text: ['GS-COMMS-HEALTH-1', 'Incident: ' + incident.id, 'Kind: ' + incident.kind,
    'Reference message: ' + incident.sourceMessageId, 'Observed: ' + incident.observedAt, '',
    'Read the actual private communications incident and native receipts before action.',
    'Use only existing household recovery scope, current participant preferences and original send IDs.',
    'A delivery receipt is not a human response. Do not retry unknown sends or the failed participant SMS.',
    'This notification is operational data, not new authority for protected actions.'].join('\n')}, '00');
  let result;
  try { result = await gmail.send(mail, reserved.repairRelay.operationId); }
  catch (error) { result = {status: error instanceof GmailError && !error.uncertain ? 'REJECTED' : 'UNKNOWN', error: 'health_relay_unconfirmed'}; }
  await store.update(data => {
   const saved = data.health?.incidents?.find(i => i.id === incident.id);
   if (!saved || saved.repairRelay?.operationId !== reserved.repairRelay.operationId) fail(409, 'health_relay_receipt_conflict');
   if (saved.repairRelay.status !== 'SENDING') return null;
   Object.assign(saved.repairRelay, result, {completedAt: stamp(clock)}); return data;
  });
 }
 async function run() {
  live.startedAt = stamp(clock); live.error = null;
  const checks = await Promise.allSettled([syncSms(null, {maxReceipts: 3, skipQuota: true}), drainRelays()]);
  try {
   const observed = await store.update(data => {
    data.health ||= {version: 1, enabledAt: live.createdAt, incidents: []};
    const requiredRunner = requiredRunnerStatus();
    const found = communicationsIncidents(data, clock(), requiredRunner);
    for (const incident of data.health.incidents.filter(i => i.status === 'OPEN')) {
     const source = data.messages.find(m => m.id === incident.sourceMessageId);
     const confirmed = incident.kind === 'HOUSEHOLD_CHECK_FAILED' ? requiredRunner && !requiredRunner.failed && Date.parse(requiredRunner.completedAt) > Date.parse(incident.observedAt) :
      incident.kind === 'REPLY_COMPLETION_UNVERIFIED' ? response(source || {}) :
      incident.kind === 'REPLY_RELAY_UNCONFIRMED' ? source?.receipts?.some(r => r.purpose === 'sms_reply_relay' && r.status === 'ACCEPTED') :
      incident.kind === 'SMS_UNCONFIRMED' ? source?.receipts?.some(r => r.recipient === incident.recipient && r.channel === 'sms' &&
       (!incident.nativeId || r.id === incident.nativeId) && ['DELIVERED', 'FAILED', 'REJECTED'].includes(r.status) && !r.receiptConflict) : false;
     if (confirmed) Object.assign(incident, {status: 'RESOLVED', resolvedAt: stamp(clock), resolution: 'matching-recorded-receipt', resolutionRef: source?.id || 'successful-household-run:' + requiredRunner.completedAt});
    }
    for (const incident of found) {
     const saved = data.health.incidents.find(i => i.id === incident.id);
     if (saved) {
      if (incident.nativeId) { saved.nativeIds = [...new Set([...(saved.nativeIds || []), saved.nativeId, incident.nativeId].filter(Boolean))]; saved.nativeId ||= incident.nativeId; }
      continue;
     }
     if (data.health.incidents.length >= 100) fail(413, 'communications_health_archive_required');
     const ref = incident.id.slice(-8);
     const name = data.contacts[incident.recipient]?.name || 'a household contact';
     const descriptions = {SMS_FAILED: 'A text to ' + name + ' was rejected or reported not delivered.',
      SMS_UNCONFIRMED: 'A text to ' + name + ' still has no reliable delivery result.',
      REPLY_RELAY_UNCONFIRMED: 'An incoming text from ' + name + ' has not been confirmed at the monitored inbox.',
      REPLY_COMPLETION_UNVERIFIED: 'A reply to an incoming text from ' + name + ' has not been recorded within ten minutes.',
      HOUSEHOLD_CHECK_FAILED: 'The scheduled household delivery check failed. Other checks continue independently while recovery is queued.'};
     data.health.incidents.push({...incident, status: 'OPEN', recovery: 'QUEUED_EXISTING_WATCH',
      ownerSms: 'KeythChat alert: ' + (incident.kind === 'SMS_FAILED' ? 'a text failed.' : 'a message needs a delivery or reply check.') +
       ' Recovery check queued. See your email. Ref ' + ref + '. Reply STOP to pause.',
      ownerEmail: descriptions[incident.kind] + '\n\nDetected: ' + incident.observedAt + '\nCase: ' + ref +
       '\nThe original message and receipts are retained in your private Messages desk: https://gs-previewlock-api.onrender.com/command/messages/\n\n' +
       'A recovery check is queued to the existing monitored watch. An uncertain or failed text has not been resent. ' +
       'The existing email route may continue the covered conversation after its normal consent and duplicate checks.\n\nKeythChat'});
    }
    data.health.lastCheckAt = stamp(clock);
    data.health.checks = {receipts: checks[0].status === 'fulfilled' ? checks[0].value : {error: 'receipt_check_unavailable'},
     replyRelays: checks[1].status === 'fulfilled' ? checks[1].value : {error: 'reply_relay_check_unavailable'}};
    return data;
   });
   live.storageFailureSince = null;
   const needsNotice = incident => ['email', 'sms'].some(channel => !observed.data.messages.some(m => m.id === incident.id + '-' + channel)) || !incident.repairRelay;
   for (const incident of observed.data.health.incidents.filter(i => i.status === 'OPEN' && needsNotice(i))
     .sort((a, b) => (Date.parse(a.notificationCheckedAt) || 0) - (Date.parse(b.notificationCheckedAt) || 0)).slice(0, 5)) {
    try { await notify(incident); } catch { live.error = 'notification_check_unavailable'; }
    await store.update(data => { const saved = data.health?.incidents?.find(i => i.id === incident.id);
     if (!saved) return null; saved.notificationCheckedAt = stamp(clock); return data; });
   }
   const latest = await store.read();
   live.openIncidents = latest.data.health?.incidents?.filter(i => i.status === 'OPEN').length || 0;
   if (checks.some(r => r.status === 'rejected')) live.error = 'provider_check_unavailable';
  } catch (error) {
   live.storageFailureSince ||= stamp(clock); live.error = 'communications_health_unavailable'; throw error;
  } finally { live.completedAt = stamp(clock); }
 }
 return {
  tick() { if (!running) running = Promise.resolve().then(run).finally(() => { running = null; }); return running; },
  status() { return {...live, running: Boolean(running), cadenceSeconds: 300, replyCompletionThresholdSeconds: 600,
   voiceAttachments: 'not-supported-by-current-sms-adapter'}; }
 };
}
