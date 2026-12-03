import assert from 'node:assert/strict';
import test from 'node:test';
import {Readable} from 'node:stream';
import {createHash} from 'node:crypto';
import {createSong, createBlock, applyChange, getCurrentVersion} from '../../tools/lyriclock/core.mjs';
import {contentHash} from './audio-store.mjs';
import {saveLyricSong, readLyricSong, listLyricSongs, saveLyricRecording, readLyricRecording, readLyricRecordingInfo, lyricDropboxClient, createLyricLock, LYRICLOCK_ROOT} from './lyriclock-store.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
function fixture() {
 const files = new Map(), folders = new Set(); let revision = 0;
 const pathFor = path => path.startsWith('id:') ? [...files.keys()].find(key => files.get(key).id === path) : path;
 const db = {
  async folder(path) { folders.add(path); },
  async write(path, bytes, expected) {
   const old = files.get(path);
   if (old ? expected !== old.rev : Boolean(expected)) { const error = new Error('conflict'); error.status = 409; throw error; }
   const item = {id: old?.id || 'id:fixture-' + (++revision), rev: String(++revision), bytes: Buffer.from(bytes)};
   files.set(path, item); return {id: item.id, rev: item.rev};
  },
  async meta(value) { const path = pathFor(value), entry = files.get(path); return entry && {'.tag': 'file', id: entry.id, rev: entry.rev, path_display: path, name: path.split('/').at(-1), size: entry.bytes.length, content_hash: contentHash(entry.bytes)}; },
  async read(value) { const item = files.get(pathFor(value)); return item ? {data: JSON.parse(item.bytes), rev: item.rev} : null; },
  async readBinary(value) { return files.get(pathFor(value))?.bytes; },
  async list(path) { return {entries: await Promise.all([...files.keys()].filter(key => key.slice(0, key.lastIndexOf('/')) === path).map(key => db.meta(key)))}; },
 };
 return {db, files, folders};
}
const songFixture = () => createSong({title: 'Private fixture song', blocks: [createBlock('Verse', 'A quiet line\nA second line')]});
const request = (song, expectedRevision = null, suffix = 'first') => ({song, expectedRevision, requestId: 'lyriclock-fixture-save-' + suffix});

test('song bytes, complete journal and immutable prior snapshots survive reopening and archiving', async () => {
 const {db, files} = fixture();
 let song = songFixture();
 const one = await saveLyricSong(db, request(song));
 assert.equal(one.storage.dropbox.verified, true); assert.equal(one.storage.drive.verified, false); assert.equal(one.storage.status, 'partial');
 const blockId = getCurrentVersion(song).blocks[0].id;
 for (const text of ['A', 'A new', 'A new line', 'A spoken correction']) song = applyChange(song, {type: 'editText', blockId, text}, {inputType: 'insertText', data: text});
 const two = await saveLyricSong(db, request(song, one.revision, 'second'));
 assert.deepEqual((await readLyricSong(db, song.id)).song, song);
 assert.equal((await readLyricSong(db, song.id)).song.journal.length, 4);
 assert.equal([...files.keys()].filter(path => path.startsWith(`${LYRICLOCK_ROOT}/history/${song.id}/`)).length, 2);
 song = applyChange(song, {type: 'archiveSong'});
 const archived = await saveLyricSong(db, request(song, two.revision, 'archived'));
 assert.equal((await listLyricSongs(db)).songs[0].archived, true);
 song = applyChange(song, {type: 'recoverSong'});
 await saveLyricSong(db, request(song, archived.revision, 'recovered'));
 assert.equal((await listLyricSongs(db)).songs[0].archived, false);
});

test('CAS rejects a concurrent overwrite while preserving the winning song and both recovery candidates', async () => {
 const {db} = fixture(), song = songFixture(), saved = await saveLyricSong(db, request(song));
 const blockId = getCurrentVersion(song).blocks[0].id;
 const first = applyChange(song, {type: 'editText', blockId, text: 'Device one'});
 const second = applyChange(song, {type: 'editText', blockId, text: 'Device two'});
 const results = await Promise.allSettled([saveLyricSong(db, request(first, saved.revision, 'device-one')), saveLyricSong(db, request(second, saved.revision, 'device-two'))]);
 assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
 assert.equal(results.find(x => x.status === 'rejected').reason.status, 409);
 assert.ok(['Device one', 'Device two'].includes(getCurrentVersion((await readLyricSong(db, song.id)).song).blocks[0].text));
});

