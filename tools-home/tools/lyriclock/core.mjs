/** LyricLock R1 — portable song documents, immutable masters and append-only history. */
export const SCHEMA = 'GS-LyricLock-1';
export const BLOCK_TYPES = Object.freeze(['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Refrain', 'Solo', 'Soli', 'Instrumental', 'Break', 'Interlude', 'Vocal tag', 'Outro', 'Custom']);
export const VERSION_STATUSES = Object.freeze(['DRAFT', 'UNDER REVISION', 'LOCKED', 'SUPERSEDED']);
const clone = value => structuredClone(value);
const own = (value, key) => Object.hasOwn(value, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const makeId = (prefix = 'll') => prefix + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
const stamp = context => context?.at || new Date().toISOString();
const fail = message => { throw new Error(message); };
const string = (value, name, max = 1000000) => typeof value === 'string' && value.length <= max ? value : fail('Invalid ' + name);
const boundedInteger = (value, name, min = 0, max = 1000000) => Number.isInteger(value) && value >= min && value <= max ? value : fail('Invalid ' + name);

export function createBlock(type = 'Verse', text = '', options = {}) {
 if (!BLOCK_TYPES.includes(type)) fail('Choose a supported block type.');
 string(text, 'block text');
 return {id: options.id || makeId('block'), type, name: options.name || '', text,
  lines: text.split('\n').map(value => ({id: makeId('line'), text: value, syllables: null, annotation: ''})),
  included: options.included !== false, collapsed: false, locked: false, notes: {}, recordings: [], ...clone(options)};
}

const HISTORY_FIELDS = new Set(['journal', 'checkpoints', 'undo', 'redo', 'historyBase']);
export function documentState(song) { return clone(Object.fromEntries(Object.entries(song).filter(([key]) => !HISTORY_FIELDS.has(key)))); }

export function createSong({title = 'Untitled song', artist = 'Glasco', author = 'Glasco', collection = '', id = makeId('song'), label = 'v1.0', name = 'Working draft', blocks = [], at = new Date().toISOString(), provenance = null} = {}) {
 const version = {id: makeId('version'), label, name, status: 'DRAFT', kind: 'lyrical', title, artist, author, collection,
  createdAt: at, updatedAt: at, provenance: clone(provenance), blocks: clone(blocks), archivedBlocks: [], notes: {}, recordings: []};
 const song = {schema: SCHEMA, id, title, artist, author, collection, createdAt: at, updatedAt: at, archivedAt: null,
  currentVersionId: version.id, masterVersionId: null, versions: [version], journal: [], checkpoints: [], undo: [], redo: []};
 song.historyBase = documentState(song);
 return validateSong(song);
}

export function getCurrentVersion(song) { return song.versions.find(version => version.id === song.currentVersionId) || fail('The selected version is missing.'); }
export function getVersion(song, id) { return song.versions.find(version => version.id === id) || fail('The requested version is missing.'); }
/** A separate file identity preserves source masters/history; title edits always enter its journal. */
export function cloneSong(original, {title = original.title + ' (copy)', id = makeId('song'), at = new Date().toISOString()} = {}) {
 validateSong(original);
 if (id === original.id) fail('A copied song requires a separate identity.');
 const song = clone(original), source = getCurrentVersion(original);
 const provenance = {sourceSongId: original.id, sourceVersionId: source.id, sourceLabel: source.label, at};
 song.id = id; song.historyBase.id = id;
 song.provenance = clone(provenance); song.historyBase.provenance = clone(provenance);
 // Application actions cannot change IDs; retained legacy deltas are rebased only at the document root.
 for (const entry of song.journal) for (const change of entry.changes) {
  if (change.path.length === 1 && change.path[0] === 'id') {
   if (change.before === original.id) change.before = id;
   if (change.after === original.id) change.after = id;
  }
 }
 let result = song;
 if (source.status === 'LOCKED') result = applyChange(result, {type: 'createVersion', label: nextVersionLabel(result), name: 'Working copy', kind: 'arrangement'}, {at});
 result = applyChange(result, {type: 'updateMetadata', changes: {title}}, {at, inputType: 'duplicateSong'});
 assertLockedVersionsUnchanged(original, result);
 return validateSong(result);
}
export function blockLabel(version, block) {
 if (block.name) return block.name;
 const peers = version.blocks.filter(value => value.type === block.type);
 return block.type + (peers.length > 1 ? ' ' + (peers.findIndex(value => value.id === block.id) + 1) : '');
}

function synchronizeLines(block, text) {
 const values = text.split('\n'), old = block.lines, result = new Array(values.length);
 let start = 0, oldEnd = old.length - 1, end = values.length - 1;
 while (start <= oldEnd && start <= end && old[start].text === values[start]) { result[start] = clone(old[start]); start++; }
 while (oldEnd >= start && end >= start && old[oldEnd].text === values[end]) { result[end] = clone(old[oldEnd]); oldEnd--; end--; }
 for (let i = start; i <= end; i++) {
  const previous = i - start <= oldEnd - start ? old[i] : null;
  result[i] = previous ? {...clone(previous), text: values[i], syllables: previous.text === values[i] ? previous.syllables : null} : {id: makeId('line'), text: values[i], syllables: null, annotation: ''};
 }
 block.text = text;
 block.lines = result;
}

function indexedLines(block, start = 0) {
 let offset = start;
 return block.lines.map(line => { const value = {start: offset, line}; offset += line.text.length + 1; return value; });
}
function keepWholeLines(text, sources, start = 0) {
 let offset = start;
 return text.split('\n').map(value => {
  const source = sources.find(item => item.start === offset && item.line.text === value);
  const line = source ? clone(source.line) : {id: makeId('line'), text: value, syllables: null, annotation: ''};
  offset += value.length + 1;
  return line;
 });
}

function diff(before, after, path = [], output = []) {
 if (JSON.stringify(before) === JSON.stringify(after)) return output;
 if (object(before) && object(after)) {
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
   if (!own(before, key) || !own(after, key)) output.push({path: [...path, key], before: own(before, key) ? clone(before[key]) : null, after: own(after, key) ? clone(after[key]) : null, beforeExists: own(before, key), afterExists: own(after, key)});
   else diff(before[key], after[key], [...path, key], output);
  }
 } else if (Array.isArray(before) && Array.isArray(after) && before.length === after.length && before.every((value, index) => !value?.id || value.id === after[index]?.id)) {
  for (let index = 0; index < before.length; index++) diff(before[index], after[index], [...path, index], output);
 } else output.push({path, before: clone(before), after: clone(after)});
 return output;
}
function applyPatches(state, changes, direction = 'after') {
 for (const change of changes) {
  let parent = state;
  for (const key of change.path.slice(0, -1)) parent = parent[key];
  const key = change.path.at(-1);
  if (change[direction + 'Exists'] === false) delete parent[key];
  else parent[key] = clone(change[direction]);
 }
 return state;
}
function record(song, before, action, context, {undoable = true, preserveRedo = false} = {}) {
 const after = documentState(song), changes = diff(before, after);
 if (!changes.length && action.type !== 'editText') return song;
 const seq = song.journal.length + 1;
 const entry = {id: makeId('edit'), seq, at: stamp(context), versionId: before.currentVersionId,
  type: action.type, action: clone(action), inputType: context?.inputType || null,
  data: context?.data === undefined ? null : context.data, undoable, changes};
 song.journal.push(entry);
 if (undoable) { song.undo.push(entry.id); if (!preserveRedo) song.redo = []; }
 return song;
}
function editable(version) { if (version.status === 'LOCKED') fail('This master is locked. Create an experimental version to edit it.'); }
function historyStacks(song, versionId) {
 const undo = [], redo = [];
 for (const entry of song.journal) {
  if (entry.versionId !== versionId) continue;
  if (entry.type === 'undo') { const index = undo.indexOf(entry.action.targetEventId); if (index >= 0) undo.splice(index, 1); redo.push(entry.action.targetEventId); }
  else if (entry.type === 'redo') { const index = redo.indexOf(entry.action.targetEventId); if (index >= 0) redo.splice(index, 1); undo.push(entry.action.targetEventId); }
  else if (entry.type === 'lockVersion') { undo.length = 0; redo.length = 0; }
  else if (entry.undoable === true) { undo.push(entry.id); redo.length = 0; }
 }
 return {undo, redo};
}
function findBlock(version, id, requireEditable = false) {
 const block = version.blocks.find(value => value.id === id) || fail('The selected block is missing.');
 if (requireEditable && block.locked) fail('Unlock this block before editing it.');
 return block;
}
function position(value, length) { return Math.min(length, boundedInteger(value, 'block position', 0)); }
function uniqueLabel(song, label) {
 if (!label?.trim()) fail('A version identifier is required.');
 if (song.versions.some(version => version.label === label)) fail('That version identifier is already in use.');
 return string(label, 'version identifier', 200);
}
export function nextVersionLabel(song) {
 const latest = song.versions.map(version => version.label.match(/^v(\d+)\.(\d+)$/i)).filter(Boolean).sort((a, b) => +b[1] - +a[1] || +b[2] - +a[2])[0];
 return latest ? 'v' + latest[1] + '.' + (+latest[2] + 1) : 'v1.' + song.versions.length;
}
function assignNotes(target, values) {
 if (!object(values)) fail('Performance notes must be named fields.');
 for (const [key, value] of Object.entries(values)) { string(key, 'note field', 100); string(value, 'performance note', 20000); }
 target.notes = {...target.notes, ...clone(values)};
}
function validateRecording(recording) {
 if (!object(recording) || typeof recording.id !== 'string' || !recording.id || typeof recording.name !== 'string') fail('Invalid recording metadata.');
 if (recording.url && !/^(https?:|blob:)/.test(recording.url)) fail('Unsupported recording address.');
 return recording;
}

