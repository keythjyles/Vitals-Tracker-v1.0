## SxLock R50 — song sections and source preview

In a sound's insertion settings, **Song / sound section** stays visible. Use its source slider and **Play source** to find any part of the recording. **Source IN here** / **Source OUT here** mark that source position; the numeric seconds remain editable. Fine steps move 0.1 second. **Selection IN** returns the source cursor to the trim start. **Play selection** auditions only the selected insertion at its saved level, speed, loop and fades; Pause retains the cursor and Play resumes. At selection EOF it restarts from IN. Stop, source navigation, timing edits, switching sounds and closing the panel stop preview without committing the draft. Rapid close/reopen preserves the new draft even when the previous dialog close event arrives late.

New sounds start at 1× with source OUT blank. A blank OUT or **To song end** selects the source's natural end. Existing projects preserve their saved trim and rate; optional `sourceEndMode: natural` retains an intentionally blank field across saves/reopening. The saved numeric `sourceEnd` continues through the existing preview/video/WAV mapper. Older clients can play these projects without the new field. Explicit trims retain the current rate; **Fit source to OUT** and item speed remain deliberate choices.

**Start in video** and insertion IN/OUT position the sound on the composition, separately from source selection. **Trim to video end** shortens the selected source to the original video's end at the current speed; it never stretches, slows, enables looping or extends a short source. Ordinary underlays retain the existing output cutoff at the video/composition end. A blank source OUT does not extend the video. Source and placement clocks are labeled separately. Two uses of a song remain independently editable; source bytes stay intact.

Rollback source: `69fee155d70db2e4d0909bf5f0d71fbf703c027a`. Preserve originals, all SxLock-1.0 projects, recording cache, Scribe history and recovery keys. No shared renderer, decoder, media, default mixer level or recording change. Candidate/CI/live and physical-device evidence are recorded separately in `SONG_SECTION_R50.json`.

## SxLock R49 — mixed media insertion and aligned WAV sound

**Insert** opens the existing Toolbox at the paused frame for images, videos and sounds. The separate **+ Effect** shortcut and existing sound library remain available. **Toolbox** below the player opens the same files. Every placed sound and visual appears in Insertions and the timeline, with a named row that opens that content's existing settings. Previous/Next follows the combined timeline order. Image settings retain their hold/opacity/geometry; video settings retain trim, speed and opt-in source sound; sounds retain native trim, loop, gain and fades. Video insertions still start muted.

Mixed WAV now preserves the original soundtrack's packet timestamps, edit-list priming and gaps, using the same pinned decoder already used by finished-video and source-audio paths. Previously the browser's whole-file `decodeAudioData` shifted a delayed soundtrack early. The synthetic offset fixture reproduced a 978 ms displacement; the corrected native-button WAV matches the source onset at zero-sample difference in FFmpeg measurement. Bed, Effects, recording and insertion gain schedules are unchanged. No normalization, ducking or new default gain is added.

The source video, recording cache, project schema/keys, Scribe history, accepted right-hand transport dimensions, vendor modules and default MP4 renderer remain intact. Base/rollback: `a975a2c6d618e707c4c02fa628071a35de11e312`; preserve all current media and editable project backups when reverting. Candidate verification and limits are recorded in `MIXED_MEDIA_R49.json`; a source commit is separate from deployed/browser/physical-phone acceptance.

## SxLock R41

Tap the sound name in the library, Toolbox, recordings list or audition and insertion panel to edit it. The name follows the sound across this browser's projects. Recovered and imported recordings keep the edited name in their saved metadata.

## SxLock R40

**Start / Pause** controls the mix. The timeline stays at its end until Start is tapped again. The source grip opens the project controls. Modules start closed. Scribe's Mark frame button and More menu sit below the note field. In Insertions, ↑ and ↓ select the previous or next cue in timeline order.

Open **Toolbox** to keep a project's sounds, transparent clips, images and supporting files together. **Find sounds online** opens Sound Scrubber over the active project. Audition, then Approve and add. **Done** returns to Toolbox. **Use** opens that sound's timing and mix controls.

**Rec** captures a voice layer. Tap it again or pause the bed playback to finish and save the raw take. **Save Rec** opens the recording settings. **Camera overlay** inside Toolbox records a separate camera video while the bed plays muted. The initial layer opacity is 50%. Toolbox supports explicit overlay and EOF append of local video and image assets. Overlay video audio is muted. Standalone working files recover in the same browser. A Studio project checkpoint stores its actual files through the existing project connection.

## SxLock R39

