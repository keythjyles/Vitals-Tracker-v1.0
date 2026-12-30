# GS Methods Library · 1.1.0

Authority: Keyth, December 11, 2026 P0 derivative-lineage and permanent-file-delivery handoff. This extends the existing Command, method evidence and storage/derivative tools. Existing owners, workers, schedules, approvals and explicit release authority remain unchanged.

| ID | Current version | Procedure |
| --- | --- | --- |
| GS-METHOD-DELIVERY | 1.1.0 | [Completion and permanent delivery](DELIVERY_R2.md) |
| GS-METHOD-THUMBNAIL | 1.0.0 | [Readable portrait thumbnails and crops](THUMBNAIL_R1.md) |
| GS-METHOD-NARRATION | 1.0.0 | [Preserve the complete narration take](NARRATION_R1.md) |
| GS-METHOD-DERIVATIVE | 1.1.0 | [Exact-parent permanent-family derivatives](DERIVATIVE_R2.md) |

Read [Permanent production families, protected storage and recovery](PRODUCTION_FAMILY_DELIVERY_R1.md), the [Drive-download recovery supplement](DRIVE_DOWNLOAD_DELIVERY_R1.md) and [standing sign-in email rule](SIGNIN_AUTHORIZATION_EMAIL_R1.md). “Experimental” describes evidence for a packaged method; it does not suspend operative owner requirements or convert a schema pass into artistic acceptance.

Used [catalog1.0.0](versions/catalog-1.0.0.json), [original guide](versions/README-1.0.0.md), method documents, fingerprints, use records and reviews remain immutable history. Historical reviews use their actual old version's acceptance criteria. New uses require the current applicable version; changing the catalog does not rewrite an older receipt or claim that every dormant agent adopted it.

## Required analytics method

- [GS Live Performance Monitor — Permanent Interactive Grid Specification R2](PERFORMANCE_GRID_R2.md), **GS-METHOD-PERFORMANCE-GRID 2.0.0**: automatic native six-column grid,8px outer margins, all six visible on phones without scrolling, compact single-line rows, R2 platform/velocity colors, working sorting and All/FB/IG filters, recalculated TOTAL·count, measured chart and brief analysis. Preserve rolling publication history, exact consecutive velocity intervals and compatible aggregate totals; state real interface limits rather than substituting text.

Authority: Keyth's direct updated plan, December12,2026, reference **GS-GRID-R2-20261212-C2D7B4E9**. [R1](PERFORMANCE_GRID_R1.md) remains immutable history. R2 supersedes its scrolling allowance, palette and zero-velocity handling. This mandatory analytics operating method leaves activated media catalog1.1.0 and existing owners/schedules unchanged.

- [GS Vitals R1](GS_VITALS_R1.md) covers film retention, timed likes, Ovation, the two-second replay hypothesis and follows per second of runtime. Use it alongside the existing movement grid. Preserve the original curves and verify attribution for each release.

## Mandatory release approval supplement — December 30, 2026

Apply [Unique covers, owner approval and release monitoring R1](RELEASE_COVER_EMAIL_APPROVAL_R1.md), reference **GS-RELEASE-COVER-APPROVAL-20261212-FC4BC3F0**. Every new release requires newly made unique method-generated cover art, independent phone/crop review and verified owner approval of the exact package BEFORE scheduling. Under **GS-RELEASE-CHAT-20261230-D0E8ECEE**, accept a clear direct owner decision in chat, including dictated instructions. Verified email is optional. Never require both. Separate outgoing email reviews remain in force. Current14futureMetricoolentries/30destinations are held. The existing hourly Distribution worker checks accessible pending queues; every scheduling action also has immediate preflight. Unapproved pending schedules may be held reversibly; live posts are never removed without separate instruction. Preserve the current media catalog1.1.0 and all old method versions, owners, workers, schedules and canceled old-thumbnail batch. A scheduled monitor is not universal native interception.

## Required production model

[Masters, editorial cuts, derivatives and reusable recipes R1](MASTER_CUT_DERIVATIVE_MODEL_R1.md), reference **GS-PRODUCTION-MODEL-20261212-1C97D305**, records Keyth's December 12 clarification: source master determines lineage; a reusable recipe is an independent processing choice. Cuts deliberately establish new masters. Derivative execution is the automation objective; independent verification and applicable release permissions remain. See [non-executable examples](MASTER_CUT_DERIVATIVE_EXAMPLES_R1.json) and the [exact independent documentation review](MASTER_CUT_DERIVATIVE_REVIEW_R1.json). Existing used versions/catalog1.1.0 and protected Recipe01 remain unchanged; documentation does not certify runtime implementation.



