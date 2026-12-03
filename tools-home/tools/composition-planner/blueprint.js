/* GS composition planner: portable, source-preserving planning contract. */
export const SCHEMA = 'GS-Composition-Blueprint-1';
const TYPES = new Set(['video', 'audio', 'image', 'text']);
const finite = n => typeof n === 'number' && Number.isFinite(n);
const copy = value => JSON.parse(JSON.stringify(value));
const id = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
const n = (value, fallback) => value === undefined ? fallback : value;

export function createProject(overrides = {}) {
  return normalizeBlueprint({schema: SCHEMA, id: id('composition'), title: 'Untitled composition', revision: 1,
    output: {width: 1080, height: 1920, fps: 25, duration: null}, assets: [], layers: [], ...overrides});
}

export function createLayer(type, assetId = null, overrides = {}) {
  return {id: id('layer'), assetId, type, name: type === 'text' ? 'Text' : 'Layer', enabled: true,
    start: 0, duration: type === 'image' || type === 'text' ? 4 : null,
    sourceIn: 0, sourceOut: null, rate: 1, gain: type === 'video' ? 0 : 1,
    muted: false, solo: false, fadeIn: 0, fadeOut: 0, ...overrides,
    geometry: {x: .5, y: .5, width: 1, height: null, scale: 1, rotation: 0, opacity: 1, fit: 'contain', ...overrides.geometry},
    text: {value: '', color: '#ffffff', fontSize: .06, fontFamily: 'sans-serif', align: 'center', weight: 500, ...overrides.text}};
}

export function normalizeBlueprint(input = {}) {
  const out = copy(input);
  out.schema = n(out.schema, SCHEMA);
  out.id = n(out.id, id('composition'));
  out.title = n(out.title, 'Untitled composition');
  out.revision = n(out.revision, 1);
  out.output = {width: 1080, height: 1920, fps: 25, duration: null, ...out.output};
  out.assets = Array.isArray(out.assets) ? out.assets.map(asset => ({...asset})) : [];
  out.layers = Array.isArray(out.layers) ? out.layers.map(layer => layer && typeof layer === 'object' && !Array.isArray(layer) ? createLayer(layer.type, layer.assetId, layer) : layer) : [];
  return out;
}

export function assetFor(project, layer) { return project.assets.find(asset => asset?.id === layer.assetId); }

/** Source OUT is exclusive; null always means the natural source end. */
export function layerWindow(layer, asset = null) {
  const start = layer.start ?? 0;
  const sourceIn = layer.sourceIn ?? 0;
  const sourceOut = layer.sourceOut ?? (finite(asset?.duration) ? asset.duration : null);
  const rate = layer.rate ?? 1;
  const sourceDuration = sourceOut === null ? null : Math.max(0, (sourceOut - sourceIn) / rate);
  let duration = layer.duration ?? sourceDuration;
  if (duration !== null && sourceDuration !== null && layer.type !== 'image' && layer.type !== 'text') duration = Math.min(duration, sourceDuration);
  if (duration === null && (layer.type === 'image' || layer.type === 'text')) duration = 4;
  return {start, end: duration === null ? null : start + duration, duration, sourceIn, sourceOut, rate};
}

export function sourceTimeAt(layer, time, asset = null) {
  const w = layerWindow(layer, asset);
  if (layer.enabled === false || time < w.start || (w.end !== null && time >= w.end)) return null;
  return w.sourceIn + (time - w.start) * w.rate;
}

export function layerGainAt(layer, time, asset = null, hasSolo = false) {
  if (layer.enabled === false || layer.muted || (hasSolo && !layer.solo) || sourceTimeAt(layer, time, asset) === null) return 0;
  const w = layerWindow(layer, asset);
  let fade = 1;
  if (layer.fadeIn > 0) fade = Math.min(fade, Math.max(0, (time - w.start) / layer.fadeIn));
  if (layer.fadeOut > 0 && w.end !== null) fade = Math.min(fade, Math.max(0, (w.end - time) / layer.fadeOut));
  return (layer.gain ?? 1) * fade;
}