**Start** returns to frame zero and stays paused. **Stop** holds the current frame. The source name and frame readout sit under the sticky player. The source grip opens the title and project shortcuts. The player starts docked. In the pull-down, choose **Undock player** to scroll the player and any attached section with the page. Return to the pull-down and choose **Dock player** to pin it again. The Video panel includes the file picker and source frame rate. On phones, scroll past Sound library and Mixer to open Scribe. Its six actions sit in two aligned rows below the text box. **Tools** at the bottom opens the production links. **Save take** downloads the latest microphone recording.

Tap **Dock** on Sound library, Insertions, Mixer, Scribe, Video, or Save and export to keep that section under the player. One section docks at a time. **Docked** folds the section out of view, and **Undock** returns it to its previous location and open or closed state. Your browser remembers the selected section. Docked Scribe starts with the note box immediately below the player. Hide and Undock sit below the note actions.

Pinch the picture to zoom and drag it to pan. Use the grip below the filename and frame readout to resize the preview. **View** offers Fit, Fill, zoom, and height controls. Fit restores the full picture and default height. Playback stays on the transport buttons. The preview framing is for inspection, and exports use the source framing.

When Scribe has focus, a bright gold cursor blinks at the insertion point and the box has a steady gold outline. With reduced motion enabled, the cursor stays visible in browsers that support controlling its blink.

**Clear** keeps the current note in **History**. History shows saved revisions with their source names and dates, and **Restore** puts the selected text back in Scribe. R34 copies notes from surviving local project snapshots and imports notes when an older project file is opened. When offline, the browser keeps revisions and retries sync when SxLock reconnects. Devices with an existing PreviewLock connection use it automatically. On another device, open **History** and choose **Sign in with Google** using the Grill Sergeant account. The shared store is the existing private Dropbox workspace at `Grill Sergeant/SxLock Scribe History`.

## Verified production stages — November 2, 2026

CapLock R16 now produces a captioned composite and opens the same single-joke project in SxLock R31. SxLock saves the editable sound pass and verified jokelet. Clipper R15 remains optional; Studio R2 skips cutting in its normal joke route. Stage-aware lists default to ready inputs with Show all files off. Originals, layers, captions and prior versions are retained. The locked player equipment is unchanged. [Operation, file extensions, rebuild contract and rollback](../studio/PRODUCTION_STAGES_R16.md). Earlier release sections remain historical.

# SxLock R1.7

**GS audio tools master work index:** [`GS_TOOL_REFINEMENT_INDEX.md`](../GS_TOOL_REFINEMENT_INDEX.md). This is the single authoritative record for current step status, release reconciliation, SxLock preservation lock, verification, and rollback. This document retains historical technical detail; do not infer that an old heading is the current release.


Phone-first sound-effect placement. Open `index.html` over HTTP(S).

## R27 — recording-library recovery and first-play transport

Starting with a clean timeline now reloads the independent imported/microphone library from the existing `SxLock-media` database. Older audio-only rows recover their filenames from retained current/previous/backup project metadata; audio without surviving metadata appears as a recovered recording. New imports and takes store their names beside their original audio and save even before a video is loaded. Opening another project retains the library. Explicitly deleted audio rows are not recreated from backup metadata. Existing approvals, original audio bytes, video masters and export encoding remain intact.

The video duration is read from the original video track's packet timestamps before playback controls are enabled. First-play transport, stepping and effect cutoffs share that validated duration, avoiding the previous one-second fallback when the browser initially reports unknown/infinite duration. It requires no seek to the end and no restart. The incoming-repository filename filter also accepts the documented WAV/MP3/M4A files again. Release and verification evidence are in the master work index; historical export notes below describe earlier releases.

## Use

1. Load the original video. Use Play mix or Stop to control playback.
2. Step backward/forward one frame. Source frame rate is under Soundtrack & frame rate (default 25); select the actual source rate.
3. Tap + Effect, right-click the video, or press M to open the categorized sound menu. A compact library button opens the same menu with that sound selected.
4. Hear the recording, set volume, start, play length and optional Source IN. Loop repeats Source IN through the end of the recording until the selected play length ends. Press Add/Apply to commit. Overlaps are independent.
5. Tap a placed effect to edit it at its saved frame. Duplicate or remove from its compact row.
6. Keep ideas in Scribe. Copy notes/full handoff, Save/Load projects, and export video or WAV. Imported recordings travel inside project JSON. The original video is reselected separately.

## Audio and preservation

93 CC0 recorded library effects are hosted in `sounds/`; source URLs, licenses, processing, hashes and decode measurements are in `library.json` and `CREDITS.md`. Ba-dum-tss uses recorded snare and cymbal samples. Original synthesized slide whistles and crickets remain available. Other old synthesized presets are hidden but retained for existing project cues; no silent replacement of saved decisions.

