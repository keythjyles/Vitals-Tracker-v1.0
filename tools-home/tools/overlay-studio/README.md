# Overlay Studio · GS-TOOL-OVERLAY-STUDIO · R3

Create transparent titles and numbered lists against a real video bed. Open **Vitals Tracker → Tools → Video editing → Overlay Studio**, `/tools-home/tools/overlay-studio/`. The tool uses the existing local frame encoder and shared Scribe; it makes no paid generation calls.

## Full user guide

Select **User guide** in the editor header. The complete guide opens inside a native dialog, pauses playback and retains the connected bed, recipe and playhead. **Close guide** or Escape returns to the edit; playback stays paused. **Open full page** opens the same [user guide](guide.html) in a separate reading tab. Its contents, source-accurate control reference, examples, recovery instructions and troubleshooting are designed for phone reading, keyboard navigation and browser printing.

R3 adds guide content/access and release identity only. The R2 recipe format, recovery keys, media behavior, shared Scribe, frame controls and pinned encoder stay compatible. Current R3 guide review/release evidence is in `INDEPENDENT_REVIEW_R3.md` and `RELEASE_R3.json`; earlier R2 production-tool checks remain preserved.

## Operation

**GS agents operate the tool from Keyth's ordinary-language directions.** Retrieve the current project source, latest saved recipe and owner instructions directly. Preserve unspecified values and prior versions. The controls also support direct phone use; Keyth need not copy JSON, manage files or operate sliders to instruct an agent.

- **Title / Numbered list:** independent Include checkboxes support title-only, list-only or both. Choose 1–20 visible rows. Reducing the count hides rows without deleting their wording or individual cues. Put highlighted words in `[brackets]`. Both sections may be disabled for bed inspection; export then asks for at least one enabled section.
- **Individual line timing:** open Line cues. A popup retains its own bed/overlay preview, speed selector, current frame, Play/Pause, ±1, ±25 and numeric frame navigation. Tap a line to stamp the displayed composition frame and pause playback. Adjust its start/reveal frames, then Play to continue. Cues may be out of order; the full-layout hold starts after the last enabled line finishes. Even stagger remains available. Switching to individual timing initially copies the stagger into frame cues; reopening the popup preserves them.
- **Frame navigation:** composition cadence is 25 fps. A single step moves one frame; a double tap moves 25 from the original starting frame. Dedicated ±25 buttons and Go to frame provide the same access. Start pauses at frame 0. Playback speed changes only the preview, never saved cues or exported duration.
- **Position & size:** choose Overlay or Video bed and unlock that layer. Drag the preview or its outlined bounds, resize with the corner handle, use arrow nudges, or type exact X/Y/size. Grid snapping defaults on; turn it off for freeform placement. Coordinates use 1080×1920 output pixels. Overlay X is the left edge and Y the title baseline; bed X/Y are its center. Size preserves proportions. Fit overlay, Center X, Fit bed and Fill portrait are explicit actions. The portrait clips the preview exactly at the output border. Locks apply to drag, resize and numerical transforms.
- **Video bed:** load/reconnect the original device video. It provides picture and sound during cue work and is never included in PNG/WebM overlay exports. Preview duration covers the longer of the bed and overlay. At bed EOF the final picture holds while any remaining overlay continues. The bed's original file is not rewritten. A recipe saves its name/size/last-modified/dimensions/duration reference, not video bytes or a cryptographic media match; reconnect the intended original after reload.
- **Shadow:** enable/disable, intensity, feather and horizontal/vertical offset apply consistently to text and highlight panels in preview and exports. Crisp outlines remain independent of shadow.
- **Sections / Scribe:** each settings panel collapses independently; Collapse/Expand sections controls all panels. Open sections are recovered separately from the production recipe. Scribe reuses the existing shared source-bound notes, Clear/Copy/Mark frame and History behavior. Mark frame pauses and captures the current composition frame/time. Existing local-history and authenticated cloud-sync rules remain unchanged; local notes do not prove cloud sync.

