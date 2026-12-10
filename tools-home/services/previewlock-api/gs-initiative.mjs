import {createHash} from 'node:crypto';
import {fail, stable} from './gs-command.mjs';

export const INITIATIVE_SMS = Object.freeze({
 version: 'initiative-sms-r1',
 scope: ['encouragement', 'goals-and-routine-reminders', 'conversation-replies', 'urgent-network-notices'],
 text: 'I authorize KeythChat to send SMS to the mobile number I enter for Initiative encouragement, goals and routine reminders, conversation replies, and urgent messages involving my chosen support network. Expect one brief daily check-in, plus replies and urgent notices as needed. This permission stays active until I pause or stop texts; covered messages do not need another permission request. Message and data rates may apply. Reply STOP to stop texts or use Pause texts here. Messages are operated through Keyth’s account and may be visible to Keyth and his authorized operators. Urgent messaging helps reach people; immediate delivery and human acknowledgment are not guaranteed.'
});
const hash = value => createHash('sha256').update(stable(value)).digest('hex');
const operationPattern = /^[A-Za-z0-9_-]{16,80}$/;

export function initiativeView(data) {
 const person = data.contacts.levi, records = data.initiative?.smsAuthorizations || [], authorization = records.at(-1) || null;
 const active = Boolean(person?.smsConsent && authorization?.status === 'GRANTED' && person.phone === authorization.phone);
 return {participantId: 'levi', name: person?.name || 'Levi', phone: person?.phone || '', active,
  status: authorization ? active ? 'AUTHORIZED' : 'PAUSED' : 'NOT_AUTHORIZED', authorization,
  terms: INITIATIVE_SMS, cadence: 'daily', sendsOnSave: false};
}

export function hasInitiativeSmsConsent(data) {
 return initiativeView(data).active;
}

export function authorizeInitiative(data, input, phone, timestamp) {
 if (!operationPattern.test(input.id || '')) fail(400, 'invalid_authorization_id');
 if (input.participantId !== 'levi' || input.version !== INITIATIVE_SMS.version || input.agree !== true)
  fail(400, 'participant_authorization_required');
 if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 100 || /[\r\n\0<>]/.test(input.name))
  fail(400, 'participant_name_required');
 const source = input.approvalSource || 'participant-on-owner-browser';
 if (!['participant-on-owner-browser', 'owner-reported-participant-approval'].includes(source)) fail(400, 'invalid_approval_source');
 const evidence = typeof input.approvalReference === 'string' ? input.approvalReference.trim() : '';
 if (evidence.length > 1000 || /[\0]/.test(evidence)) fail(400, 'invalid_approval_reference');
 const name = input.name.trim(), fingerprint = hash({participantId: 'levi', name, phone, version: INITIATIVE_SMS.version, source, evidence});
 const records = data.initiative?.smsAuthorizations || [], previous = records.find(record => record.id === input.id);
 if (previous) {
  if (previous.fingerprint !== fingerprint) fail(409, 'authorization_id_conflict');
  return {changed: false, idempotent: true}; // A replay must never reactivate a later STOP or pause.
 }
 if (Object.entries(data.contacts).some(([id, person]) => id !== 'levi' && person.phone === phone)) fail(400, 'duplicate_phone');
 if (records.length >= 200) fail(413, 'initiative_authorization_archive_required');
 const authorization = {id: input.id, participantId: 'levi', name, phone, version: INITIATIVE_SMS.version,
  text: INITIATIVE_SMS.text, scope: [...INITIATIVE_SMS.scope], cadence: 'daily', status: 'GRANTED',
  at: timestamp, source, identityEvidence: source === 'participant-on-owner-browser' ? 'typed-name-and-checkbox-self-attestation' : 'owner-report-of-participant-approval',
  ...(source === 'owner-reported-participant-approval' ? {reportedBy: 'Keyth', approvalReference: evidence || 'owner-browser-confirmation'} : {}), fingerprint};
 data.initiative = {...data.initiative, smsAuthorizations: [...records, authorization]};
 data.contacts.levi = {...data.contacts.levi, name, phone, email: data.contacts.levi?.email || '', smsConsent: true};
 return {changed: true, idempotent: false};
}

export function pauseInitiative(data, input, timestamp) {
 const records = data.initiative?.smsAuthorizations || [], authorization = records.at(-1);
 if (!authorization || input.authorizationId !== authorization.id) fail(409, 'communications_reload_required');
 if (!data.contacts.levi?.smsConsent) return false;
 data.contacts.levi.smsConsent = false;
 authorization.status = 'PAUSED'; authorization.pausedAt = timestamp; authorization.pauseSource = 'owner-browser-control';
 if (data.initiative?.profiles?.levi?.routine) Object.assign(data.initiative.profiles.levi.routine, {enabled: false, version: (data.initiative.profiles.levi.routine.version || 0) + 1, updatedAt: timestamp, pausedAt: timestamp, pauseReason: 'pause-texts-control'});
 return true;
}
