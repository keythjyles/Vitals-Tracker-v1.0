import test from 'node:test';
import assert from 'node:assert/strict';
import {SCHEMA, createProject, createLayer, normalizeBlueprint, layerWindow, sourceTimeAt, layerGainAt, effectiveDuration, validateBlueprint, buildHandoff} from './blueprint.js';
import {CompositionPlayer, canRecordMicrophone, createMicrophoneRecorder} from './media.js';

const source = (overrides = {}) => ({id: 'song', type: 'audio', name: 'Original song.wav', mime: 'audio/wav', duration: 182.4,
  bytes: 1000, sha256: 'a'.repeat(64), reference: {provider: 'drive', id: 'source-drive-id'}, ...overrides});
const composition = (overrides = {}) => createProject({id: 'test-project', assets: [source()],
  layers: [createLayer('audio', 'song', {id: 'song-placement', name: 'Song', start: 2, sourceIn: 85})], ...overrides});

test('blank OUT selects the remainder of the original without stretching the song', () => {
  const p = composition(), layer = p.layers[0], asset = p.assets[0];
  assert.equal(layer.sourceOut, null); assert.equal(layer.rate, 1);
  assert.deepEqual(layerWindow(layer, asset), {start: 2, end: 99.4, duration: 97.4, sourceIn: 85, sourceOut: 182.4, rate: 1});
  assert.equal(sourceTimeAt(layer, 3, asset), 86);
});

test('timeline OUT is exclusive and source IN is independent of placement IN', () => {
  const layer = createLayer('audio', 'song', {start: 10, sourceIn: 85, sourceOut: 116});
  assert.equal(sourceTimeAt(layer, 9.999, source()), null);
  assert.equal(sourceTimeAt(layer, 10, source()), 85);
  assert.equal(sourceTimeAt(layer, 40.999, source()), 115.999);
  assert.equal(sourceTimeAt(layer, 41, source()), null);
});

test('placement duration crops at the existing rate and cannot run past source OUT', () => {
  const layer = createLayer('audio', 'song', {sourceIn: 85, sourceOut: 116, duration: 12});
  assert.equal(layerWindow(layer, source()).duration, 12); assert.equal(layer.rate, 1);
  assert.equal(sourceTimeAt(layer, 12, source()), null);
  layer.duration = 100; assert.equal(layerWindow(layer, source()).duration, 31);
});

test('explicit composition duration governs output even when a natural-end song is longer', () => {
  const p = composition({output: {duration: 60.6}});
  assert.equal(effectiveDuration(p), 60.6);
  assert.equal(buildHandoff(p).output.duration, 60.6);
  assert.equal(buildHandoff(p).layers[0].sourceOut, null);
});

test('two insertions of one source retain independent windows and gains', () => {
  const p = composition();
  p.layers.push(createLayer('audio', 'song', {id: 'second', start: 30, sourceIn: 100, sourceOut: 110, gain: .25}));
  p.layers[0].gain = .6;
  assert.equal(sourceTimeAt(p.layers[1], 31, source()), 101);
  assert.equal(layerGainAt(p.layers[0], 31, source()), .6);
  assert.equal(layerGainAt(p.layers[1], 31, source()), .25);
});

test('fade and solo are evaluated against placement clock, and mute remains exact zero', () => {
  const layer = createLayer('audio', 'song', {start: 10, sourceIn: 85, sourceOut: 95, gain: .8, fadeIn: 2, fadeOut: 4});
  assert.equal(layerGainAt(layer, 11, source()), .4);
  assert.equal(layerGainAt(layer, 18, source()), .4);
  assert.equal(layerGainAt(layer, 20, source()), 0);
  assert.equal(layerGainAt(layer, 15, source(), true), 0);
  layer.solo = true; assert.equal(layerGainAt(layer, 15, source(), true), .8);
  layer.muted = true; assert.equal(layerGainAt(layer, 15, source()), 0);
});

