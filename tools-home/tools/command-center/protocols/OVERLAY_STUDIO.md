# Overlay Studio — agent operation

Tool: Overlay Studio · GS-TOOL-OVERLAY-STUDIO · R3

Keyth's December 6, 2026 direction: “Its not even for me to use. Its for you.” GS agents operate this production tool from conversational directions. Do not make Keyth work sliders, export media, find files, carry a URL or copy JSON between chats.

## Discovery and source

- Resolve the current project, ownership, source files, saved recipe and latest instructions from the existing Command board and project index. Preserve this chat's own registered session identity and current task ownership.
- Hosted entry: Vitals Tracker → Tools → Video editing → Overlay Studio. Path: `/tools-home/tools/overlay-studio/` on the existing Vitals Tracker Pages site.
- Source package: `keythjyles/Vitals-Tracker-v1.0`, R3 implementation commit `be01a6408d055a86543d0e04224649381ca9ab92`, directory `tools-home/tools/overlay-studio/`. Read its README, RELEASE_R3.json and INDEPENDENT_REVIEW_R3.md; R2/R1 evidence is preserved. Both Tools manifests identify the same tool ID and guide.
- Complete owner-provided source is preserved verbatim as `upstream.html`, SHA256 `c85a7bc151f587ea1a5070629bc357a4f1c0e67892e65fdea8568c67b099bd37`. Fonts and styles are local. Current runtime file hashes are in RELEASE_R2.json and the independent report.
- Reuse the existing unchanged `sxlock/vendor/mediabunny-1.62.1-gs1.mjs` (git blob `caaf53e5b3eeb84db591087713d15dd18a4a6865`). Do not modify protected players, mixers, shared modules or backend services to use this tool.

## Full user guide

The editor header's **User guide** opens the complete 18-section reader in a pausing dialog without changing the recipe, playhead or connected bed. Close or Escape returns to the edit. **Open full page** uses `https://keythjyles.github.io/Vitals-Tracker-v1.0/tools-home/tools/overlay-studio/guide.html` for reading/printing. The guide covers actual controls, individual timing and mode changes, bed reconnect, geometry, shadows, Scribe, exports, CapLock handoff, recovery, a verified203-frame/8.12s exercise, limits and troubleshooting. R3 adds this documentation/access while retaining GS-Overlay-Studio-2 and R2 recovery/media behavior. Independent guide/source and narrow-viewport review passed; physical-device limits remain separate.

## When to use

Ordinary requests to make/reproduce title-only, list-only or combined graphics; choose 1–20 rows, highlight selected words, show the title from frame one, set each line's reveal against a real video bed, position/resize either layer, adjust shadows, take source-bound Scribe notes, or exit the enabled graphics together. This is a hosted agent-operated production tool, not a global native ChatGPT command or an invented in-chat control bridge.

## Input and saved recipe

Read the exact project's latest saved recipe first. Preserve unspecified text, placement, timing and styling. If a value is genuinely missing, resolve it from approved project records before asking a consequential creative question in ordinary language.

A portable starter is `presets/five-life-lessons.json`; it is an R1 reusable template, not approval for a production video's timing. Validate/serialize through `fromRecipe` / `toRecipe` in model.mjs. R2 schema is `GS-Overlay-Studio-2`, frame1080×1920/fps25; R1 imports migrate with prior geometry, timing and typography intact. Do not delete R1 recovery or earlier recipes.

Title and list have independent enabled flags. `itemCount` selects 1–20 visible rows from preserved `items`; reducing the count retains hidden text/cues. Manual `cueFrames`/`revealFrames` use integer 25fps composition frames, one pair per stored row. Stagger remains available. Cues can be unordered; hold begins after the latest enabled reveal completes. Default five-row layout still has129 frames/5.16s; project cues override this starter.

Open Line cues for a popup with real bed/overlay preview, frame clock, preview speed, Play/Pause, ±1, ±25 and Go to frame. Tap a line to mark this frame and pause; set its reveal length then press Play to continue. Single step1; double-tap25 from the original start. Preview speed is never export timing.

Unlock the selected overlay or bed for X/Y, proportional size, drag, corner resize or nudge; grid snapping defaults on and can be disabled. Overlay X is left edge/Y title baseline, bed X/Y center, using output pixels. Shadow enable/intensity/feather/X/Y apply in both preview/export. Title/list sections toggle independently, and all settings panels collapse. Shared Scribe marks the actual composition frame and source and retains the existing local/history/authenticated sync rules.

The bed and soundtrack are preview references excluded from graphics exports. A recipe stores bed file metadata, not video bytes or a cryptographic media match; reconnect the intended original after reload. Panel disclosure state and playback speed remain separate from the production treatment.

## Agent execution

1. Translate Keyth's exact directions into the project's existing saved recipe; save the new version internally with source identities and preserve prior versions. Keyth is not required to edit or submit JSON.
2. Use the existing hosted browser tool with supported browser controls. The agent imports its recipe through Open recipe, previews as needed and exports the required PNG/WebM. Retrieve actual completed downloads through the supported browser file workflow. If operating in an executor, validate settings with model.mjs and use the documented renderer entry point rather than regenerating artwork.
3. Renderer contract: `renderFrame(ctx, settings, seconds, background)` in render.mjs. Preview and export use the same function and settings. PNG renders the fully assembled hold; WebM explicitly encodes every scheduled frame at frameIndex/25 with duration1/25, using VP9 alpha side data and awaiting finalization. No live-capture recorder is used in the final path.
4. Transparent WebM is decoded before download: verify duration, held clear/opaque pixels and a clear final frame. A MIME label or successful save is insufficient. Missing/failed WebCodecs encoder restores controls and retains the recipe; transparent PNG remains an alternative. Do not silently substitute an opaque video.
5. Use Insert media for the completed current PNG/WebM and native recipe, or hand the exact source-bound result to the existing production renderer. Edits invalidate stale output. Existing same-browser staging checks bytes/hash; it is not cloud backup. Review the resulting composition's exact version, phone/platform crops, typography, animation and audio if included. A tool test alone does not approve a finished video.
6. Preserve actual output, source recipe, hashes and project index in the established project storage, with receipts on Command. A replacement video can reuse the saved treatment without fresh image/video generation. Preserve approved footage, character, color, narration and unspecified mix settings.

## Output and verification

Outputs are a1080×1920 RGBA full-layout PNG, a25fps VP9 alpha WebM, and portable JSON recipe. The overlay itself has no audio. Independent exact-six-runtime review verified actual129 encoded frames at0.04s spacing/5.160000s, decoded alpha and clear ending; 12s real video bed; cue pause/rate and touch double25; 1–20 rows; unordered per-line starts/reveals; title-only/list-only alpha PNG excluding connected bed; grid/free drag/resize, shadow pixels, local Scribe/history and recovery at320/390/768/1440px. Decimal timing and fractional-size entry defects were fixed and independently rechecked. Current CI/deployment receipts are in RELEASE_R3.json; detailed R2 export evidence remains in RELEASE_R2.json. Physical Android/iOS/Safari, direct listening, authenticated Scribe cloud sync and a downstream production CapLock composite remain separate verification limits.

Earlier MediaRecorder experiments are superseded: separate CI exposed truncated duration/exit. Preserve that history; use the final frame-based encoder. Runtime video checks are free/local operations, with no paid avatar/video regeneration or new worker/service required. Use existing approvals and task scope; using this tool does not itself authorize a new production render, social publication or paid generation.