/** Every successful content edit appends exactly one event; callers persist returned document. */
export function applyChange(original, action, context = {}) {
 validateSong(original, {replay: false});
 if (!object(action) || typeof action.type !== 'string') fail('Choose an editing action.');
 const song = clone(original), before = documentState(song), at = stamp(context);
 let version = getCurrentVersion(song), touchVersion = false, undoable = true;
 const globalActions = new Set(['selectVersion', 'createVersion', 'checkpoint', 'undo', 'redo', 'restorePoint', 'archiveSong', 'recoverSong']);
 if (!globalActions.has(action.type)) { editable(version); touchVersion = true; }
 switch (action.type) {
  case 'editText': {
   const block = findBlock(version, action.blockId, true);
   synchronizeLines(block, string(action.text, 'lyric text'));
   break;
  }
  case 'addBlock': {
   const block = action.block ? clone(action.block) : createBlock(action.typeName || action.blockType || 'Verse', action.text || '');
   if (version.blocks.some(value => value.id === block.id) || version.archivedBlocks.some(value => value.id === block.id)) fail('That block identity is already present.');
   version.blocks.splice(position(action.position ?? version.blocks.length, version.blocks.length), 0, block);
   break;
  }
  case 'moveBlock': {
   const from = version.blocks.findIndex(block => block.id === action.blockId);
   if (from < 0) fail('The selected block is missing.');
   const [block] = version.blocks.splice(from, 1);
   version.blocks.splice(position(action.position, version.blocks.length), 0, block);
   break;
  }
  case 'duplicateBlock': {
   const source = findBlock(version, action.blockId), copy = clone(source);
   copy.id = makeId('block'); copy.locked = false;
   copy.lines = copy.lines.map(line => ({...line, id: makeId('line'), sourceLineId: line.id}));
   copy.recordings = copy.recordings.map(recording => ({...recording, id: makeId('recording'), sourceRecordingId: recording.id}));
   copy.provenance = {sourceBlockId: source.id, sourceVersionId: version.id, at};
   if (copy.name) copy.name += ' (copy)';
   version.blocks.splice(version.blocks.indexOf(source) + 1, 0, copy);
   break;
  }
  case 'splitBlock': {
   const block = findBlock(version, action.blockId, true), offset = boundedInteger(action.offset, 'split position', 1, block.text.length - 1);
   const sourceText = block.text, sources = indexedLines(block), copy = createBlock(block.type, sourceText.slice(offset), {name: block.name ? block.name + ' (continued)' : '', included: block.included});
   copy.provenance = {sourceBlockId: block.id, sourceVersionId: version.id, splitOffset: offset, at};
   copy.lines = keepWholeLines(copy.text, sources, offset);
   block.text = sourceText.slice(0, offset);
   block.lines = keepWholeLines(block.text, sources);
   copy.notes = clone(block.notes);
   version.blocks.splice(version.blocks.indexOf(block) + 1, 0, copy);
   break;
  }
  case 'mergeBlocks': {
   const block = findBlock(version, action.blockId, true), other = findBlock(version, action.otherBlockId, true);
   if (block.id === other.id) fail('Choose two different blocks to merge.');
   const boundary = action.separator === undefined ? '\n' : string(action.separator, 'merge separator', 20);
   const joined = block.text + boundary + other.text;
   const lineSources = [...indexedLines(block), ...indexedLines(other, block.text.length + boundary.length)];
   block.text = joined;
   block.lines = keepWholeLines(joined, lineSources);
   block.recordings.push(...clone(other.recordings));
   block.notes = {...other.notes, ...block.notes};
   version.archivedBlocks.push({...clone(other), archivedAt: at, archiveIndex: version.blocks.indexOf(other), mergedInto: block.id});
   version.blocks.splice(version.blocks.indexOf(other), 1);
   break;
  }
  case 'archiveBlock': {
   const block = findBlock(version, action.blockId, true), index = version.blocks.indexOf(block);
   version.archivedBlocks.push({...block, archivedAt: at, archiveIndex: index});
   version.blocks.splice(index, 1);
   break;
  }
  case 'recoverBlock': {
   const index = version.archivedBlocks.findIndex(block => block.id === action.blockId);
   if (index < 0) fail('The archived block is missing.');
   const [block] = version.archivedBlocks.splice(index, 1), destination = action.position ?? block.archiveIndex;
   delete block.archivedAt; delete block.archiveIndex; delete block.mergedInto;
   version.blocks.splice(position(destination, version.blocks.length), 0, block);
   break;
  }
  case 'updateBlock': {
   const block = findBlock(version, action.blockId), changes = action.changes;
   if (!object(changes)) fail('Invalid block settings.');
   if (block.locked && Object.keys(changes).some(key => key !== 'locked' && key !== 'collapsed')) fail('Unlock this block before editing it.');
   for (const [key, value] of Object.entries(changes)) {
    if (['included', 'collapsed', 'locked'].includes(key)) { if (typeof value !== 'boolean') fail('Invalid block switch.'); block[key] = value; }
    else if (key === 'name') block.name = string(value, 'block name', 200);
    else if (key === 'type') { if (!BLOCK_TYPES.includes(value)) fail('Choose a supported block type.'); block.type = value; }
    else if (key === 'notes') assignNotes(block, value);
    else fail('That block setting cannot be changed directly.');
   }
   break;
  }
  case 'lineOverride':
  case 'lineAnnotation': {
   const block = findBlock(version, action.blockId, true), line = block.lines.find(value => value.id === action.lineId) || fail('The selected line is missing.');
   if (action.type === 'lineOverride') line.syllables = action.syllables === null || action.syllables === '' ? null : boundedInteger(action.syllables, 'syllable override', 0, 1000);
   else line.annotation = string(action.annotation, 'phrasing annotation', 2000);
   break;
  }
  case 'updateMetadata': {
   for (const [key, value] of Object.entries(action.changes || {})) {
    if (!['title', 'artist', 'author', 'collection'].includes(key)) fail('That song field cannot be changed directly.');
    version[key] = song[key] = string(value, key, 1000);
   }
   break;
  }
  case 'updateNotes': assignNotes(action.blockId ? findBlock(version, action.blockId, true) : version, action.notes); break;
  case 'attachRecording': {
   const target = action.blockId ? findBlock(version, action.blockId, true) : version;
   const recording = {...clone(action.recording), versionId: version.id, blockId: action.blockId || null, addedAt: at};
   validateRecording(recording);
   if (target.recordings.some(value => value.id === recording.id)) fail('That recording is already attached.');
   target.recordings.push(recording);
   break;
  }
  case 'renameRecording':
  case 'replaceRecording':
  case 'removeRecording': {
   const target = action.blockId ? findBlock(version, action.blockId, true) : version;
   const index = target.recordings.findIndex(value => value.id === action.recordingId);
   if (index < 0) fail('The selected recording is missing.');
   if (action.type === 'removeRecording') target.recordings.splice(index, 1);
   else if (action.type === 'renameRecording') target.recordings[index].name = string(action.name, 'recording name', 1000);
   else {
    const old = target.recordings[index];
    const replacement = validateRecording({...clone(action.recording), versionId: version.id, blockId: action.blockId || null, addedAt: at, replaces: old.id, previous: clone(old)});
    if (replacement.id === old.id || target.recordings.some(value => value.id === replacement.id)) fail('A replacement recording requires a new media identity.');
    target.recordings[index] = replacement;
   }
   break;
  }
  case 'createVersion': {
   const source = getVersion(song, action.sourceVersionId || version.id), copy = clone(source);
   copy.id = makeId('version'); copy.label = uniqueLabel(song, action.label || nextVersionLabel(song));
   copy.name = string(action.name || 'Experimental arrangement', 'version name', 500);
   copy.status = 'DRAFT'; copy.kind = action.kind || 'arrangement';
   if (!['lyrical', 'arrangement'].includes(copy.kind)) fail('Choose lyrical or arrangement versioning.');
   copy.createdAt = copy.updatedAt = at; delete copy.lockedAt;
   copy.provenance = {sourceSongId: song.id, sourceVersionId: source.id, sourceLabel: source.label, at};
   song.versions.push(copy); song.currentVersionId = copy.id; version = copy;
   song.title = copy.title; song.artist = copy.artist; song.author = copy.author; song.collection = copy.collection;
   song.undo = []; song.redo = []; undoable = false;
   break;
  }
  case 'selectVersion': {
   version = getVersion(song, action.versionId); song.currentVersionId = version.id;
   song.title = version.title; song.artist = version.artist; song.author = version.author; song.collection = version.collection;
   Object.assign(song, historyStacks(song, version.id)); undoable = false;
   break;
  }
  case 'lockVersion':
   version.status = 'LOCKED'; version.lockedAt = at;
   if (action.name !== undefined) version.name = string(action.name, 'master name', 500);
   song.masterVersionId = version.id; song.undo = []; song.redo = []; undoable = false;
   break;
  case 'checkpoint': {
   const checkpoint = {id: makeId('checkpoint'), name: string(action.name || 'Checkpoint', 'checkpoint name', 500), at,
    seq: song.journal.length, versionId: version.id, snapshot: documentState(song)};
   song.checkpoints.push(checkpoint);
   // A checkpoint has no document delta; keep its explicit journal marker.
   song.updatedAt = at;
   record(song, before, action, context, {undoable: false});
   if (song.journal.length === original.journal.length) song.journal.push({id: makeId('edit'), seq: song.journal.length + 1, at, versionId: version.id, type: action.type, action: clone(action), inputType: null, data: null, changes: []});
   return validateSong(song, {replay: false});
  }
  case 'undo':
  case 'redo': {
   editable(version);
   const source = action.type === 'undo' ? song.undo : song.redo;
   if (!source.length) return original;
   const entryId = source.pop(), entry = song.journal.find(value => value.id === entryId) || fail('The historical edit is unavailable.');
   if (entry.versionId !== version.id) fail('Switch to the version that owns this edit.');
   applyPatches(song, entry.changes, action.type === 'undo' ? 'before' : 'after');
   (action.type === 'undo' ? song.redo : song.undo).push(entryId);
   action = {...action, targetEventId: entryId}; undoable = false;
   break;
  }
  case 'restorePoint': {
   const point = replaySong(song, action.seq), source = getVersion(point, action.sourceVersionId || point.currentVersionId);
   const copy = clone(source); copy.id = makeId('version'); copy.label = uniqueLabel(song, action.label || nextVersionLabel(song));
   copy.name = action.name || 'Restored history at edit ' + action.seq; copy.status = 'DRAFT'; delete copy.lockedAt;
   copy.createdAt = copy.updatedAt = at;
   copy.provenance = {sourceSongId: song.id, sourceVersionId: source.id, sourceLabel: source.label, historySeq: action.seq, at};
   song.versions.push(copy); song.currentVersionId = copy.id; version = copy;
   song.title = copy.title; song.artist = copy.artist; song.author = copy.author; song.collection = copy.collection;
   song.undo = []; song.redo = []; undoable = false;
   break;
  }
  case 'archiveSong': song.archivedAt = at; undoable = false; break;
  case 'recoverSong': song.archivedAt = null; undoable = false; break;
  default: fail('Unknown LyricLock editing action.');
 }
 if (touchVersion) getCurrentVersion(song).updatedAt = at;
 song.updatedAt = at;
 record(song, before, action, context, {undoable});
 assertLockedVersionsUnchanged(original, song);
 return validateSong(song, {replay: false});
}