test('locked version contents and every prior journal entry remain immutable even through forged valid documents', async () => {
 const {db} = fixture(); let song = songFixture();
 song = applyChange(song, {type: 'lockVersion'});
 song = applyChange(song, {type: 'createVersion', label: 'v1.1', name: 'Experiment', kind: 'arrangement'});
 const saved = await saveLyricSong(db, request(song));
 const locked = song.versions.find(x => x.status === 'LOCKED');
 const forged = structuredClone(song); forged.versions.find(x => x.id === locked.id).name = 'silently overwritten';
 forged.journal.push({...structuredClone(forged.journal.at(-1)), id: 'fake-edit-last', seq: forged.journal.length + 1});
 await assert.rejects(saveLyricSong(db, request(forged, saved.revision, 'forged')), {status: 409});
 const truncated = structuredClone(song); truncated.journal.pop();
 await assert.rejects(saveLyricSong(db, request(truncated, saved.revision, 'truncated')), {status: 409});
 const rewritten = structuredClone(song); rewritten.journal[0].data = 'rewritten';
 await assert.rejects(saveLyricSong(db, request(rewritten, saved.revision, 'rewritten')), {status: 409});
 const noEvent = structuredClone(song); noEvent.title = 'metadata without history';
 await assert.rejects(saveLyricSong(db, request(noEvent, saved.revision, 'noevent')), {status: 409});
 assert.deepEqual((await readLyricSong(db, song.id)).song, song);
});

test('uncertain save retries are idempotent and request identifiers cannot be reused for different bytes', async () => {
 const {db, files} = fixture(); let song = songFixture(); const input = request(song);
 const saved = await saveLyricSong(db, input);
 assert.deepEqual(await saveLyricSong(db, input), saved);
 assert.equal(files.size, 2);
 song = applyChange(song, {type: 'editText', blockId: getCurrentVersion(song).blocks[0].id, text: 'new text'});
 await assert.rejects(saveLyricSong(db, {...input, song}), {status: 409});
});

test('verified Drive byte receipts distinguish a complete two-destination save from a pending mirror', async () => {
 const {db} = fixture(), song = songFixture(); let calls = 0;
 const mirror = {async mirror(input) { calls++; assert.equal(hash(input.bytes), input.hash); return {verified: true, id: 'drive-fixture', sha256: input.hash, bytes: input.bytes.length}; }};
 const saved = await saveLyricSong(db, request(song), mirror);
 assert.equal(saved.storage.status, 'verified'); assert.equal(saved.storage.primary, 'drive'); assert.equal(calls, 1);
 const changed = applyChange(song, {type: 'editText', blockId: getCurrentVersion(song).blocks[0].id, text: 'changed'});
 const pending = await saveLyricSong(db, request(changed, saved.revision, 'pending'), {mirror: async () => { throw Error('unavailable'); }});
 assert.equal(pending.storage.status, 'partial'); assert.equal(pending.storage.dropbox.verified, true); assert.equal(pending.storage.drive.status, 'verification_pending');
 const retried = await saveLyricSong(db, request(changed, saved.revision, 'pending'), mirror);
 assert.equal(retried.storage.status, 'verified');
 assert.deepEqual(retried.song.journal, changed.journal);
 assert.equal(calls, 2);
 const completedAgain = await saveLyricSong(db, request(changed, saved.revision, 'pending'), mirror);
 assert.equal(completedAgain.revision, retried.revision);
 assert.equal(calls, 2);
});

test('multiple original recordings retain exact bytes and stable block association after moves', async () => {
 const {db} = fixture(); let song = songFixture();
 song = applyChange(song, {type: 'addBlock', blockType: 'Chorus', text: 'Second section'});
 const version = getCurrentVersion(song), blockId = version.blocks[0].id;
 const bytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
 const input = {songId: song.id, id: 'recording-fixture-one', versionId: version.id, blockId, name: 'Melody guide', mimeType: 'audio/webm;codecs=opus', bytes, sha256: hash(bytes)};
 song = applyChange(song, {type: 'attachRecording', blockId, recording: {...input, bytes: bytes.length}});
 song = applyChange(song, {type: 'attachRecording', blockId, recording: {...input, id: 'recording-fixture-two', bytes: bytes.length}});
 const saved = await saveLyricSong(db, request(song));
 const recording = await saveLyricRecording(db, input);
 assert.equal(recording.persisted, true);
 assert.deepEqual((await readLyricRecording(db, input)).bytes, bytes);
 assert.equal((await readLyricRecordingInfo(db, input)).recording.sha256, input.sha256);
 await saveLyricRecording(db, {...input, id: 'recording-fixture-two'});
 song = applyChange(song, {type: 'moveBlock', blockId, position: 1});
 await saveLyricSong(db, request(song, saved.revision, 'move'));
 assert.equal((await readLyricRecording(db, input)).metadata.blockId, blockId);
 await assert.rejects(saveLyricRecording(db, {...input, blockId: 'missing-block'}), {status: 409});
 await assert.rejects(saveLyricRecording(db, {...input, bytes: Buffer.from('not a recording')}), {status: 422});
 await assert.rejects(saveLyricRecording(db, {...input, songId: '../escape'}), {status: 400});
});

