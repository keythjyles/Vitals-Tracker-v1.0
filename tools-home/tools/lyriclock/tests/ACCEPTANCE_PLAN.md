# LyricLock independent acceptance record

Reviewer: separate `independent_qc` execution; no application implementation by this reviewer.
Date: 2026-12-03.

This checklist is a test plan, not a claim that any test has passed. Automated fixture results, browser observations, live provider receipts and physical-phone results must be identified separately.

| Requirement | Independent evidence required |
| --- | --- |
| Exact text preservation | Unicode quotation marks, uppercase He/His/Father, apostrophes, blank lines and deliberate spelling survive save/reopen/export, with no normalization. |
| Input history | Type, delete, paste, replace, speech-to-text and composition events each produce ordered timestamped before/after records. Reload preserves events. Unrelated application fields and device keystrokes are absent. |
| Stable structure | Reorder, rename, duplicate, split and merge preserve identity for retained blocks, line overrides and each recording association. Duplicate identities do not collide. |
| Visibility | Collapsing never removes clean output. Hide from Arrangement excludes output and active counts while retaining all-material counts and recovery. |
| Recovery | Ordinary delete remains recoverable. Undo/redo survive interruption; restoring a point retains later history and creates a new auditable change. |
| Master protection | Locked versions cannot be altered or removed by editing, metadata, undo, redo, restore, import, API overwrite or stale save. Experiments preserve source content and provenance. |
| Counts | Words/lines/syllables update after text and inclusion edits. Estimate vs manual confirmed counts are distinguishable. Manual overrides change no lyric text. |
| Export | Active order, optional labels, selected-block scope and named cuts are accurate. Clean mode has no editor notes, counts or recording metadata. |
| Durable files | Save/reopen actual serialized song, journal, revisions and recording bytes. Conflicts preserve both edits rather than last-writer overwrite. Real provider save/readback receipts identify their destinations. |
| Recorder | Start requires user action; permission denial recovers; page hide/stop/disconnect releases tracks; capture context is stable while song/block navigation occurs. |
| Accessibility | Portrait at 320/390/430 CSS px; no horizontal routine scroll; keyboard editing, focus and ordering; semantic labels, high contrast, adjustable text and at least 44 CSS px primary touch targets. |
| Existing tools | Changed-file scope plus existing service regression checks demonstrate no unrequested SxLock/AspectLock modification. |
| Bent Nails | Exact owner-edited v1.1 FINAL/LOCKED is recovered from an authoritative record and privately persisted before v1.2 Experimental Arrangement is seeded. Provisional draft plus remembered edits is unacceptable. |

Browser verification currently requires the managed `sites-preview` daemon and documented CUA surface. This reviewer has no CUA/browser-control tool in its tool inventory at initial inspection; do not substitute an invented browser pass. The parent can resolve access and supply the exact preview URL before runtime review.