export function replaySong(song, seq = song.journal.length) {
 boundedInteger(seq, 'history point', 0, song.journal.length);
 const state = clone(song.historyBase);
 for (const entry of song.journal.slice(0, seq)) applyPatches(state, entry.changes);
 return {...state, journal: clone(song.journal.slice(0, seq)), checkpoints: [], undo: [], redo: [], historyBase: clone(song.historyBase)};
}
export function compareVersions(song, leftId, rightId) {
 const left = getVersion(song, leftId), right = getVersion(song, rightId);
 const a = left.blocks.filter(block => block.included), b = right.blocks.filter(block => block.included);
 const rows = [];
 for (const id of new Set([...a.map(block => block.id), ...b.map(block => block.id)])) {
  const l = a.find(block => block.id === id), r = b.find(block => block.id === id);
  rows.push({blockId: id, name: blockLabel(r ? right : left, r || l), before: l?.text ?? null, after: r?.text ?? null,
   beforePosition: l ? a.indexOf(l) : null, afterPosition: r ? b.indexOf(r) : null,
   beforeNotes: l ? clone(l.notes) : null, afterNotes: r ? clone(r.notes) : null,
   beforeRecordings: l ? clone(l.recordings) : null, afterRecordings: r ? clone(r.recordings) : null,
   changed: !l || !r || l.text !== r.text || a.indexOf(l) !== b.indexOf(r) || l.name !== r.name || l.type !== r.type || JSON.stringify(l.notes) !== JSON.stringify(r.notes) || JSON.stringify(l.lines) !== JSON.stringify(r.lines) || JSON.stringify(l.recordings) !== JSON.stringify(r.recordings)});
 }
 return {left: {id: left.id, label: left.label}, right: {id: right.id, label: right.label}, rows,
  metadata: ['title', 'artist', 'author', 'collection', 'notes'].map(key => ({key, before: clone(left[key]), after: clone(right[key]), changed: JSON.stringify(left[key]) !== JSON.stringify(right[key])}))};
}
export function assertLockedVersionsUnchanged(before, after) {
 for (const version of before.versions) {
  if (version.status === 'LOCKED' && JSON.stringify(version) !== JSON.stringify(after.versions.find(value => value.id === version.id))) fail('A locked master cannot be changed or removed.');
 }
 return true;
}

