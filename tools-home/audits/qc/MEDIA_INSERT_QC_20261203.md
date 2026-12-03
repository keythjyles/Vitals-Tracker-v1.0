# Independent media insertion review — December 3, 2026

**Readiness: PASS for the tested candidate.** Reviewer: `/root/independent_qc`, independent of both implementation agents. Final functional candidate: `9ae12253be9d839d116daf46d64c6992460489aa`; baseline: `a975a2c6d618e707c4c02fa628071a35de11e312`. [Exact final application hashes and measured receipts](MEDIA_INSERT_QC_20261203.json) bind this review. Merge, CI, deployment and live acceptance are separate root-owned outcomes.

## What passed

| Area | Actual independent evidence |
| --- | --- |
| CapLock mixed media | Native UI imported image, video and sound; independent rows at F25–50, F50–75 and F75–100. The image retained its real 160×80 dimensions and preview. Still settings hid speed/audio/source trim; audio hid picture controls and trimmed OUT at 1×. Navigation, undo/redo, portable project and reconnect preserved editable state. |
| Actual composite | Downloaded H.264 MP4, 180×320, exactly 100 video frames / 4 seconds. Independently decoded red/blue image at 1–2 seconds, yellow video at 2–3 seconds, and sound at 3–4 seconds. Image aspect and black/margin crops matched preview. First-channel bed amplitude stayed 0.12492–0.12496; inserted 1000 Hz amplitude was 0.10004 at 100%, absent before IN. Muted video audio remained negligible. AAC container duration was 4.010667 seconds. |
| First source can be sound | Actual WavLock selected 0.5–1.5 second derivative became a 540×960 portrait MP4 with 25 video frames / 1 second, black picture and decoded audio RMS 0.07046. Original WavLock trim marks and source remained intact. |
| First source can be image | Insert on an empty CapLock accepted the PNG and emitted 540×960 / 25 frames / 1 second with correct red/blue pixels, preserved 2:1 shape and black margins. Portable project reopened and reconnected the original at the same OUT. |
| Specialist handoff | Clipper native 30 fps F37 carried exact unchanged source bytes and one saved cut checkpoint through 1.233333 seconds to CapLock F31 at 25 fps. Cancel did not change the specialist state. Incoming draft used its own declared key and left the ordinary standalone draft byte-identical. Adding an image and refreshing the same handoff URL retained the placement. |
| SxLock mix repair | Native WAV export preserved the source's delayed audio: first-channel signal at 0.9866875 seconds instead of the prior 0.0086875 seconds. Independent FFmpeg source/output timing comparison gave zero sample displacement at 48 kHz. The 50%/100% median PCM ratio was exactly 0.5. Bed mute and empty effects were exact zero. Default no-effects MP4 remained byte-identical to its original. |
| SxLock insertion selection | Rechecked the corrected native browser regression: image/video/audio rows open their native settings; mapped item selection retains the playhead; empty map is inert; combined previous/next selection works. Shared player dimensions and default export engine were retained. |
| Other native adapters | Independently reran five browser checks: Mixer sound/hash/time/mix checkpoint, Assembly original video/hash, Factory image and sound/hash with Wizard choices unchanged, and Factory 320 px layout. |
| Actual completed render | Rendered a disposable Assembly through its native UI, downloaded the actual 6,224,544-byte result and transferred the identical SHA-256 through Completed render with `sourceKind: rendered`. A subsequent native edit removed that completed-render option and reset the fixture's review checkbox. |
| Existing caption production route | Independently ran the full native Clipper → saved CapLock joke project → Gemini handoff → caption cutter → CapLock composite → SxLock editable sound route with the actual project backend handler and disposable in-memory storage. Saved cloud captions opened from the rail. Two caption cuts survived an interrupted save and resumed into the same project. Actual composite/finished outputs retained every picture frame, source audio, alpha and exclusive OUT; no app errors. Provider storage and Drive backup remained fixture/pending states. |
| Phone crops | CapLock at 320, 390 and 430 px retained portrait ratio and no horizontal page overflow. Image preview and composition screenshots were visually inspected. This is browser viewport evidence, not a physical-phone claim. |
| Directory discovery | Native `caption caplock` search returns exactly one CapLock card with the updated images/video/captions/sound description. At 320 and 390 px, the card stays inside the viewport with no horizontal page overflow. Four categories and unique links remain; screenshots inspected, zero app errors. |

## Defects returned and rechecked

The first SxLock map candidate was blocked by the shared read-only capture handler. The corrected opt-in permits item selection only; empty-map clicks cannot seek or retime. Native regression passed after correction.

The first CapLock handoff receiver could restart a source on refresh. The corrected same-ID draft resume preserves later placements. Root also required separate per-handoff draft/archive keys; the independent check confirmed that ordinary work stays unchanged and the received edit survives reload.

The full legacy caption-production regression exposed a later integration defect: universal initialization opened the import dialog without calling the established `openCaptionImport()` setup, leaving Saved cloud captions hidden. The final handler restores that original function for cloud and Studio routes. The complete native real-handler caption-to-Sx regression passed independently after the repair. Final `caplock.mjs` SHA-256: `791338644dec8ab684f1999d90fcdcee39ba4fb2b2eebb37ac626c0496e7e0bb`. All other recorded application hashes were unchanged at this recheck.

The final directory copy restores the missing captions keyword. Independent native search and phone-width checks passed after that correction. Final `tools-home/index.html` SHA-256: `03583561d4ffc929098ca82e48fab5017145f9045e8254cd103f8ce5f16fe4da`. The other 37 application hashes and earlier output measurements remain unchanged.

## Limits

No physical Android/iOS playback, subjective audio listening, real provider/cloud write, cross-device handoff, paid generation or publication was performed by this reviewer. The audio conclusions are measured PCM, spectral and timing findings. Native Factory completed-render handoff was not exercised; its source routes and clip/manifest current-render guard were reviewed. AspectLock's separate maintenance was left intact. Synthetic browser acceptance and hashes do not replace root's final CI and live deployment checks.

Reproduction scripts and fixture generation are listed in [the QC readme](README.md). Synthetic outputs and screenshots remain reproducible scratch evidence; no production media was modified.
