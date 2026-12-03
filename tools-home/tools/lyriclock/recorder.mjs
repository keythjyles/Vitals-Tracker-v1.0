/**
 * LyricLock adapter of the existing SxLock standalone microphone recorder.
 * Source: sxlock.js startLiveTake / finishLiveTake, standalone mode.
 * The protected SxLock production implementation is intentionally untouched.
 * Storage is supplied by the host; this module neither uploads nor records
 * anything outside an explicitly started microphone take.
 */
export const GS_RECORDING_LIMITS = Object.freeze({seconds: 600, bytes: 32 * 1024 * 1024});
export const GS_RECORDING_MIME_TYPES = Object.freeze([
 'audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus',
]);

export function setupLyricRecorder({
 onRecording = async () => {}, onStatus = () => {}, onState = () => {},
 onElapsed = () => {}, onChunk, onDiscard,
 // Injectable platform allows lifecycle tests without requesting a real mic.
 platform = {},
} = {}) {
 const nav = platform.navigator ?? globalThis.navigator;
 const doc = platform.document ?? globalThis.document;
 const win = platform.window ?? globalThis.window;
 const Recorder = platform.MediaRecorder ?? globalThis.MediaRecorder;
 const now = platform.now ?? (() => performance.now());
 const iso = platform.iso ?? (() => new Date().toISOString());
 const every = platform.setInterval ?? globalThis.setInterval;
 const cancelEvery = platform.clearInterval ?? globalThis.clearInterval;
 const uid = platform.uid ?? (() => globalThis.crypto?.randomUUID?.() ??
  'take-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
 let take = null, pending = null, disposed = false;

 const emitStatus = message => { try { onStatus(message); } catch {} };
 const emitState = state => { try { onState(state); } catch {} };
 const release = current => {
  cancelEvery(current.timer);
  current.state = 'released';
  current.stream?.getTracks().forEach(track => { try { track.stop(); } catch {} });
  if (take === current) { take = null; emitState('idle'); }
  current.resolve?.();
 };
 const metadata = current => {
  const duration = current.startedAt ? Math.max(0, (current.stoppedClock - current.clock) / 1000) : 0;
  const mimeType = current.recorder?.mimeType || 'audio/webm';
  const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
  const title = (current.context.name || current.context.kind || 'Voice')
   .replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 70) || 'Voice';
  return {...current.context, id: current.id, origin: 'microphone', mimeType,
   name: current.context.name || `${title}_Rec_${(current.startedAt || current.requestedAt).replace(/[:.]/g, '-')}.${extension}`,
   recordedAt: current.startedAt || current.requestedAt, duration, durationSeconds: duration,
   interrupted: Boolean(current.error), interruptionReason: current.error || null,
   capture: {recordedAt: current.startedAt, mode: 'standalone', sourceVideo: null,
    sourceRef: null, startSeconds: null, endSeconds: null,
    recordedDurationSeconds: duration, microphoneOnly: true,
    sourceTool: 'GS-TOOL-SXLOCK', adapterTool: 'GS-TOOL-LYRICLOCK'},
  };
 };
 async function discardChunks(current) {
  if (onDiscard) await onDiscard({recordingId: current.id});
 }
 async function finish(current) {
  if (current.state === 'saving' || current.state === 'released') return;
  current.stoppedClock ??= now();
  current.state = 'saving';
  cancelEvery(current.timer);
  current.stream?.getTracks().forEach(track => { try { track.stop(); } catch {} });
  emitState('saving');
  try {
   await current.chunkQueue;
   const meta = metadata(current);
   const blob = new Blob(current.chunks, {type: meta.mimeType});
   if (!blob.size || !current.startedAt) {
    await discardChunks(current);
    emitStatus(current.error || 'No microphone audio captured.');
    return;
   }
   // Preserve the raw take until the host confirms its actual storage.
   pending = {blob, meta, recordingId: current.id};
   await onRecording(blob, meta);
   pending = null;
   await discardChunks(current);
   emitStatus((current.error ? current.error + ' ' : '') + 'Recording captured.');
  } catch (error) {
   emitStatus('Recording save did not complete. ' + (error?.message || 'The raw take is retained for retry.'));
  } finally {
   current.chunks = [];
   release(current);
  }
 }
 function stop(reason) {
  const current = take;
  if (!current) return Promise.resolve();
  if (reason && typeof reason === 'string') current.error ||= reason;
  current.cancelled = true;
  if (current.state === 'saving' || current.state === 'released') return current.done;
  if (current.recorder?.state === 'recording' || current.recorder?.state === 'paused') {
   current.stoppedClock ??= now();
   try { current.recorder.stop(); }
   catch { void finish(current); }
  }
  return current.done;
 }
 async function start(context = {}) {
  if (disposed) throw Error('The recorder is closed.');
  if (take) return false;
  if (pending) throw Error('Save or retry the previous recording before starting another.');
  if (!nav?.mediaDevices?.getUserMedia || !Recorder) {
   throw Error('Live recording needs a supported browser on HTTPS.');
  }
  const current = {id: uid(), state: 'requesting', chunks: [], bytes: 0,
   context: Object.freeze(Object.fromEntries(
    ['songId', 'versionId', 'blockId', 'kind', 'name'].map(key => [key, context[key] ?? null]))),
   requestedAt: iso(), cancelled: false, chunkQueue: Promise.resolve(), index: 0,
  };
  current.done = new Promise(resolve => { current.resolve = resolve; });
  take = current;
  emitState('requesting');
  emitStatus('Allow microphone access to record.');
  try {
   current.stream = await nav.mediaDevices.getUserMedia({
    audio: {echoCancellation: true, noiseSuppression: true}, video: false,
   });
   if (current.cancelled || disposed || doc?.hidden) {
    release(current); emitStatus('Recording cancelled.'); return false;
   }
   const mimeType = GS_RECORDING_MIME_TYPES.find(type => Recorder.isTypeSupported?.(type));
   current.recorder = new Recorder(current.stream,
    mimeType ? {mimeType, audioBitsPerSecond: 128000} : undefined);
   current.recorder.ondataavailable = event => {
    if (!event.data?.size) return;
    current.chunks.push(event.data);
    current.bytes += event.data.size;
    const index = current.index++;
    if (onChunk) current.chunkQueue = current.chunkQueue.then(() => onChunk({
     recordingId: current.id, index, blob: event.data,
     meta: {...current.context, recordedAt: current.startedAt, mimeType: current.recorder.mimeType},
    })).catch(error => {
     current.chunkError ||= error?.message || 'Browser recovery storage failed.';
     emitStatus('Recording continues; interruption recovery is unavailable. ' + current.chunkError);
    });
    if (current.bytes > GS_RECORDING_LIMITS.bytes) void stop('Recording reached the 32 MiB limit.');
   };
   current.recorder.onerror = event => {
    current.error = event.error?.message || 'Microphone recording interrupted.';
    void stop();
   };
   current.recorder.onstop = () => { void finish(current); };
   current.recorder.onstart = () => {
    if (current.cancelled || disposed || doc?.hidden) { void stop(); return; }
    current.startedAt = iso();
    current.clock = now();
    current.state = 'recording';
    emitState('recording');
    try { onElapsed(0); } catch {}
    current.timer = every(() => {
     const elapsed = Math.max(0, (now() - current.clock) / 1000);
     try { onElapsed(elapsed); } catch {}
     if (elapsed >= GS_RECORDING_LIMITS.seconds) void stop('Recording reached the ten-minute limit.');
    }, 200);
    emitStatus('Recording. Tap Stop to finish.');
   };
   current.stream.getAudioTracks().forEach(track => track.addEventListener('ended', () => {
    if (current.state !== 'saving' && current.state !== 'released') void stop('Microphone disconnected.');
   }, {once: true}));
   current.recorder.start(1000);
   return true;
  } catch (error) {
   release(current);
   const message = error?.name === 'NotAllowedError'
    ? 'Microphone permission was declined. Tap Record to try again.'
    : error?.message || 'The microphone could not start.';
   emitStatus(message);
   throw Error(message);
  }
 }
 async function retryPending() {
  if (take) throw Error('Finish the current recording first.');
  if (!pending) return false;
  const retained = pending;
  emitState('saving');
  try {
   await onRecording(retained.blob, retained.meta);
   await onDiscard?.({recordingId: retained.recordingId});
   if (pending === retained) pending = null;
   emitStatus('Recording captured.');
   return true;
  } finally { emitState('idle'); }
 }
 const onHidden = () => { if (doc?.hidden) void stop('Recording stopped when the page was hidden.'); };
 const onPageHide = () => { void stop('Recording stopped when the page closed.'); };
 const onUnload = event => {
  if (take || pending) { event.preventDefault(); event.returnValue = ''; }
 };
 doc?.addEventListener('visibilitychange', onHidden);
 win?.addEventListener('pagehide', onPageHide);
 win?.addEventListener('beforeunload', onUnload);
 return {
  start, stop, retryPending,
  getPending: () => pending,
  getState: () => take?.state || 'idle',
  dispose() {
   disposed = true;
   doc?.removeEventListener('visibilitychange', onHidden);
   win?.removeEventListener('pagehide', onPageHide);
   win?.removeEventListener('beforeunload', onUnload);
   return stop();
  },
 };
}
