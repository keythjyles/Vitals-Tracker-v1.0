# Overlay Studio R2 independent review

Reviewer: `/root/overlay_review`, separate from creator `/root`. Date: December 6, 2026. Scope: owner-requested Overlay Studio refinement. The reviewer changed no application source, task ownership, worker, schedule, provider or production media.

**Readiness: READY for the scoped R2 release through the existing CI and deployment process. No unresolved blocking findings.** This review does not introduce a new owner-approval stop. Local candidate evidence, CI, live deployment and physical-device acceptance remain separate observations.

## Exact reviewed runtime

All six SHA256 values were recorded before the final independent browser run and verified unchanged afterward. The local candidate was reviewed directly; a future commit is covered only when its runtime bytes match this table.

| File | SHA256 |
| --- | --- |
| index.html | `42902cdcc422dba2fe7564789f896b97256ed1de0b9d3b8234a77039b2a18dc0` |
| model.mjs | `443aabf36c4a7684fd93dd8366894be426216fd750e128ddb56a50bb2276294c` |
| render.mjs | `5079817030444e389dc347d3caeb29cf8d2eeef0733c26078ffa02ef9082ef64` |
| studio.mjs | `73f077654f3587e18a4e8f10d1ce5ae5488f670c65af6c407c9533f0becaa21f` |
| editor.css | `29bfcdc6b820b669450d49e6b9329a89645365dbac22290addd350fe62895b1d` |
| studio.css | `4b8ca480b8fcffbcc5ed1401d1b4e8a86e62a5d25a5819608c05c1d90a016e74` |

## Independent checks and results

- The reusable interaction sequence passed at 320, 390, 768 and 1440 CSS-pixel widths with no horizontal page overflow or application exceptions. The tool ID/release remains readable. Phone screenshots were inspected, including the actual timing popup.
- A real 12-second portrait, 25-fps video loaded. Go to F200 set source time to 8.000 seconds. The popup marked F200, paused the source, resumed at 0.5x and paused on the next line mark. Single-frame navigation and a genuine double-click moved exactly one and 25 frames. A separate touch-enabled Chromium pass performed two actual touchscreen taps and reached F25 from F0.
- Independent row cues can be unordered; a later line retained F40 and its own 17-frame reveal. Twenty rows, reducing to three and restoring twenty, preserved hidden wording. Marking line 20 preserved its visibility and usable settings: cue panel scroll 2431/max2431 before and 2449/max2449 after the status grew; selected row remained within the panel.
- Title/list toggles, an empty disabled title, and all-off export rejection behaved correctly. Collapsing sections preserved enabled state and content. Section disclosure recovery was inspected in source and the current reload workflow passed.
- Numeric placement honored grid and free movement. Actual pointer drags moved the overlay on both axes, its handle changed size, and independent bed dragging preserved overlay coordinates. Both lock controls disabled their numeric fields. Reload and reconnect preserved the exact saved recipe, cues and bed framing.
- Shared Scribe marks included the actual composition frame and source fingerprint. Local note history and recovery passed. Clear/Copy/Mark frame form one row; History remains secondary.
- Shadow enable/intensity changed actual canvas alpha at the same held frame: enabled sum 54,395,911; disabled 49,936,351; reduced intensity 50,642,495. This verifies rendered behavior beyond a control label.
- Actual title-only and list-only PNG exports with the video bed connected contained visible graphics and transparent corner alpha. The bed was excluded. Default exported frame zero and held layout were visually inspected: crisp heading, numbered yellow highlights, clean spacing and no default portrait clipping.
- Independently probed and decoded the actual WebM: 1080x1920, VP9, 25 fps, 5.160000 seconds, exactly 129 decoded alpha frames, no audio stream. First alpha sum 12,129,728; final maximum alpha 1 and mean 0.00019483024691358024. This is a real decoded-byte check, not codec metadata alone. Exported animation frames and endpoint were inspected; no direct audible listening is claimed.

## Defect returned and rechecked

A P2 seconds-input defect made the original defaults invalid under HTML step0.04 and rejected 0.75 seconds while displaying it. The creator corrected seconds fields to step0.01 and geometry to stepany. The final independent browser pass verified 0.75 seconds, the existing 0.55/0.38 defaults and grid-snapped fractional sizes remain valid and saved. Numeric snapped positions are also clamped to allowed ranges. No blocking defect remains from this review.

## Evidence

- Independent reusable script: `/tmp/overlay-review-interactions.cjs`, subsequently adopted and expanded by the creator as `tests/interactions.cjs`.
- Final independent interaction receipts/screenshots: `/tmp/overlay-r2-independent-final/interaction-acceptance.json`, `layout-320.png`, `layout-390.png`, `layout-768.png`, `layout-1440.png`, `timing-390.png`, `title-only.png`, `list-only.png`.
- Independent alpha receipt: `/tmp/overlay-r2-independent-alpha.json`.
- Line-20 viewport check: `/tmp/overlay-r2-cue20-viewport.png`.
- Runtime manifest: `/tmp/overlay-r2-runtime-reviewed.sha256`.
- Actual reviewed exported WebM SHA256: `8c2341203ec5bfa5c9f0d44e55c9a904b2ab2d87a6d3a0a625bada4535b35b4c`.
- Actual full-list PNG SHA256: `9837369c94edd8e27447ec91a7af499aebc4c1f89aa22df55852c494818801dd`.

## Practical limits

These are local headless Chromium 158 checks, including mouse and touch emulation, not physical Android/iOS or authenticated Scribe cloud-sync acceptance. No final project footage, downstream CapLock composite, production publication or new live R2 deployment was reviewed. The video bed is a preview/timing reference and recipes reference its original file; neither browser recovery nor an export download is a verified cloud backup. Main phone placement settings require scrolling back to the preview; exact full AspectLock player geometry is not claimed. Twenty rows can require the supplied Fit overlay command or deliberate sizing. These limits do not block the scoped tested release.

Signed: `/root/overlay_review` — independent exact-runtime review complete.
