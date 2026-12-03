# AspectLock R43 live acceptance

**Passed.** The actual public app was checked on December 3, 2026, at 11:28 a.m. CST (17:28 UTC), after Pages run `47162074554` succeeded for merged commit `0d24a37b4658d3c62ae4851ed24088f6c0e4f2c5`. Reviewer: `/root/independent_qc`, separate from the adapter creator.

Public page: https://keythjyles.github.io/Vitals-Tracker-v1.0/tools-home/tools/aspectlock/

Fresh Chromium contexts used a unique deployment query. All 20 reviewed source files actually loaded by the public AspectLock/CapLock route matched their expected SHA-256 hashes. There were no application JavaScript errors, source mismatches, external service requests or HTTP writes.

| Actual loaded file | SHA-256 |
| --- | --- |
| AspectLock `index.html` | `1947e883eecd23484e656ea593b1b1ee0f687164774256ab18eed53700756bd2` |
| AspectLock `editor.mjs` | `0f2daf0ffa7d30f3b9faabf885c845e69001bd11ed8592ee81cb1d618ab795cc` |
| Protected R42 `export.mjs` | `d6dd43bb0e9d5ffb6ef21c3bfc16f81f44cafe4845c9675f218021249900d1ba` |

The JSON receipt contains every loaded hash and the full source handoff/checkpoint data.

## Actual public behavior

The document title is **AspectLock R43** and the heading retains **GS-TOOL-ASPECTLOCK · R43**. Shared **Insert media** appears below the player. The native rail **Overlay** action still works with unchanged geometry.

| Check | Live result |
| --- | --- |
| Native positive-first-PTS render | Actual downloaded 540 × 960 WebM has 11 frames at 25 fps, duration 0.44 s. Decoded transparent edges reveal the bed through 0.36 s; colored pixels remain correct. Decoded audio peak is 0.1299047. |
| Exclusive OUT 8 | Native save/restore and render retain overlay pixels at frame 7 / 0.28 s and clear them at frame 8 / 0.32 s. |
| Original bed → CapLock | Exact 84,047-byte source, SHA-256 `dbd4151699d7687c00eb1161c5c0e0a58cd2252dc7b389141439a35e1dd09d42`; independently paused frame 32 / 1.28 s arrives at frame 32. |
| Original overlay → CapLock | Exact 42,264-byte source, SHA-256 `2d6705851bbdf0ad25737acababcd0fefd430d17e4130f714ec0d815ca343df6`; independently paused raw time 0.95 s/native floor frame 23 remains in provenance. CapLock chooses nearest frame 24 / 0.96 s, a 10 ms navigation difference. |
| Complete native checkpoint | Both source transfers preserve the R33 recipe exactly after reversible key/rate aliases and CapLock validation. Nondefault geometry, trim, rate, key/background, audio gains/fades and picture fades survive. Each transfer receives a real CapLock R39 acknowledgment and an isolated draft namespace. Native saved/live edits remain equal. |
| After native Render | The metadata-ready alpha original is offered and transferred with exact current fixture bytes and a complete native recipe. Only original bed/overlay choices appear; the stale completed result is never offered. |
| Cancel and phone layout | Cancel leaves the recipe and frame unchanged. Both source and receiver fit 320 px and 390 px widths without horizontal overflow. |

Both downloaded renders are byte-identical to their locally reviewed counterparts:

| Download | Bytes | SHA-256 |
| --- | --- | --- |
| Positive-PTS WebM | 18,464 | `3c81385c443a24a8b116f91d7138567cb034862cc578362e819564e002a04d26` |
| Exclusive-OUT WebM | 19,076 | `bf2fc3c32091f111206ef4e55b6d64d3b35339f285c3e8646b03b85ed6ea44e3` |

## Visual review and limits

Independently inspected `/tmp/gs-media-qc/live-aspect-r43-render.png` and `/tmp/gs-media-qc/live-aspect-r43-handoff.png`. The public R43 identity, native Overlay rail, shared Insert media, retained timeline/OUT8 and rendered color/alpha patch are visible. The edited native source retains frame 32 / 1.280 s and its overlay placement after both handoffs. Controls remain readable in the tested portrait layout. No actionable visual regression was found in this synthetic-media scope. Screenshot hashes are recorded in the JSON receipt.

Two test expectations were corrected during live verification: AspectLock uses its short document title and puts the stable ID in its heading; a positive-PTS video's asynchronous native seek can settle between independent reads while its chooser opens. The extra post-render case checks its captured checkpoint/raw-time consistency. The two ordinary handoffs independently check their stable native clocks exactly. These were harness corrections; no application source changed.

No physical Android/iOS test, subjective audio listening or owner-media artistic review is claimed. Only disposable local files were used. Authentication, production cloud writes, paid requests and publication were excluded by the browser request guard.

The preceding CapLock/SxLock live receipt remains byte-identical: `LIVE_MEDIA_INSERT_20261203.json`, SHA-256 `ca74e3e1fad1376b991b23fdfbad37bf5dabae86606158042bae39bead0b8a90`. This separate R43 receipt does not replace it.

Reproduction: set `GS_R43_PAGES_SUCCESS=47162074554` and `GS_R43_DEPLOYED_COMMIT=0d24a37b4658d3c62ae4851ed24088f6c0e4f2c5`, then run `node tools-home/audits/qc/verify-live-aspect-r43.cjs` with the documented disposable fixtures. The exact live JSON receipt SHA-256 is `2c30061dce09742ace11f005f9fc035bf8b9a0c45676b821f7d18cfbfb95adb0`.