Recordings are cached in IndexedDB after use. Projects pin metadata for used library recordings. Notes and placements autosave locally. Original files are never overwritten. Original soundtrack volume starts at 100%; existing music and ambience in the source video remain in that soundtrack. No ambient layer is added automatically.

## Export behavior

Preview, finished-video capture and WAV use the same loop/trim/gain schedule. WAV rejects clipping instead of silently normalizing the mix. Library copies were level-matched independently; source media and project gain decisions are not normalized.

Video is encoded locally in real time with the browser's available codecs. The chosen rate is a target; MediaRecorder does not guarantee constant frame rate or H.264. The generic MP4 option may use VP9/Opus. Keep the page visible. Video stays onscreen while frames are requested by a timer. Recorder readiness and a short final held-frame/audio-flush interval protect capture; exported duration can include a small padding interval. Use a finishing pass when a strict CFR delivery is required.

Share invokes the native file share sheet only when supported; otherwise Download remains available. Desktop Chrome integration checks passed; physical Android file sharing remains device-dependent.

## Earlier integration verification (1.1.3, 2026-10-20)

- All 31 recorded assets decoded to finite, non-silent PCM. Measured post-encode peaks were below full scale.
- Core checks cover looping seek offsets, Source IN bounds, one-shot end, video end cutoff and gain scheduling.
- Live browser: held-video categorized menu, right-click menu, tap-to-pause, 25 fps source frame step to 0.040s, compact preselected button menu, a 40% crow loop from 0.040s to 3.000s overlapping an acoustic rimshot, project restore, WAV and MP4 exports.
- Effects WAV: exactly 3.000s; audible signal persisted after the one-shot ended, confirming the loop continued.
- Final 3s fixture video export: 360×640, 82 frames, 3.192567s, VP9/Opus MP4. Audio lasted 3.137271s including recorder flush padding.
- No supplied user media was modified by these tests.

## Stability and library update (1.2)

62 additional CC0 recordings bring the library to 93. The original 31 MP3 hashes are unchanged, and old project IDs, positions, trims, loop flags and levels remain compatible.

Decoded sound buffers use a 24 MiB LRU target; compressed audio uses an 8 MiB target. A single imported file larger than a budget may temporarily exceed that target while it is in use. Playback prepares an eight-second window instead of decoding the entire timeline. Completed/stopped audio sources release their gain and buffer references; late audition requests are cancelled. Meter storage is reused, and paused views redraw only after changes at no more than ten updates per second.

An export locks immediately, including preparation, so repeated taps cannot start overlapping encoders or renders. Video cleanup releases capture tracks, timers, audio connections, and canvas backing memory on success, cancel or failure. WAV renders use eight-second PCM chunks rather than a full-length stereo floating-point output buffer. Mixed-WAV original soundtrack decoding is separately guarded against large phone memory allocations; file imports are capped at 64 MiB.

Autosave keeps the previous project as recovery fallback and flushes on page hide. Export-interruption markers survive a tab crash; the next open restores saved placements and prompts to reselect the source video. Copy troubleshooting provides local error/stage information. No telemetry is sent.

Checks: all 62 new files decoded to finite non-silent PCM below full scale; 93 total files match their recorded SHA-256. The chunked renderer matched a full 20-second loop/one-shot reference exactly at PCM16 precision, including both eight-second boundaries. A 93-sound cache stress check remained below its target; overlapping exports were rejected, and failing jobs released their lock. The specific physical-phone crash reported by the user has not been reproduced, so these changes address identified memory and concurrency risks without asserting a confirmed root cause.

## R1.7 — expanded playable library

31 additions bring the hosted manifest to 124 entries; the existing connected bee recording remains separate. New engines, vehicle/aircraft beds and pass-bys, hard/soft braking, designed squealing takeoff, reactions, gongs, farts, yawns, ducks, geese, sniffles and chuckles supplement existing belches, sneezes, coughs, hens, roosters and aww. Designed motion/quiet variants are labeled. Hover beds are rotor recordings, not guaranteed seamless loops.

Open `?library=1&v=1.7` for the uncluttered listening view. Each row has a duration, Play, Use and favorite star. Search matches all entered words across names, categories and tags (including belch/burp and awe/aww). All / New sounds / Favorites filters work in the main list and placement chooser. One preview plays at a time; Stop preview or leaving the tab stops it. Use opens the existing placement controls without inserting until Add is pressed. Favorites are browser preferences; sound assets are hosted in the repository.

