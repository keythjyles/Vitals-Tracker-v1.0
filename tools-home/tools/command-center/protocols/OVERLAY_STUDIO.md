# Overlay Studio — agent operation

Tool: Overlay Studio · GS-TOOL-OVERLAY-STUDIO · R1

Keyth's December 6, 2026 direction: “Its not even for me to use. Its for you.” GS agents operate this production tool from conversational directions. Do not make Keyth work sliders, export media, find files, carry a URL or copy JSON between chats.

## Discovery and source

- Resolve the current project, ownership, source files, saved recipe and latest instructions from the existing Command board and project index. Preserve this chat's own registered session identity and current task ownership.
- Hosted entry: Vitals Tracker → Tools → Video editing → Overlay Studio. Path: `/tools-home/tools/overlay-studio/` on the existing Vitals Tracker Pages site.
- Source package: `keythjyles/Vitals-Tracker-v1.0`, implementation commit `1c55d7dee30cde9a82cd6b1c554d234efe5bc805`, directory `tools-home/tools/overlay-studio/`. Read its README, RELEASE_R1.json and independent review. Both Tools manifests identify the same tool ID and guide.
- Complete owner-provided source is preserved verbatim as `upstream.html`, SHA256 `c85a7bc151f587ea1a5070629bc357a4f1c0e67892e65fdea8568c67b099bd37`. Fonts and styles are local. Current runtime file hashes are in RELEASE_R1.json and the independent report.
- Reuse the existing unchanged `sxlock/vendor/mediabunny-1.62.1-gs1.mjs` (git blob `caaf53e5b3eeb84db591087713d15dd18a4a6865`). Do not modify protected players, mixers, shared modules or backend services to use this tool.

## When to use

Ordinary requests to make/reproduce a five-lesson graphic, add a heading above a list, highlight selected words, show the title from frame one, animate accumulating lessons, or exit the title with the whole list. This is a hosted agent-operated production tool, not a global native ChatGPT command or an invented in-chat control bridge.

## Input and saved recipe

Read the exact project's latest saved recipe first. Preserve unspecified text, placement, timing and styling. If a value is genuinely missing, resolve it from approved project records before asking a consequential creative question in ordinary language.

A portable starter is `presets/five-life-lessons.json`; it is a reusable layout template, not approval for a production video's timing. Validate/serialize through `fromRecipe` / `toRecipe` in `model.mjs`. Schema: `GS-Overlay-Studio-1`; frame1080×1920, fps25. Inputs are titleText, titleAccentLastWord, titleSize, titleInAnim/titleInDur, exactly five bracket-highlighted items, uniform itemStagger, itemAnimDur, holdDuration, groupExitAnim/exitDuration, posY, blockScale, previewBgMode and exportBgMode. R1 has uniform reveal stagger; do not claim independent per-item cue fields.

Default title: “5 LIFE LESSONS FROM DAD”,88px, instant/from frame1, last word yellow. List64px, numbers72px, bright marker yellow. The title size is independent of the rows and wraps within the block. Default full list completes2.73s, shared exit4.53–5.03s; three clear frames follow. Default file has129 frames /5.16s. These are template values, not a replacement for verified production cues.

## Agent execution

1. Translate Keyth's exact directions into the project's existing saved recipe; save the new version internally with source identities and preserve prior versions. Keyth is not required to edit or submit JSON.
2. Use the existing hosted browser tool with supported browser controls. The agent imports its recipe through Open recipe, previews as needed and exports the required PNG/WebM. Retrieve actual completed downloads through the supported browser file workflow. If operating in an executor, validate settings with model.mjs and use the documented renderer entry point rather than regenerating artwork.
3. Renderer contract: `renderFrame(ctx, settings, seconds, background)` in render.mjs. Preview and export use the same function and settings. PNG renders the fully assembled hold; WebM explicitly encodes every scheduled frame at frameIndex/25 with duration1/25, using VP9 alpha side data and awaiting finalization. No live-capture recorder is used in the final path.
4. Transparent WebM is decoded before download: verify duration, held clear/opaque pixels and a clear final frame. A MIME label or successful save is insufficient. Missing/failed WebCodecs encoder restores controls and retains the recipe; transparent PNG remains an alternative. Do not silently substitute an opaque video.
5. Use Insert media for the completed current PNG/WebM and native recipe, or hand the exact source-bound result to the existing production renderer. Edits invalidate stale output. Existing same-browser staging checks bytes/hash; it is not cloud backup. Review the resulting composition's exact version, phone/platform crops, typography, animation and audio if included. A tool test alone does not approve a finished video.
6. Preserve actual output, source recipe, hashes and project index in the established project storage, with receipts on Command. A replacement video can reuse the saved treatment without fresh image/video generation. Preserve approved footage, character, color, narration and unspecified mix settings.

## Output and verification

Outputs are a1080×1920 RGBA full-list PNG, a25fps VP9 alpha WebM, and portable JSON recipe. The overlay itself has no audio. Independent review verified actual129 encoded frames at exact0.04s spacing, duration5.160000s, title alone in frame1, unchanged PNG, clear final frame, recipes, encoder failure/unsupported/cancel recovery, existing media staging and narrow viewport identity/controls. Source/output hashes and dated checks are in the release evidence. Physical Android/Safari and downstream CapLock rendering were not independently tested in that local review; report only additional checks actually completed.

Earlier MediaRecorder experiments are superseded: separate CI exposed truncated duration/exit. Preserve that history; use the final frame-based encoder. Runtime video checks are free/local operations, with no paid avatar/video regeneration or new worker/service required. Use existing approvals and task scope; using this tool does not itself authorize a new production render, social publication or paid generation.
