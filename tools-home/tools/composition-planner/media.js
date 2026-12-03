import {normalizeBlueprint, validateBlueprint, layerWindow, sourceTimeAt, layerGainAt, effectiveDuration, assetFor} from './blueprint.js';

const number = value => Number.isFinite(value) ? value : 0;
const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const message = error => error?.message || String(error);
const defaultNow = () => globalThis.performance?.now?.() ?? Date.now();
const events = (element, success, timeout = 15000) => new Promise((resolve, reject) => {
  let timer;
  const done = () => { clearTimeout(timer); element.removeEventListener(success, ok); element.removeEventListener('error', bad); };
  const ok = () => { done(); resolve(element); };
  const bad = () => { done(); reject(new Error('This media source could not be decoded.')); };
  element.addEventListener(success, ok, {once: true}); element.addEventListener('error', bad, {once: true});
  timer = setTimeout(() => { done(); reject(new Error('Media loading timed out; reconnect the source.')); }, timeout);
});

/** Native-browser planning preview; final deterministic renders use the specialist blueprint. */
export class CompositionPlayer {
  constructor({canvas, project, resolveAsset = () => null, onTime = () => {}, onState = () => {}, previewWidth = 540,
    createElement = tag => document.createElement(tag), now = defaultNow,
    requestFrame = callback => requestAnimationFrame(callback), cancelFrame = handle => cancelAnimationFrame(handle),
    AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext, URL = globalThis.URL} = {}) {
    this.canvas = canvas; this.context = canvas?.getContext?.('2d') || null;
    this.resolveAsset = resolveAsset; this.onTime = onTime; this.onState = onState;
    this.previewWidth = previewWidth; this._createElement = createElement; this._now = now;
    this._requestFrame = requestFrame; this._cancelFrame = cancelFrame; this._AudioContext = AudioContext; this._URL = URL;
    this.project = normalizeBlueprint(project || {}); this.time = 0; this.playing = false;
    this.selection = {in: 0, out: null, loop: false}; this.issues = [];
    this._items = new Map(); this._listeners = new Set(); this._frame = null; this._destroyed = false;
    this._context = null; this._master = null; this._captureDestination = null;
    this._pending = this.setProject(this.project);
  }
  get duration() { return effectiveDuration(this._resolvedProject()); }
  get ready() { return this._pending; }
  get microphoneAvailable() { return canRecordMicrophone().available; }
  subscribe(listener) { this._listeners.add(listener); return () => this._listeners.delete(listener); }
  _emit(state, detail = {}) {
    const value = {state, time: this.time, duration: this.duration, playing: this.playing, issues: [...this.issues], ...detail};
    this.onState(value); for (const listener of this._listeners) listener(value);
  }
  _asset(layer) {
    const asset = assetFor(this.project, layer);
    const loaded = this._items.get(layer.id);
    return loaded?.duration && !Number.isFinite(asset?.duration) ? {...asset, duration: loaded.duration} : asset;
  }
  _resolvedProject() { return {...this.project, assets: this.project.assets.map(asset => {
    const item = [...this._items.values()].find(value => value.assetId === asset.id && value.duration);
    return item && !Number.isFinite(asset.duration) ? {...asset, duration: item.duration} : asset;
  })}; }
  _release(item) {
    try { item.element?.pause?.(); } catch {}
    try { item.source?.disconnect(); item.gain?.disconnect(); } catch {}
    if (item.ownedUrl) this._URL.revokeObjectURL(item.ownedUrl);
    if (item.element && item.ownedElement) { item.element.removeAttribute?.('src'); item.element.load?.(); }
  }
  async setProject(project) {
    if (this._destroyed) throw new Error('The preview has closed.');
    const next = normalizeBlueprint(project);
    const valid = validateBlueprint(next, {requireSourceIdentity: false});
    if (!valid.valid) throw new Error(valid.errors.join(' '));
    this.project = next;
    const keep = new Set(next.layers.map(layer => layer.id));
    for (const [key, item] of this._items) if (!keep.has(key)) { this._release(item); this._items.delete(key); }
    if (this.canvas) {
      const width = Math.max(1, Math.min(next.output.width, this.previewWidth));
      const height = Math.round(width * next.output.height / next.output.width);
      if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    }
    this.issues = []; this._syncMedia(); this.draw();
    const preparing = this.prepare(); this._pending = preparing; return preparing;
  }
  async _load(layer) {
    if (layer.type === 'text') return;
    const asset = assetFor(this.project, layer);
    const key = JSON.stringify([layer.assetId, asset?.sha256, asset?.bytes, asset?.reference]);
    let item = this._items.get(layer.id);
    if (item?.key === key && !item.failed) return item.promise;
    if (item) this._release(item);
    item = {key, assetId: layer.assetId, failed: false}; this._items.set(layer.id, item);
    item.promise = (async () => {
      if (!asset) throw new Error(`Source is not connected: ${layer.name}.`);
      const resolved = await this.resolveAsset(asset);
      if (!resolved) throw new Error(`Source is not connected: ${asset.name || asset.id}.`);
      const given = resolved && typeof resolved === 'object' && !(resolved instanceof Blob) ? resolved : null;
      let url = typeof resolved === 'string' ? resolved : given?.url;
      const blob = resolved instanceof Blob ? resolved : given?.blob;
      if (blob) { url = this._URL.createObjectURL(blob); item.ownedUrl = url; }
      const element = given?.element || this._createElement(layer.type === 'image' ? 'img' : layer.type);
      item.element = element; item.ownedElement = !given?.element; item.type = layer.type;
      if (layer.type === 'image') {
        if (!element.complete || !element.naturalWidth) {
          if (!url && !given?.element) throw new Error('Image bytes are missing.');
          const loaded = events(element, 'load'); if (url) { element.crossOrigin = 'anonymous'; element.src = url; } await loaded;
        }
      } else {
        element.preload = 'auto'; element.playsInline = true; element.loop = false;
        element.setAttribute?.('playsinline', '');
        if (url) { element.crossOrigin = 'anonymous'; element.src = url; }
        if (element.readyState < 2) { const loaded = events(element, 'loadeddata'); element.load?.(); await loaded; }
        item.duration = Number.isFinite(element.duration) ? element.duration : null;
        element.addEventListener?.('seeked', () => { if (!this.playing) this.draw(); });
        if (this._context) this._connectAudio(item);
      }
      if (this._destroyed || this._items.get(layer.id) !== item) { this._release(item); return; }
      item.ready = true; this._syncMedia(); this.draw(); return item;
    })().catch(error => {
      item.failed = true; item.ready = false;
      if (!this._destroyed && this._items.get(layer.id) === item) {
        const issue = message(error); if (!this.issues.includes(issue)) this.issues.push(issue);
        this._emit('source-unavailable', {layerId: layer.id, error: issue});
      }
      this._release(item); return item;
    });
    return item.promise;
  }
  async prepare() {
    await Promise.all(this.project.layers.filter(layer => layer.enabled !== false).map(layer => this._load(layer)));
    this._syncMedia(); this.draw(); return this;
  }
  _connectAudio(item) {
    if (!this._context || item.source || item.type === 'image') return;
    try {
      item.source = this._context.createMediaElementSource(item.element);
      item.gain = this._context.createGain(); item.source.connect(item.gain); item.gain.connect(this._master);
      item.element.volume = 1; item.element.muted = false;
    } catch (error) { this.issues.push(`Audio routing failed: ${message(error)}`); throw error; }
  }
  async ensureAudio() {
    if (!this._context && this._AudioContext) {
      this._context = new this._AudioContext(); this._master = this._context.createGain(); this._master.gain.value = 1;
      this._master.connect(this._context.destination);
      if (this._context.createMediaStreamDestination) { this._captureDestination = this._context.createMediaStreamDestination(); this._master.connect(this._captureDestination); }
      for (const item of this._items.values()) if (item.element && !item.failed) this._connectAudio(item);
    }
    if (this._context?.state === 'suspended') await this._context.resume();
    this._syncMedia();
  }
  setSelection(selection = {}) {
    const next = {...this.selection, ...selection};
    if (!Number.isFinite(next.in) || next.in < 0 || (next.out !== null && (!Number.isFinite(next.out) || next.out <= next.in))) throw new Error('Selection OUT must follow IN.');
    this.selection = next; return {...next};
  }
  seek(seconds) {
    const end = this.duration;
    this.time = clamp(number(seconds), 0, end || Math.max(0, number(seconds)));
    this._clockTime = this.time; this._clockWall = this._now(); this._syncMedia(true); this.draw(); this.onTime(this.time);
    return this.time;
  }
  _syncMedia(exact = false) {
    const hasSolo = this.project.layers.some(layer => layer.enabled !== false && layer.solo && ['audio', 'video'].includes(layer.type));
    for (const layer of this.project.layers) {
      const item = this._items.get(layer.id);
      if (!item?.ready || !['audio', 'video'].includes(layer.type)) continue;
      const el = item.element, asset = this._asset(layer), sourceTime = sourceTimeAt(layer, this.time, asset);
      const active = sourceTime !== null;
      const gain = layerGainAt(layer, this.time, asset, hasSolo);
      if (item.gain) item.gain.gain.value = gain;
      else { el.volume = clamp(gain, 0, 1); el.muted = gain === 0; }
      el.playbackRate = layer.rate;
      if ('preservesPitch' in el) el.preservesPitch = layer.rate === 1;
      if (!active) { el.pause(); continue; }
      const maxTime = Number.isFinite(el.duration) ? Math.max(0, el.duration - .000001) : sourceTime;
      const desired = clamp(sourceTime, 0, maxTime);
      if (Math.abs(el.currentTime - desired) > (exact || !this.playing ? .001 : .12)) {
        try { el.currentTime = desired; } catch {}
      }
      if (this.playing && el.paused && !item.starting) {
        item.starting = true;
        Promise.resolve(el.play()).then(() => { item.starting = false; if (!this.playing) el.pause(); }).catch(error => {
          item.starting = false;
          const issue = `Playback unavailable: ${message(error)}`;
          if (!this.issues.includes(issue)) this.issues.push(issue);
          this.pause(); this._emit('playback-error', {error: issue});
        });
      } else if (!this.playing && !el.paused) el.pause();
    }
  }
  async play() {
    if (this._destroyed) throw new Error('The preview has closed.');
    if (this.playing) return this;
    await this.ensureAudio(); await this.prepare();
    if (this.playing) return this;
    const end = Math.min(this.selection.out ?? Infinity, this.duration);
    if (!(end > this.selection.in)) throw new Error('Connect timed media or set a composition duration before playback.');
    if (this.time < this.selection.in || this.time >= end) this.seek(this.selection.in);
    this.playing = true; this._clockTime = this.time; this._clockWall = this._now();
    this._syncMedia(true); this._emit('playing'); this._tick(); return this;
  }
  _tick() {
    if (!this.playing || this._destroyed) return;
    const end = Math.min(this.selection.out ?? Infinity, this.duration);
    let next = this._clockTime + (this._now() - this._clockWall) / 1000;
    if (next >= end) {
      if (this.selection.loop && end > this.selection.in) {
        next = this.selection.in + ((next - this.selection.in) % (end - this.selection.in));
        this._clockTime = next; this._clockWall = this._now(); this.time = next; this._syncMedia(true);
      } else { this.time = end; this.pause(); this.onTime(this.time); return; }
    }
    this.time = next; this._syncMedia(); this.draw(); this.onTime(this.time);
    this._frame = this._requestFrame(() => this._tick());
  }
  pause() {
    this.playing = false;
    if (this._frame !== null) this._cancelFrame(this._frame);
    this._frame = null;
    for (const item of this._items.values()) item.element?.pause?.();
    this._syncMedia(); this.draw(); this._emit('paused'); return this.time;
  }
  draw() {
    const ctx = this.context, canvas = this.canvas;
    if (!ctx || !canvas) return;
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = this.project.output.background || '#000000'; ctx.fillRect(0, 0, W, H);
    for (const layer of this.project.layers) {
      if (layer.type === 'audio' || sourceTimeAt(layer, this.time, this._asset(layer)) === null) continue;
      const g = layer.geometry, item = this._items.get(layer.id);
      if (layer.type !== 'text' && !item?.ready) continue;
      ctx.save(); ctx.globalAlpha = g.opacity; ctx.translate(g.x * W, g.y * H); ctx.rotate(g.rotation * Math.PI / 180); ctx.scale(g.scale, g.scale);
      if (layer.type === 'text') {
        const text = layer.text, size = text.fontSize * H;
        ctx.font = `${text.weight || 500} ${size}px ${text.fontFamily || 'sans-serif'}`;
        ctx.fillStyle = text.color || '#ffffff'; ctx.textAlign = text.align || 'center'; ctx.textBaseline = 'middle';
        const lines = String(text.value).split('\n'), lineHeight = size * 1.2;
        const x = text.align === 'left' ? -g.width * W / 2 : text.align === 'right' ? g.width * W / 2 : 0;
        lines.forEach((line, index) => ctx.fillText(line, x, (index - (lines.length - 1) / 2) * lineHeight, g.width * W));
      } else {
        const el = item.element, sw = el.videoWidth || el.naturalWidth || W, sh = el.videoHeight || el.naturalHeight || H;
        const tw = g.width * W, th = g.height === null ? tw * sh / sw : g.height * H;
        let dw = tw, dh = th, sx = 0, sy = 0, cw = sw, ch = sh;
        if (g.fit === 'contain') { const scale = Math.min(tw / sw, th / sh); dw = sw * scale; dh = sh * scale; }
        else if (g.fit === 'cover') { const scale = Math.max(tw / sw, th / sh); cw = tw / scale; ch = th / scale; sx = (sw - cw) / 2; sy = (sh - ch) / 2; }
        try { ctx.drawImage(el, sx, sy, cw, ch, -dw / 2, -dh / 2, dw, dh); }
        catch (error) { if (!item.paintError) { item.paintError = message(error); this.issues.push(`Picture preview unavailable: ${item.paintError}`); } }
      }
      ctx.restore();
    }
  }
  async destroy() {
    this.pause(); this._destroyed = true;
    for (const item of this._items.values()) this._release(item);
    this._items.clear(); this._listeners.clear();
    if (this._context && this._context.state !== 'closed') await this._context.close();
  }
}