/** Conservative English estimate. Musical pronunciation is always manually overridable. */
const SYLLABLES = Object.freeze({
 "i'd": 1, "he'd": 1, "we'd": 1, "they'd": 1, "you'd": 1, "she'd": 1, "it'd": 1, "i'll": 1, "we'll": 1, "he'll": 1, "she'll": 1, "you'll": 1, "they'll": 1,
 "don't": 1, "can't": 1, "won't": 1, "ain't": 1, "isn't": 2, "wasn't": 2, "couldn't": 2, "wouldn't": 2, "shouldn't": 2, "didn't": 2, "doesn't": 2, "haven't": 2,
 "i'm": 1, "you're": 1, "we're": 1, "they're": 1, "it's": 1, "that's": 1, "what's": 1, "there's": 1, "i've": 1, "we've": 1, "they've": 1, "you've": 1,
 'the': 1, 'one': 1, 'ones': 1, 'once': 1, 'some': 1, 'come': 1, 'comes': 1, 'done': 1, 'gone': 1, 'none': 1, 'love': 1, 'loved': 1, 'glove': 1, 'give': 1, 'lives': 1,
 'fire': 1, 'hour': 1, 'our': 1, 'every': 2, 'family': 3, 'heaven': 2, 'heavens': 2, 'prayer': 1, 'prayers': 1, 'shelter': 2, 'choir': 1, 'rhythm': 2,
 'people': 2, 'poem': 2, 'poetry': 3, 'quiet': 2, 'beautiful': 3, 'business': 2, 'different': 3, 'anything': 3, 'everything': 3, 'evening': 2,
 'voice': 1, 'voices': 2, 'nails': 1, 'straight': 1, 'reclaimed': 2, 'tired': 1, 'stiff': 1, 'worked': 1, 'shaped': 1, 'sacrificed': 3, 'sacrifice': 3, 'memories': 3,
 'ready': 2, 'glory': 2, 'father': 2, 'daddy': 2, 'mama': 2, 'again': 2, 'beneath': 2, 'hammered': 2, 'saying': 2, 'doing': 2, 'holdin': 2, 'holding': 2,
 'a': 1, 'i': 1, 'o': 1, 'oh': 1, 'ah': 1, 'em': 1, 'til': 1, 'till': 1, 'hmm': 1, 'mmm': 1, 'whew': 1, 'queue': 1, 'queues': 1,
});
export function words(text) { return String(text).match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []; }
export function estimateWordSyllables(word) {
 const value = word.toLowerCase().replaceAll('’', "'");
 if (own(SYLLABLES, value)) return SYLLABLES[value];
 if (/^\d+$/.test(value)) return 1;
 let normalized = value.replace(/[^a-z]/g, '');
 if (!normalized) return 1;
 if (normalized.length <= 3) return 1;
 normalized = normalized.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
 let count = (normalized.match(/[aeiouy]{1,2}/g) || []).length;
 if (/(ia|io|eo|ua)/.test(normalized)) count++;
 if (/[^aeiouy]le$/.test(value)) count++;
 return Math.max(1, count);
}
export function estimateSyllables(text) { return words(text).reduce((count, word) => count + estimateWordSyllables(word), 0); }
export function analyse(input) {
 const version = input.versions ? getCurrentVersion(input) : input;
 const empty = () => ({lines: 0, words: 0, syllables: 0, estimatedLines: 0, confirmedLines: 0});
 const active = empty(), all = empty(), blocks = [];
 for (const block of version.blocks) {
  const counts = empty(), lines = block.lines.map(line => {
   const wordCount = words(line.text).length, nonempty = Boolean(line.text.trim()), confirmed = line.syllables !== null;
   const syllables = confirmed ? line.syllables : estimateSyllables(line.text);
   if (nonempty) { counts.lines++; counts.words += wordCount; counts.syllables += syllables; counts[confirmed ? 'confirmedLines' : 'estimatedLines']++; }
   return {id: line.id, text: line.text, words: wordCount, syllables, estimated: !confirmed, confirmed, annotation: line.annotation};
  });
  for (const key of Object.keys(counts)) { all[key] += counts[key]; if (block.included) active[key] += counts[key]; }
  blocks.push({id: block.id, name: blockLabel(version, block), included: block.included, ...counts, linesDetail: lines});
 }
 return {active, all, blocks, perBlock: Object.fromEntries(blocks.map(block => [block.id, block]))};
}

