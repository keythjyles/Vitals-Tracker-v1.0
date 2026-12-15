import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {auditBudget, auditHash, createMailAuditStore, MAIL_AUDIT_OWNER} from './gs-mail-audit-store.mjs';
import {createMailPacketProvider, MAIL_PACKET_APPROVAL} from './gs-mail-packet.mjs';
const clientId = 'synthetic-redirect-client', clientSecret = 'synthetic-redirect-secret';
async function loopbackRedirect(status, route, action) {
 let sinkCalls = 0, originalCalls = 0;
 const sink = http.createServer(async (req, res) => { for await (const chunk of req) void chunk; sinkCalls++; res.writeHead(200); res.end('{}'); });
 await new Promise(resolve => sink.listen(0, '127.0.0.1', resolve));
 const server = http.createServer((req, res) => {
  if (route(req)) { originalCalls++; res.writeHead(status, {location: 'http://127.0.0.1:' + sink.address().port + '/unintended-origin'}); res.end(); return; }
  res.writeHead(200, {'content-type': 'application/json'});
  res.end(JSON.stringify(req.url === '/token' ? {access_token: 'synthetic-access', scope: 'https://www.googleapis.com/auth/drive'} : {user: {emailAddress: MAIL_AUDIT_OWNER}}));
 });
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const request = (value, init) => { assert.equal(init.redirect, 'error'); const url = new URL(value); return fetch('http://127.0.0.1:' + server.address().port + url.pathname + url.search, init); };
 try { await action(request); assert.equal(originalCalls, 1); assert.equal(sinkCalls, 0, 'no credential or custody payload reaches a redirected origin'); }
 finally { server.closeAllConnections(); sink.closeAllConnections(); await Promise.all([new Promise(resolve => server.close(resolve)), new Promise(resolve => sink.close(resolve))]); }
}
const binding = () => ({owner: MAIL_AUDIT_OWNER, clientHash: auditHash(clientId), approvalRef: MAIL_PACKET_APPROVAL,
 refreshToken: 'synthetic-refresh-token', expiresAt: Date.now() + 60000, rootId: 'synthetic-root-001', id: 'synthetic-binding'});
for (const status of [307, 308]) {
 test('OAuth refresh rejects cross-origin ' + status + ' before any credential form reaches the redirect target', async () => {
  await loopbackRedirect(status, req => req.url === '/token', async request => {
   const budget = auditBudget();
   try { await assert.rejects(createMailPacketProvider({clientId, clientSecret, request}).client(binding(), budget).root(), /mail_packet_read_unavailable/); }
   finally { budget.close(); }
  });
 });
 test('Drive create rejects ' + status + ' as one unknown mutation without forwarding or replaying its payload', async () => {
  await loopbackRedirect(status, req => req.url.startsWith('/drive/v3/files?'), async request => {
   const budget = auditBudget();
   try { await assert.rejects(createMailPacketProvider({clientId, clientSecret, request}).client(binding(), budget).createFolder('synthetic-reserved-id'), error => error.message === 'mail_packet_write_unknown' && error.uncertain === true); }
   finally { budget.close(); }
  });
 });
 test('encrypted custody upload rejects ' + status + ' without forwarding bytes or retrying the unknown save', async () => {
  await loopbackRedirect(status, req => req.url.endsWith('/upload'), async request => {
   const store = createMailAuditStore(async () => 'synthetic-dropbox-token', {request, env: {GOOGLE_OAUTH_CLIENT_ID: clientId, GS_COMMAND_SESSION_KEY: 'synthetic-encryption-key'}});
   await assert.rejects(store.save({schema: 'GS-Mail-Audit-1', owner: MAIL_AUDIT_OWNER, clientHash: store.clientHash, revision: 1,
    binding: {refreshToken: 'synthetic-custody-token'}, receipts: []}, null), error => error.message === 'mail_audit_save_unknown' && error.uncertain === true);
  });
 });
}
