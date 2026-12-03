import test from 'node:test';
import assert from 'node:assert/strict';
import {setupLyricRecorder, GS_RECORDING_LIMITS} from './recorder.mjs';

const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture({permission, rejectSave = false, onChunk, onDiscard} = {}) {
 const doc = new EventTarget(), win = new EventTarget(), track = new EventTarget();
 doc.hidden = false;
 track.stopped = 0;
 track.stop = () => { track.stopped++; };
 const stream = {getTracks: () => [track], getAudioTracks: () => [track]};
 const states = [], messages = [], saved = [], requests = [], intervals = new Map();
 let clock = 0, intervalId = 0, failSave = rejectSave;
 class Recorder {
  static instance;
  static isTypeSupported(type) { return type === 'audio/webm;codecs=opus'; }
  constructor(input, options) {
   Recorder.instance = this;
   this.stream = input; this.options = options; this.mimeType = options?.mimeType || 'audio/webm';
   this.state = 'inactive';
  }
  start(size) { this.timeslice = size; this.state = 'recording'; this.onstart?.(); }
  data(blob = new Blob(['voice'])) { this.ondataavailable?.({data: blob}); }
  stop() {
   assert.notEqual(this.state, 'inactive');
   this.state = 'inactive';
   queueMicrotask(() => { this.data(); this.onstop?.(); });
  }
 }
 const control = setupLyricRecorder({
  onRecording: async (blob, meta) => {
   if (failSave) throw Error('Offline');
   saved.push({blob, meta});
  },
  onStatus: message => messages.push(message), onState: state => states.push(state),
  onChunk, onDiscard,
  platform: {document: doc, window: win, MediaRecorder: Recorder,
   navigator: {mediaDevices: {getUserMedia: options => {
    requests.push(options);
    return permission ? permission(stream) : Promise.resolve(stream);
   }}},
   uid: () => 'recording-' + (requests.length + 1), iso: () => '2026-12-03T18:00:00.000Z',
   now: () => clock,
   setInterval: fn => { intervals.set(++intervalId, fn); return intervalId; },
   clearInterval: id => intervals.delete(id),
  },
 });
 return {control, doc, win, track, states, messages, saved, requests, intervals, Recorder,
  advance(seconds) { clock += seconds * 1000; for (const fn of intervals.values()) fn(); },
  allowSave() { failSave = false; },
 };
}

test('GS standalone capture starts only by action and preserves stable song/version/block context', async () => {
 const f = fixture();
 assert.equal(f.requests.length, 0);
 const context = {songId: 'song-a', versionId: 'version-a', blockId: 'block-a', name: 'Melody guide', kind: 'melody'};
 assert.equal(await f.control.start(context), true);
 context.blockId = 'block-b'; // Editing/reordering the workspace cannot retarget an in-flight take.
 context.versionId = 'version-b';
 assert.deepEqual(f.requests[0], {audio: {echoCancellation: true, noiseSuppression: true}, video: false});
 assert.equal(f.Recorder.instance.timeslice, 1000);
 assert.equal(f.Recorder.instance.options.audioBitsPerSecond, 128000);
 assert.equal(f.Recorder.instance.options.mimeType, 'audio/webm;codecs=opus');
 f.Recorder.instance.data(new Blob(['first']));
 f.advance(3);
 await f.control.stop();
 assert.equal(f.saved.length, 1);
 assert.equal(await f.saved[0].blob.text(), 'firstvoice');
 assert.equal(f.saved[0].meta.blockId, 'block-a');
 assert.equal(f.saved[0].meta.versionId, 'version-a');
 assert.equal(f.saved[0].meta.durationSeconds, 3);
 assert.equal(f.saved[0].meta.capture.microphoneOnly, true);
 assert.equal(f.saved[0].meta.capture.sourceTool, 'GS-TOOL-SXLOCK');
 assert.equal(f.control.getState(), 'idle');
 assert.equal(f.track.stopped, 2); // Release is idempotent for a native MediaStreamTrack.
 assert.equal(f.intervals.size, 0);
 await f.control.dispose();
});

test('permission denial releases state and a later explicit attempt is possible', async () => {
 let calls = 0;
 const f = fixture({permission: stream => {
  if (++calls === 1) return Promise.reject(Object.assign(Error('Denied'), {name: 'NotAllowedError'}));
  return Promise.resolve(stream);
 }});
 await assert.rejects(f.control.start({}), /permission was declined/);
 assert.equal(f.control.getState(), 'idle');
 assert.equal(f.saved.length, 0);
 assert.equal(await f.control.start({blockId: 'second'}), true);
 await f.control.stop();
 assert.equal(f.saved[0].meta.blockId, 'second');
 await f.control.dispose();
});

