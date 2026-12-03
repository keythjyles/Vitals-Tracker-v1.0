## Sound Scrubber R14.14 — clear during an active decision

The owner's R14.13 screenshot showed 931 candidates and “Finish the current recording or decision, then clear all.” That guard blocked clearing whenever an approval, deletion or playback capture was unfinished. R14.14 removes the guard. Clear all cancels unfinished approvals and capture immediately, empties the decision slate and removes its audio/metadata without a history or blacklist. Completed library approvals and already-started managed cloud cleanup remain in their existing workflows.

Late source downloads, capture decoding, interrupted-save lookups and approval callbacks cannot repopulate the slate, overwrite the new decision, release a newer operation's lock or write cleared audio back into the cache. Recording cancellation releases its tracks; its old completion cannot interrupt a new capture. SxLock, WavLock, cloud endpoints and source catalogs are unchanged.

42 frontend state tests pass, including slow approvals completing successfully or failing after Clear, reusing the same ID for a new decision, a stuck cloud deletion alongside 1,000 candidates, active recording cancellation, late audio decoding and interrupted-save recovery after clearing. Full page-script syntax and diff checks pass. Browser and deployment verification are recorded separately. Rollback: revert this release's source changes while retaining approved library audio; cleared candidates have no recovery archive.

## Sound Scrubber R14.13 — clear the decision slate

**Clear all** deletes every undecided candidate and current search result, including filtered and unrendered rows. It removes their browser audio, captured originals, metadata and old rejection IDs. There is no archive, undo snapshot, deletion list or search ban. Clear stops playback, resets the search/filter controls and cancels old search/intake responses so they cannot refill the slate. An explicit new search or batch load may find those sounds again.

Approved sounds leave review immediately and stay in the reusable audio libraries. The approved-count banner and lingering approved filename are removed. Audio backup controls live inside the collapsed Search scope & licensing section. Existing library approvals and unfinished save/delete transactions remain available to their existing background workflows; Clear all creates no cloud deletion job.

36 frontend state checks passed, including a 1,000-candidate clear, cached/orphan audio cleanup, no retained candidate history, reload, rediscovery, old-response cancellation and approval disappearance. The actual browser preview loaded 1,000 candidates, filtered them out, cleared the whole slate and reloaded at zero. Physical Android and authenticated provider operations are not claimed. Baseline/rollback: `2db992d6d8ce06be60b4bc815c12d15b2d07ec4b`; source rollback must retain approved audio/library records. A software rollback cannot restore cleared candidates.

## R14.12 — Drive saves and REC

Tap any candidate name to rename it. **Play** toggles Play/Pause. **Approve** removes the candidate from review once its audio is kept on this device. When available, the red **REC** button records the playback, names the WAV and approves it in one action. The selected name is used for the recording. Both actions add the sound to SxLock and WavLock on the same browser.

Choose **Connect Google Drive** when prompted and allow access to the existing Sound Effects folder. Approved audio stays available during cloud saves. **Retry Drive saves** resumes an interrupted upload. [Save and recovery details](AUDIO_SAVE.md).

## R14.11 — Chapter 3 and 1,000 sound candidates

