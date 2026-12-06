# Overlay Studio R1 — independent review

Ready for integration and deployed smoke checking within the new-tool scope. This is an agent-operated recipe/export tool: the owner supplies creative directions, and agents perform the form/recipe/export operations. The completed default graphic has a clear heading, bright white/yellow type, intact marker styling and readable five-item hierarchy. Routine defects found during review were returned to the creator and rechecked. This review does not approve a production video or claim deployment. The latest December 6 timestamped-encoder follow-up below identifies the current reviewed source and supersedes the earlier source/timing tables. Earlier passes remain historical evidence.

Reviewer: temporary independent `/root/overlay_tool_review`; no persistent worker or schedule. Date: December 6, 2026. Review used local Chromium 158 from scratch-only `@sparticuz/chromium@158.0.0`, Playwright, FFmpeg/libvpx-vp9, decoded pixels and screenshots. No paid services, production video changes or protected shared-engine changes were made.

## Exact reviewed source — original pass

The working checkout remains based on `d16287c19278d443e3e483e10b90d5a3641167a4`. These file hashes identify the original reviewed candidate; do not substitute an earlier draft commit for them.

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

## December 6, 2026 — clear-tail follow-up

A separate-browser CI execution found that the former one-frame clear tail could stop before native capture retained the clear picture. The creator changed the model to append three clear frames, and explicitly requested native capture at frame one and each clear frame. Visible choreography is unchanged: the group still exits from 4.53 to 5.03 seconds. The nominal file schedule is now 129 frames / 5.16 seconds, including clear samples at 5.04, 5.08 and 5.12 seconds.

The reviewer independently reran the corrected complete `tests/browser.cjs` using the revised actual app and a separate `candidate-run-2/` artifact directory. All checks passed: PNG, actual VP9 decode, first/last frame, duration, recipe roundtrip, invalid content, forced recorder failure, unsupported-codec recovery, cancellation recovery, and phone controls/visible identity at 320/390/768px. There were no uncaught page errors.

The new WebM contains 121 native frames and lasts 5.124812 seconds, 35.188ms shorter than the 5.16-second nominal schedule and within one 25fps frame. Independent full-resolution decoding of frame one finds 59,676 alpha>16 pixels in the title region and zero alpha>16 pixels at or below Y945, confirming that the encoded first frame contains the title alone. Alpha contains both 0 and 255. The last three decoded frames have summed alpha 3182, 2542 and 2468; final maximum alpha is 3 and final mean is 0.0011902006 on the 0–255 scale. All three are visually clear within the stated VP9 tolerance. The source canvas still ends at exact alpha zero.

| Latest source / artifact | SHA-256 |
| --- | --- |
| `model.mjs` | `0e35100249811d89149531ff56bfb6ebfd0e0c2afb24c7f5ae2efaaa79af71f7` |
| `studio.mjs` | `f072aff8a2a3e016e6d39d1b9e419d9ab1a6e75376e64c81deca30ceda30715b` |
| `candidate-run-2/overlay.webm` | `d51f8ee229dd30177effdd12c623fab48c3f54c070ba6a305e79ada9d8f1d888` |
| `candidate-run-2/full-list.png` | `4d87a2f809315e0895440ec3c6828c60ab8d8125f6010f90faccf675ed05cb4a` |
| `candidate-run-2/recipe.json` | `677520b4411f97cb0006770a9cb58eecb530a09f66aab136947e03f35fd27b88` |

Current `index.html`, `render.mjs`, `studio.css` and verbatim `upstream.html` retain the hashes in the original table. The unchanged PNG hash confirms that this correction does not alter the completed graphic. Machine-readable follow-up evidence is `candidate-run-2/acceptance.json` and `reviewer-first-frame-alpha.json`.

Readiness: the revised local artifact passes independent review. Distinct second-browser CI and deployment evidence remain the creator's release checks; neither is claimed here. The recorder remains a real-time 25fps target with variable frame spacing. Earlier limits on physical-phone, downstream CapLock rendering and production-footage review remain unchanged.