test('stop while permission is pending never starts a late microphone take', async () => {
 let grant;
 const f = fixture({permission: () => new Promise(resolve => { grant = resolve; })});
 const starting = f.control.start({blockId: 'original'});
 const stopped = f.control.stop();
 grant({getTracks: () => [f.track], getAudioTracks: () => [f.track]});
 assert.equal(await starting, false);
 await stopped;
 assert.equal(f.Recorder.instance, undefined);
 assert.equal(f.track.stopped, 1);
 assert.equal(f.saved.length, 0);
 assert.equal(f.control.getState(), 'idle');
 await f.control.dispose();
});

test('ten minute bound stops capture and releases microphone and timers', async () => {
 const f = fixture();
 await f.control.start({});
 f.advance(GS_RECORDING_LIMITS.seconds);
 await tick();
 assert.equal(f.saved.length, 1);
 assert.equal(f.saved[0].meta.interrupted, true);
 assert.match(f.saved[0].meta.interruptionReason, /ten-minute limit/);
 assert.equal(f.Recorder.instance.state, 'inactive');
 assert.equal(f.intervals.size, 0);
 assert.equal(f.control.getState(), 'idle');
 await f.control.dispose();
});

test('byte bound preserves the captured original and stops further recording', async () => {
 const f = fixture();
 await f.control.start({});
 f.Recorder.instance.data(new Blob([new Uint8Array(GS_RECORDING_LIMITS.bytes + 1)]));
 await tick();
 assert.equal(f.saved.length, 1);
 assert.ok(f.saved[0].blob.size > GS_RECORDING_LIMITS.bytes);
 assert.match(f.saved[0].meta.interruptionReason, /32 MiB limit/);
 assert.equal(f.control.getState(), 'idle');
 await f.control.dispose();
});

test('page hide and microphone disconnection each finish their own take with provenance', async () => {
 const f = fixture();
 await f.control.start({blockId: 'first'});
 f.doc.hidden = true;
 f.doc.dispatchEvent(new Event('visibilitychange'));
 await tick();
 assert.equal(f.saved.length, 1);
 assert.match(f.saved[0].meta.interruptionReason, /page was hidden/);
 f.doc.hidden = false;
 await f.control.start({blockId: 'second'});
 f.track.dispatchEvent(new Event('ended'));
 await tick();
 assert.equal(f.saved.length, 2);
 assert.equal(f.saved[1].meta.blockId, 'second');
 assert.match(f.saved[1].meta.interruptionReason, /Microphone disconnected/);
 await f.control.dispose();
});

test('recorder error still preserves any captured raw bytes', async () => {
 const f = fixture();
 await f.control.start({});
 f.Recorder.instance.data(new Blob(['retained']));
 f.Recorder.instance.onerror({error: Error('Microphone lost')});
 await tick();
 assert.equal(f.saved.length, 1);
 assert.equal(await f.saved[0].blob.text(), 'retainedvoice');
 assert.equal(f.saved[0].meta.interruptionReason, 'Microphone lost');
 assert.equal(f.control.getState(), 'idle');
 await f.control.dispose();
});

test('failed save retains exact original for explicit retry and does not discard recovery parts', async () => {
 const writes = [], discarded = [];
 const f = fixture({rejectSave: true,
  onChunk: async value => writes.push(value), onDiscard: async value => discarded.push(value),
 });
 await f.control.start({songId: 'one', blockId: 'two'});
 f.Recorder.instance.data(new Blob(['raw']));
 await f.control.stop();
 assert.equal(writes.length, 2);
 assert.equal(writes[0].meta.blockId, 'two');
 assert.equal(discarded.length, 0);
 const pending = f.control.getPending();
 assert.equal(await pending.blob.text(), 'rawvoice');
 await assert.rejects(f.control.start({}), /previous recording/);
 f.allowSave();
 assert.equal(await f.control.retryPending(), true);
 assert.equal(f.saved.length, 1);
 assert.equal(f.saved[0].blob, pending.blob);
 assert.equal(discarded[0].recordingId, pending.recordingId);
 assert.equal(f.control.getPending(), null);
 await f.control.dispose();
});

test('interruption-part write failure does not lose or reject a successfully completed take', async () => {
 const f = fixture({onChunk: async () => { throw Error('Quota exceeded'); }});
 await f.control.start({});
 f.Recorder.instance.data();
 await f.control.stop();
 assert.equal(f.saved.length, 1);
 assert.ok(f.messages.some(message => message.includes('interruption recovery is unavailable')));
 await f.control.dispose();
});

test('dispose cancels late permission and unregisters lifecycle listeners', async () => {
 let grant;
 const f = fixture({permission: () => new Promise(resolve => { grant = resolve; })});
 const start = f.control.start({});
 const disposed = f.control.dispose();
 grant({getTracks: () => [f.track], getAudioTracks: () => [f.track]});
 assert.equal(await start, false);
 await disposed;
 await assert.rejects(f.control.start({}), /recorder is closed/);
 assert.equal(f.saved.length, 0);
});
