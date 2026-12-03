# GS Composition Planner

## R3 volume precision

Owner feedback after successful display: a usable music level was 7 on the 0–100 scale. R3 adds 0.1 percentage-point entry, slider steps and explicit nudges, plus a 0–10% fine slider range for quiet layers. The percentage remains linear source gain: 7% is 0.07 and 7.1% is 0.071. Selecting a range changes presentation only; it never changes the project, revision, saved gain or blueprint. Fine mode is unavailable above 10% instead of silently clamping a louder layer. Entering a higher value returns to the full range. Existing browser drafts, including R2 drafts without a range preference, retain their levels.

Independent focused acceptance verified exact 7→7.1→7 changes, presentation-only range toggles, 0/100 endpoints, old-draft recovery and unchanged picture controls. The source/preview/mixing engines, timing and blueprint schema are untouched. Published Site receipts and owner-device acceptance remain distinct.

## R2 delivery correction

The owner reported that the R1 in-chat response showed nothing. The earlier browser checks established local functionality; they did not establish visibility in the owner's Android chat. R1 owner delivery is therefore failed. R2 replaces module/data-URI imports with one classic script and includes literal visible title, native video and disabled loading controls before JavaScript starts. A startup exception keeps that fallback visible. This repairs an empty-root risk without claiming it was the proven live-host cause.

Independent R2 testing covers authored scripts disabled, actual classic-script boot, unchanged original-source references, sliders, host handoff and real mixed section capture. Android chat visibility remains unverified until the owner sees it. A separate direct-opening fallback uses the owner's existing private Release Review Site, preserves its review workflow and stores composition recipes for connected-agent retrieval. A direct web fallback is distinct from successful in-chat display.

GS-TOOL-COMPOSITION-PLANNER is the owner-authorized in-chat planning interface from December 3, 2026. A video preview sits above independently selectable sound, video, image and text layers. Editing produces a source-bound blueprint for an existing specialist to render. It is not a replacement for CapLock, SxLock or their accepted production controls.

The owner explicitly authorized building this after discussing adjustable in-chat layers, optional recording, draft rendering and direct AI handoff. No existing project instruction for this new tool existed; this document records its scoped contract. Existing tool engines, locked lyrics, source files, worker identities, numbered ownership and schedules are preserved.

## Operation

- Choose a layer, adjust its sliders or exact fields and play the complete composition or marked preview section. Source IN/OUT and timeline placement are independent. Source OUT is exclusive; blank OUT uses the natural source end. Source trimming keeps speed at 1×. A placement length can cap that source selection, and an explicit composition duration can cap the output.
- Insert creates an independent placement from the reusable source list. Disable omits a placement from the renderer blueprint; remove never deletes an original. Undo and redo retain the draft. New overlay video starts muted.
- Hand blueprint to AI invokes the chat host synchronously from the user's click. Its prompt contains the complete enabled-layer recipe and separately retained disabled choices. The UI reports a request, not receipt, execution or publication. The specialist must resolve source identity, render and independently compare the result. This action does not authorize paid generation or social publication.
- Text is an explicit graphic layer, not automatic transcription or a change to CapLock's native-caption lock. Images and video layers use source-preserving normalized center/size/opacity controls.
- Render section captures a real-time mixed-video/audio preview; Stop render retains the produced section. This browser-native preview does not establish deterministic full-quality production export. Original quality sources remain the renderer inputs.

## Capture and host boundaries

The installed chat visualization sandbox has an opaque origin and does not delegate microphone permission. Actual sandbox testing confirmed microphone capture fails. The inline UI disables voice recording with that explanation. A microphone-enabled standalone host can request permission after a user gesture, retain voice-take placement/duration, add real recorded bytes and release all device tracks. Physical Android microphone operation is unverified. Canvas capture with the WebAudio mix bus works in the tested opaque-origin sandbox.

`openai.setWidgetState` supports a small recoverable presentation draft where host persistence is available. It is not a cloud-media save, and the installed bridge does not put that state in model context. Direct AI handoff therefore includes the actual recipe in `sendFollowUpMessage`. A missing callback is reported; no placeholder action pretends to hand off.

## Source and storage

`GS-Composition-Blueprint-1` preserves asset IDs, original filename, MIME type, byte count, SHA-256, source duration and provider reference. Lightweight proxies are explicitly labeled; their hashes are separate from the original. Local-only sources can be explored but cannot be declared ready for an unattended specialist handoff until their original bytes are connected or preserved. Runtime Blob URLs and embedded preview bytes are omitted from the handoff.

Private preloaded media is injected into a scratch-only seed for an in-chat response. Do not commit that seed, its source media or the generated private fragment to the public repository. This checkout preserves the generic implementation; source binaries retain their existing cloud homes. No duplicate media library is created.

The existing GS service's owner-authenticated `/api/composition-blueprint` stores recipe JSON in `/Grill Sergeant/Composition Blueprints`, uses immutable request snapshots and provider-revision CAS, and verifies exact raw readback. A lost response is reconciled before any retry. This is recipe preservation, not media storage, Drive backup or rendering. The future MCP adapter is source only; no custom MCP registration or microphone-enabled native chat integration is claimed.

## Build and verification

Run `node --test tools-home/tools/composition-planner/media.test.mjs tools-home/services/previewlock-api/composition-planner.test.mjs` from the repository root. The independent `acceptance.mjs` exercises real media and UI controls using a local HTTP server; its fixtures and output stay in scratch. Build an inline fragment with `python tools-home/tools/composition-planner/build-inline.py /workspace/gs-composition-planner.html --seed /absolute/private-seed.json` and review the actual generated fragment in the installed visualization sandbox. The builder refuses more than 1 MB.

R1 base/rollback is `69fee155d70db2e4d0909bf5f0d71fbf703c027a`. Preserve all subsequent project recipes and original assets during rollback. Source commit, independent QC, deployed service and physical-device acceptance are separate states, recorded in RELEASE_R1.json.