## December 6, 2026 — timestamped encoder follow-up (current candidate)

The separate-browser CI result subsequently showed that the real-time MediaRecorder path could still truncate the export: an actual CI artifact lasted 4.975 seconds against its 5.16-second recipe and finished with alpha224. That result supersedes the earlier recorder's local readiness; it was an actual clock/capture failure, not a tolerance issue.

The creator replaced only WebM encoding with the repository's existing pinned Mediabunny `CanvasSource`, VP9 `alpha:'keep'`, explicit frame timestamps/durations and awaited finalization. The protected vendor file is unchanged: its current git blob is `caaf53e5b3eeb84db591087713d15dd18a4a6865`, matching checkout HEAD. Graphics rendering and PNG behavior remain unchanged.

The reviewer independently ran the entire revised `tests/browser.cjs` against the current source, using agent-driven browser operations. All checks passed, including actual PNG, actual VP9 alpha decoding, exact native frame count and duration, first/last frame, recipe roundtrip, invalid-content handling, injected VideoEncoder constructor failure, missing VideoEncoder handling, cancellation recovery and existing phone/identity checks. No uncaught page errors occurred.

The actual new WebM has **129 native frames, 25/1 fps and exactly 5.160000 seconds**. Every native timestamp follows `frameIndex/25`: first PTS0.00, last PTS5.12 and 0.04-second spacing. This validates the revised clock from encoded bytes rather than relying on track labels alone.

The encoded first frame contains 59,828 strong-alpha pixels in the title region and none at or below Y945. The actual alpha plane includes 0 and255. Final maximum alpha is2 and mean is0.0001779514; the three ending alpha sums are516,391,369. The full-list PNG is byte-identical to the prior reviewed PNG. The decoded WebM hold frame was visually inspected and retains its hierarchy, bright whites and yellow markers. Mean RGB difference from the PNG over189,403 common opaque pixels is1.5543 on the0–255 channel scale, consistent with the lossy video path.

| Current source / actual artifact | SHA-256 |
| --- | --- |
| `index.html` | `09d8be823a092a3acc8260b85c27aac7e75ae163171b60221655e340285e1cab` |
| `model.mjs` | `de428f5b6071fe2a0e7438ba48e84d1264f8759ee1e8796a1d81c0c4bb841178` |
| `studio.mjs` | `5a475f06d0a6191498631773e837e53b57e6f4b38be2055a5dc25af5b4238f43` |
| `render.mjs` | `f8fc944f385f6609ffd9f4b79b35b329b9031116d832d366b3b79dbc2f4b4531` |
| `studio.css` | `4b8ca480b8fcffbcc5ed1401d1b4e8a86e62a5d25a5819608c05c1d90a016e74` |
| `candidate-run-3/overlay.webm` | `5bed09a2ff11c349ba9ddf8561ddf967fa7951e59bbf50b9933d6bb9d383cbd4` |
| `candidate-run-3/full-list.png` | `4d87a2f809315e0895440ec3c6828c60ab8d8125f6010f90faccf675ed05cb4a` |
| `candidate-run-3/recipe.json` | `677520b4411f97cb0006770a9cb58eecb530a09f66aab136947e03f35fd27b88` |

Machine evidence: `candidate-run-3/acceptance.json`, `reviewer-frame-details.json` and `reviewer-pts.json`. The actual decoded hold image is `reviewer-decoded-hold.png`. The earlier same-browser exact-byte/native-recipe handoff result remains applicable because that adapter is unchanged.

Readiness: this timestamped candidate passes independent local review for agent recipe/export operation. The earlier variable-rate recorder limitation does not describe the current path. A second-browser CI pass, deployment, physical-phone use, downstream CapLock import/render and production-footage alignment remain separate evidence; they are not claimed by this local run.
