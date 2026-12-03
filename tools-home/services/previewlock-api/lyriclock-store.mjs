import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {dropboxClient, contentHash} from './audio-store.mjs';
import {validateSong} from '../../tools/lyriclock/core.mjs';

export const LYRICLOCK_ROOT = '/Grill Sergeant/LyricLock';
const ORIGIN = 'https://gs-previewlock-api.onrender.com';
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const SHA = /^[a-f0-9]{64}$/;
const MAX_SONG = 32 * 1024 * 1024;
const MAX_RECORDING = 40 * 1024 * 1024;
const stable = value => Array.isArray(value) ? '[' + value.map(stable).join(',') + ']' : value && typeof value === 'object' ? '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}' : JSON.stringify(value);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const songPath = id => `${LYRICLOCK_ROOT}/songs/${id}.json`;
export class LyricLockError extends Error { constructor(status, message) { super(message); this.status = status; } }
function identity(value) { if (!ID.test(value || '')) throw new LyricLockError(400, 'Invalid song or recording identity.'); return value; }
function checkSong(song, options) {
 try { validateSong(song, options); } catch { throw new LyricLockError(400, 'Invalid LyricLock song file.'); }
 identity(song.id);
 if (song.schema !== 'GS-LyricLock-1' || !Array.isArray(song.versions) || !Array.isArray(song.journal)) throw new LyricLockError(400, 'Invalid LyricLock song file.');
 if (Buffer.byteLength(JSON.stringify(song)) > MAX_SONG) throw new LyricLockError(413, 'This song history exceeds the supported save size. Export it before continuing.');
 return song;
}
function guardPrevious(before, after) {
 if (before.id !== after.id || before.createdAt !== after.createdAt) throw new LyricLockError(409, 'Song identity changed. Existing work was preserved.');
 if (stable(before.historyBase) !== stable(after.historyBase)) throw new LyricLockError(409, 'The original historical snapshot cannot be rewritten. Create a separate song copy.');
 for (const version of before.versions.filter(x => x.status === 'LOCKED')) {
  const next = after.versions.find(x => x.id === version.id);
  if (!next || stable(next) !== stable(version)) throw new LyricLockError(409, 'A locked master cannot be overwritten. Create a new working version.');
 }
 if (after.journal.length < before.journal.length || before.journal.some((entry, index) => stable(entry) !== stable(after.journal[index]))) throw new LyricLockError(409, 'The saved edit journal cannot be removed or rewritten.');
 if (stable(before) !== stable(after) && after.journal.length === before.journal.length) throw new LyricLockError(409, 'Every song change must retain its editing-history event.');
}
async function verifiedWrite(db, path, bytes, revision) {
 let result;
 try { result = await db.write(path, bytes, revision); }
 catch (error) { throw new LyricLockError(error.status === 409 ? 409 : 502, error.status === 409 ? 'This song changed on another device. Reopen it before merging this draft.' : 'Cloud save is pending. Your recovery draft is preserved.'); }
 const meta = await db.meta(result?.id || path);
 if (!meta?.rev || !meta.id || meta.size !== bytes.length || meta.content_hash !== contentHash(bytes)) throw new LyricLockError(502, 'Cloud byte verification is pending. Retry the same save.');
 return {verified: true, id: meta.id, path: meta.path_display || path, revision: meta.rev, bytes: bytes.length, sha256: hash(bytes), contentHash: meta.content_hash, verifiedAt: new Date().toISOString()};
}
async function immutable(db, path, bytes) {
 const prior = await db.meta(path);
 if (prior) {
  if (prior.size !== bytes.length || prior.content_hash !== contentHash(bytes)) throw new LyricLockError(409, 'An immutable snapshot differs. Existing files were preserved.');
  return {verified: true, id: prior.id, path: prior.path_display || path, revision: prior.rev, bytes: bytes.length, sha256: hash(bytes), contentHash: prior.content_hash, verifiedAt: new Date().toISOString()};
 }
 try { return await verifiedWrite(db, path, bytes); }
 catch (error) {
  if (error.status !== 409) throw error;
  const existing = await db.meta(path);
  if (existing?.size === bytes.length && existing.content_hash === contentHash(bytes)) return {verified: true, id: existing.id, path: existing.path_display || path, revision: existing.rev, bytes: bytes.length, sha256: hash(bytes), contentHash: existing.content_hash, verifiedAt: new Date().toISOString()};
  throw error;
 }
}
async function folders(db, paths) { for (const path of paths) await db.folder(path); }
async function mirrored(drive, input) {
 if (!drive) return {verified: false, status: 'connection_pending'};
 try { return await drive.mirror(input); }
 catch { return {verified: false, status: 'verification_pending'}; }
}
function responseSong(stored, revision) { return {song: stored.song, revision, rev: revision, storage: stored.storage, requestId: stored.requestId, persisted: true}; }
export async function readLyricSong(db, songId) {
 const stored = await db.read(songPath(identity(songId)));
 if (!stored) throw new LyricLockError(404, 'Song not found.');
 checkSong(stored.data.song);
 if (hash(Buffer.from(JSON.stringify(stored.data.song))) !== stored.data.sha256) throw new LyricLockError(502, 'The saved song checksum did not verify. Its immutable history was preserved.');
 return responseSong(stored.data, stored.rev);
}
export async function saveLyricSong(db, {song, expectedRevision = null, rev, requestId}, drive = null) {
 checkSong(song, {replay: false});
 if (!/^[A-Za-z0-9_-]{16,100}$/.test(requestId || '')) throw new LyricLockError(400, 'A stable save request identifier is required.');
 const expected = rev === undefined ? expectedRevision : rev;
 const current = await db.read(songPath(song.id));
 const bytes = Buffer.from(JSON.stringify(song));
 const sha256 = hash(bytes);
 if (current?.data.requestId === requestId) {
  if (current.data.sha256 !== sha256) throw new LyricLockError(409, 'This save identifier belongs to different content.');
  // A stable retry must be able to finish a previously pending mirror without
  // inventing another edit or uploading a second verified original.
  if (drive && !current.data.storage?.drive?.verified) {
   const driveReceipt = await mirrored(drive, {songId: song.id, hash: sha256, name: `${song.id}-${sha256}.lyriclock.json`, mimeType: 'application/json', bytes});
   if (driveReceipt.verified) {
    const envelope = {...current.data, storage: {...current.data.storage, primary: 'drive', status: 'verified', drive: driveReceipt}};
    const receipt = await verifiedWrite(db, songPath(song.id), Buffer.from(JSON.stringify(envelope)), current.rev);
    return responseSong(envelope, receipt.revision);
   }
  }
  return responseSong(current.data, current.rev);
 }
 if ((current?.rev || null) !== (expected || null)) throw new LyricLockError(409, 'This song changed on another device. Reopen it before merging this draft.');
 if (current) guardPrevious(current.data.song, song);
 checkSong(song);
 const history = `${LYRICLOCK_ROOT}/history/${song.id}`;
 await folders(db, [LYRICLOCK_ROOT, `${LYRICLOCK_ROOT}/songs`, `${LYRICLOCK_ROOT}/history`, history]);
 const dropbox = await immutable(db, `${history}/${sha256}.json`, bytes);
 const driveReceipt = await mirrored(drive, {songId: song.id, hash: sha256, name: `${song.id}-${sha256}.lyriclock.json`, mimeType: 'application/json', bytes});
 const storage = {primary: driveReceipt.verified ? 'drive' : 'dropbox', status: driveReceipt.verified ? 'verified' : 'partial', dropbox, drive: driveReceipt};
 const envelope = {schema: 'GS-LyricLock-Storage-1', song, requestId, sha256, previousRevision: current?.rev || null, storage};
 const receipt = await verifiedWrite(db, songPath(song.id), Buffer.from(JSON.stringify(envelope)), current?.rev);
 return responseSong(envelope, receipt.revision);
}
export async function listLyricSongs(db) {
 const entries = (await db.list(`${LYRICLOCK_ROOT}/songs`)).entries || [];
 const songs = [];
 for (const entry of entries.filter(x => x['.tag'] === 'file' && /^[A-Za-z0-9_-]{1,100}\.json$/.test(x.name))) {
  const data = await db.read(`${LYRICLOCK_ROOT}/songs/${entry.name}`);
  if (!data) throw new LyricLockError(502, 'A saved song could not be read. Refresh the file list.');
  const {song, storage} = data.data;
  checkSong(song);
  const version = song.versions.find(x => x.id === song.currentVersionId);
  songs.push({id: song.id, title: song.title, artist: song.artist, author: song.author, collection: song.collection || version?.collection || '', version: version?.label, status: version?.status, updatedAt: song.updatedAt, archived: Boolean(song.archivedAt), revision: data.rev, storage});
 }
 return {songs: songs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))};
}
function audioMime(bytes, type) {
 if (!/^(?:audio\/(?:webm|wav|mpeg|mp4|ogg|x-wav|aac))(?:;[^\r\n]*)?$/.test(type || '')) throw new LyricLockError(415, 'Choose a supported audio recording.');
 const start = bytes.toString('ascii', 0, 12);
 const good = type.startsWith('audio/webm') ? bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3 : type.startsWith('audio/ogg') ? start.startsWith('OggS') : /audio\/(?:x-)?wav/.test(type) ? start.startsWith('RIFF') && start.slice(8, 12) === 'WAVE' : type.startsWith('audio/mp4') ? start.slice(4, 8) === 'ftyp' : start.startsWith('ID3') || bytes[0] === 255 && (bytes[1] & 224) === 224;
 if (!good) throw new LyricLockError(415, 'The recording bytes do not match its audio type.');
}
export async function saveLyricRecording(db, {songId, id, versionId, blockId = null, name = 'Performance guide', mimeType, bytes, sha256}, drive = null) {
 identity(songId); identity(id);
 if (!Buffer.isBuffer(bytes) || bytes.length < 12 || bytes.length > MAX_RECORDING) throw new LyricLockError(413, 'Recording must be between 12 bytes and 40 MB.');
 if (!SHA.test(sha256 || '') || hash(bytes) !== sha256) throw new LyricLockError(422, 'The recording checksum did not match.');
 audioMime(bytes, mimeType);
 if (typeof name !== 'string' || !name.length || name.length > 250) throw new LyricLockError(400, 'Give this recording a name of 1–250 characters.');
 const song = (await readLyricSong(db, songId)).song;
 const version = song.versions.find(x => x.id === versionId);
 const block = version && blockId ? [...version.blocks, ...version.archivedBlocks].find(x => x.id === blockId) : null;
 if (!version || blockId && !block) throw new LyricLockError(409, 'Recording target no longer exists in this version.');
 const recording = (block ? block.recordings : version.recordings).find(x => [x.id, x.sourceRecordingId, x.assetId, x.sourceId].includes(id));
 if (!recording || recording.sha256 !== sha256 || recording.bytes !== bytes.length || recording.versionId && recording.versionId !== versionId || recording.blockId !== undefined && recording.blockId !== blockId) throw new LyricLockError(409, 'Save this recording’s exact song/version/block reference before uploading its original bytes.');
 if (version.status === 'LOCKED') {
  // Filling an already-declared immutable asset preserves the locked document;
  // it is not permission to attach a new performance or replace source bytes.
  if (recording.name !== name) throw new LyricLockError(409, 'A locked master only accepts the exact recording already declared before locking.');
 }
 const folder = `${LYRICLOCK_ROOT}/recordings/${songId}`;
 await folders(db, [LYRICLOCK_ROOT, `${LYRICLOCK_ROOT}/recordings`, folder]);
 const path = `${folder}/${id}.audio`;
 const recordPath = `${folder}/${id}.json`;
 const before = await db.read(recordPath);
 if (before && (before.data.sha256 !== sha256 || before.data.versionId !== versionId || before.data.blockId !== blockId)) throw new LyricLockError(409, 'An original recording cannot be replaced. Attach a new recording version.');
 const dropbox = await immutable(db, path, bytes);
 const driveReceipt = await mirrored(drive, {songId, hash: sha256, name: `${id}.${mimeType.startsWith('audio/webm') ? 'webm' : mimeType.startsWith('audio/ogg') ? 'ogg' : mimeType.startsWith('audio/mp4') ? 'm4a' : mimeType.includes('wav') ? 'wav' : 'mp3'}`, mimeType, bytes});
 const storage = {primary: driveReceipt.verified ? 'drive' : 'dropbox', status: driveReceipt.verified ? 'verified' : 'partial', dropbox, drive: driveReceipt};
 const metadata = {id, songId, versionId, blockId, name, mimeType, sha256, bytes: bytes.length, capturedAt: before?.data.capturedAt || new Date().toISOString(), storage};
 await verifiedWrite(db, recordPath, Buffer.from(JSON.stringify(metadata)), before?.rev);
 return {recording: metadata, persisted: true};
}
export async function readLyricRecording(db, {songId, id}) {
 const folder = `${LYRICLOCK_ROOT}/recordings/${identity(songId)}`;
 const metadata = (await db.read(`${folder}/${identity(id)}.json`))?.data;
 if (!metadata) throw new LyricLockError(404, 'Recording not found.');
 const bytes = await db.readBinary(`${folder}/${id}.audio`);
 if (!bytes || bytes.length !== metadata.bytes || hash(bytes) !== metadata.sha256) throw new LyricLockError(502, 'Recording byte verification is pending.');
 return {metadata, bytes};
}
export async function readLyricRecordingInfo(db, {songId, id}) {
 const folder = `${LYRICLOCK_ROOT}/recordings/${identity(songId)}`;
 const recording = (await db.read(`${folder}/${identity(id)}.json`))?.data;
 if (!recording) throw new LyricLockError(404, 'Recording not found.');
 if (recording.songId !== songId || recording.id !== id) throw new LyricLockError(502, 'The recording identity could not be verified.');
 const current = await db.meta(`${folder}/${id}.audio`);
 if (!current || current.size !== recording.bytes || current.content_hash !== recording.storage?.dropbox?.contentHash) throw new LyricLockError(502, 'The recording’s durable bytes could not be verified.');
 return {recording, persisted: true};
}
export function lyricDropboxClient(token, fetcher = fetch) {
 return {...dropboxClient(token, fetcher), async readBinary(path) {
  const response = await fetcher('https://content.dropboxapi.com/2/files/download', {method: 'POST', headers: {authorization: 'Bearer ' + token, 'dropbox-api-arg': JSON.stringify({path})}, signal: AbortSignal.timeout(90000)});
  if (!response.ok) throw new LyricLockError(502, 'The saved recording could not be read.');
  return Buffer.from(await response.arrayBuffer());
 }};
}
async function readBody(req, limit) {
 const chunks = []; let length = 0;
 for await (const chunk of req) { length += chunk.length; if (length > limit) throw new LyricLockError(413, 'This request is too large.'); chunks.push(chunk); }
 return Buffer.concat(chunks);
}
export function createLyricLock({authenticate, getToken, driveManager, fetcher = fetch, storeFactory = lyricDropboxClient, origin = ORIGIN}) {
 const headers = {'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer'};
 function json(res, status, data) { res.writeHead(status, {...headers, 'content-type': 'application/json; charset=utf-8'}); res.end(JSON.stringify(data)); return true; }
 async function route(req, res, url) {
  const path = url.pathname;
  if (path === '/lyriclock' && req.method === 'GET') { res.writeHead(303, {...headers, location: '/lyriclock/'}); res.end(); return true; }
  if (path.startsWith('/lyriclock/') && ['GET', 'HEAD'].includes(req.method)) {
   const filename = path === '/lyriclock/' ? 'index.html' : path.slice('/lyriclock/'.length);
   if (!/^[a-z0-9-]+\.(?:html|mjs|css|svg|webmanifest)$/.test(filename)) return json(res, 404, {error: 'LyricLock file not found.'});
   try {
    const source = filename === 'gs-recorder.mjs' ? '../../shared/gs-recorder.mjs' : '../../tools/lyriclock/' + filename;
    const bytes = await readFile(new URL(source, import.meta.url));
    const types = {html: 'text/html; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', webmanifest: 'application/manifest+json'};
    res.writeHead(200, {...headers, 'content-type': types[filename.split('.').at(-1)], 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'", 'permissions-policy': 'microphone=(self)'});
    res.end(req.method === 'HEAD' ? undefined : bytes); return true;
   } catch { return json(res, 404, {error: 'LyricLock file unavailable.'}); }
  }
  if (!path.startsWith('/api/lyriclock/')) return false;
  try {
   let actor;
   try { actor = authenticate(req); } catch (error) { if ([401, 403].includes(error.status)) actor = null; else throw error; }
   if (path === '/api/lyriclock/status' && req.method === 'GET') {
    let driveAvailable = false;
    if (actor?.kind === 'owner') try { driveAvailable = Boolean(driveManager?.lyricStore(req)); } catch {}
    return json(res, 200, {connected: actor?.kind === 'owner', driveAvailable, version: 1, connect: '/oauth/gs-command/start'});
   }
   if (actor?.kind !== 'owner') return json(res, 401, {error: 'Open your existing GS Command owner connection to sync this recovery draft.', connect: '/oauth/gs-command/start'});
   if (req.headers.origin && req.headers.origin !== origin) return json(res, 403, {error: 'Open LyricLock in its existing GS service to sync.'});
   if (!['GET', 'POST', 'PUT'].includes(req.method)) return json(res, 405, {error: 'Method not allowed.'});
   const db = storeFactory(await getToken(), fetcher);
   let drive = null;
   try { drive = driveManager?.lyricStore(req); } catch {}
   if (path === '/api/lyriclock/songs' && req.method === 'GET') return json(res, 200, await listLyricSongs(db));
   if (path === '/api/lyriclock/song') {
    if (req.method === 'GET') return json(res, 200, await readLyricSong(db, url.searchParams.get('id')));
    let input;
    try { input = JSON.parse((await readBody(req, MAX_SONG + 1024)).toString()); } catch (error) { if (error instanceof LyricLockError) throw error; throw new LyricLockError(400, 'The song request is not valid JSON.'); }
    if (url.searchParams.has('id') && url.searchParams.get('id') !== input.song?.id) throw new LyricLockError(400, 'The song identity does not match this request.');
    return json(res, 200, await saveLyricSong(db, input, drive));
   }
   if (path === '/api/lyriclock/recording') {
    const songId = url.searchParams.get('songId'), id = url.searchParams.get('id');
    if (req.method === 'GET') {
     const {metadata, bytes} = await readLyricRecording(db, {songId, id});
     res.writeHead(200, {...headers, 'content-type': metadata.mimeType, 'content-length': bytes.length, 'content-disposition': 'inline'}); res.end(bytes); return true;
    }
    let info;
    try { info = JSON.parse(decodeURIComponent(String(req.headers['x-lyriclock-info'] || '%7B%7D'))); } catch { throw new LyricLockError(400, 'Recording metadata could not be read.'); }
    const bytes = await readBody(req, MAX_RECORDING);
    return json(res, 200, await saveLyricRecording(db, {...info, songId, id, mimeType: req.headers['content-type'], bytes}, drive));
   }
   if (path === '/api/lyriclock/recording-info' && req.method === 'GET') return json(res, 200, await readLyricRecordingInfo(db, {songId: url.searchParams.get('songId'), id: url.searchParams.get('id')}));
   return json(res, 404, {error: 'LyricLock operation not found.'});
  } catch (error) { return json(res, error instanceof LyricLockError ? error.status : 502, {error: error instanceof LyricLockError ? error.message : 'LyricLock cloud storage is temporarily unavailable. The recovery draft is preserved.'}); }
 }
 return {route};
}