export function effectiveDuration(project) {
  if (finite(project.output?.duration)) return project.output.duration;
  return project.layers.filter(layer => layer.enabled !== false).reduce((end, layer) => Math.max(end, layerWindow(layer, assetFor(project, layer)).end ?? layer.start ?? 0), 0);
}

export function validateBlueprint(project, {requireSourceIdentity = true} = {}) {
  const errors = [], warnings = [], missingAssets = [];
  if (!project || typeof project !== 'object') return {valid: false, ready: false, errors: ['A composition object is required.'], warnings, missingAssets};
  if (project.schema !== SCHEMA) errors.push('Unsupported composition schema.');
  if (typeof project.id !== 'string' || !project.id) errors.push('Composition ID is required.');
  if (!Number.isInteger(project.revision) || project.revision < 1) errors.push('Revision must be a positive integer.');
  const output = project.output || {};
  for (const key of ['width', 'height', 'fps']) if (!finite(output[key]) || output[key] <= 0) errors.push(`Output ${key} must be positive.`);
  if (output.duration !== null && output.duration !== undefined && (!finite(output.duration) || output.duration <= 0)) errors.push('Composition duration must be positive or null.');
  if (!Array.isArray(project.layers) || !Array.isArray(project.assets)) return {valid: false, ready: false, errors: [...errors, 'Layers and assets must be arrays.'], warnings, missingAssets};
  const assetIds = new Set();
  for (const asset of project.assets) {
    if (!asset || typeof asset !== 'object' || Array.isArray(asset)) { errors.push('Each asset must be an object.'); continue; }
    if (!asset?.id || assetIds.has(asset.id)) errors.push(`Missing or duplicate asset ID: ${asset?.id || '(none)'}.`);
    assetIds.add(asset?.id);
    if (!['video', 'audio', 'image'].includes(asset?.type)) errors.push(`Unsupported asset type: ${asset?.id}.`);
    if (asset.duration !== null && asset.duration !== undefined && (!finite(asset.duration) || asset.duration <= 0)) errors.push(`Invalid source duration: ${asset.id}.`);
  }
  const layerIds = new Set();
  for (const layer of project.layers) {
    if (!layer || typeof layer !== 'object' || Array.isArray(layer)) { errors.push('Each layer must be an object.'); continue; }
    const label = layer?.name || layer?.id || 'Layer';
    if (!layer?.id || layerIds.has(layer.id)) errors.push(`Missing or duplicate layer ID: ${label}.`);
    layerIds.add(layer?.id);
    if (!TYPES.has(layer?.type)) errors.push(`Unsupported layer type: ${label}.`);
    if (!finite(layer.start) || layer.start < 0) errors.push(`Invalid timeline start: ${label}.`);
    if (!finite(layer.sourceIn) || layer.sourceIn < 0) errors.push(`Invalid source IN: ${label}.`);
    if (!finite(layer.rate) || layer.rate <= 0) errors.push(`Invalid source rate: ${label}.`);
    if (layer.duration !== null && (!finite(layer.duration) || layer.duration <= 0)) errors.push(`Invalid placement duration: ${label}.`);
    if (layer.sourceOut !== null && (!finite(layer.sourceOut) || layer.sourceOut <= layer.sourceIn)) errors.push(`Source OUT must follow IN: ${label}.`);
    for (const field of ['fadeIn', 'fadeOut']) if (!finite(layer[field]) || layer[field] < 0) errors.push(`Invalid ${field}: ${label}.`);
    if (!finite(layer.gain) || layer.gain < 0 || layer.gain > 2) errors.push(`Gain must be between 0 and 2: ${label}.`);
    const g = layer.geometry || {};
    for (const field of ['x', 'y', 'rotation']) if (!finite(g[field])) errors.push(`Invalid picture ${field}: ${label}.`);
    for (const field of ['width', 'scale']) if (!finite(g[field]) || g[field] <= 0) errors.push(`Invalid picture ${field}: ${label}.`);
    if (g.height !== null && (!finite(g.height) || g.height <= 0)) errors.push(`Invalid picture height: ${label}.`);
    if (!finite(g.opacity) || g.opacity < 0 || g.opacity > 1) errors.push(`Opacity must be between 0 and 1: ${label}.`);
    if (!['contain', 'cover', 'fill'].includes(g.fit)) errors.push(`Invalid picture fit: ${label}.`);
    if (layer.type === 'text') {
      if (typeof layer.text?.value !== 'string') errors.push(`Text content is required: ${label}.`);
      if (!finite(layer.text?.fontSize) || layer.text.fontSize <= 0) errors.push(`Invalid text size: ${label}.`);
      continue;
    }
    const asset = assetFor(project, layer);
    if (!asset) { if (layer.enabled !== false) missingAssets.push(layer.assetId || layer.id); continue; }
    if (asset.type !== layer.type) errors.push(`Layer/source type mismatch: ${label}.`);
    if (finite(asset.duration) && (layer.type === 'video' || layer.type === 'audio')) {
      if (layer.sourceIn >= asset.duration) errors.push(`Source IN is past its natural end: ${label}.`);
      if (layer.sourceOut !== null && layer.sourceOut > asset.duration + .000001) errors.push(`Source OUT is past its natural end: ${label}.`);
    }
    if (layer.enabled === false) continue;
    if (requireSourceIdentity) {
      const ref = asset.reference;
      const local = /^(browser|local|device|memory|inline|blob|object-url)$/i.test(ref?.provider || '');
      const durable = ref && !local && ((ref.provider && (ref.id || ref.path)) || (typeof ref.url === 'string' && /^https?:\/\//i.test(ref.url)));
      const fingerprint = /^[a-f\d]{64}$/i.test(asset.sha256 || '') && Number.isSafeInteger(asset.bytes) && asset.bytes > 0;
      if (!fingerprint || !durable) missingAssets.push(asset.id);
      if (!finite(asset.duration) && (asset.type === 'video' || asset.type === 'audio') && layer.sourceOut === null) warnings.push(`Natural source end must be resolved: ${label}.`);
    }
  }
  const uniqueMissing = [...new Set(missingAssets)];
  if (uniqueMissing.length) warnings.push('Some source binaries or durable source identities still need connection.');
  if (!project.layers.some(layer => layer && layer.enabled !== false)) warnings.push('No enabled layers.');
  return {valid: !errors.length, ready: !errors.length && !uniqueMissing.length && !warnings.length,
    errors, warnings, missingAssets: uniqueMissing};
}

/** The immutable source remains separate; this is a recipe, never a media-save receipt. */
export function buildHandoff(project) {
  const draft = normalizeBlueprint(project);
  const enabled = draft.layers.filter(layer => layer.enabled !== false);
  const used = new Set(enabled.filter(layer => layer.type !== 'text').map(layer => layer.assetId));
  const assets = draft.assets.filter(asset => used.has(asset.id)).map(asset => {
    const clean = {...asset};
    for (const field of ['url', 'blob', 'file', 'element', 'objectUrl', 'previewUrl', 'dataUrl']) delete clean[field];
    if (clean.reference) {
      clean.reference = {...clean.reference};
      if (/^(blob:|data:)/i.test(clean.reference.url || '')) delete clean.reference.url;
    }
    return clean;
  });
  const recipe = {...draft, assets, layers: enabled};
  delete recipe.runtime;
  recipe.timing = {units: 'seconds', out: 'exclusive', compositionFrameRounding: 'round(seconds * output.fps)',
    sourceTrimChangesRate: false};
  recipe.layers = enabled.map(layer => ({...layer, timelineFrames: {in: Math.round(layer.start * draft.output.fps),
    out: layerWindow(layer, assetFor(draft, layer)).end === null ? null : Math.round(layerWindow(layer, assetFor(draft, layer)).end * draft.output.fps)}}));
  recipe.readiness = validateBlueprint(recipe);
  return recipe;
}
