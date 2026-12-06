# Overlay Studio · GS-TOOL-OVERLAY-STUDIO · R1

Create a reusable transparent title and five-item numbered list, then insert the finished overlay into the existing CapLock timeline. Open **Vitals Tracker → Tools → Video editing → Overlay Studio** (`/tools-home/tools/overlay-studio/`). This is a static browser tool; it makes no paid generation calls and does not change a production video by itself.

## Use

1. Set the title, its separate size and entrance. **Visible from frame 1** is the default. The default title is **5 LIFE LESSONS FROM DAD**, with DAD accented yellow. Long headings wrap above the list; oversized single words fit the block width.
2. Edit the five lessons. Brackets mark each yellow highlight, for example `KEEP YOUR [WORD]`. Preview the animation or drag the time slider. Each item reveals in order; the title and all items share one exit transform and fade.
3. Adjust reveal stagger, full-list hold, exit duration, position and scale. Preview backdrops and the optional CTA guide are alignment aids only, never exported.
4. **Full List PNG** downloads the completed, held layout at 1080×1920. **Export .WEBM** records the entire animation at a target 25 fps. Keep the tab visible. In transparent mode, the completed video is decoded and its transparent/solid pixels checked before download; a codec label alone is insufficient. If this browser cannot preserve alpha, use PNG or choose a green/blue chroma background.
5. **Save recipe** downloads portable JSON containing text, appearance, layout, timing, 1080×1920 geometry and 25-fps target. **Open recipe** validates the entire file before replacing current settings. Browser recovery is device-local; a download or local recovery is not a verified cloud save. Preserve exported media and recipes using the existing Drive Manager workflow.
6. After export, **Insert media → Insert current overlay** hands the exact current exported bytes plus recipe to the existing shared CapLock composition timeline at frame 0. Edits invalidate the old output; export again before insertion. Source editor remains open. Insertion uses the existing same-browser staging contract, not cloud storage.

## Scope and limits

- Five rows are fixed in R1; all five wordings and bracket highlights are editable.
- Typography is the supplied bold condensed italic Barlow Condensed style, bundled locally under OFL. The heading defaults to 88 px versus 64 px list lettering; it has independent sizing. Rows fit the block width.
- Video export uses real-time Canvas/MediaRecorder, with 25 fps requested. Browser scheduling can cause timing/frame-count variation. Inspect the finished overlay before synchronizing precise production cues. PNG and recipe layout are deterministic; no frame-exact offline encoder is claimed.
- Three clear frames are scheduled after the shared exit, with an explicit native capture request to avoid a stop/capture race. The title is already visible at timestamp 0 in the default entrance mode.
- Native WebM/alpha support varies by browser. Transparent PNG remains available where Canvas works; chroma WebM is offered when recording works without alpha. Exports restore controls and release tracks after failure/cancellation.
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