test('disabled source choices survive project drafts and disappear from renderer payload', () => {
  const p = composition();
  p.assets.push(source({id: 'alternative', reference: {provider: 'browser', id: 'unconnected'}}));
  p.layers.push(createLayer('audio', 'alternative', {id: 'choice', enabled: false}));
  const handoff = buildHandoff(p);
  assert.equal(p.layers.length, 2); assert.equal(handoff.layers.length, 1); assert.equal(handoff.assets.length, 1);
  assert.equal(handoff.readiness.ready, true); assert.equal(handoff.schema, SCHEMA);
});

test('opaque object URLs are never mistaken for preserved renderable source files', () => {
  for (const reference of [{provider: 'browser', id: 'file'}, {provider: 'local', path: 'foo.wav'}, {url: 'blob:local-asset'}]) {
    const p = composition({assets: [source({reference})]});
    assert.equal(validateBlueprint(p).valid, true); assert.equal(validateBlueprint(p).ready, false);
    assert.deepEqual(validateBlueprint(p).missingAssets, ['song']);
  }
  const p = composition({assets: [source({reference: {url: 'blob:local'}, previewUrl: 'blob:preview', dataUrl: 'data:audio/wav;base64,AAA'})]});
  assert.doesNotMatch(JSON.stringify(buildHandoff(p)), /blob:|data:audio/);
});

test('malformed inputs and impossible trims report invalid instead of throwing', () => {
  for (const bad of [null, {...composition(), layers: [null]}, {...composition(), assets: [null]}]) {
    assert.doesNotThrow(() => validateBlueprint(bad)); assert.equal(validateBlueprint(bad).valid, false);
  }
  const p = composition(); p.layers[0].sourceOut = 50;
  assert.equal(validateBlueprint(p).valid, false);
  p.layers[0].sourceOut = 200; assert.equal(validateBlueprint(p).valid, false);
});

test('handoff retains exact source timestamps and explicitly reports composition frame rounding', () => {
  const p = composition(); p.layers[0].start = 2.123; p.layers[0].sourceIn = 85.123;
  const handoff = buildHandoff(p);
  assert.equal(handoff.layers[0].start, 2.123); assert.equal(handoff.layers[0].sourceIn, 85.123);
  assert.equal(handoff.layers[0].timelineFrames.in, 53); assert.equal(handoff.timing.out, 'exclusive');
  assert.equal(handoff.timing.sourceTrimChangesRate, false);
});

class FakeMedia {
  readyState = 2; duration = 182.4; currentTime = 0; paused = true; volume = 1; muted = false;
  videoWidth = 1080; videoHeight = 1920;
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  load() {} setAttribute() {} removeAttribute() {} addEventListener() {}
}
function playerFixture(p = composition({output: {duration: 10}})) {
  let now = 0, frame;
  const media = [];
  const player = new CompositionPlayer({project: p, resolveAsset: () => 'data:audio/wav;base64,AA', AudioContext: null,
    createElement: () => { const el = new FakeMedia(); media.push(el); return el; }, now: () => now,
    requestFrame: callback => { frame = callback; return 1; }, cancelFrame: () => { frame = null; }});
  return {player, media, tick: seconds => { now = seconds * 1000; const callback = frame; frame = null; callback?.(); }};
}

test('preview seeks the source to exact IN and immediately applies level and mute edits', async () => {
  const {player, media} = playerFixture(); await player.ready;
  player.seek(3); assert.equal(media[0].currentTime, 86);
  const next = normalizeBlueprint(player.project); next.layers[0].gain = .25;
  await player.setProject(next); assert.equal(player.time, 3); assert.equal(media[0].volume, .25);
  next.layers[0].muted = true; await player.setProject(next); assert.equal(media[0].volume, 0); assert.equal(media[0].muted, true);
  await player.destroy();
});

test('bounded playback stops at selection OUT and leaves no playing source', async () => {
  const {player, media, tick} = playerFixture(); await player.ready;
  player.setSelection({in: 3, out: 4}); await player.play();
  assert.equal(player.time, 3); assert.equal(media[0].currentTime, 86);
  tick(1.2); assert.equal(player.time, 4); assert.equal(player.playing, false); assert.equal(media[0].paused, true);
  await player.destroy();
});

