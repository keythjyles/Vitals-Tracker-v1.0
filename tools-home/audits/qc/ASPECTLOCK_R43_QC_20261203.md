# AspectLock R43 independent acceptance

**Passed** on December 3, 2026, at 11:07 a.m. CST (17:07 UTC). Reviewer: `/root/independent_qc`, separate from the adapter creator. This receipt covers the local R43 candidate, after the separately accepted R42 maintenance release. Deployment is not asserted here.

| Candidate file | SHA-256 |
| --- | --- |
| `tools-home/tools/aspectlock/editor.mjs` | `0f2daf0ffa7d30f3b9faabf885c845e69001bd11ed8592ee81cb1d618ab795cc` |
| `tools-home/tools/aspectlock/index.html` | `1947e883eecd23484e656ea593b1b1ee0f687164774256ab18eed53700756bd2` |

The immutable baseline is R42 commit `5a8ae19bf68cf829017bfd3191ef5919bafafe73`. Its export, composition, media-source, toolbox and CSS bytes, four pinned vendor blobs, complete native R33 `spec()` body, and native render-handler bridge are unchanged. Independent comparison of the editor against that commit found additions only. The native render bridge SHA-256 is `d0faeed3530ebe9f8ff36037ee2f7ad9598782ec1ef75d745d0bd2724dc42ff6`. All 38 application files covered by the preceding universal-media acceptance still match their reviewed hashes.

## Observed behavior

`node tools-home/audits/qc/verify-aspect-r43.cjs` ran the actual R42 positive-first-PTS browser fixture, native Render, downloads, decoded-output inspection and native source handoffs. There were no application JavaScript errors.

| Check | Observed result |
| --- | --- |
| Positive source timestamps and alpha tail | Native export contains 11 frames at 25 fps, 540 × 960, duration 0.44 s. The transparent edge reveals the bed at frame zero and through 0.36 s; the colored overlay remains correct. Native fixture audio-peak checks also pass. |
| Exclusive OUT | After native save/restore with OUT 8, the overlay paints at frame 7 / 0.28 s and clears at frame 8 / 0.32 s. |
| Original bed handoff | Actual source bytes match SHA-256 `dbd4151699d7687c00eb1161c5c0e0a58cd2252dc7b389141439a35e1dd09d42`; composition frame 32 / 1.28 s arrives at CapLock frame 32. |
| Original overlay handoff | Actual source bytes match SHA-256 `2d6705851bbdf0ad25737acababcd0fefd430d17e4130f714ec0d815ca343df6`; raw source 0.95 s and native floor frame 23 remain in provenance. Common 25 fps navigation selects frame 24 / 0.96 s, a 10 ms difference within the declared 20 ms maximum. |
| Native recipe preservation | Deep comparison after staging and CapLock validation restores the complete native R33 recipe, including nondefault trim, playback rate, key/background treatment, geometry, gains, audio fades and picture fades. Saved edit and live native recipe remain equal before/after each transfer. |
| Handoff after native Render | A loaded original alpha source with `readyState=1`, `seeking=true`, current source present and no media error is still offered and transfers exact bytes. Its SHA-256 is `64f5d8d3d47bc63528167a41a00040ba9b4ed9271d11ab49a6968f985c324850`. |
| Explicit source choice | Only original bed and original overlay are offered. A stale completed render remains unavailable even after an edit leaves the native result visible. There is no implicit flattening. |
| Native controls and phone layout | Cancel preserves the edit and clocks. The original rail handler, position and geometry remain intact under its clearer **Overlay** label. Shared **Insert media** sits below the player. Native Overlay still opens/places content. 320 px and 390 px layouts have no horizontal overflow. |

## Findings resolved with the creator

Both findings are closed after an independent browser recheck of the hashes above.

| Severity | Finding | Fix and evidence |
| --- | --- | --- |
| P2 | The generic checkpoint privacy filter removed native `key` and `playbackRate`, risking an incomplete native recipe. | Reversible `backgroundTreatment` → `key` and `sourceRate` → `playbackRate` mappings retain every value. Deep reconstruction equals the actual native R33 recipe after CapLock receiver validation. |
| P2 | A decoded-picture readiness gate hid the loaded original overlay after native rendering left it metadata-ready. | The adapter now accepts metadata-ready original media. The strict post-render test offers both original sources, transfers the alpha original, and retains the complete native checkpoint. Native rendering is unchanged. |

The reviewed screenshots are `/tmp/gs-media-qc/aspect-r43-render.png` and `/tmp/gs-media-qc/aspect-r43-handoff.png`; their hashes and observations are in the JSON receipt. Downloaded positive-PTS output SHA-256: `3c81385c443a24a8b116f91d7138567cb034862cc578362e819564e002a04d26`. Exclusive-OUT output SHA-256: `bf2fc3c32091f111206ef4e55b6d64d3b35339f285c3e8646b03b85ed6ea44e3`.

These checks used disposable synthetic files and isolated Chromium. No production cloud writes, paid requests or publication occurred. No physical Android/iOS test or subjective audio listening is claimed. Decoded pixels and waveform checks establish the stated technical regression results; they do not substitute for artistic review of owner media.
