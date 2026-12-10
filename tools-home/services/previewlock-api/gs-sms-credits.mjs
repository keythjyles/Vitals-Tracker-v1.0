import {createHash} from 'node:crypto';
import {smsSegments} from './gs-comms-clicksend.mjs';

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
  low: saved ? saved.remaining <= saved.lowThreshold : null, purchases: saved?.purchases || [],
  usage: {recordedAcceptedSms: accepted.length, estimatedSegments: accepted.reduce((sum, r) => sum + smsSegments(r.text).segments, 0),
   unconfirmedSms: receipts.filter(r => ['UNKNOWN', 'SENDING'].includes(r.status)).length,
   coverage: 'Retained journal only; segment totals are estimates, not a provider billing statement.'},
  refillUrl: 'https://textbelt.com/purchase/'};
}
