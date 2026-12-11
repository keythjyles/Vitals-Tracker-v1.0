import {SmsError} from './gs-comms-clicksend.mjs';
import {TEXTBELT_REPLY_URL} from './gs-comms-inbound.mjs';

const receiptId = /^[a-zA-Z0-9_-]{1,128}$/;
function sendError(response, data, body, key, uncertain = false) {
 const error = new SmsError(uncertain ? 'sms_delivery_unknown' : 'textbelt_send_rejected', uncertain);
 // Provider errors can echo submitted credentials or content. Keep useful private
 // diagnostics, never the key, destination, original message or credential URLs.
 if (typeof data?.error === 'string') {
  let reason = data.error;
  for (const value of [body.message, body.phone, encodeURIComponent(key), key].filter(Boolean)) reason = reason.replaceAll(value, '[redacted]');
  reason = reason.replace(/https?:\/\/[^\s<>"']+/gi, '[link]')
   .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,63}/gi, '[email]')
   .replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]')
   .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  if (reason) error.providerReason = reason.slice(0, 300);
  if (/\b(urls?|links?|domains?)\b/i.test(reason) && /whitelist|white.?list|not (?:yet )?(?:enabled|activated|allowed|permitted|approved)|(?:require|need).{0,40}(?:permission|activation|approval)|disabled/i.test(reason))
   error.providerReasonCode = 'textbelt_url_permission_required';
 }
 error.providerHttpStatus = response.status;
 return error;
}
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
  const data = await response.json().catch(() => null);
  if (!response.ok) {
   if (!body) throw new SmsError('textbelt_account_unavailable');
   const uncertain = response.status >= 500 || response.status === 408 || data?.success !== false || data?.textId != null;
   throw sendError(response, data, body, key, uncertain);
  }
  if (!data || typeof data !== 'object') throw new SmsError(body ? 'sms_delivery_unknown' : 'textbelt_read_unavailable', Boolean(body));
  if (body && data.success === false) throw sendError(response, data, body, key, data.textId != null);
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
