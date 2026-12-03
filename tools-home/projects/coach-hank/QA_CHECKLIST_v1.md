# Coach Hank — current staging QA checklist v1.0

Status: STAGING ONLY. The existing Hank Work conversation owns the current edit. No new export has been received or reviewed here.

## Current owner brief

- Give every lesson a visibly distinct composition/perspective; reversing the same framing does not satisfy this.
- Show active Ken Burns motion during the intro as well as all five lessons.
- Double camera-effect speed relative to the actual v2.2 baseline while preserving the original voice and timing.
- Keep motion continuous and controlled. Avoid unnecessary cuts and forced heavy crops.
- Work only on the Ken Burns treatment now. Arm-artifact repair is DEFERRED.

The prior source-breakdown-v1_1.json crop analysis is historical evidence. Its proposed39.12 cut and720×1280 repair crop are not current implementation instructions. Do not reject the new KB master solely for the deferred arm artifact.

## Actual baseline inspected

File: /workspace/scratch/30d5843a76b8/coach-recovery/Coach_Hank_KB_v2_2_Five_Treatments.mp4

SHA256:82592ee19676f47693bde0dda3fc4b3d381ff5713ea6f09f95de856e16c9735d

Properties:116,990,660 bytes;1080×1920;H.264;25fps;1,424frames;56.96seconds;AAC48kHz stereo.

This existing export is a baseline, not completion of the new brief.

## Inspect the next exact export before owner presentation

| Check | Evidence required | Routine failure to return to creator |
|---|---|---|
| Exact version | Actual local/provider file, name, byte size, SHA256 and creator receipt | Unknown, stale or unreceived export; do not transfer another version's review |
| Original timing and narration | Same56.96s/1,424frames at25fps; exact AAC or decoded PCM comparison to raw22036 when feasible | Changed voice speed, missing speech, altered timing or inserted words |
| Intro moves | Compare early, middle and end intro frames plus real-time preview | Static hold or motion beginning only at lesson1 |
| Five whole-lesson treatments | Confirm semantic boundaries and inspect full duration of each lesson | Extra mid-lesson reset, stopped motion or treatment covering only a small fragment |
| Distinct compositions | Compare lesson1/2 starts and representative middle frames side by side; repeat3/4; inspect fifth independently | Same central crop merely playing in reverse; differences too slight to read on phone |
|2× camera effect | Creator supplies actual transform endpoints/curves or compare transform rates to measured v2.2 values below | Voice sped up, arbitrary claimed2×, repeated/looped zoom or only a short accelerated effect |
| Controlled movement | Watch normal speed; inspect boundary windows | Jitter, abrupt reversals, whiplash, unnecessary cuts or unintentional position resets |
| Natural portrait framing | Full hat/eyes/face retained where intended; portrait9:16; inspect phone crop | Forced hypercrop, clipped eyes/cap, black borders or avoidable softness |
| Technical continuity | Full decode, video/audio duration, no unexplained dropped/frozen frames | Export failure, mismatch or incomplete file |
| Independent review record | Reviewer names exact hash, observations, issue severity, fixes and recheck result | Export success presented as artistic approval or review claimed for unseen work |

A version can pass current QA while retaining the explicitly deferred arm artifact. Record it as DEFERRED, not a current blocking failure.

## Measured v2.2 camera baseline

Measured by matching same-time raw and edited frames at1fps, using2D scale/translation registration. Normal-view fit errors are low. These are approximate rendered movement rates, not source-code recipes. Use the actual current creator's recipe when available.

| Span | Observed baseline zoom movement | Baseline magnitude, percentage points of magnification per second |2× reference magnitude |
|---|---|---:|---:|
| Intro + lesson1 | Push-in; sampled scale1.00365 at0.5s to1.11163 at14.5s |0.7710 |1.5420 |
| Lesson2 | Pull-out; scale1.22631 at15.5s to1.07567 at24.5s |1.6738 |3.3475 |
| Lesson3 | Push-in with small lateral drift; scale1.09209 at25.5s to1.18498 at30.5s |1.8564 |3.7127 |
| Lesson4 | Pull-out with small lateral drift; scale1.18997 at32.5s to1.08737 at38.5s |1.7107 |3.4215 |
| Lesson5 normal view | Pull-out; scale1.23503 at43.5s to1.09964 at56.5s |1.0416 |2.0831 |

Do not use v2.2's temporary39–43s artifact crop jump as a speed target. Its registration is unreliable and that repair is now deferred. New compositions may change motion direction/anchor, so corroborate the2× effect with the creator's stated transform and normal-speed review; magnification rate alone does not prove the entire artistic result.

## Baseline findings

- Intro movement is present in v2.2: roughly4% magnification growth over its first5.5seconds. It should be more visible under the new2× directive.
- The baseline is predominantly a centered front-facing crop. Lessons1/2 mainly change push versus pull along the same horizontal anchor.
- Lessons3/4 introduce small lateral drifts, but their framing remains close enough that the latest requirement for visibly distinct perspectives needs an explicit new composition check.
- Existing v2.2 is not a2× revision of itself and cannot establish compliance with the new speed instruction.
- Its temporary close crop and later return are historical. Do not carry them into the new brief merely because they exist in this file.
- Direct audio listening has not been performed by this reviewer. Source-recovery's existing exact AAC/PCM matching is separate evidence; a new export needs its own comparison.

Inspection files: v22-review-contact.jpg and v22-affine-samples.json in this directory.
