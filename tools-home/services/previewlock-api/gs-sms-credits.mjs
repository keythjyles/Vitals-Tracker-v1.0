import {createHash} from 'node:crypto';
import {smsSegments} from './gs-comms-clicksend.mjs';
import {fail, stable} from './gs-command.mjs';

export const creditBinding = sms => createHash('sha256').update((sms.provider || 'clicksend') + ':' + (sms.apiKey || '')).digest('hex');
export function observeCredits(data, remaining, source, timestamp) {
 if (!Number.isSafeInteger(remaining) || remaining < 0 || !Number.isFinite(Date.parse(timestamp))) return;
 const binding = creditBinding(data.sms), previous = data.smsCredits?.binding === binding ? data.smsCredits : null;
 const observation = {remaining, source, at: timestamp};
 if (previous && Date.parse(timestamp) < Date.parse(previous.observedAt)) {
  data.smsCredits = {...previous, observations: [...previous.observations, observation]}; return;
 }
 data.smsCredits = {provider: data.sms.provider || 'clicksend', binding, remaining, observedAt: timestamp, source,
  lowThreshold: previous?.lowThreshold ?? 50, observations: [...(previous?.observations || []), observation],
  purchases: previous?.purchases || []};
}
export function creditsView(data) {
 const valid = data.smsCredits?.binding === creditBinding(data.sms), saved = valid ? data.smsCredits : null;
 const receipts = data.messages.flatMap(message => (message.receipts || []).filter(r => r.channel === 'sms' && r.provider === 'textbelt')
  .map(receipt => ({...receipt, text: message.text, at: message.at})));
 const accepted = receipts.filter(r => ['ACCEPTED', 'DELIVERED'].includes(r.status));
 return {provider: data.sms.provider || 'clicksend', remaining: saved?.remaining ?? null, observedAt: saved?.observedAt || null,
  source: saved?.source || null, lowThreshold: saved?.lowThreshold ?? 50,
  low: Number.isSafeInteger(saved?.remaining) ? saved.remaining <= saved.lowThreshold : null,
  purchases: (data.smsCreditPurchases || saved?.purchases || []).map(({binding, ...record}) => ({...record, currentKey: !binding || binding === creditBinding(data.sms)})),
  usage: {recordedAcceptedSms: accepted.length, estimatedSegments: accepted.reduce((sum, r) => sum + smsSegments(r.text).segments, 0),
   unconfirmedSms: receipts.filter(r => ['UNKNOWN', 'SENDING'].includes(r.status)).length,
   coverage: 'Retained journal only; segment totals are estimates, not a provider billing statement.'},
  refillUrl: 'https://textbelt.com/purchase/'};
}
export function recordCreditPurchase(data, input, timestamp) {
 if ((data.sms.provider || 'clicksend') !== 'textbelt' || !data.sms.apiKey) fail(409, 'textbelt_account_not_connected');
 if (!/^[A-Za-z0-9_-]{16,80}$/.test(input.id || '') || !['PREPARED', 'CONFIRMED', 'UNCERTAIN'].includes(input.status) ||
     !['owner-reported', 'operator-observed-merchant'].includes(input.source) || input.currency !== 'USD' ||
     !(Number.isFinite(input.amount) && input.amount >= .01 && input.amount <= 10000 && Math.abs(input.amount * 100 - Math.round(input.amount * 100)) < 1e-8) || !Number.isSafeInteger(input.credits) || input.credits <= 0)
  fail(400, 'invalid_credit_purchase_record');
 const reference = typeof input.reference === 'string' ? input.reference.trim() : '', authorizationRef = typeof input.authorizationRef === 'string' ? input.authorizationRef.trim() : '';
 if (reference.length > 200 || authorizationRef.length > 1000 || /[\r\n\0]/.test(reference) || !authorizationRef || input.status === 'CONFIRMED' && !reference) fail(400, 'purchase_receipt_required');
 const payload = {id: input.id, status: input.status, amount: Math.round(input.amount * 100) / 100, currency: input.currency, credits: input.credits, source: input.source, reference, authorizationRef};
 const fingerprint = createHash('sha256').update(stable(payload)).digest('hex'), binding = creditBinding(data.sms);
 const purchases = data.smsCreditPurchases || data.smsCredits?.purchases || [], previous = purchases.find(p => p.id === input.id);
 if (previous) { if (previous.fingerprint !== fingerprint) fail(409, 'purchase_record_conflict'); return false; }
 if (purchases.length >= 1000) fail(413, 'credit_purchase_archive_required');
 data.smsCreditPurchases = [...purchases, {...payload, binding, at: timestamp, fingerprint}]; return true;
}
