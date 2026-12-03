# SxLock mixing and insertion audit — December 3, 2026

R48 source was inspected at `a975a2c6d618e707c4c02fa628071a35de11e312`. The R49 candidate remains within the existing SxLock editor. It reuses native sound/visual settings and Toolbox; there is no substitute player, recorder, service or media library.

| Finding | Evidence | Candidate result |
| --- | --- | --- |
| Insert access was split by content | Right rail + Effect opened only sound selection; Toolbox already supported sound/image/video. | Same-sized existing Toolbox rail button is named Insert and opens that existing mixed Toolbox. Separate + Effect and sound-library entry remain. Toolbox also stays available beneath the player. |
| Timeline and insertion count omitted pictures | R48 `draw`, `renderClips` and previous/next iterated only audio `clips`; visual placements had a separate Toolbox list. | Combined sorted list/count, distinct timeline lanes and previous/next include audio and visual placements. Each named row opens the existing settings for its type. |
| Direct map selection was blocked by the shared precision guard | Independent QC proved the shared capture guard prevented the native handler from running. | Explicit Sx-only `data-gs-insertion-map="select"` opts into item selection. Empty-space clicking and dragging do not seek. Keyboard users retain named row buttons and explicit time/frame navigation. Root owns the bounded shared guard and its consumer regressions. |
| Mixed WAV displaced delayed source audio | Existing delayed-audio encoded fixture: whole-file browser decode first signal0.0086875s; timestamp-preserving decode0.9866875s. Current mixed WAV started978ms early. | WAV uses the existing pinned packet-aware source decoder. Native-button output now matches FFmpeg source onset at0-sample difference; independent reviewer confirmed true silence before intended source arrival and exact50% scaling/mute. |

The accepted transport dimensions, recording/camera behavior, default gains and cues, source media, project schema, recovery keys and Scribe are retained. `export-engine.mjs` and pinned vendors are unchanged. Video insertions still start muted and keep explicit source-sound controls.

Validation passed nine timing/mix Node checks; the full browser media matrix, real WAV/MP4 exports, mix cues, fades and recovery; independent FFmpeg picture/timing/color/repeat checks; the mixed-media Insert/settings/selection regression; and the full mobile library/first-play/docking/Scribe/EOF/import/delete/recording/camera regression. Three test-harness assumptions were corrected without changing product behavior: empty fixture project isolation in minimal single-process Chromium, reload-safe readiness waiting, and an existing category-filtered Sound Scrubber count string.

The exact source hashes and local acceptance are in [MIXED_MEDIA_R49.json](../tools/sxlock/MIXED_MEDIA_R49.json). Root handles integration, independent review receipt, CI and deployment. This report does not claim physical-phone verification, subjective human listening, live deployment, cloud preservation or continuous execution. AspectLock source was left to its separate maintenance team.