export function canRecordMicrophone({mediaDevices = globalThis.navigator?.mediaDevices, MediaRecorder = globalThis.MediaRecorder, secure = globalThis.isSecureContext} = {}) {
  if (globalThis.origin === 'null') return {available: false, reason: 'This embedded chat preview has no microphone permission. Recording is available only in a microphone-enabled host.'};
  if (secure === false) return {available: false, reason: 'Microphone recording requires a secure page.'};
  if (!mediaDevices?.getUserMedia || !MediaRecorder) return {available: false, reason: 'Microphone recording is unavailable in this chat or browser.'};
  try {
    const policy = globalThis.document?.permissionsPolicy || globalThis.document?.featurePolicy;
    if (policy?.allowsFeature && !policy.allowsFeature('microphone')) return {available: false, reason: 'This chat does not grant microphone access to embedded controls.'};
  } catch {}
  return {available: true, reason: 'Microphone permission is requested only when Record is pressed.'};
}

function recorderMime(Recorder, audioOnly, preferred) {
  const candidates = audioOnly ? ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'] : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  if (preferred) candidates.unshift(preferred);
  return candidates.find(type => Recorder.isTypeSupported?.(type)) || '';
}

export function createMicrophoneRecorder({onState = () => {}, onTake = () => {}, mediaDevices = globalThis.navigator?.mediaDevices,
  MediaRecorder = globalThis.MediaRecorder, now = defaultNow, secure = globalThis.isSecureContext} = {}) {
  let state = 'idle', recorder = null, stream = null, chunks = [], began = 0, elapsed = 0, intent = null, resolveStop, rejectStop, stopping, token = 0, cancelled = false;
  const status = (next, extra = {}) => { state = next; onState({state, ...extra}); };
  const release = () => { for (const track of stream?.getTracks?.() || []) track.stop(); stream = null; };
  const support = () => canRecordMicrophone({mediaDevices, MediaRecorder, secure});
  const api = {
    get state() { return state; }, get support() { return support(); },
    async start({start = 0, offset = 0} = {}) {
      if (!['idle', 'stopped', 'error', 'unsupported'].includes(state)) throw new Error('A recording is already active.');
      const available = support(); if (!available.available) { status('unsupported', {reason: available.reason}); throw new Error(available.reason); }
      const current = ++token; cancelled = false; status('requesting'); intent = {start, offset}; chunks = [];
      try {
        const opened = await mediaDevices.getUserMedia({audio: {echoCancellation: false, noiseSuppression: false, autoGainControl: false}, video: false});
        if (current !== token) { for (const track of opened.getTracks()) track.stop(); return null; }
        stream = opened;
        const mimeType = recorderMime(MediaRecorder, true);
        recorder = new MediaRecorder(stream, mimeType ? {mimeType} : {});
        stopping = new Promise((resolve, reject) => { resolveStop = resolve; rejectStop = reject; });
        // A consumer may wait until Stop to attach; keep errors from becoming unhandled rejections.
        stopping.catch(() => {});
        recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
        recorder.onerror = event => {
          const error = event.error || new Error('Recording failed.'); release(); status('error', {error: message(error)}); rejectStop(error);
        };
        recorder.onstop = () => {
          release();
          if (state === 'error') return;
          if (cancelled) { chunks = []; status('stopped'); resolveStop(null); return; }
          const take = {blob: new Blob(chunks, {type: recorder.mimeType || mimeType || 'application/octet-stream'}),
            mimeType: recorder.mimeType || mimeType, duration: elapsed, ...intent};
          chunks = []; status('stopped'); resolveStop(take); onTake(take);
        };
        elapsed = 0; began = now(); recorder.start(100); status('recording');
        for (const track of stream.getTracks()) track.addEventListener?.('ended', () => { if (state === 'recording' || state === 'paused') api.stop(); });
        return api;
      } catch (error) {
        release(); status('error', {error: error?.name === 'NotAllowedError' ? 'Microphone access was denied by the chat, browser, or device.' : message(error)}); throw error;
      }
    },
    async stop() {
      if (state === 'requesting') { token++; release(); status('stopped'); return null; }
      if (!recorder || !['recording', 'paused', 'stopping'].includes(state)) return null;
      if (state !== 'stopping') { if (state === 'recording') elapsed += Math.max(0, (now() - began) / 1000); status('stopping'); try { recorder.stop(); } catch (error) { release(); status('error', {error: message(error)}); rejectStop(error); } }
      return stopping;
    },
    async cancel() { cancelled = true; token++; const result = api.stop(); release(); await result; },
    pause() { if (state === 'recording') { elapsed += Math.max(0, (now() - began) / 1000); recorder.pause(); status('paused'); } },
    resume() { if (state === 'paused') { recorder.resume(); began = now(); status('recording'); } },
  };
  return api;
}

