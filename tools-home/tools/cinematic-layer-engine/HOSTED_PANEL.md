# Cinematic Layer Engine · GS-TOOL-CINEMATIC-LAYERS · R2

The graphical application is published in the existing Vitals Tracker Tools site:

https://keythjyles.github.io/Vitals-Tracker-v1.0/tools-home/tools/cinematic-layer-engine/

It is a working browser application. It needs no chat workspace, temporary preview URL, server setup key or paid rendering provider. Source footage stays on the operator's device. The existing Python studio engine and R1 source/reviews remain preserved in this directory.

## Operate

1. Load the accepted upright SDR MP4. Its bytes, native frame clock and audio become locked. Each SHA-256 opens a separate project; reselecting the exact original repairs a missing cached copy.
2. Allow the first analysis to finish. Public, hash-verified model/runtime files download once. Sequential RVM states preserve temporal guidance. A fixed shot-level Depth Anything map separates environmental planes; observed background pixels and OpenCV reconstruction fill environmental gaps. Adjustments reuse this analysis.
3. Choose Intimacy, Conviction, Revelation, Reflection, Emotional isolation, Resolution or Combined cinematic. Untreated control and conventional push-in are comparison options. Large sliders and numeric fields are editable; Undo/Redo restore settings and cue edits. Advanced settings holds composition, acceleration, separate layer travel, editable combined recipes and portable recovery.
4. Seek a source frame and compare original/treatment. Current-frame previews use 360-pixel working width. Play five seconds to inspect actual encoded movement. Final export uses every original frame and the source's native dimensions; no source retiming or actor depth deformation occurs.
5. Automatic visual-motion and ending cues suggest source-frame timing; they do not infer emotional meaning or understand the score. Override each cue, add a cue at the current frame, disable automatic timing or return to suggestions. The composed score remains a separate sound-production responsibility.
6. Render finished video. Native output requires a source whose shorter dimension is at least1080 pixels and actual H.264 encoder support at that exact shape. Download the MP4 and its exact recipe. Existing AAC packets are copied without a mix, gain adjustment or timing change. No artwork or avatar generation is included.

Keep the tab open during analysis/rendering. One active tool tab owns the device project store; a second tab cannot invalidate its work. A closed/interrupted run is reconciled on the next open after exclusive ownership is established. Previously completed outputs remain available while device storage retains them.

## Quality and recovery

Browser analysis is a fast, experimental **single steady shot** path. Working masks have a maximum540-pixel width; native output retains the full-resolution source RGB. Its depth slices and OpenCV estimates do not establish the R1 studio's SAM2/LaMa quality for moving cameras, difficult fingers/beards or large hidden regions. Use Advanced → Import reviewed analysis cache for the exact R1 source-bound scene package. All imported masks are decoded and checked for dimensions/aspect; source, frame inventory, scene hashes and camera registration bind the accepted cache. Each render rechecks its scene and each required mask.

Every new bed/treatment still needs independent artistic inspection of the actual MP4, including face/body identity, hands/beard, mask edges, temporal stability, background reconstruction and dimensional movement. Technical export checks do not establish artistic quality. Browser timing/layout evidence is separate from physical Android/TalkBack and owner artistic acceptance.

IndexedDB/Cache Storage is device-local working storage, **not a permanent cloud backup**. Keep the accepted original in its permanent production family. Download the project, complete analysis cache, native video and recipe; preserve them through the established GS family-delivery route. Project JSON alone does not contain media. Restore selects the same original SHA; analysis cache is separate. The app never deletes an original or existing render to make space. Storage failures are explicit and stop the affected job without a false Saved/Complete claim.

Accepted input: upright, zero-start, constant-frame-rate SDR video; integer1–60fps, even dimensions, up to five minutes/512MB; MP4 output can retain an existing AAC soundtrack or silence. Unsupported timestamps, HDR, rotated beds and non-AAC audio are refused rather than changed. The browser must support WebCodecs, OffscreenCanvas, Web Locks and IndexedDB; current Chrome/Edge is the intended runtime. Encoding speed and hardware limits depend on the device.

## Reproduce and integrate

`index.html` loads the immutable `browser/r2/` package. `release-manifest.json` inventories code, licenses and dependency hashes. Startup verifies the package; each recipe records the exact package, source, analysis data and output SHA-256. After production publication, keep that directory byte-for-byte; a later change creates a new version directory and an independent review. The copied SxLock R26 export adapter and pinned Mediabunny1.62.1-gs1 snapshot are byte-identical to their existing sources; the protected adjacent tools are unchanged.

Serve the repository with any ordinary static HTTP server, or use GitHub Pages. No build step is needed. For a local desktop test, run `python -m http.server` from the repository and open `/tools-home/tools/cinematic-layer-engine/`. Use the browser acceptance runner in `tests/browser-hosting.cjs`, supplying `GS_CINE_TEST_SOURCE`, optional `GS_CINE_TEST_CACHE`, `PLAYWRIGHT_MODULE`, optional `GS_CINE_CHROME` and `GS_CINE_EVIDENCE`. `GS_CINE_OFFLINE_FIXTURES` explicitly uses previously hash-verified public dependency bytes for local functional tests; that mode does **not** verify live CDN/CORS. The standard public GitHub runner exercises real dependency requests.

The main Tools navigation, both tools manifests, TOOL_REGISTRY.md and Command's tool catalog register this application. Board session GS-A0-20261215T010823000Z-DC22DE8C retains ownership; no new standing worker, schedule, service, credential or provider budget is introduced. Existing R1 CLI and private FastAPI operation remain documented in README.md/CONTROL_PANEL.md; this static browser release does not expose that private API.

Deployment/review evidence is recorded separately in HOSTED_RELEASE_R2.json and reviews/. A commit or menu entry alone is not a live deployment. Rollback the new navigation/entry to the recorded main baseline, retain immutable source/releases and all original/cache/media/recipe evidence, and preserve device data. Never remove active production-family artifacts during rollback.
