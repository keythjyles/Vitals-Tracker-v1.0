# Shared media insertion · GS-MediaInsert-1

Insert media opens the existing CapLock composition timeline for image, video and sound layers. Specialist tools keep their native jobs and edit projects. This reuses the established compositor rather than introducing another editor, library, service or schedule.

The source pauses and captures its current native frame, seconds, FPS and edit checkpoint before opening the choices. A completed current render can be selected explicitly when available; the original choice clearly identifies specialist instructions that remain unrendered. Camera move and Insert frames retain their native meanings. Source media and the original tool tab stay intact.

| Entry | Source choices |
| --- | --- |
| CamLock V1.8 | Current completed camera render, or original with camera project checkpoint |
| FrameLock 1.4.12 | Original with native trim, repeated-frame and Scribe checkpoint |
| MotionLock 0.1.10 | Original main video with motion maps, B-roll cut events and audit checkpoint |
| Clipper R19 | Current already-prepared selected cut, or original with named cuts/mark ranges |
| PreviewLock R35 | Exact opened saved or device-preview video |
| WavLock R1.9 | Exact selected sample range encoded to PCM WAV, or original with trim/name checkpoint |
| Sound Scrubber R14.16 | Currently selected/auditioned approved original only; existing approval remains required |

`media-insert.mjs` stages actual Blob bytes and a JSON checkpoint in same-origin IndexedDB. It computes SHA-256, verifies byte size and reads back/hash-checks the staged source before navigation. The composition URL contains only an opaque handoff ID. Account credentials, tokens and private playback URL fields are excluded from the checkpoint; no credential is transferred or embedded in a link.

Each explicit handoff opens a new composition tab with its own draft/archive namespace. The ordinary composition and original specialist tab are preserved. The receiver validates the source, places it as an editable layer, records schema11 provenance and acknowledges the exact handoff. Acknowledgment retains the original staging bytes for interrupted-transfer recovery. Reloading the same handoff restores its existing composition instead of inserting another source layer.

Video sources open through the native source loader. Image/audio-first handoffs use a genuine independent 540×960 canvas and the source as a timed image/audio layer. Insert opens the common typed Toolbox. The composition playhead maps source seconds to its 25fps timeline; the original native frame/FPS remain in provenance. Current camera/cut derivatives use time relative to their explicit source range.

This is same-browser/profile transfer and recovery, not cloud storage or cross-device catalog discovery. Existing cloud/project save controls retain their actual authentication and receipt rules. No source is deleted, no paid job is submitted, and no publication occurs.

Creator verification: `node --test tools-home/shared/tests/media-insert.test.mjs` and `node tools-home/shared/tests/media-insert.browser.cjs`. The browser check generates actual MP4/WAV fixtures and verifies seven specialist-to-composition routes, exact source hashes/bytes, captured frames/times, checkpoint persistence, recipient acknowledgment, ordinary-draft isolation and typed media choices. Physical-phone and authenticated production-cloud verification remain separate.