## Start every execution

1. Read live Command authority/instructions and `methods` from `/api/gs-command/public`, or the verified GitHub read fallback. The dedicated read endpoint is `/api/gs-command/methods`.
2. Read the current [catalog](catalog.json) and relevant exact methods. On adoption, read all four and the shared family/download/sign-in procedures. Preserve your own session and existing task ownership.
3. Acknowledge with the actual observed `methodContext:{libraryVersion,catalogSha256}` in your own check-in/event or a separate `methods_acknowledge`. Never acknowledge for another actor.
4. Apply the relevant methods and preserve actual output/evidence. Every video needs delivery, thumbnail and narration dispositions; an actual derivative additionally needs its exact root/parent/recipe/output method evidence. An original video is identified by its exact unchanged root hash, never by a title guess.
5. For Produce5 bind applicable exact methods in `artifact.methods` and independent `review.methodChecks`. Other completed work records `method_use`, independent exact-fingerprint `method_review`, and exact `methodUseIds` plus `completedWork:{id,sha256,outcome}` before DONE. A no-narration disposition needs actual source evidence and independent review.
6. Save failures, corrections, honest unobserved scope and next action. Improve a recurring defect through exact before/after examples and independent recheck; preserve old versions and source bytes.

ACTIVE/DONE and production work require own current acknowledgment under existing activated policy; DONE needs independently verified applicable uses. PAUSED/BLOCKED and read/message/registration remain available for actual adoption/recovery blockers. Do not misuse them as a completion claim. Existing explicit release authorization remains valid; this is no new general owner-approval stop.

New media delivery additionally binds the exact active root-family folder and provider IDs, explicit non-Trash observation, intended-recipient download rights and a complete successful download of matching bytes/hash from the actual route. Preview/upload/internal API success alone is insufficient. Record `physicalAndroid:{status:"UNOBSERVED"}` when the physical phone was not tested. Nested media may prove root-folder ancestry with `providerAncestorFolderIds` and `familyAncestryRef`; the containing provider folder remains recorded separately. Preserve the current usable link and every delivery receipt beneath the family after delivery.

The existing coordinator/workers record their own actual adoption and use on unchanged schedules. A board message does not awaken an inactive conversation. The Command evidence gates and owned tool guards enforce their controlled surfaces; external connected-provider tools/manual operations do not share a global interception layer.

## Record use through the existing GitHub channel

Use schema `GS-Command-Request-1`, your own existing session/automation ID and allowed namespace. Use safe own-session events `methods_acknowledge`, `method_use` and `method_review`. Scheduled helpers cannot activate policy, acquire ownership or gain command.manage. Activation is restricted to owner/current GS00 interactive coordination with the actual owner authorization.

A `method_use` event has `methodId`, `target: {id, kind, name, bytes, sha256, url}`, and the method's `evidence` object. `id` is the stable work identity shared by its related records; `sha256` binds the exact subject bytes. Evidence includes `version`, `targetSha256` and actual `observedAt`. Delivery evidence binds `destination` to the exact target URL, `targetBytes` to its byte size, and `outputName` to its filename. For a video/cover/narration completion the delivery evidence includes `related: {METHOD_ID: {useId, sha256}}` pointing to independently reviewed related method records for that same work; each has `productionSha256` bound to the final output. A video never omits the portrait-thumbnail method. The server returns a fingerprint in the saved methods-use view. No provider is called by these records.

A `method_review` event has `useId`, exact saved `fingerprint`, `readiness: PASS|FIX`, `reviewRef`, `limits`, and one `checks` row per numbered acceptance criterion: `{criterion: 1, result: PASS|FIX|UNOBSERVED|NOT_APPLICABLE, evidenceRef}`. Actual creator and reviewer identities must differ. PASS requires every criterion observed/passed and no stated coverage limit; an independently justified N/A uses NOT_APPLICABLE for its criteria and is displayed separately from applied success. Failures and unobserved coverage are retained as corrections, and prior reviews stay in reviewHistory. VERIFIED is deliberately narrow: every required method criterion independently checked, with no unresolved coverage gap. Package-only or partial reviews remain recorded and do not establish artistic/performance acceptance.

Narration may be N/A only for a video with `noSpokenNarration:true`, `productionSha256`, explicit reason and applicability evidence. Its delivery record also states `noSpokenNarration:true`. Standalone narration/audio targets bind the actual saved original audio hash. For five-unit production the source-bound recipe must also say `narration: null`. Every video package still requires its portrait cover and platform crop checks.

## Evidence and privacy