test('loop selection returns to its exact IN without changing song speed', async () => {
  const {player, media, tick} = playerFixture(); await player.ready;
  player.setSelection({in: 3, out: 4, loop: true}); await player.play(); tick(1.25);
  assert.equal(player.time, 3.25); assert.equal(media[0].currentTime, 86.25); assert.equal(media[0].playbackRate, 1);
  await player.destroy();
});

test('two uses of one asset have independent media playheads, and unresolved assets are visible issues', async () => {
  const p = composition(); p.layers.push(createLayer('audio', 'song', {id: 'second', start: 2, sourceIn: 100}));
  const {player, media} = playerFixture(p); await player.ready; player.seek(3);
  assert.equal(media.length, 2); assert.equal(media[0].currentTime, 86); assert.equal(media[1].currentTime, 101);
  await player.destroy();
  const missing = new CompositionPlayer({project: p, resolveAsset: () => null, AudioContext: null}); await missing.ready;
  assert.match(missing.issues.join(' '), /not connected/); await missing.destroy();
});

class FakeRecorder {
  static instances = []; static isTypeSupported(type) { return type === 'audio/webm;codecs=opus'; }
  constructor(stream, options) { this.stream = stream; this.mimeType = options?.mimeType || ''; this.state = 'inactive'; FakeRecorder.instances.push(this); }
  start() { this.state = 'recording'; } pause() { this.state = 'paused'; } resume() { this.state = 'recording'; }
  stop() { this.state = 'inactive'; queueMicrotask(() => { this.ondataavailable({data: new Blob(['real chunks'])}); this.onstop(); }); }
}
const fakeTrack = () => ({stopped: false, stop() { this.stopped = true; }});

test('microphone take retains composition origin, records bytes, excludes paused time and releases hardware', async () => {
  let now = 0; const track = fakeTrack();
  const rec = createMicrophoneRecorder({MediaRecorder: FakeRecorder, mediaDevices: {getUserMedia: async () => ({getTracks: () => [track]})}, secure: true, now: () => now});
  await rec.start({start: 12.4, offset: .1}); now = 1000; rec.pause(); now = 11000; rec.resume(); now = 12500;
  const take = await rec.stop();
  assert.equal(take.start, 12.4); assert.equal(take.offset, .1); assert.equal(take.duration, 2.5);
  assert.ok(take.blob.size > 0); assert.equal(track.stopped, true); assert.equal(rec.state, 'stopped');
});

test('microphone permission cancellation releases a late-arriving stream without a phantom take', async () => {
  let resolvePermission; const track = fakeTrack(); let takes = 0;
  const rec = createMicrophoneRecorder({MediaRecorder: FakeRecorder, mediaDevices: {getUserMedia: () => new Promise(resolve => { resolvePermission = resolve; })}, secure: true, onTake: () => { takes++; }});
  const pending = rec.start(); assert.equal(rec.state, 'requesting'); await rec.stop();
  resolvePermission({getTracks: () => [track]}); await pending;
  assert.equal(track.stopped, true); assert.equal(takes, 0); assert.equal(rec.state, 'stopped');
});

test('microphone denial and missing capabilities produce honest unavailable states', async () => {
  assert.equal(canRecordMicrophone({mediaDevices: null, MediaRecorder: FakeRecorder, secure: true}).available, false);
  const error = Object.assign(new Error('denied'), {name: 'NotAllowedError'});
  const states = [];
  const rec = createMicrophoneRecorder({MediaRecorder: FakeRecorder, mediaDevices: {getUserMedia: async () => { throw error; }}, secure: true, onState: state => states.push(state)});
  await assert.rejects(rec.start(), /denied/);
  assert.equal(rec.state, 'error'); assert.match(states.at(-1).error, /denied by the chat/);
});

test('cancelled microphone takes release tracks and never insert discarded bytes', async () => {
  const track = fakeTrack(); let takes = 0;
  const rec = createMicrophoneRecorder({MediaRecorder: FakeRecorder, mediaDevices: {getUserMedia: async () => ({getTracks: () => [track]})}, secure: true, onTake: () => { takes++; }});
  await rec.start(); await rec.cancel(); assert.equal(track.stopped, true); assert.equal(takes, 0);
});