Open the Scrubber and choose **Load 1,000 candidates**. **Chapter 3 gasps** opens twelve short-list entries first. Review candidates by category or search. Normal online searches continue to use Wikimedia Commons. The review intake also includes individual Creative Commons recordings from the [FSD50K release](https://doi.org/10.5281/zenodo.4060432), plus CC0 medical sounds and labeled designed effects.

For an FSD50K candidate, the player extracts and verifies one WAV entry from the official ZIP release. Browse and audition do not write to the approved library. Approve uses the established verified Dropbox save and Drive mirror. Inside the SxLock picker, the same action adds the approved sound to that project's Toolbox.

# Sound Scrubber · GS-TOOL-SOUND-SCRUBBER · R14

**GS audio tools master work index:** [`GS_TOOL_REFINEMENT_INDEX.md`](../GS_TOOL_REFINEMENT_INDEX.md). This is the single authoritative record for current step status, release reconciliation, SxLock preservation lock, verification, and rollback. This document retains historical technical detail; do not infer that an old heading is the current release.


Canonical path: `tools-home/tools/sound-scrubber/`. This is the sound discovery and owner review tool. SxLock places approved sounds; WavLock cuts reusable audio components.

Search a sound or use a preset, then Scrub. Each compact row has inline Play, Approve and Reject/Delete at the far right; tap its filename to rename. Delete removes the selected browser recording and intake entry, including previously approved recordings. Deleted candidates may appear in future searches; deletion is not a permanent search ban. Pending candidates are not approved library sounds. Do not auto-approve or auto-import.

Approve saves the actual original through the existing authenticated PreviewLock bridge to Dropbox. Google Drive is mirrored by the existing daily calendar executor. A queued/partial save is not a completed dual-cloud save. See [AUDIO_SAVE.md](AUDIO_SAVE.md) for exact receipts, paths, verification and retry rules. Keep original audio and trimmed derivatives separately.

The right-aligned navigation strip connects Sound Scrubber, SxLock, WavLock and Tools. Each tool has a stable same-origin tab name. A normal tap focuses the already-open tool without reloading its editor; otherwise it opens that tool. The originating tab stays open, preserving its loaded media and unsaved editor state while switching. This is navigation, not automatic audio transfer, cross-device recovery or permanent project storage. Save projects normally before closing tabs. WavLock currently uses file import and local WAV export.

SxLock R1.10 changes navigation and visible identity only. Its recording, mixing, timing, sound IDs and export engine remain unchanged. WavLock R1.2 likewise adds navigation/identity only. Manifests: `tools-home/tools-manifest.json` and `tools-home/source/tools-manifest.json`; editable hub source and deployed hub both expose Sound Scrubber.

## Instant approved-effects handoff — R14 / SxLock R1.11 / WavLock R1.3
Owner directive: Approve must immediately populate the sound library. Both open and subsequently opened tools subscribe to the same browser/profile review ledger and cached original audio. SxLock exposes an Approved effects category (also included in New sounds); WavLock exposes a searchable Approved effects list with Preview/Use. No manual download or file picker is required for these approved sounds. Rename refreshes the library name; rejection removes library availability but preserves already-placed SxLock cues and their project audio. Approval never inserts on the timeline or replaces WavLock's loaded source; Use/Add are explicit.

This live bridge uses existing cached originals for immediate availability, then the existing authenticated Dropbox playback route if cache is absent. Hash and byte checks apply when known. Queued cloud saves remain queued, and Drive backup remains daily; availability is distinct from verified dual-cloud preservation. Same browser/profile only: cross-device catalog discovery is not implemented by this change. Existing approval/metadata bytes and credentials are not copied into public manifests. No new paid services or timers.

## Live verification — October 26, 2026 (America/Chicago)
Deployed commit 1aabd891a9f18999fd4af7c43e347335c74e18fd. Browser test imported a disposable 0.20-second WAV through Scrubber's real file chooser. Pending: zero entries in both editors. Approve: one entry appeared in both already-open editors without reloading; SxLock insertions remained zero and WavLock source stayed unchanged. SxLock Use decoded the original and showed 0.200-second duration without inserting; WavLock Use loaded the waveform directly from the shared original. Filename rename propagated to both lists. Intake rejection removed it from both libraries; the WavLock test editor was reset. Fixture was removed from intake and is not an approved production effect. The isolated browser lacked PreviewLock authentication, so cloud save stayed explicitly queued; this test did not claim a Dropbox/Drive write or physical Android verification. Existing cloud-save behavior was not changed.

## Current owner-directed queue behavior (October 27, 2026)
Approve removes the row immediately while the Dropbox save is in progress. Successful saves stay out of the pending queue. Failed saves reappear below pending entries with Retry, Hold and Delete; Retry hides the row again while saving, and Hold moves it to the end of pending. Delete removes the browser-owned audio and review entry even if previously approved. Rejected search candidates may be rediscovered later; no permanent rejection tombstone. Existing Dropbox/Drive cloud copies are **not** deleted by the current frontend; a verified authenticated server deletion path is still needed. Do not report cloud deletion as completed. Android UI verification remains outstanding. SxLock R24 editor is outside Scrubber modification scope.


## R14.3 — managed deletion transactions

The implemented `/api/audio-delete` route supersedes the browser-only limitation above. Delete immediately removes approval availability, persists a cloud deletion intent, deletes verified managed Dropbox files, and keeps Drive visibly pending until the existing daily connected-account executor supplies a verified deletion receipt. Pending/failed deletions appear below the review queue with one retry/refresh control and resume on reload. No completed-delete claim is made while either destination is pending. Delete inside the detail view uses the same transaction. See [AUDIO_DELETE.md](AUDIO_DELETE.md) for the exact worker protocol and remaining verification.

This release changes Sound Scrubber and its existing backend only; SxLock R24, hosted library IDs, timelines, placed cues, and exports are untouched. Automated provider/state tests passed; live authenticated deletion and physical Android behavior remain unverified.



## R14.4 — owner correction: redo is the next decision

Failed approval is an in-place redo with the same Play / Approve / Delete controls. No separate Failed Saves list, no Hold control or Hold/Culled filters. During a save, the row remains in place with its decision buttons briefly disabled; on failure it becomes the next decision in that same position. Successful approval removes it and brings the next row into that position. Both queue and search refreshes preserve the decision's viewport anchor, and a search candidate is not duplicated into the queue. Existing held entries migrate to ordinary pending without deleting audio. Backend deletion/storage and SxLock are unchanged.

Ten frontend state tests passed, including repeated redo failures, exactly three inline controls, decision/successor viewport anchoring, and legacy Hold migration. Physical Android scroll behavior remains unverified. Source baseline: main `5a01863953d3adea81120731d8a77b926c8c1bea`; rollback is a revert of this R14.4 UI correction. Latest owner instruction supersedes the earlier Failed Saves/Hold requirements retained above as history.



## R14.5 — intake only, no completed-sound list

Owner correction: Scrubber is the decision tool, not the approved library. Removed All/Pending/Approved view controls. Approved/completed sounds are excluded from the queue AND new search results, including legacy approved entries with stale failed-save flags. Approved ledger records, audio, cloud receipts, SxLock and WavLock availability are preserved. Redo remains in-place for unresolved decisions. Shortened the queue instructions and moved manifest export into the existing collapsed Search scope & licensing section.

Eleven frontend state checks passed, including approved-record preservation and exclusion from both review surfaces. Screenshot's generic invalid audio identity/filename save rejection is not diagnosed by this visibility change; do not claim it is fixed. Physical Android acceptance remains open. Baseline main `da2796fe43b7f8ff1b5fdefb482976d3b1fa91e9`; rollback by reverting this UI-only stage.


## R14.6 — private working saw: capture fallback and tucked-away types

Owner direction: anything left in this list is unfinished. Sound-type pills were replaced by one selector inside a closed Sound types disclosure. No approved-sound view returns. Failed-save rows gain only the explicitly requested Record Playback button (●; ■ while recording), alongside the existing decisions. It captures the selected playing media through the browser's media-capture APIs, stops at end/manual stop, converts to PCM WAV, rejects silent/invalid captures, and leaves the result PENDING for playback and explicit approval. It never claims recording means cloud saved. Capture uses a new hash-based stable asset ID and safe WAV filename, preserves the original browser copy and source provenance, and retains known prior managed identities for deletion of all copies if the owner rejects it. No microphone, new service, timer, paid generation, or credential change.

If media capture is unsupported or cross-origin audio cannot be captured, tell the owner to use the phone screen recorder; do not claim the browser can bypass that limitation. Existing import now accepts screen-recording MP4/WebM/MOV as well as audio, extracts its audio to WAV, caches it and presents a pending review item. The source video stays on the phone; this is not a claim of archiving the original video to cloud.

Tests: 16 frontend/state/PCM checks passed, including collapsed type selector, non-silent WAV encoding, silent/invalid capture refusal, pending captured-take staging, original preservation, unsupported-capture messaging, deletion of current/prior managed copies and original cache, and prior redo/visibility regressions. Full frontend script parses. Actual MediaRecorder capture, screen-video decode compatibility, and physical Android flow remain UNVERIFIED. SxLock and backend routes are unchanged. R14.5 code commit `c2ed76a0b1b878dcf1e4e61128fbe31675b3da0c`; combined stage branch `scrubber-private-saw-r14-5`.



## R14.7 — instant decisions, background work, redo at the current focus

Owner correction supersedes R14.4's wait-in-place behavior. Approve/Delete immediately hide the row, stop and release the audition, close that sound's detail player if open, and bring the next row into the same decision position. Pending network/cache work is invisible. Other rows remain actionable; locks are per sound, not a global review lock. Existing cloud mutation requests serialize in the background to respect the backend's single-operation lock, without making the owner wait.

If a hidden save fails, restore that sound as the next decision at the current cursor. If another sound is already being auditioned, insert the redo directly after it without stopping or moving that audition. No Failed Saves or Pending Deletions section; incomplete deletion attempts also return inline at the current cursor. Queue/search each retain explicit display order, preserve the decision/successor viewport anchor, disable native scroll anchoring, and avoid duplicate queue/search rows. Saving rows and approved records remain excluded from the working list. Saved/deleted decisions stay out; original bytes and interrupted-operation recovery semantics are retained. No SxLock or backend edits.

Validation: 21 frontend/state/PCM checks passed, including immediate approve/delete disappearance and playback stop, two slow saves with continued decisions, failure reinsertion at the latest cursor, failure after the actively auditioned sound without interruption, search redo without duplicate queue rows, viewport anchor selection, serialized provider requests and recovery after a failed request, plus earlier capture/storage regressions. Full frontend script parses. These are deterministic DOM/storage/provider doubles; exact physical Android visual behavior remains unverified. Baseline main `9acf0d8a762fcb53066a7aae0090113d691739e4`; revert this UI stage for rollback.



## R14.8 — no pending-operation rows

Owner screenshot identified circular-arrow deletion jobs appearing before cleanup had a final outcome. Waiting save/delete operations, including durable Drive-cleanup jobs, now stay hidden from queue/search/counts across refresh and reload. No saving/pending footer progress is emitted by those operations. Only a definitive failed deletion returns inline, with normal Play/Delete controls rather than a circular pending/retry control; a pending destination is not a failure. Known save failures retain the existing ordinary redo and recording fallback. Backend job receipts and recovery records are kept, so this does not discard unfinished cloud work or claim completion.

Validation: 24 frontend/state/PCM checks passed, including hidden pending deletion after reload, successful completion remaining out, and confirmed provider failure returning as Play/Delete with no circular control, plus prior instant decision/redo/capture regressions. Full script parses. Physical Android acceptance and the underlying unrecognized-managed-file deletion conflict are still unverified/unresolved. No SxLock or backend changes. Baseline main `8dd01405ffaed78d56089933eea1e4606f293f66`.

R14.8 interrupted-save follow-through: reload now keeps an in-flight approval hidden as `save_unverified` until the authenticated receipt lookup establishes success or a definite failure. Network/auth lookup errors keep it hidden; a matching verified Dropbox record completes approval, and confirmed 404/no upload started returns a normal redo. No pending row is manufactured on restart. 24 checks pass, including unknown-outcome hiding and verified/404 recovery.



## R14.9 — no Approve means invisible

Owner rule supersedes R14.8's failed-deletion-row exception: the working queue/search/count include only sounds eligible for an approval decision. All deletion records stay invisible, including confirmed failures. Deletion errors remain in recovery metadata; they do not reinsert a row, move the decision cursor, or emit a retry/footer instruction to the owner. A stale pending record already carrying a verified save receipt also stays out unless it is an actual failed save offering Approve again. Nothing is deleted or marked successful merely to hide it; background cleanup and its unresolved filename/storage conflict remain recorded.

Validation: 26 frontend/state/PCM checks passed, including pending/failed deletion invisibility across reload, approval eligibility and count, original preservation, plus earlier instant decision/redo/capture regressions. Full script parses. Physical Android acceptance remains unverified. No backend or SxLock changes. Baseline `d7afb4ad8b5852e47b16cb8bc4a7350d88c4ea10`.


## R14.10 — categorized approved effects and AI enrichment

Owner explicitly authorized this classification integration. SxLock no longer hardcodes approved effects into a status-named category or drops their tags. Shared metadata fallback categorizes existing/new approvals immediately; subcategories, common-name aliases and tags participate in search. A collapsed editor inside approved effects lets the owner correct category/tags, retaining offline edits and syncing metadata through the existing authenticated backend. The existing daily connected-account sound action performs AI metadata classification and backfills versioned, identity-bound private receipts. See [classification protocol](CLASSIFICATION.md). No paid model endpoint or additional timer. Approval semantics, SxLock R24 layout, timeline/audio engine, original sounds and cues remain preserved; only approved-library metadata integration and its tucked-away metadata editor change.

Baseline main `d6119539195b0faf2025ad9a93b297da3a4cb19a`; isolated branch `sound-classification-r14-10`. Provider scan listed 186 asset.json records but metadata fetch hit Dropbox rate limits; this is not a claim that all live sounds have AI receipts. Automated verification and deployment evidence are recorded with the release. Physical Android and authenticated classification POST remain unverified. Roll back by reverting this stage while retaining private receipts and deletion compatibility.


Validation before release: all 48 automated state/provider/classification checks passed. Includes 50 scientific-name cricket approvals, category/tag search, AI/owner precedence, offline edits, cloud-refresh deletion races, identity-bound AI receipts, owner-only metadata writes, safe receipt deletion, preservation of decoded buffers and placed cue decisions, and prior review/capture/cloud regressions. Full Scrubber inline script and changed JavaScript parse. Live deployment/browser/cloud checks follow separately.


## Sound Scrubber R14.15 — Table to Farm review batch

Open the [Table to Farm? review batch](?batch=SX-INTAKE-20261127-70&review=table%20to%20farm) for 70 pending candidates: ten each for turkey calls, single wood chops, timer dings, fluttering bird wings, quick footsteps, sighs and short comedy cues. Play auditions inline. Music previews stop after eight seconds; approval downloads the full original. **Approve and download** keeps the selected original in the approved library and starts a named audio-file download to the device. Each candidate remains pending until the owner approves it. Source, author and license details remain attached to each item.

## Sound Scrubber R14.14 — clear during an active decision

## R14.16 — Insert approved audio in a composition

The separate Insert media action carries the currently opened/auditioned approved sound into the existing composition editor as a real audio layer on an independent portrait canvas. Undecided/rejected sounds remain subject to the existing approval workflow; this action never approves, uploads or changes cloud receipts. Audio originals, trim metadata and the acquisition queue stay intact. See [the shared contract](../../shared/MEDIA_INSERT.md).
