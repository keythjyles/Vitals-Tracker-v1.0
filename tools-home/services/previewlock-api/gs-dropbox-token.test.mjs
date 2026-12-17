import test from 'node:test';
import assert from 'node:assert/strict';
import {createDropboxToken} from './gs-dropbox-token.mjs';
test('refreshes are shared, cached, and renewed after their actual expiry', async () => {
 let calls = 0, now = 0;
 const token = createDropboxToken({key: 'synthetic', secret: 'synthetic', refresh: 'synthetic', clock: () => now,
  request: async () => { calls++; return Response.json({access_token: 'synthetic-token-' + calls, expires_in: 120}); }});
 assert.deepEqual(await Promise.all([token(), token(), token()]), ['synthetic-token-1', 'synthetic-token-1', 'synthetic-token-1']); assert.equal(calls, 1);
 now = 100000; assert.equal(await token(), 'synthetic-token-2'); assert.equal(calls, 2);
});
for (const phase of ['request', 'body']) test('a hung ' + phase + ' cannot retain the shared refresh or publish a late token', async () => {
 let calls = 0, release;
 const blocked = new Promise(r => { release = r; });
 const token = createDropboxToken({key: 'synthetic', secret: 'synthetic', refresh: 'synthetic', timeoutMs: 15,
  request: async () => { calls++; if (calls > 1) return Response.json({access_token: 'new-token'});
   return phase === 'request' ? blocked : {ok: true, json: () => blocked}; }});
 await assert.rejects(token(), /timed out/); assert.equal(await token(), 'new-token');
 release(phase === 'request' ? Response.json({access_token: 'late-token'}) : {access_token: 'late-token'});
 await new Promise(r => setImmediate(r)); assert.equal(await token(), 'new-token'); assert.equal(calls, 2);
});
