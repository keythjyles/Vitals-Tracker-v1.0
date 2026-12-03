import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createDriveManager} from './drive-manager.mjs';

const BASE = 'https://gs-previewlock-api.onrender.com';
const digest = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex');
const response = () => ({writeHead(status, headers) { this.status = status; this.headers = headers; }, end(bytes) { this.body = bytes; }});

test('LyricLock reuses an existing encrypted Drive session and byte-verifies immutable snapshots without exporting credentials', async () => {
 const files = new Map(), payloads = new Map(); let uploads = 0, serial = 0, corrupt = false;
 const fetcher = async (input, options = {}) => {
  const url = new URL(input), method = options.method || 'GET';
  if (url.hostname === 'oauth2.googleapis.com') return Response.json({access_token: 'private-fixture-access', refresh_token: 'private-fixture-refresh', scope: 'https://www.googleapis.com/auth/drive', expires_in: 3600});
  if (url.pathname.endsWith('/about')) return Response.json({user: {emailAddress: 'kjiles71@gmail.com', displayName: 'Owner'}});
  if (url.pathname === '/upload/drive/v3/files') {
   uploads++;
   const body = options.body, boundary = /boundary=(.*)$/.exec(options.headers['content-type'])[1];
   const first = body.indexOf('\r\n\r\n') + 4, metadataEnd = body.indexOf('\r\n--' + boundary, first);
   const metadata = JSON.parse(body.subarray(first, metadataEnd));
   const start = body.indexOf('\r\n\r\n', metadataEnd) + 4, end = body.lastIndexOf('\r\n--' + boundary + '--');
   const bytes = body.subarray(start, end), id = 'drive-file-' + (++serial);
   const item = {...metadata, id, size: String(bytes.length), md5Checksum: digest('md5', bytes)};
   files.set(id, item); payloads.set(id, bytes); return Response.json(item);
  }
  if (url.pathname === '/drive/v3/files' && method === 'POST') {
   const item = {...JSON.parse(options.body), id: 'drive-folder-' + (++serial)};
   files.set(item.id, item); return Response.json(item);
  }
  if (url.pathname === '/drive/v3/files' && method === 'GET') {
   const query = url.searchParams.get('q') || '';
   const properties = [...query.matchAll(/key='([^']+)' and value='([^']+)'/g)].map(x => [x[1], x[2]]);
   const parent = /'([^']+)' in parents/.exec(query)?.[1];
   return Response.json({files: [...files.values()].filter(file => properties.every(([key, value]) => file.appProperties?.[key] === value) && (!parent || file.parents?.includes(parent)))});
  }
  const id = url.pathname.split('/').at(-1);
  if (url.searchParams.get('alt') === 'media' && payloads.has(id)) return new Response(corrupt ? Buffer.from('changed bytes') : payloads.get(id));
  throw Error('Unexpected fixture endpoint ' + url.pathname);
 };
 const create = () => createDriveManager({key: 'fixture-key', clientId: 'fixture-client', clientSecret: 'fixture-client-secret', fetcher});
 let manager = create();
 assert.throws(() => manager.lyricStore({headers: {}}), {status: 401});
 const start = response(); await manager.route({method: 'GET', headers: {}}, start, new URL(BASE + '/drive/connect'));
 const state = new URL(start.headers.location).searchParams.get('state');
 const callback = response();
 await manager.route({method: 'GET', headers: {cookie: start.headers['set-cookie'].split(';')[0]}}, callback, new URL(BASE + '/oauth/google/callback?state=' + encodeURIComponent(state) + '&code=fixture'));
 const cookie = callback.headers['set-cookie'].find(x => x.startsWith('__Host-vt-drive=')).split(';')[0];
 assert.doesNotMatch(cookie, /private-fixture/);
 // Restart the service: the established cookie remains the only authority.
 manager = create();
 const store = manager.lyricStore({headers: {cookie}}), bytes = Buffer.from('{"title":"Private song","journal":["edit"]}');
 const input = {songId: 'song-fixture', hash: digest('sha256', bytes), name: 'song-fixture.lyriclock.json', mimeType: 'application/json', bytes};
 const [one, two] = await Promise.all([store.mirror(input), store.mirror(input)]);
 assert.equal(one.id, two.id); assert.equal(one.verified, true); assert.equal(one.sha256, input.hash);
 assert.equal(uploads, 1); assert.equal(files.size, 2);
 assert.equal((await store.mirror(input)).id, one.id); assert.equal(uploads, 1);
 assert.doesNotMatch(JSON.stringify(one), /private-fixture/);
 corrupt = true;
 await assert.rejects(store.mirror(input), {status: 502});
 assert.equal(uploads, 1);
});
