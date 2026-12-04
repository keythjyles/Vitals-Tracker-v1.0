export class SmsError extends Error {
 constructor(code, uncertain = false) { super(code); this.uncertain = uncertain; }
}
export function smsSegments(text) {
 const basic = '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u001bÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
 const extended = '^{}\\[~]|€\f'; let count = 0;
 for (const character of text) {
  if (basic.includes(character)) count++;
  else if (extended.includes(character)) count += 2;
  else return {encoding: 'Unicode', segments: Math.ceil(text.length / (text.length > 70 ? 67 : 70))};
 }
 return {encoding: 'GSM-7', segments: Math.ceil(count / (count > 160 ? 153 : 160))};
}
export function createClickSend(settings, request = fetch) {
 async function call(path, body) {
  if (!settings.username || !settings.apiKey) throw new SmsError('sms_account_not_connected');
  let response;
  try { response = await request('https://rest.clicksend.com/v3' + path, {
   method: body ? 'POST' : 'GET', headers: {authorization: 'Basic ' + Buffer.from(settings.username + ':' + settings.apiKey).toString('base64'),
    'content-type': 'application/json'}, ...(body ? {body: JSON.stringify(body)} : {}), redirect: 'error', signal: AbortSignal.timeout(20000)}); }
  catch { throw new SmsError(body ? 'sms_delivery_unknown' : 'sms_read_unavailable', Boolean(body)); }
  if (!response.ok) throw new SmsError(body ? (response.status >= 500 || response.status === 408 ? 'sms_delivery_unknown' : 'sms_send_rejected') : 'sms_account_unavailable', Boolean(body && (response.status >= 500 || response.status === 408)));
  const result = await response.json().catch(() => null);
  if (result?.response_code !== 'SUCCESS') throw new SmsError(body && !result?.response_code ? 'sms_delivery_unknown' : 'sms_provider_rejected', Boolean(body && !result?.response_code));
  return result.data;
 }
 return {
  async verify() { await call('/account'); return true; },
  async send(phone, text, id) {
   const data = await call('/sms/send', {messages: [{source: 'gs-comms', from: settings.from, to: phone, body: text, custom_string: id}]});
   const message = data?.messages?.[0];
   if (message?.status !== 'SUCCESS') throw new SmsError(message?.status ? 'sms_message_rejected' : 'sms_delivery_unknown', !message?.status);
   if (!message.message_id) throw new SmsError('sms_delivery_unknown', true);
   return {provider: 'clicksend', id: message.message_id, status: 'ACCEPTED', segments: message.message_parts ?? null};
  },
  async history(page = 1, {dateFrom = 0, dateTo = Math.floor(Date.now() / 1000)} = {}) {
   const query = new URLSearchParams({date_from: String(dateFrom), date_to: String(dateTo), page: String(page), limit: '100'});
   const data = await call('/sms/history?' + query);
   if (!Array.isArray(data?.data)) throw new SmsError('sms_history_invalid');
   return {messages: data.data, hasMore: Number(data.current_page) < Number(data.last_page)};
  },
  async receipt(id) {
   if (!/^[a-zA-Z0-9-]{1,128}$/.test(id)) throw new SmsError('invalid_sms_receipt');
   const data = await call('/sms/receipts/' + id), rows = Array.isArray(data) ? data : data?.data;
   const row = data?.message_id === id ? data : Array.isArray(rows) ? rows.find(item => item.message_id === id) : null;
   if (!row) throw new SmsError('sms_receipt_unavailable'); return row;
  }
 };
}
