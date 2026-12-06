# Overlay Studio R1 — independent review

Ready for integration and deployed smoke checking within the new-tool scope. The completed default graphic has a clear heading, bright white/yellow type, intact marker styling and readable five-item hierarchy. Routine defects found during review were returned to the creator and rechecked. This review does not approve a production video or claim deployment.

Reviewer: temporary independent `/root/overlay_tool_review`; no persistent worker or schedule. Date: December 6, 2026. Review used local Chromium 158 from scratch-only `@sparticuz/chromium@158.0.0`, Playwright, FFmpeg/libvpx-vp9, decoded pixels and screenshots. No paid services, production video changes or protected shared-engine changes were made.

## Exact reviewed source

The working checkout remains based on `d16287c19278d443e3e483e10b90d5a3641167a4`. These file hashes identify the final reviewed candidate; do not substitute an earlier draft commit for them.

| File under `tools-home/tools/overlay-studio/` | SHA-256 |
| --- | --- |
| `index.html` | `4f3c0c4f526d1b3b562b33a42ab5febcf4adfee88a360440a2813b98d5d1b7e8` |
| `model.mjs` | `3c133ad263a1ff5d1453428b626f574e61da782b5148c93190a25183f74a30b5` |
| `render.mjs` | `f8fc944f385f6609ffd9f4b79b35b329b9031116d832d366b3b79dbc2f4b4531` |
| `studio.mjs` | `8ce760f8c81a94425cf77efe593460ee1ed5037a83193c3ba2f122f72668e4ce` |
| `studio.css` | `4b8ca480b8fcffbcc5ed1401d1b4e8a86e62a5d25a5819608c05c1d90a016e74` |
| `upstream.html` | `c85a7bc151f587ea1a5070629bc357a4f1c0e67892e65fdea8568c67b099bd37` |

The complete owner-pasted HTML is also retained verbatim as `owner-gemini-source.html`: 42,990 bytes, 993 lines, same SHA as `upstream.html`.

## Results

| Check | Independently observed result |
| --- | --- |
| PNG transparency | Actual downloaded PNG is 1080×1920 RGBA, alpha range 0–255. Graphic bounds `(119,849)–(952,1478)` fit portrait and its centered square crop. |
| Actual WebM transparency | Actual downloaded VP9 WebM was decoded with libvpx-vp9. The alpha plane contains clear and fully opaque pixels. This conclusion is based on bytes, not a MIME label or download success. |
| First frame | Exact canvas time 0 and the actual encoded first frame contain the heading, with no first lesson yet. |
| Title controls | Actual renders at 44, 88 and 132px keep the five lesson rows byte-identical. At 132px, the 1208px unwrapped heading wraps into two clean lines inside the 820px block. Default 88px heading is visually appropriate. |
| List and exit | Decoded contact sheet shows accumulating lessons, full-list hold and shared departure. All four exit modes were exercised in the actual renderer; each reaches exact canvas alpha 0 at 5.04s. |
| Timing | Default recipe: first lesson 0.15s, full list 2.73s, exit 4.53–5.03s, nominal duration 5.08s. Actual recorded file: 5.054307s, 109 native frames. Duration is within one 25fps frame. UI correctly says “25 fps target.” |
| Encoded final frame | Full-resolution lossy VP9 alpha: 2,071,842 pixels at 0; 1,707 at 1; 50 at 2; one at 3. Mean is 0.000872878 on the 0–255 scale. Visually clear, with codec residue; exact zero is proven for the source canvas only. |
| Recipes | Actual downloaded JSON restored changed title and independent heading size. Invalid empty-title PNG export presents a message and retains usable controls. |
| Failure cleanup | Injected MediaRecorder constructor failure after capture stopped its stream track and re-enabled export/title controls. No uncaught page errors. |
| Existing handoff | Actual completed PNG was staged through the visible Insert media action. Readback verified matching bytes/hash, rendered origin, time/frame 0, composition fps 25 and the complete native recipe. An edit invalidates that output and requires a fresh export. |
| Phone layout | 320, 390 and 768px widths had no horizontal overflow; relevant controls were reachable. Actual 320/390px screenshots were visually inspected. After correction, ID and R1 are visibly displayed at both narrow widths. |

## Resolved findings

- Snapshot validation outside export error handling could reject without an inline message. The creator moved it inside the handlers; invalid-title behavior and recorder failure recovery were rechecked.
- PNG completion could reintroduce stale output after concurrent edits. The creator locked the PNG operation; output invalidation and native handoff were rechecked.
- The tool ID/release used `hidden sm:block` and disappeared on phones. The creator removed the hiding; actual 320/390px identity visibility and layout were independently rechecked.
- The initial acceptance decoder used FFmpeg's default output synchronization, which duplicated variable-rate frames toward an inferred 1000fps and exceeded its buffer. This was a test decoder issue. Use `-fps_mode passthrough` and native-frame inspection. No additional video rendering was needed to decode the existing file.

## Evidence and limits

Evidence is in `candidate-run-1/`: `full-list.png`, `overlay.webm`, `recipe.json`, `reviewer-ui-results.json`, `reviewer-identity-recheck.json`, `reviewer-animation-contact-sheet.jpg`, `reviewer-wrapped-heading.png`, and final phone screenshots. UI-only identity/copy corrections followed the recorded export; renderer and exporter hashes did not change.

| Actual artifact | SHA-256 |
| --- | --- |
| `full-list.png` / `reviewer-handoff.png` | `4d87a2f809315e0895440ec3c6828c60ab8d8125f6010f90faccf675ed05cb4a` |
| `overlay.webm` | `16175ec4230569831a00e18aaa6353765e6c9cbad04cc2ea364445069a7ae97b` |
| `recipe.json` | `677520b4411f97cb0006770a9cb58eecb530a09f66aab136947e03f35fd27b88` |

The real-time recorder produced variable frame spacing and fewer frames than the nominal 127-frame canvas schedule. It is not a deterministic constant-rate export. Physical Android/Safari, deployment, production narration/footage alignment and continuous playback perception were not tested here. The exported overlay has no audio by design; no listening claim is made. Motion was inspected through decoded frames/contact sheet and actual-renderer exit samples.

CapLock is absent from this sparse checkout. Its downstream import/render was therefore not verified; the existing adapter's same-browser staging, exact bytes and native recipe were verified. Browser recovery and local downloads are distinct from cloud backup. No remaining product defect blocks this scoped local tool integration; deployed route and existing downstream import remain separate release evidence.