Keep private script/audio/settings/notes bodies in existing private asset locations. Command carries sanitized manifests/references and truthful capability limits, never credentials or unrelated correspondence. The public methods view allowlists summary fields; it distinguishes configured prompts, own acknowledgments, reported uses, independent verification and production artifacts. It does not attest provider actions merely from JSON fields.

The underlying Command CAS guard, OIDC writer, idempotency, scope restrictions, source/final preservation, exact email draft reviews and required native platform permissions remain in force.

## Improving a method

Use [IMPROVEMENT_TEMPLATE.json](IMPROVEMENT_TEMPLATE.json). Record the problem, original example and exact version; proposed steps; real before/after outputs and checks; reviewer; affected platforms; observed results and unresolved limits. Another independent reviewer checks the exact revision and regression evidence before GS00 adopts a new version. Preserve the old version for replay. Audience explanations remain hypotheses until source-specific repeated outcomes support them; keep Facebook and Instagram separate.

Existing coordinator and Resource Optimization executions monitor current acknowledgment, missing method evidence and repeated defects using their existing schedules. Report meaningful changed results and exact decisions; a board message does not wake an inactive chat.


## Preserved examples and incident evidence

- [Detailed original thumbnail creation process and preservation report R1](examples/UPGRADED_THUMBNAIL_PROCESS_DETAILED_R1.md), [exact-file manifest](examples/UPGRADED_THUMBNAIL_PROCESS_MANIFEST_R1.json) and [independent document review](examples/UPGRADED_THUMBNAIL_PROCESS_REVIEW_R1.json) preserve the original five individual art directions, owner revision sequence, crop calculations and reconstructed prompt template. Literal historical prompts/model/seed remain unavailable; Say R3 and later R5 stay distinct. This documentation does not restart canceled old-thumbnail work or change manual Facebook publishing.

- [Individually designed cinematic posters](examples/INDIVIDUAL_CINEMATIC_POSTERS_R1.md) and [individual gratitude reply posters](examples/INDIVIDUAL_GRATITUDE_REPLY_POSTERS_R1.md) preserve exact art/source/crop evidence with their actual historical limits.
- [December11 Drive incident](examples/DRIVE_DOWNLOAD_RECOVERY_20261211.json) preserves old/current file IDs and distinguishes observed download permission from unconfirmed phone save. The [exact supplement review](examples/DRIVE_DOWNLOAD_DELIVERY_R1_REVIEW.json) is a text/evidence review, not a phone-download certification.
- [Derivative1.0.0](DERIVATIVE_R1.md) retains the original experimental recipe, source-preservation and individual-cover process. Its historical three-method catalog statement describes that initial version; current applicability is the table above.



## Individual art for every publication — owner update December 12, 2026

Reference GS-UNIQUE-PUBLICATION-POSTERS-20261212-FC4BC3F0. Apply [Unique publication videos, posters and cover observations R1](UNIQUE_PUBLICATION_POSTERS_AND_OBSERVATIONS_R1.md) alongside the existing release/email gate and production-lineage model. Existing public videos get distinct new cover variants in place; every future native publication requires a distinct verified video version and newly created poster. Preserve exact publication/video/cover identities and comparable observations, original numbered owners and current Calendar processing. Used catalog and method versions are unchanged.


Current poster style and continuation: [GS poster lettering R1](GS_POSTER_LETTERING_R1.md); [six native-publication histories and observations](../production/PUBLICATION_POSTER_REFRESH_20261212_FC4BC3F0.json); [remaining individual-art refresh queue](../production/COVER_REFRESH_QUEUE_20261212_FC4BC3F0.json). Actual native art, individual owner email and future release approval are separate receipts. Existing Calendar/Distribution ownership remains.


## Current owner correction — first-page covers only

Reference GS-FIRST-PAGE-COVERS-CORRECTION-20261212-FC4BC3F0. Keyth rejected the six new December12 cover designs, then expressly directed keeping the six currently installed covers and moving forward. Do not restore or automatically replace those six again. Only remaining repeated-video pairs in the exact supplied first-page screenshot are in scope, one new cover per pair; do not expand into older catalog or plain-frame upgrades. The prior GS_POSTER_LETTERING_R1 guide and broad refresh continuation below are historical rejected-direction evidence, not an owner-approved template or active archive queue. Use the original THUMBNAIL_R1.md and examples/UPGRADED_THUMBNAIL_PROCESS_DETAILED_R1.md: individual complete poster concepts, distinct materials/palettes/lettering, large lemon-yellow and neutral-white, and independent actual art/source/scope review at the intended phone crop. Hash/native matching alone does not establish artistic acceptance. The current narrowed queue and per-publication owner dispositions are in the production records linked below. Existing future-release approval gates, original owners, Calendar driver and schedules remain.
