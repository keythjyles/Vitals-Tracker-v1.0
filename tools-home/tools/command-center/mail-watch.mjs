const $ = selector => document.querySelector(selector);
let state = null, busy = false;
const approvalRef = 'GS-COMMS-DRIVE-AUTH-20261215-E26B55E3';
function render() {
 $('#mail-watch-prepare').disabled = busy || !state || state.prepared || ['STOPPED', 'EXPIRED'].includes(state.health.status);
 $('#mail-watch-step').disabled = busy || !state?.prepared || ['STOPPED', 'EXPIRED'].includes(state.health.status);
 $('#mail-watch-stop').disabled = busy || !state || ['NOT_CONFIGURED', 'STOPPED'].includes(state.health.status);
 $('#mail-watch-load').disabled = busy;
 $('#mail-watch-file').hidden = !state?.fileUrl;
 if (state?.fileUrl) $('#mail-watch-link').href = state.fileUrl;
 else $('#mail-watch-link').removeAttribute('href');
 if (!state) return;
 const names = {NOT_CONFIGURED: 'Private watch setup is needed.', PREPARING: 'Private recovery is in progress.', SCANNING: 'The next bounded check is ready.',
  BODY_READY: 'A retrieved message is being prepared for private review.', REVIEW_REQUIRED: 'A private packet is waiting for its exact review.',
  WRITE_UNKNOWN: 'A saved operation needs reconciliation. It will not be repeated automatically.', INCOMPLETE: 'Coverage is incomplete; an unresolved read or write is recorded.',
  STOPPED: 'This mail watch is stopped.', EXPIRED: 'This mail watch’s access has expired.'};
 const counts = state.health.counts;
 $('#mail-watch-status').textContent = (names[state.health.status] || 'Watch status requires inspection.') + (counts ? ' Retrieved: ' + counts.retrieved + ' · Review receipts: ' + counts.signedReviewAttestations + ' · Incomplete: ' + counts.incomplete + '.' : '') +
  (Number.isSafeInteger(counts?.knownPendingMessages) ? ' Known pending: ' + counts.knownPendingMessages + '.' : '') +
  (Number.isSafeInteger(state.health.oldestKnownPendingAgeSeconds) ? ' Oldest known pending: ' + Math.floor(state.health.oldestKnownPendingAgeSeconds / 60) + ' minutes.' : '') +
  (state.providerExpiry === 'UNKNOWN' && state.prepared ? ' Google has not supplied a grant-expiration date.' : '');
}
async function api(action, body) {
 const response = await fetch('/api/gs-mail/audit/' + action, {method: body ? 'POST' : 'GET', credentials: 'same-origin',
  headers: body ? {'content-type': 'application/json', 'x-gs-command': '1'} : {}, ...(body ? {body: JSON.stringify(body)} : {})});
 const value = await response.json();
 if (!response.ok) {
  if (response.status === 401 || value.error === 'owner_mail_audit_required') { state = null; render(); }
  throw Error(value.error || 'mail_audit_unavailable');
 }
 return value;
}
async function run(action) {
 if (busy) return; busy = true; render();
 let failure = null;
 try { await action(); state = await api('status'); }
 catch (error) { failure = ({unauthorized: 'Sign in to GS Messages to inspect this watch.',
  mail_audit_owner_session_required: 'The approved primary Drive connection is required.',
  mail_audit_grant_rejected: 'Google rejected the saved connection. The failure is recorded; mail has been preserved.',
  mail_packet_private_audience_unverified: 'The private review audience could not be verified. No new email content was written.',
  mail_audit_original_actor_required: 'The original operation owner must reconcile this pending write.'}[error.message] || 'Recovery could not be verified. ' + error.message.replaceAll('_', ' ')); }
 finally { busy = false; render(); if (failure) $('#mail-watch-status').textContent = failure; }
}
$('#mail-watch-load').addEventListener('click', () => run(async () => {}));
$('#mail-watch-prepare').addEventListener('click', () => run(async () => { state = await api('prepare', {approvalRef, rev: state.rev}); }));
$('#mail-watch-step').addEventListener('click', () => run(async () => { await api('step', {id: 'mail-audit-owner-' + crypto.randomUUID()}); }));
$('#mail-watch-stop').addEventListener('click', () => run(async () => { state = await api('stop', {rev: state.rev}); }));
