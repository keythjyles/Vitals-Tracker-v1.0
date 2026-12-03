import test from 'node:test';
import assert from 'node:assert/strict';
import {setupLyricRecorder} from '../recorder.mjs';

// Independent acceptance fixtures exercise observable capture and data behavior.
// They do not request device permission or claim physical microphone validation.
function fixture({permission, recording} = {}) {
 const document = Object.assign(new EventTarget(), {hidden: false});
 const window = new EventTarget();
 const track = Object.assign(new EventTarget(), {stopCount: 0, stop() { this.stopCount++; }});
 const stream = {getTracks: () => [track], getAudioTracks: () => [track]};
 const captures = [], states = [], statuses = [], devices = [], chunks = [];
 let clock = 1000, active;
 class Recorder {
  static isTypeSupported(type) { return type === 'audio/webm;codecs=opus'; }
  constructor(s, options) { assert.equal(s, stream); this.mimeType = options.mimeType; this.state = 'inactive'; active = this; }
  start() { this.state = 'recording'; queueMicrotask(() => this.onstart?.()); }
  stop() {
   if (this.state === 'inactive') throw Error('Already inactive');
   this.state = 'inactive';
   queueMicrotask(() => { this.ondataavailable?.({data: new Blob(['exact microphone bytes'])}); this.onstop?.(); });
  }
 }
 const recorder = setupLyricRecorder({
  onRecording: async (blob, meta) => { await recording?.(blob, meta); captures.push({blob, meta}); },
  onChunk: item => chunks.push(item),
  onStatus: text => statuses.push(text), onState: state => states.push(state),
  platform: {document, window, MediaRecorder: Recorder,
   navigator: {mediaDevices: {getUserMedia: async constraints => { devices.push(constraints); return permission ? permission(stream) : stream; }}},
   now: () => clock, iso: () => '2026-12-03T18:00:00.000Z', uid: () => 'independent-fixture-take',
   setInterval: () => 1, clearInterval() {},
  },
 });
 return {recorder, document, window, track, captures, states, statuses, devices, chunks,
  get active() { return active; }, set clock(value) { clock = value; }};
}
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

test('independent: capture starts only explicitly and binds immutable stable context', async () => {
 const f = fixture();
 assert.equal(f.devices.length, 0);
 const context = {songId: 'song-a', versionId: 'v2', blockId: 'bridge-stable-id', kind: 'Melody guide', name: 'Low melody'};
 await f.recorder.start(context); await settle();
 context.blockId = 'renamed-or-reordered-unrelated-block';
 f.clock = 4500;
 await f.recorder.stop();
 assert.equal(f.captures.length, 1);
 assert.equal(await f.captures[0].blob.text(), 'exact microphone bytes');
 assert.equal(f.captures[0].meta.blockId, 'bridge-stable-id');
 assert.equal(f.captures[0].meta.versionId, 'v2');
 assert.equal(f.captures[0].meta.durationSeconds, 3.5);
 assert.equal(f.captures[0].meta.capture.microphoneOnly, true);
 assert.equal(f.devices[0].video, false);
 assert.equal(f.recorder.getState(), 'idle');
 assert.ok(f.track.stopCount >= 1);
 await f.recorder.dispose();
});

test('independent: microphone permission denial restores idle without a fabricated take', async () => {
 const f = fixture({permission: () => { throw Object.assign(Error('denied'), {name: 'NotAllowedError'}); }});
 await assert.rejects(f.recorder.start({blockId: 'a'}), /permission was declined/);
 assert.equal(f.recorder.getState(), 'idle');
 assert.equal(f.captures.length, 0);
 assert.equal(f.recorder.getPending(), null);
 await f.recorder.dispose();
});

test('independent: cancelling while permission is pending releases subsequently granted tracks', async () => {
 let grant;
 const f = fixture({permission: stream => new Promise(resolve => { grant = () => resolve(stream); })});
 const start = f.recorder.start({blockId: 'a'});
 const stopped = f.recorder.stop();
 grant();
 assert.equal(await start, false); await stopped;
 assert.equal(f.captures.length, 0);
 assert.ok(f.track.stopCount >= 1);
 assert.equal(f.recorder.getState(), 'idle');
 await f.recorder.dispose();
});

test('independent: interruption preserves bytes and context, then releases microphone', async () => {
 const f = fixture();
 await f.recorder.start({songId: 's', versionId: 'v', blockId: 'vocal-tag'}); await settle();
 f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange'));
 await f.recorder.stop();
 assert.equal(f.captures.length, 1);
 assert.equal(f.captures[0].meta.interrupted, true);
 assert.match(f.captures[0].meta.interruptionReason, /hidden/);
 assert.equal(await f.captures[0].blob.text(), 'exact microphone bytes');
 assert.ok(f.track.stopCount >= 1);
 await f.recorder.dispose();
});

test('independent: failed host save retains the exact raw take and forbids conflicting new capture', async () => {
 let fail = true;
 const f = fixture({recording: () => { if (fail) throw Error('provider unavailable'); }});
 await f.recorder.start({songId: 's', versionId: 'v', blockId: 'chorus', kind: 'Harmony'}); await settle();
 await f.recorder.stop();
 assert.equal(f.captures.length, 0);
 assert.equal(await f.recorder.getPending().blob.text(), 'exact microphone bytes');
 await assert.rejects(f.recorder.start({blockId: 'new'}), /previous recording/);
 fail = false;
 assert.equal(await f.recorder.retryPending(), true);
 assert.equal(f.captures.length, 1);
 assert.equal(f.captures[0].meta.blockId, 'chorus');
 assert.equal(f.recorder.getPending(), null);
 await f.recorder.dispose();
});
