# Thumbnail Studio — independent guide and Tools review

Reviewer: `/root/thumbnail_review`, independent of creator `/root`.
Scope: owner-requested Tools description, editor/guide navigation and full hosted guide. Existing R1 editor runtime is unchanged.
Outcome: **READY**. Reviewed 2026-12-06T17:43:27.041932+00:00.

## Exact source

| File | SHA-256 |
| --- | --- |
| tools-home/index.html | 231e1cb8117feb66ec5c28c85248afc21bbc210fa51056844c2f5794ad52eede |
| tools-home/assets/tools-directory.css | ac4a6db43d9448e7c0ec4bf3c2e07759da35ee9896ea61a37403f87cbbd91452 |
| tools-home/assets/tools-directory.mjs | 4de9e79f698f3624d4dab436ed8213c815034dc990a66a639d68caea563eec27 |
| tools-home/tools/thumbnail-studio/guide.html | 31becbef3d93cceda2778b63f8bd1f7ddcbe7f693b808f2193fcd9c082f31160 |
| tools-home/tools/thumbnail-studio/guide.css | 8fd9be3197accb82179d9ad920686ecb074425d005aa26cd762729ef0966375b |
| tools-home/source/tools-manifest.json | 489e94af9d6bcd31b454c16eef407152db99c4c5a9b89d684c18cfd288bef4bb |
| tools-home/tools-manifest.json | cf2efac8a38b6a013cdc09765cfd5aefc9ac95f8b36e8b5f6b1ca847439960f8 |
| tools-home/tools/thumbnail-studio/index.html | 4065e5aa1c8d2a2fad8d64478a82ee8f84e06459d833ed34b78ef7381e92b87e |
| tools-home/tools/thumbnail-studio/studio.css | bb1f166f2b6af4f30c855d1f94bd143de74234587651e5c3a8c525549d5e734d |
| tools-home/tools/thumbnail-studio/model.mjs | af09703b70d3c6fef7209c77d2df11a14b72fec800c335ba6b07f93627a68473 |
| tools-home/tools/thumbnail-studio/render.mjs | 8ad3e14976a8a30f38ea030a1af0002b6574a7687833de040f2cdb5b7f1c4aa5 |
| tools-home/tools/thumbnail-studio/studio.mjs | 1aa5d40859ab024699975511e3ef5354a43685da42f2098ed7b30e9f2dac4788 |

## Factual review

Read the complete guide and compared its instructions with the actual R1 editor HTML, model, rendering and interaction behavior from the prior exact-version independent review. The 13 sections cover photo import/framing and supported raster limits; four actual output formats; clean/expanded viewing; independent multiline text/font/effects; image/shape layers and opacity; grid/free movement and numeric placement; stack/lock/visibility/history; small and centered crop checks; image/project export and browser recovery; example layouts; keyboard shortcuts; troubleshooting.

The description correctly distinguishes independent text layers from whole-layer formatting, portable embedded-image project export from flattened PNG/JPG, local browser recovery from cloud backup, and centered crop examples from exact platform presentation. It identifies bundled headline fonts and device-dependent system fonts without promising identical system-font availability.

A minor lock-legend ambiguity was returned to creator and corrected: ◆ identifies currently locked; ◇ identifies currently unlocked. Reviewer rechecked the final wording against the actual controls.

## Browser and navigation evidence

All **32 independent checks passed** in Chromium:

- Every internal guide anchor resolves to a unique existing target. All local navigation links return actual pages. The table of contents contains 13 distinct workflows.
- Inspected 320, 390, 768 and 1440 px layouts. Guide has no horizontal page overflow; body type remains at least 17 px. Every section heading and the Contents heading clears the sticky navigation when reached by its actual link. The 320 px navigation remains readable in one row.
- Tools displays R10 and exactly one Thumbnail Studio card, with fuller description plus distinct Open editor and Full guide links. Search terms thumbnail, headline fonts, logos shapes, opacity, crops, editable project and full guide each retain one complete card and report one tool. No-match search still hides the card and reports no results.
- Tools card links remain visible without horizontal overflow at all four viewport widths. Actual click-through succeeds from Tools to full guide, then Open editor to the working R1 application, then the editor back arrow to Tools.
- No application script errors or missing requested assets were observed.

Screenshots inspected: 320 px guide opening, 390 px Contents anchor result and 320 px Tools result. Other viewport screenshots and the test script/results remain in `/tmp/thumbnail-guide-review/`.

## Preservation and limits

All five editor runtime hashes match the prior independent READY review. Existing Tools JavaScript is unchanged. This is documentation/navigation verification, not a new claim about rendering, cloud storage or media publication. Physical Android/iOS, Safari, assistive-technology usability and live deployed URLs were not independently tested in this local review. Root must verify deployment separately. No source files were edited by reviewer.