test('the exact predeclared recording can finish its first upload after its block is archived and master is locked', async () => {
 const {db} = fixture(); let song = songFixture();
 const version = getCurrentVersion(song), blockId = version.blocks[0].id;
 const bytes = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
 const input = {songId: song.id, id: 'declared-before-locked', versionId: version.id, blockId, name: 'Original guide', mimeType: 'audio/webm', bytes, sha256: hash(bytes)};
 song = applyChange(song, {type: 'attachRecording', blockId, recording: {...input, bytes: bytes.length}});
 song = applyChange(song, {type: 'archiveBlock', blockId});
 song = applyChange(song, {type: 'lockVersion'});
 await saveLyricSong(db, request(song));
 const uploaded = await saveLyricRecording(db, input);
 assert.equal(uploaded.persisted, true);
 assert.deepEqual((await readLyricRecording(db, input)).bytes, bytes);
 assert.deepEqual((await readLyricSong(db, song.id)).song, song);
 await assert.rejects(saveLyricRecording(db, {...input, id: 'not-declared-before-lock'}), {status: 409});
 await assert.rejects(saveLyricRecording(db, {...input, name: 'Changed locked recording name'}), {status: 409});
});

test('a first launch returns an empty song library only on the existing adapter’s confirmed missing-folder response', async () => {
 let calls = 0;
 const db = lyricDropboxClient('fixture', async (url, options) => {
  calls++; assert.match(url, /files\/list_folder$/);
  assert.equal(JSON.parse(options.body).path, LYRICLOCK_ROOT + '/songs');
  return Response.json({error_summary: 'path/not_found/'}, {status: 409});
 });
 assert.deepEqual(await listLyricSongs(db), {songs: []}); assert.equal(calls, 1);
});

test('actual HTTP handler isolates private data, owner access, origin and complete saved response', async () => {
 const {db} = fixture(); let actor = null, provider = 0;
 const app = createLyricLock({authenticate: () => actor, getToken: async () => { provider++; return 'fixture'; }, storeFactory: () => db});
 const call = async (method, path, input, headers = {}) => {
  const req = Object.assign(Readable.from(input ? [Buffer.from(JSON.stringify(input))] : []), {method, headers});
  const res = {writeHead(status, responseHeaders) { this.status = status; this.headers = responseHeaders; }, end(bytes) { this.body = bytes; }};
  await app.route(req, res, new URL(path, 'https://gs-previewlock-api.onrender.com'));
  return {...res, data: res.body ? JSON.parse(res.body) : null};
 };
 assert.equal((await call('GET', '/api/lyriclock/status')).data.connected, false);
 assert.equal((await call('GET', '/api/lyriclock/songs')).status, 401); assert.equal(provider, 0);
 actor = {kind: 'worker', role: '02'};
 assert.equal((await call('GET', '/api/lyriclock/songs')).status, 401);
 actor = {kind: 'owner'};
 const song = songFixture();
 assert.equal((await call('PUT', '/api/lyriclock/song', request(song), {origin: 'https://untrusted.test'})).status, 403);
 const saved = await call('PUT', '/api/lyriclock/song?id=' + song.id, request(song), {origin: 'https://gs-previewlock-api.onrender.com'});
 assert.equal(saved.status, 200); assert.equal(saved.data.persisted, true);
 assert.deepEqual((await call('GET', '/api/lyriclock/song?id=' + song.id)).data.song, song);
 assert.equal((await call('GET', '/api/lyriclock/songs')).data.songs.length, 1);
 assert.equal(saved.headers['access-control-allow-origin'], undefined);
});
