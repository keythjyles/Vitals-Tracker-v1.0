import {SmsError} from './gs-comms-clicksend.mjs';
import {TEXTBELT_REPLY_URL} from './gs-comms-inbound.mjs';

const receiptId = /^[a-zA-Z0-9_-]{1,128}$/;
export function createTextbelt(settings, request = fetch) {
 const key = settings.apiKey;
 function checkKey() {
  if (typeof key !== 'string' || !key || key.length > 512 || /[\r\n]/.test(key)) throw new SmsError('sms_account_not_connected');
  if (key === 'textbelt' || /_test$/.test(key)) throw new SmsError('textbelt_paid_key_required');
 }
 async function call(path, body) {
  checkKey(); let response;
  try {
   response = await request('https://textbelt.com' + path, {method: body ? 'POST' : 'GET',
    headers: {'content-type': 'application/json'}, ...(body ? {body: JSON.stringify(body)} : {}),
    redirect: 'error', signal: AbortSignal.timeout(20000)});
  } catch { throw new SmsError(body ? 'sms_delivery_unknown' : 'textbelt_read_unavailable', Boolean(body)); }
  if (!response.ok) {
   const uncertain = Boolean(body && (response.status >= 500 || response.status === 408));
   throw new SmsError(body ? (uncertain ? 'sms_delivery_unknown' : 'textbelt_send_rejected') : 'textbelt_account_unavailable', uncertain);
  }
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new SmsError(body ? 'sms_delivery_unknown' : 'textbelt_read_unavailable', Boolean(body));
  return data;
 }
 async function quota() {
   checkKey(); const data = await call('/quota/' + encodeURIComponent(key));
   if (data.success !== true || !Number.isSafeInteger(data.quotaRemaining) || data.quotaRemaining < 0)
    throw new SmsError('textbelt_account_unavailable');
   return data.quotaRemaining;
 }
 return {
  quota,
  async verify() {
   await quota();
   return true;
  },
  async send(phone, text, operationId) {
   if (typeof operationId !== 'string' || !/^[a-zA-Z0-9_-]{16,80}$/.test(operationId)) throw new SmsError('invalid_sms_operation');
   const data = await call('/text', {phone, message: text, key, sender: 'Grill Sergeant',
    replyWebhookUrl: TEXTBELT_REPLY_URL, webhookData: operationId});
   if (data.success === false) throw new SmsError('textbelt_send_rejected');
   const id = typeof data.textId === 'string' || (Number.isSafeInteger(data.textId) && data.textId > 0) ? String(data.textId) : '';
   if (data.success !== true || !receiptId.test(id)) throw new SmsError('sms_delivery_unknown', true);
   return {provider: 'textbelt', id, status: 'ACCEPTED', repliesEnabled: true,
    ...(Number.isSafeInteger(data.quotaRemaining) && data.quotaRemaining >= 0 ? {quotaRemaining: data.quotaRemaining} : {})};
  },
  async receipt(id) {
   if (!receiptId.test(id)) throw new SmsError('invalid_sms_receipt');
   const data = await call('/status/' + encodeURIComponent(id));
   const statuses = {DELIVERED: 'DELIVERED', SENT: 'ACCEPTED', SENDING: 'ACCEPTED', FAILED: 'FAILED', UNKNOWN: 'UNKNOWN'};
   if (!Object.hasOwn(statuses, data.status)) throw new SmsError('textbelt_receipt_unavailable');
   return {message_id: id, status: statuses[data.status], providerStatusCode: data.status};
  }
 };
}