Two additions use CC BY 3.0 (male throat clearing and distant jet takeoff). They are labeled **credit required**. Copy credits for placed sounds under Sources & credits; include them in the published description. Project snapshots retain license metadata and Copy full handoff includes required credits. Other new entries are CC0/public domain.

Tool identity: GS-TOOL-SXLOCK · R1.7. Original sounds and IDs remain unchanged. No paid APIs were used.

## R1.10 — Sound Scrubber navigation
The compact right-aligned Audio tools strip launches Sound Scrubber and WavLock and returns to Tools. A normal tap reuses a live tool tab without reloading it; the current editor stays open. Sound Scrubber is acquisition and owner QC, WavLock is precise audio cutting, SxLock is approved sound placement. Navigation never auto-imports or inserts a sound. See ../sound-scrubber/README.md and AUDIO_SAVE.md for review and cloud-save rules. Audio, timing, recording and export scripts are unchanged.

## Instant approved-effects handoff — R14 / SxLock R1.11 / WavLock R1.3
Owner directive: Approve must immediately populate the sound library. Both open and subsequently opened tools subscribe to the same browser/profile review ledger and cached original audio. SxLock exposes an Approved effects category (also included in New sounds); WavLock exposes a searchable Approved effects list with Preview/Use. No manual download or file picker is required for these approved sounds. Rename refreshes the library name; rejection removes library availability but preserves already-placed SxLock cues and their project audio. Approval never inserts on the timeline or replaces WavLock's loaded source; Use/Add are explicit.

This live bridge uses existing cached originals for immediate availability, then the existing authenticated Dropbox playback route if cache is absent. Hash and byte checks apply when known. Queued cloud saves remain queued, and Drive backup remains daily; availability is distinct from verified dual-cloud preservation. Same browser/profile only: cross-device catalog discovery is not implemented by this change. Existing approval/metadata bytes and credentials are not copied into public manifests. No new paid services or timers.


## R14.10 — categorized approved effects and AI enrichment

Owner explicitly authorized this classification integration. SxLock no longer hardcodes approved effects into a status-named category or drops their tags. Shared metadata fallback categorizes existing/new approvals immediately; subcategories, common-name aliases and tags participate in search. A collapsed editor inside approved effects lets the owner correct category/tags, retaining offline edits and syncing metadata through the existing authenticated backend. The existing daily connected-account sound action performs AI metadata classification and backfills versioned, identity-bound private receipts. See [classification protocol](../sound-scrubber/CLASSIFICATION.md). No paid model endpoint or additional timer. Approval semantics, SxLock R24 layout, timeline/audio engine, original sounds and cues remain preserved; only approved-library metadata integration and its tucked-away metadata editor change.

Baseline main `d6119539195b0faf2025ad9a93b297da3a4cb19a`; isolated branch `sound-classification-r14-10`. Provider scan listed 186 asset.json records but metadata fetch hit Dropbox rate limits; this is not a claim that all live sounds have AI receipts. Automated verification and deployment evidence are recorded with the release. Physical Android and authenticated classification POST remain unverified. Roll back by reverting this stage while retaining private receipts and deletion compatibility.


Validation before release: all 48 automated state/provider/classification checks passed. Includes 50 scientific-name cricket approvals, category/tag search, AI/owner precedence, offline edits, cloud-refresh deletion races, identity-bound AI receipts, owner-only metadata writes, safe receipt deletion, preservation of decoded buffers and placed cue decisions, and prior review/capture/cloud regressions. Full Scrubber inline script and changed JavaScript parse. Live deployment/browser/cloud checks follow separately.


# R47 — direct Scribe access and dock recovery

**Scribe** is always named beside the player readout. Tap it to open the existing note editor directly below the player, even while another section is docked. Opening it during playback uses the existing Pause control and holds the current frame. Clear, Copy and Mark frame remain immediately below the note; History, Copy handoff and To ChatGPT remain underneath.

The previous dock controller moved Scribe out of the section list, then hid it on every reload behind a generic Docked button. R47 preserves Scribe's visible/hidden choice and reopens legacy saved Scribe docks that lack that choice. Explicit Hide remains respected and the named button remains available. Other sections retain their collapsed-on-launch behavior. No note/history key, project schema or media engine changes.

The source name and clock occupy two compact lines at the bottom of the player so the named Scribe control fits at 320px. Baseline/rollback: `c6729268a8ea4344d5ecdbb97d326eba777832c3`; keep original media, saved projects and all Scribe history. Branch: `sxlock-r47-restore-scribe`. Verification is recorded in [SCRIBE_RESTORE_R47.json](SCRIBE_RESTORE_R47.json).