## Export and recovery

**Full layout PNG** renders the complete held arrangement at 1080×1920. **Export .WEBM** renders explicitly timestamped frames through the unchanged pinned `sxlock/vendor/mediabunny-1.62.1-gs1.mjs` encoder, VP9 alpha and 25 fps. Transparent WebM is decoded before download to check duration, held transparency and clear final frames. Three complete clear frames follow the exit. Codec support varies; transparent PNG and green/blue chroma backgrounds remain available. Export cancellation/failure restores controls and the playhead. The video bed and its soundtrack are excluded from exports.

Save/Open recipe uses `GS-Overlay-Studio-2`; the frame remains 1080×1920/25 fps. R1 recipes migrate with their exact prior layout, centered left edge, timing and typography; the R1 browser recovery key remains readable and is not deleted. R3 retains the R2 recovery key and keeps its recovery under a separate key. Browser recovery is device-local. A downloaded recipe or export is not a verified cloud save. Preserve production media, recipe, hashes, project index and actual storage receipts through the established project workflow.

**Insert media → Insert current overlay** uses the existing CapLock same-browser handoff with current exported bytes, R3 origin and native recipe. Edits invalidate stale output. The bed is a reference, not an implicitly added composition layer. Review the exact exported graphics and their final source-bound composition independently before presentation or an already-authorized release.

## Agent interface

Read `model.mjs` for defaults, `validateSettings`, `toRecipe`, `fromRecipe`, `setItemCount` and `getTimelineMetrics`. The renderer is `renderFrame(ctx, settings, seconds, background)` in `render.mjs`; `overlayBounds` provides stable editing bounds. `titleEnabled`/`listEnabled` govern sections; `itemCount` selects visible rows from preserved `items`. Manual `cueFrames`/`revealFrames` use whole 25 fps composition frames and match stored item-array length. In stagger mode the existing seconds-based controls apply. Shadow/geometry settings are shared by export and preview. Preview speed is deliberately outside the production recipe.

The bundled five-lessons preset remains an R1 template and migrates automatically. Its 5.16s duration is a starter, not approval for a production video's cues. No social publication, paid generation, protected-engine edit, persistent worker or new service is implied by using this tool.

## Validation and provenance

`upstream.html` preserves the complete supplied source, SHA256 `c85a7bc151f587ea1a5070629bc357a4f1c0e67892e65fdea8568c67b099bd37`. Fonts remain locally bundled under OFL. R1 evidence remains in `RELEASE_R1.json` and `INDEPENDENT_REVIEW_R1.md`; R2 exact checks, hashes, independent review, deployment and limitations are in `RELEASE_R2.json` and `INDEPENDENT_REVIEW_R2.md`.

From repository root:

```sh
node --test tools-home/tools/overlay-studio/tests/model.test.mjs
python3 -m http.server 8768 --bind 127.0.0.1
# Same execution environment; Playwright, Chromium and ffmpeg/libvpx-vp9 required:
node tools-home/tools/overlay-studio/tests/browser.cjs
node tools-home/tools/overlay-studio/tests/interactions.cjs
```

`PLAYWRIGHT_MODULE`, `REVIEW_CHROMIUM`, `OVERLAY_TEST_BASE` and `OVERLAY_TEST_OUT` override dependencies/server/artifacts. CI retains actual PNG/WebM, decoded-alpha evidence and phone screenshots. Physical Android/iOS/Safari use, actual listening and authenticated cloud Scribe sync are separate from browser automation. No protected shared player, SxLock engine, AspectLock engine, server or provider account is changed.

R3 base/rollback: `4b5d989d1b6ef3ed53519cbfe2b2949e51ac621b`. Revert only the scoped R3 guide/access files; preserve R1 originals, source media, both recipe versions and recovery keys. Every commit includes `[skip render]` to protect unrelated Render services.
