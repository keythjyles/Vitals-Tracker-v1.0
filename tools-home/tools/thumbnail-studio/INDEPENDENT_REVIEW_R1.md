# Thumbnail Studio R1 — independent review

Reviewer: `/root/thumbnail_review` (independent of creator `/root`).
Review outcome: **READY** for this scoped image thumbnail editor.
Reviewed: 2026-12-06T17:09:00.474214+00:00.

## Exact runtime

| File | SHA-256 |
| --- | --- |
| index.html | 4065e5aa1c8d2a2fad8d64478a82ee8f84e06459d833ed34b78ef7381e92b87e |
| studio.css | bb1f166f2b6af4f30c855d1f94bd143de74234587651e5c3a8c525549d5e734d |
| model.mjs | af09703b70d3c6fef7209c77d2df11a14b72fec800c335ba6b07f93627a68473 |
| render.mjs | 8ad3e14976a8a30f38ea030a1af0002b6574a7687833de040f2cdb5b7f1c4aa5 |
| studio.mjs | 1aa5d40859ab024699975511e3ef5354a43685da42f2098ed7b30e9f2dac4788 |

Bundled Anton and Bebas Neue load locally; the existing bundled Barlow Condensed heavy italic is reused. Arial Black and Georgia use the device font when available.

## Observed behavior

- Imported an actual PNG photo and transparent PNG graphic; saved project embeds their exact original data URLs and source hashes. Reopened the actual downloaded project with every editable layer and original image intact. Reloaded the browser and verified recovery of the complete edit.
- Independently exercised separate multiline text, font choice, font size, outline, letter spacing and opacity; shape style, numeric dimensions and opacity; graphic proportions; duplicate/delete/reorder/hide/undo/redo; grid snapping, free placement and resize.
- Downloaded actual PNG and JPEG exports, decoded both as images and confirmed full 1080 × 1920 output. Compared the clean canvas against decoded PNG pixels exactly: zero differing bytes. Editing grid, edge guides, selection and handles do not appear in export.
- Viewed the real crop dialog, full image and three small/centered crop canvases. Inspected desktop and 320/390/768 px layouts and crop-dialog screenshots. No horizontal overflow; phone preview remains visible while controls scroll. Expand uses the space allowed by portrait proportions, and Return to editor works.
- Sent real Chromium emulated touch events at 390 px width: a layer moved, then resized from its visible handle. Locked layers disable child fields and Delete. User text is displayed literally, without HTML execution. Malformed project input is rejected while preserving current work. No application script error was observed.

## Routine defect and recheck

The initial model scaled dimensions/font sizes below valid minimums when changing landscape to portrait, making the project unsavable. Creator corrected format mapping to preserve shortest-dimension sizing and clamp model bounds. Reviewer independently tested repeated 16:9, 9:16, 1:1 and 4:5 conversions at minimum text size and completed a real project download. Corrected values remained valid (width 20, font size 8).

Two initial harness assertions were corrected: Playwright `isDisabled()` on a fieldset was not a valid proxy for actual child disabled state (child controls and Delete were verified disabled); requiring more than 600 px expanded height on a 320 px phone ignored width-constrained 9:16 geometry (correct observed expanded height 480 px). Neither is a remaining product defect.

The final creator delta preserves tool identity in the expanded footer. Reviewer independently reopened the exact changed runtime at 390 and 320 px, confirmed the full name/ID/release is visible without horizontal overflow, and checked the Return to editor button after its short background transition (gold #ffca61 with dark text). The rendering module and other runtime hashes remain unchanged. Both final footer checks passed.

## Evidence and limits

Independent scratch evidence is retained in `/tmp/thumbnail-independent/`: `review.cjs`, `review-results.json`, `focused.cjs`, `focused-results.json`, actual image/project downloads and inspected screenshots. The first run passed 25/27 original assertions; both exceptions were resolved as harness assumptions with direct rechecks. All four focused rechecks and both final footer checks passed.

This is Chromium desktop and emulated-phone inspection. Physical Android/iOS, Safari, assistive-technology usability, authenticated cloud storage and production social-platform upload were not tested. Browser recovery and portable project export do not establish cloud backup. This review does not authorize spending or media publication.