/** Real-time draft capture includes the actual mixed audio bus when WebAudio is available. */
export async function captureComposition(player, {fps = 25, mimeType: preferred, MediaRecorder = globalThis.MediaRecorder,
  MediaStream = globalThis.MediaStream, onState = () => {}} = {}) {
  if (!player.canvas?.captureStream || !MediaRecorder || !MediaStream) throw new Error('Draft video capture is unavailable in this chat or browser.');
  await player.ensureAudio(); await player.prepare();
  if (!player._captureDestination) throw new Error('Audio-safe video capture is unavailable; the preview has no recordable mix bus.');
  const end = Math.min(player.selection.out ?? Infinity, player.duration);
  if (!(end > player.selection.in)) throw new Error('The selected composition has no recordable duration.');
  if (player.time < player.selection.in || player.time >= end) player.seek(player.selection.in);
  const videoStream = player.canvas.captureStream(fps);
  const audioTracks = player._captureDestination.stream.getAudioTracks().map(track => track.clone());
  const stream = new MediaStream([...videoStream.getVideoTracks(), ...audioTracks]);
  const mimeType = recorderMime(MediaRecorder, false, preferred);
  let recorder;
  try { recorder = new MediaRecorder(stream, mimeType ? {mimeType} : {}); }
  catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
  const chunks = [], start = player.time;
  let finished = false, resolveResult, rejectResult, unlisten = () => {}, capturedDuration = 0;
  const result = new Promise((resolve, reject) => { resolveResult = resolve; rejectResult = reject; }); result.catch(() => {});
  const release = () => { unlisten(); stream.getTracks().forEach(track => track.stop()); };
  recorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
  recorder.onstop = () => { release(); const type = recorder.mimeType || mimeType; const take = {blob: new Blob(chunks, {type}), mimeType: type, duration: capturedDuration, start}; onState({state: 'stopped', take}); resolveResult(take); };
  recorder.onerror = event => { finished = true; release(); const error = event.error || new Error('Draft capture failed.'); onState({state: 'error', error: message(error)}); rejectResult(error); };
  const stop = () => {
    if (!finished) { finished = true; capturedDuration = Math.max(0, player.time - start); player.pause(); try { recorder.stop(); } catch (error) { release(); rejectResult(error); } }
    return result;
  };
  unlisten = player.subscribe(value => { if (value.state === 'paused' && !finished) stop(); });
  try { recorder.start(100); onState({state: 'recording'}); await player.play(); }
  catch (error) { finished = true; release(); if (recorder.state !== 'inactive') recorder.stop(); rejectResult(error); throw error; }
  return {stop, result, get state() { return recorder.state; }, mimeType: recorder.mimeType || mimeType};
}