export function exportLyrics(song, {sections = false, performance = false, version = false, metadata = true, selectedBlockIds = null, versionId = song.currentVersionId} = {}) {
 const selected = getVersion(song, versionId), content = [];
 if (metadata) {
  content.push(selected.title, 'Artist: ' + selected.artist, 'Author: ' + selected.author);
  if (version) content.push('Version: ' + selected.label + ' — ' + selected.status);
 }
 if (performance && Object.keys(selected.notes).length) content.push(Object.entries(selected.notes).filter(([, value]) => value).map(([key, value]) => '[' + key + ': ' + value + ']').join('\n'));
 for (const block of selected.blocks) {
  if (!block.included || selectedBlockIds && !selectedBlockIds.includes(block.id)) continue;
  const part = [];
  if (sections) part.push('[' + blockLabel(selected, block) + ']');
  if (performance) {
   for (const [key, value] of Object.entries(block.notes)) if (value) part.push('[' + key + ': ' + value + ']');
   part.push(block.lines.map(line => line.text + (line.annotation ? ' [' + line.annotation + ']' : '')).join('\n'));
  } else part.push(block.text);
  content.push(part.join('\n'));
 }
 return content.join('\n\n');
}

function validateBlock(block) {
 if (!object(block) || !block.id || !BLOCK_TYPES.includes(block.type)) fail('Invalid song block.');
 string(block.name, 'block name', 200); string(block.text, 'block text');
 if (!Array.isArray(block.lines) || block.lines.map(line => line.text).join('\n') !== block.text) fail('The lyric text and line records do not match.');
 if (new Set(block.lines.map(line => line.id)).size !== block.lines.length) fail('Duplicate lyric line identity.');
 for (const line of block.lines) {
  if (!line.id || typeof line.id !== 'string') fail('Missing lyric line identity.');
  string(line.text, 'line text'); string(line.annotation, 'line annotation', 2000);
  if (line.syllables !== null) boundedInteger(line.syllables, 'syllable override', 0, 1000);
 }
 for (const key of ['included', 'collapsed', 'locked']) if (typeof block[key] !== 'boolean') fail('Invalid block switch.');
 if (!object(block.notes) || !Array.isArray(block.recordings)) fail('Invalid block notes or recordings.');
 block.recordings.forEach(validateRecording);
}
function stable(value) {
 if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
 if (object(value)) return '{' + Object.keys(value).sort().map(key => JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
 return JSON.stringify(value);
}
export function validateSong(song, {replay = true} = {}) {
 if (!object(song) || song.schema !== SCHEMA || typeof song.id !== 'string' || !/^[A-Za-z0-9_-]{3,160}$/.test(song.id)) fail('This is not a supported LyricLock song document.');
 for (const key of ['title', 'artist', 'author', 'collection', 'createdAt', 'updatedAt', 'currentVersionId']) string(song[key], key, 1000);
 if (!Array.isArray(song.versions) || !song.versions.length || !Array.isArray(song.journal) || !Array.isArray(song.checkpoints) || !Array.isArray(song.undo) || !Array.isArray(song.redo)) fail('The song version or history structure is invalid.');
 const versionIds = new Set(), labels = new Set();
 for (const version of song.versions) {
  if (!object(version) || typeof version.id !== 'string' || !version.id || versionIds.has(version.id) || typeof version.label !== 'string' || !version.label.trim() || labels.has(version.label)) fail('Song version identifiers must be unique.');
  versionIds.add(version.id); labels.add(version.label);
  if (!VERSION_STATUSES.includes(version.status) || !['lyrical', 'arrangement'].includes(version.kind)) fail('Invalid song version status.');
  for (const key of ['title', 'artist', 'author', 'collection', 'name', 'createdAt', 'updatedAt']) string(version[key], key, 1000);
  if (!Array.isArray(version.blocks) || !Array.isArray(version.archivedBlocks) || !object(version.notes) || !Array.isArray(version.recordings)) fail('Invalid version contents.');
  const blockIds = new Set();
  for (const block of [...version.blocks, ...version.archivedBlocks]) {
   validateBlock(block); if (blockIds.has(block.id)) fail('Duplicate block identity in a version.'); blockIds.add(block.id);
  }
  version.recordings.forEach(validateRecording);
 }
 if (!versionIds.has(song.currentVersionId) || song.masterVersionId && !versionIds.has(song.masterVersionId)) fail('A song version reference is missing.');
 const journalIds = new Set();
 for (let index = 0; index < song.journal.length; index++) {
  const entry = song.journal[index];
  if (!object(entry) || typeof entry.id !== 'string' || journalIds.has(entry.id) || entry.seq !== index + 1 || typeof entry.at !== 'string' || !Array.isArray(entry.changes)) fail('The editing journal is incomplete or invalid.');
  journalIds.add(entry.id);
  for (const change of entry.changes) {
   if (!Array.isArray(change.path) || !change.path.length || change.path.some(key => typeof key !== 'string' && !Number.isInteger(key)) || change.path.some(key => ['__proto__', 'prototype', 'constructor'].includes(key)) || HISTORY_FIELDS.has(change.path[0])) fail('Invalid historical change.');
  }
 }
 if (!object(song.historyBase) || song.historyBase.schema !== SCHEMA || song.historyBase.id !== song.id) fail('The initial history record is missing.');
 if (replay) {
  let restored;
  try { restored = replaySong(song); } catch { fail('The editing journal cannot be replayed.'); }
  if (stable(documentState(restored)) !== stable(documentState(song))) fail('The current document does not match its editing journal.');
 }
 return song;
}
