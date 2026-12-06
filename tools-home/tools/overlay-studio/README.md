# Overlay Studio · GS-TOOL-OVERLAY-STUDIO · R1

Create a reusable transparent title and five-item numbered list, then insert the finished overlay into the existing CapLock timeline. Open **Vitals Tracker → Tools → Video editing → Overlay Studio** (`/tools-home/tools/overlay-studio/`). This is a static browser tool; it makes no paid generation calls and does not change a production video by itself.

## Agent operation

**Operator: the GS agent. Keyth gives ordinary-language directions; the agent runs the tool.** Do not make the owner operate sliders, export files or copy JSON as a handoff. Future sessions discover this tool by `GS-TOOL-OVERLAY-STUDIO` in both Tools manifests and the Command handoff.

- Retrieve the current project's verified source, exact saved recipe and latest owner directions. A reusable starter is `presets/five-life-lessons.json`; its timings are a template, not approval for a production cut.
- Translate the requested text, heading size, placement and timing into that recipe using `model.mjs` (`toRecipe` / `fromRecipe`), preserving unspecified settings. Import it through Open recipe, export and independently review the actual output. A saved recipe enables the same treatment when video is replaced.
- The rendering entry point is `renderFrame(ctx, settings, seconds, background)` from `render.mjs`; the browser tool exports all explicitly timestamped frames through the existing pinned Mediabunny library. Use the visible tool with the supported browser controls for an agent-operated export.
- Insert the completed current overlay through the existing CapLock handoff, or assemble with the established production renderer. Match the saved project's narration/graphic cues, original color and source footage. Review the exact resulting media before presentation. A tool test is not a new production-video approval.
- Save the actual export, source recipe, hashes and project index through the established project storage workflow; record exact receipts on Command. Browser recovery alone is not preservation. No paid generation is needed to make these graphics.

## Tool controls (operated by the agent)

1. Set the title, its separate size and entrance. **Visible from frame 1** is the default. The default title is **5 LIFE LESSONS FROM DAD**, with DAD accented yellow. Long headings wrap above the list; oversized single words fit the block width.
2. Edit the five lessons. Brackets mark each yellow highlight, for example `KEEP YOUR [WORD]`. Preview the animation or drag the time slider. Each item reveals in order; the title and all items share one exit transform and fade.
3. Adjust reveal stagger, full-list hold, exit duration, position and scale. Preview backdrops and the optional CTA guide are alignment aids only, never exported.
4. **Full List PNG** downloads the completed, held layout at 1080×1920. **Export .WEBM** encodes every animation frame at 25 fps using the existing pinned frame encoder. Keep the tab open. In transparent mode, the completed video is decoded, its duration checked, and both held transparency and the clear ending verified before download; a codec label alone is insufficient. If this browser cannot encode VP9, use PNG; green/blue backgrounds are also available for compatible encoders.
5. **Save recipe** downloads portable JSON containing text, appearance, layout, timing, 1080×1920 geometry and 25-fps target. **Open recipe** validates the entire file before replacing current settings. Browser recovery is device-local; a download or local recovery is not a verified cloud save. Preserve exported media and recipes using the existing Drive Manager workflow.
6. After export, **Insert media → Insert current overlay** hands the exact current exported bytes plus recipe to the existing shared CapLock composition timeline at frame 0. Edits invalidate the old output; export again before insertion. Source editor remains open. Insertion uses the existing same-browser staging contract, not cloud storage.

## Scope and limits

- Five rows are fixed in R1; all five wordings and bracket highlights are editable.
- Typography is the supplied bold condensed italic Barlow Condensed style, bundled locally under OFL. The heading defaults to 88 px versus 64 px list lettering; it has independent sizing. Rows fit the block width.
- Video export renders explicit frame timestamps and durations through the existing unchanged `sxlock/vendor/mediabunny-1.62.1-gs1.mjs` encoder. It uses VP9/WebM with alpha side data, 25 fps, and waits for encoding to finalize. This avoids live-recording frame drops or clock drift. Inspect finished media before production use; device codec support still varies.
- Three clear frames are encoded after the shared exit. The title is already visible at timestamp 0 in the default entrance mode.
- WebCodecs VP9 support varies by browser. Transparent PNG remains available where Canvas works; chroma WebM is offered when encoding works without alpha. Exports restore controls and cancel the encoder/output after failure or cancellation.
- No new server, login, service, worker, compositor or protected shared engine is introduced. Current production media, color and narration remain independent of this tool.

## Provenance and development

`upstream.html` is the complete owner-supplied Gemini source, preserved unchanged. SHA256: `c85a7bc151f587ea1a5070629bc357a4f1c0e67892e65fdea8568c67b099bd37`. Production files are `index.html`, `studio.mjs`, `model.mjs`, `render.mjs`, `studio.css` and the bundled fonts. No Gemini wrapper, Tailwind CDN or Google Fonts request is required at runtime.

CSS build (pinned Tailwind, run from this directory):

```sh
npx --yes --package=tailwindcss@3.4.17 tailwindcss -i tailwind.input.css -o studio.css --content index.html --minify
```

Focused checks from repository root:

```sh
node --test tools-home/tools/overlay-studio/tests/model.test.mjs
python3 -m http.server 8768 --bind 127.0.0.1
# In a second shell; Playwright + Chromium + ffmpeg/libvpx-vp9 must be installed:
node tools-home/tools/overlay-studio/tests/browser.cjs
```

`PLAYWRIGHT_MODULE`, `REVIEW_CHROMIUM`, `OVERLAY_TEST_BASE` and `OVERLAY_TEST_OUT` override test dependency/browser/server/output locations. CI runs these checks and retains actual PNG/WebM, decoded-alpha evidence and phone screenshots. `RELEASE_R1.json` records exact test/review/deployment status; a code commit is not a live deployment receipt.

Base/rollback: `d16287c19278d443e3e483e10b90d5a3641167a4`. Revert only this scoped change through the existing GitHub workflow; do not roll unrelated main updates back. All release commit messages must include `[skip render]` to preserve unrelated Render services.
