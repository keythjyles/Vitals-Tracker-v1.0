# Overlay Studio R3 independent user-guide review

Reviewer: `/root/overlay_review`, independent of creator `/root`. Date: December 6, 2026. Source base: `4b5d989d1b6ef3ed53519cbfe2b2949e51ac621b`; reviewed candidate in the isolated `overlay-guide` worktree. Scope: complete user guide and safe editor access. No application source was changed by the reviewer.

**Readiness: READY for the scoped R3 guide release through existing CI/deployment. No unresolved blocking findings.** This review does not add an owner-approval stop or imply a completed live deployment.

## Exact reviewed files

SHA256 hashes were saved before the corrected candidate's independent browser run and verified unchanged afterward. A later commit is covered when these exact file bytes match.

| File | SHA256 |
| --- | --- |
| guide.html | `242e770594c3288f89c7104d10d2c7da944e4dabc51cf605703493109a75fd6e` |
| guide.css | `a95483a4df43f3597c28b4c00d5c8980f162c7500c8bb387f29f8db79f55ed82` |
| index.html | `21da9ca3c0673ad5f1bdc857dd08e867ff7384c233ea370b6ddd9dba1aa7c534` |
| editor.css | `1a0f770c61a2da3318ed71020020885f2558c70ca9a8ef1eec10090d4e51a912` |
| studio.mjs | `eb03cd4491901f804ca2d2b1587cce6a1ae6bcbeb362cad22f2000c6dd72e2b6` |
| model.mjs | `af20da21e83828b08d19027bcf8c6ccdbbd95887979967a917dc94ab8b892bd7` |
| render.mjs | `7057ece8087ca9c477edf4b9e27acee6c72562f9e3a16120523157c8f5c29e48` |
| studio.css | `4b8ca480b8fcffbcc5ed1401d1b4e8a86e62a5d25a5819608c05c1d90a016e74` |

## Content and source accuracy

All eighteen guide sections were read against current model/controller/renderer behavior, the shared Scribe implementation, and the existing media-insertion contract. The guide covers a complete first edit, every current control family, frame timing, layers and grid, Scribe, exports, CapLock transfer, saving/recovery, troubleshooting, defaults/limits and agent operation.

The source-sensitive distinctions are accurate: a single bracketed highlight group per row; title and list share one placement and exit; hidden rows keep their values; opening individual timing quantizes stagger cues and changing back through stagger regenerates them; positive X/Y directions and differing overlay/bed anchors; reset text is not whole-project reset; preview speed and bed length do not set export timing; bed picture/sound never flatten into the overlay; PNG is a complete held still; chroma still requires a working video encoder; recipes reference original media rather than containing it; browser recovery and local Scribe notes are distinct from verified cloud saving; Scribe Restore restores note text, with its written frame available for explicit navigation; CapLock staging starts at frame zero in the same browser/profile.

The three-line example was evaluated independently using the actual model. F25/F75/F125 with ten-frame reveals, a two-second hold and 0.60-second exit produces list completion5.4s, exit start7.4s, animation end8.0s, exactly203 frames and8.12 seconds. The printed example matches.

The diff retains the R2 recipe schema and rendering workflow; R3 identity/cache references and guide-access behavior are scoped. It does not introduce a new editor, media engine, service, worker, schedule, account or paid operation.

## Independent browser verification

Local headless Chromium158 tests passed at320,390,768 and1440 CSS-pixel widths:

- The editor and embedded guide have no horizontal page overflow. The guide's body text is at least18px. All18 contents links resolve to their actual sections; selecting the worked-example link scrolls to that section.
- The guide loads lazily into its same-origin iframe. The header's Close guide button remains available while the guide scrolls. Screenshots of the actual in-tool guide were inspected at phone and wider widths; text has clear contrast and readable paragraph spacing, with tables constrained within the reader.
- Opening and closing the guide preserved the exact recipe record and paused F50 playhead. Close returns keyboard focus to the original User guide button.
- With the real12-second portrait test bed loaded and paused atF125/5.00s, opening/closing preserved its actual blob URL, source connection, time, paused state and recipe. Opening during playback paused the source, and closing kept that paused position without resuming or resetting the edit.
- Escape pressed on a focused contents link inside the iframe closed the outer guide dialog after the correction and returned focus to the User guide button.
- Open full page opened the standalone guide in another tab, with all18 sections and no horizontal overflow. The original editor remained available. No application exceptions occurred.

## Finding returned and independently rechecked

The initial candidate's native outer Escape behavior did not close the dialog while keyboard focus was inside the iframe. The creator added a same-origin iframe load/keydown handler that prevents the inner Escape default and closes the outer guide dialog. The exact corrected runtime above passed the original focused-link reproduction and all remaining access/retention checks. This P2 finding is resolved.

## Evidence and limits

- Reusable independent script: `/tmp/overlay-guide-independent.cjs`.
- Independent receipt: `/tmp/overlay-guide-independent/acceptance.json`.
- Inspected screenshots: `in-tool-320.png`, `in-tool-390.png`, `in-tool-768.png`, `in-tool-1440.png` and `full-page-390.png` under `/tmp/overlay-guide-independent/`.
- Exact hash manifest: `/tmp/overlay-guide-runtime-reviewed.sha256`.

These are local Chromium and viewport-emulation checks. Physical Android/iOS, screen-reader speech output, a printed PDF and live deployed R3 were not tested. No new export regression was required locally for this documentation/access-only change; the existing R2 exact-output review remains separate, and repository CI/deployment checks must be recorded as their actual results. No source-media changes, authenticated cloud-sync acceptance, production-video release or cloud backup are implied.

Signed: `/root/overlay_review` — independent exact-source R3 guide review complete.
