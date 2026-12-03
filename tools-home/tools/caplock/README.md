## R39 — image, video and sound on one editable timeline

**Insert** opens the same Toolbox in the local composition, saved projects and Studio. Add **Image**, **Video** or **Sound**, preview the original, then choose **Place here** at the paused timeline frame. Each insertion has its own named, typed timeline row, exclusive IN/OUT, visibility, source reference and undo history. A reused original creates another independently editable placement. The imported image retains its dimensions and has a real still preview; image backgrounds start on **Keep**. Video caption imports retain their established background sampling.

A video is optional. Insert into an empty composition to start with an image or sound on a genuine 540×960 portrait canvas. A still starts at two seconds with an editable OUT. A sound-only composition has a black picture. The existing compositor exports these sources directly; no dummy video, flattened intermediate or additional media library is created.

Settings follow the selected content. Images have placement, picture, opacity, background, orientation and duration controls. Video adds source trim, speed, loop and embedded Audio. Sound exposes its source trim in 25 fps timeline frames, speed, loop, volume and fades; picture controls stay hidden. New sound placements use **Trim at current speed** when OUT changes, preserving speech/music pitch. **Fit source to OUT** is an explicit alternative. Existing audio projects without an OUT mode keep their prior Fit behavior until changed. Video overlays remain muted by default; new sound files start audible.

Specialist **Insert media** handoffs open this existing composer with the exact source bytes and a sanitized, source-bound checkpoint. Each handoff owns a separate browser draft/archive namespace, so the ordinary composer draft and originating specialist tab are retained. Refreshing the same handoff restores its later insertions instead of starting over. Browser staging, project JSON and media download remain distinct from a verified cloud save. Explicit media import in an opened cloud project uses that project's existing asset and revision-checked workspace routes; merely opening Insert performs no media upload or project creation.

Project schema 11 preserves the explicit sound OUT mode and specialist provenance. Versions 1–10 remain readable with their previous geometry, timing, levels and source references. Older app releases reject schema 11 rather than silently dropping those fields. Keep original files, prior drafts and schema 11 JSON during rollback. Baseline/rollback: `a975a2c6d618e707c4c02fa628071a35de11e312`. The legacy `?legacy=1` recovery route retains its prior numbered-caption direct-placement behavior.

Verification: 72 CapLock Node checks, focused still-first/sound MP4 export with decoded image pixels and audible source audio, and independent mixed image/video/sound timeline/export/reconnect checks at phone widths 320/390/430. Independent export contained 100 picture frames/4 seconds; the bed tone stayed unchanged and the inserted sound appeared only in its intended interval. Source and candidate verification are recorded separately from GitHub CI, deployment and physical Android acceptance in `MEDIA_INSERT_R39.json`. No production media, paid service, persistent worker or schedule was changed.

## R38 — phone green-screen transparency

The owner reported an opaque green phone screen over a scrolling card. The sampler previously looked only at frame edges, failed on the surrounding room, and retained the default blue key. Explicit Transparent and Sample clip now detect a substantial connected flat green/blue patch inside the frame. Ordinary imports retain the established edge-only detection. Green screen and Blue screen controls repair an existing wrong key directly; they set background opacity to 0% and retain layer opacity, geometry, timing and source files. The existing per-frame alpha compositor keeps the finger above the card in both preview and MP4 export.

Source baseline/rollback: `5562cc9c1cf4b971b5d2f4cfded2181d21cba37c`. Saved project schema is unchanged. Recover the existing edit with `recover=local`, then reconnect original files if needed. No source generation or new paid render is required. Local checks: 14 background/project checks passed, plus module syntax. See `SCREEN_BACKGROUND_R38.json` for source, recovery and verification evidence. Physical Android and the owner's actual source video remain unverified until the owner opens the revised tool.

Release verified: code `5f6284bf6e559debe2d931cf0614b3e70f09bad9`; branch CapLock45152247185 (73 code checks and full browser media/export/recovery suite), Studio45152247254 and ClipLock45152247164 passed. Pages45152759707 succeeded. The actual published R38 default Layer 0 workflow detected the internal green screen, applied Green screen at 0% background opacity, and completed an MP4 download. Independent FFprobe verified 180×320, 25 video frames at 25 fps and an audio track; decoded screen/finger/camera/room pixels matched the expected composite. Main Studio45152759940 and ClipLock45152760021 passed; the repeated main CapLock45152760180 job was still installing packages at this record. Physical Android and the owner's actual footage remain unverified. No paid service or production media was changed.


# CapLock R34

Start is at the top of the player rail and rewinds the paused composition to F0. Play sits directly below it.

Open a visual layer and expand **Background**. **Keep** shows the original backdrop. **Replace** fills the keyed or already transparent area with a chosen color. **Transparent** reveals the lower layers. **Background opacity** adjusts the backdrop and **Layer opacity** fades the full layer. Sample the clip or pick the source color to match when needed. Preview and export both read the saved settings. R32 rollback revision `109f62a8355682cf394a39518f62a6c1372648b1`.

## CapLock R31 — device-first editor

- **Open video file** opens the browser’s file picker for a video on the device. **Photos** opens the video picker. The first video appears as editable Layer 0. Add caption animations, pictures or sounds with **Add files**. Choose an item in **Toolbox** to place it.
- **Resume draft** reopens the most recent standalone draft in this browser. Imported Layer 0 and toolbox files have local copies for this workflow. Use **Reconnect files** when the originals are missing from browser storage or when opening an older project. **Download project** saves the editable recipe and references. **Save video** exports the composition.
- The handle above the player exposes the file controls after loading. **Cloud projects** opens the Dropbox working catalog. CapLock lists project names first and fetches missing titles in the background. Media loads when you open a project or its assets. The connected Drive backup is tracked separately. Files from Google Drive can also be selected through the system Files picker where that provider is enabled.
- In **GS Studio**, **Open local editor** opens standalone CapLock in a new tab. Use the Studio **Joke** phase to import media into the shared project. The saved-project caption sheet displays the device import first and opens the saved caption browser under **Saved cloud captions**.
- Direct project, Clipper and PreviewLock handoffs still use the receiving project’s identity. The existing **Next → SxLock** action renders the placed cloud-project layers and uses the verified captioned stage.

Verification uses the existing CapLock browser suite with additional coverage for the actual device chooser, Layer 0 filename, media recovery and lazy cloud browsing. [Tools and export audit](../../TOOL_REGISTRY.md).

## CapLock R30 — prepend a clip

Use **Toolbox → Prepend at start**, then choose a file. CapLock places it at frame 0 and shifts the existing layers and captions by its duration in one undoable edit. Video prepends include their source audio. The export uses the exact timeline frame when a shifted audio clip starts.

## CapLock R29 — first-play audio

Local preview follows the playing clip’s media clock. A slow decoder can finish starting before the timeline advances, and an audible clip runs continuously between deliberate seeks and loop boundaries. The phone-sized Toolbox test delays the first Play on a freshly loaded video and checks that it starts at frame 0 without a corrective seek.

## CapLock R28 — Layer 0 and source trimming

Open a local video with **Files** or **Photos**. CapLock registers the full source in the Toolbox and places it at frame 0. The layer matrix lists the compositing order from the bottom up. Open any video row for **Trim**, **Rotate**, **Mirror**, **Flip**, **Fit**, and **Replace**. Replace fits the new source at the selected layer's start and retains the other layers.

**Toolbox** inserts at the playhead. **Append at end** uses the timeline's exclusive end and starts appended video at full audio level. Ordinary video inserts start muted. The same source can be placed multiple times.

**Trim** opens a source-only player using native frame boundaries. Mark **In** and exclusive **Out** and check the frame and second totals. Apply sets the picture and audio range in one undoable edit, at the layer's current start and speed. The 25 fps project determines its new exclusive end. Save video renders the project once using the original media.

The first source sets the existing portrait canvas dimensions. Canvas size is stored with the project so it can export after the first source is replaced or removed. Older standalone projects convert the original bed into Layer 0 when reconnected, with their previous framing and end hold. Recover existing work through `?recover=local` and **Reconnect files**. Standalone projects and native trims use schema 10. Roll back code to `1be7d81a8c3fa66b8c4c97fc7ae31a0f89c175c1` and keep source files and schema 10 edits intact.

## CapLock R27 — mirror and flip layers

Tap a video or image layer's row to open its properties. **Mirror** reverses the layer left to right and **Flip** reverses it top to bottom. Each toggle acts immediately and can be undone independently. The preview and composite apply the orientation about the layer's center before rotation.

Projects with orientation edits use schema 9. Earlier projects open with their original orientation. The local export and the captioned-stage render recipe include both toggles.

## CapLock R26 — portrait preview crop

Owner direction: enlarging or moving an overlay must show only the portion inside the portrait output. The R9 preview allowed layers to paint into the monitor's side margins, although the exporter already clipped them. R26 clips the scene at its exact 9:16 bounds and uses the same black composition background as export. Layer dimensions/position, pinch and size controls, source bytes, timing, sound, toolbox reuse and saved projects remain unchanged. The enlarged layer remains editable within the portrait. SxLock, AspectLock and all media engines are unchanged.

The focused browser check resizes a layer beyond the portrait, confirms its full saved geometry remains, checks that the layer is visible inside but absent from both side margins, and retains existing gesture/recovery checks. No implementation-mirroring unit test or additional manual media walkthrough is added. Verification and deployment: [R26 receipt](PORTRAIT_CROP_R26.json). Rollback: `eef627ec5149ff04298282c7113702dde755140e`; keep source files, schema8 projects and browser recovery archives. Use `recover=local`, then Reconnect files to retain the current edit.

Code `ce55a808f7a014546b9751d3cab76ed0d1acb175` is deployed. All 64 Node checks and the focused crop/gesture/recovery browser check passed. A 370.84px layer kept its full geometry while the 159.75px portrait showed no layer in either side margin. Branch CapLock41599615588, ClipLock41599615535 and Studio41599615741 passed; main CapLock41599904020, ClipLock41599904031 and Studio41599903997 passed. Pages41599902765 succeeded. Live R26 initialized recovery and loaded the black portrait surface with computed overflow `clip`. No additional manual media walkthrough was repeated.

## CapLock R25 — composition end and source-sound diagnosis

Owner report: the goat has IN 251 / exclusive OUT 523 and Clip audio 70%, but the uploaded `18154.mp4` stops at the bed's 295 frames (11.8 seconds). The composition now ends at the greatest visible placed element OUT or the bed end, whichever is later. For this project that is 523 frames / 20.92 seconds, final visible frame 522. Preview, frame navigation and export share that extent. After bed EOF, hold its final picture and let its soundtrack end naturally; continue animation and sound placements through their OUT. IN/OUT editing, tempo, loop, current geometry and saved gains remain intact. No new source trim or automatic bed loop is introduced.

The uploaded flattened output has no meaningful extra goat signal in the surviving interval when compared with the prior bed export; that does not prove the original screen recording is silent. Its uncut original was not supplied or found. With sound enabled, element settings now inspect that connected original once and report absent audio, an actually silent track, unusually quiet audio or its first meaningful sound time. The existing percentage setting controls preview and export. Original file bytes remain intact.

This request authorizes the minimal optional compositor duration hook in the shared SxLock export engine. Only CapLock supplies it; default SxLock duration/audio routes, its interface and pinned vendors remain unchanged. Extending a CapLock composition uses the existing offline mix so the bed ends without repetition and later source sound is retained. The protected default engine regressions run for this change. AspectLock is unchanged. No paid generation, media upload, deletion or new project is required.

Schema8 is unchanged. Use the R25 `recover=local` link, then Reconnect files to attach the original bed and toolbox sources; do not choose a fresh bed through Files when preserving this edit. The user's placements, transforms, levels and recovery archives remain available. Local 64 Node checks and the focused browser/export regression passed: 30 output frames / 1.2 seconds from a 10-frame bed, real 70% source sound after bed EOF, zero repeated bed tone and matching final-bed pixels. Default SxLock media, ClipLock and Studio branch checks passed. Deployment receipts are recorded separately in [R25 verification](TIMELINE_TAIL_R25.json). Rollback: `577f5b310cf7d3c008404c7a4f35721a13d0b13c`; retain source files and schema8 projects.

Code `418c1c5401ffedd106fcd10136539e2aef69683b` is deployed. Main CapLock41593397112, SxLock41593397059, ClipLock41593396946 and Studio41593397083 passed; Pages41593396305 succeeded. Live R25 recovery initialized and retained an existing isolated-browser placement with no application-script error. The original goat recording and physical-phone sound remain unverified; the source-audio diagnostic reads that connected file on the owner device. No further manual playback walkthrough was repeated after the focused check passed.

## CapLock R24 — adjustable source-clip sound

Owner direction: imported video audio must remain available, muted by default, with a real level control for layering a goat at the end. R23 forced every video layer muted regardless of its saved volume, and the compositor ignored video-layer sound. R24 previews video/audio at each placement's saved gain and includes enabled embedded video sound in the existing bed mix. Video placements still start at 0%; original source bytes are retained. The bed remains at its existing level. Source IN, OUT, speed and loop also govern the source sound; preview disables pitch preservation to match the offline rate change. No separate extraction step is required.

Element settings now show Clip audio %, an exact 0–100 field and ±5% buttons with immediate preview/save updates. The project retains normalized fractional gain and schema8 compatibility. A known file with no audio track is identified in settings. Toolbox + Files also accepts sound files; these remain reusable with duration/timeline-frame information and start at their established audible sound-file default. Caption video defaults remain muted. Existing cuts, timing marks, framing and toolbox placement are preserved.

Enabled clip sound is decoded with the pinned media library, preserving sample timestamps, edit-list priming and gaps, then scheduled through the existing SxLock compositor hook. The protected SxLock/AspectLock engines are unchanged. An all-muted pass keeps the bed's existing audio-copy route; audible sources are mixed at the requested level without automatic normalization or ducking. No paid service or cloud upload is required. R24 module queries advance together.

Local 61 Node checks passed. The focused browser check exercises real video-source audio at mute, 25% and 50%, tempo/pitch mapping, exact placement boundaries, unchanged bed levels and standalone sound import. Browser/export/deployment results are recorded separately in [R24 verification](SOURCE_AUDIO_R24.json). Rollback: `46974967c76bdb1cdf5c79123f64b9195bf41696`; retain original media, schema8 projects and all saved clip levels. Upgrading through `recover=local` retains the project; Reconnect files restores its original bytes without starting an empty bed.

## CapLock R23 — bed framing and current-frame timing marks

Owner's `18146.mp4` retains 11.8 seconds, 295 video frames and its soundtrack, but the full-width picture is translated upward about 405 pixels with black below. This is lost picture framing, not half the timeline missing. The flattened export alone does not reveal the original saved bed-transform values. The discovered interaction allowed caption Move mode to carry into a bed touch and shift the bed. Manual focus changes now leave Move mode before editing the bed; deliberate Bed → Move and pinch remain available. Bed → Fit bed restores the complete centered source without changing any caption. The explicit `recover=local&fitBed=1` upgrade link archives the prior draft, restores its placements/toolbox, and fits only the bed. Reconnect original files after recovery; do not load a fresh bed through Files, which intentionally starts an empty workspace.

Element settings now expose Set IN here and Set OUT here beside their editable frame fields, plus the current bed frame. Opening manual settings preserves the paused bed playhead; Item start remains explicit. IN shifts OUT to preserve the current span; OUT fits the complete animation by changing its speed. These controls are outside the locked built-in-caption panel. No built-in captions are enabled. The reusable toolbox and schema8 data remain intact.

Solid-background previews process at most 540 pixels wide to reduce phone work; original media and full-resolution export remain intact. Release module queries advance together. Larger phrase groups, potentially three lines with a longer readable hold, are requested for a later animation pass; no new Gemini generation is initiated here. Protected SxLock/AspectLock engines and source videos are unchanged.

Validation adds an actual first/final exported-frame comparison against the complete nonuniform source picture, 75-frame/audio checks, retained caption recovery, bed-focus gesture isolation, current-frame marks and full-resolution export after a lighter preview. Local 58 Node checks passed; browser/deployment receipts are recorded separately in [R23 validation](FRAMING_R23.json). Rollback: `cb7750392d55de2bde838272bca8566c3d5ca8d2`; preserve original media, schema8 projects, caption timings and recovery archives.

## CapLock R22 — reusable bed toolbox, November 3, 2026

Owner correction: start fresh, choose the bed locally and play it to verify the picture before adding caption/animation files. The default standalone workspace now offers + Files and a reusable per-bed toolbox. Insert opens that toolbox; tapping a file creates an independent placement at the paused playhead. Used files change color and show a use count but remain insertable, even after a placement is deleted. New bed selection archives the previous editable browser draft, then starts with no inherited placements or toolbox files. Ordinary launch does not recover the wrong bed or contact cloud storage. Explicit saved-project links and Studio keep their established routes.

Each file shows its actual native video-frame count, source cadence and duration. Packet timing excludes audio-only tails. IN moves OUT by the same amount, preserving the current duration and speed. OUT stays editable and automatically adjusts speed to fit the complete animation into the chosen timeline span; speed edits adjust OUT. Source frames remain unchanged. Source trim controls are hidden in this simple manual flow. Background removal, independent position/size, compact player geometry and R21 Save video / Use as new bed remain available.

Schema8 preserves toolbox references/fingerprints and per-placement native frames/duration; versions1–7 migrate without timing or geometry edits. Source files remain separate from project JSON and can be reconnected; reconnect checks known toolbox SHA-256. Prior source media and exported passes are retained. Rollback: `186e224a0ed6e897b8052c97a15e1e3c550c64aa`; retain schema8 JSON and recovery archives. [R22 validation](TOOLBOX_R22.json). Local CapLock checks: 58 passed. Focused browser and deployment receipts are recorded separately. The owner will verify the intended bed and timing on their phone.

## CapLock R21 — local video passes, November 2, 2026

Owner correction: save the placed captions into a new video bed, then run CapLock over that video again to add any missing caption or animation. A missing first caption need not be merged back into the old queue. Save, recover & export now offers Save video / Resave video and Use as new bed. The existing compositor renders only placed/visible layers, keeps the complete bed and soundtrack, applies R20 background removal, and downloads a distinct MP4 pass. Resave reuses an unchanged completed output. Starting the next pass archives the editable previous workspace and clears its overlay list so rendered captions are not doubled.

No cloud project, upload or credentials are needed for a loaded local video. The original source and component files remain intact. Download project remains the separate editable JSON save. A key cache includes current media connections, so a different same-name file cannot reuse an old render. Cancellation retains edits; starting a pass requires a requested video download and a render matching the current edits.

For the owner's already-open R20 work, keep that tab open and download its project JSON before switching. The explicit R21 `?recover=local` link restores the saved draft; Reconnect files selects the original bed and caption files together by exact filename/size and preserves the six placements, timing, geometry and background settings. Unrelated selected files are not added as layers. Project JSON alone contains references, not video bytes. Normal unbound launch remains cloud-independent and does not auto-open an unrelated project.

R18 compact geometry, R19 named imports, R20 keying, source cuts, existing cloud/Studio routes and adjacent editing engines remain intact. Schema7 is unchanged. Rollback: `4fddec66cac0c0cec32d6c465315b60d23f3b64b`; retain all video downloads, source files, schema7 projects and recovery archives. Verification: [LOCAL_PASSES_R21.json](LOCAL_PASSES_R21.json). Local 78 Node checks passed; browser/export/deployment receipts are recorded separately.

## CapLock R20 — automatic caption background removal, November 2, 2026

Owner correction: caption/animation imports must remove a solid background inside CapLock, as AspectLock does. A separate transparent ZIP or external conversion is not a prerequisite. R20 follows AspectLock's scratch-canvas compositing approach, automatically samples a uniform solid edge color on visual imports and applies the same alpha operation during preview and the existing captioned-video export. Genuine alpha input remains unchanged. Original bytes, cut marks, source cadence, bed soundtrack and editable placement are preserved. AspectLock itself is unchanged.

Caption background adjustments live inside each item's properties: remove on/off, sampled color, Auto-detect, tolerance and soft edge. The player retains R18's one-line header and short right rail. Local Files/Photos and named caption imports retain R19's cloud-independent workflow. A nonuniform or transparent border is not guessed to be a solid background; manual color controls remain available.

Project schema7 retains the key settings through drafts, JSON, undo/redo and cloud saves; versions1–6 migrate without changing existing timing/geometry. Older clients reject schema7 rather than discarding keys. The production recipe includes enabled background settings so changing a key invalidates a previous captioned output. Baseline/rollback: `771c5fb364f625ae60f050722688ede4718abff6`; preserve all schema7 JSON, source media, projects and recovery data on rollback. Verification: [CAPTION_BACKGROUND_R20.json](CAPTION_BACKGROUND_R20.json). Local 75 Node checks passed; browser/export/deployment acceptance is recorded separately.

## CapLock R19 — named caption file import, November 2, 2026

The device importer now accepts the owner's numbered descriptive names, including `1 why did test 1.mp4` through `7 slide test 1.mp4`, as well as numbered WebM and saved ALP components. Selection order does not matter: the leading component number determines the queue. Original filenames, media bytes, native cut marks, existing placements and the R18 compact/local workspace remain intact.

Import progress and errors appear directly below the caption-sheet heading. A batch becomes editable only after every selected component decodes; a failed batch leaves the prior queue and edits intact, clears the picker for retry and reports the failure. No cloud connection is required for a local workspace. MP4 import retains its existing background; use the already-provided transparent WebM components for alpha overlays.

Baseline/rollback: `7e6ad7d7d3c20271ddcb14e983b12c73f4c5dc2d`. Restore source only; retain all original media, projects and browser recovery data. Verification: [NAMED_IMPORT_R19.json](NAMED_IMPORT_R19.json). The 72 local Node checks passed; browser/deployment receipts are recorded separately.

## CapLock R18 — local video loading and compact workspace, November 2, 2026

Owner correction: Files and Photos load a device video immediately. A cloud project, upload, setup key and the former 40 MB cloud limit are not prerequisites for manual placement. Import captions opens the numbered local-file picker in a local workspace. Merely having an old PreviewLock connection no longer auto-opens an unrelated cloud joke. Explicit project links, Open project and Studio retain the existing saved-project routes; `?new=cloud-video` retains explicit agent cloud ingress.

The visible tool identity, filename and clock share one 16 px line with the source grip. Only CapLock uses the owner-requested shorter rows (25 px), paired frame row (32 px) and 4 px gaps; the other editors retain their locked SxLock R24 dimensions. The item map and Undo/Redo are shorter. Original media, imported captions, source timing, precision controls and editable layers remain intact. A late cloud-save response cannot replace a newly selected local workspace. Local edits remain browser drafts until Download project; file loading is not a cloud-save receipt.

Baseline/rollback: `e7f8d6eb7fba1c645631f449d57826240afa691d`. Retain all original media, saved projects and recovery data on rollback. Operation and verification: [LOCAL_ENTRY_R18.json](LOCAL_ENTRY_R18.json). Deployment/browser receipts are recorded separately from the 70 passing local Node checks.

## Caption save recovery — Clipper R16 / CapLock R17, November 2, 2026

The November 2 field test saved five named caption components, then timed out encoding the final Hives component. Closing the screen did not cause the failure: the original and all six named source ranges were saved. The old import sheet hid those partial files, and the old retry started another pass. The fixed route keeps the same pass and verified completed files and renders only what is missing. A changed recipe still creates an independent pass and preserves earlier media.

Open the same saved caption animation. **Resume N** restarts an interrupted/failed batch; it does not clear marks or require New pass. The existing Save clips button shows the active clip and frame progress. Each completed named component exposes Save/Resave immediately, including before the final clip finishes. CapLock's caption import sheet lists actual saved names and counts and offers Resume clips or View save progress. A complete set remains required before loading the caption batch for placement. **Next → CapLock** returns that finished set to the same joke without replacing existing placements.

The server uses a faster lossless VP9 profile, bounded frame-aware deadlines and the same whole-file decode/frame verification. On the actual 240-frame/24fps animation, the 60-frame Hives output took 3.637 s instead of 15.858 s locally; all 60 decoded color/alpha frame hashes were identical. Server timing and physical Samsung acceptance are separate measurements. In-memory runtime reporting identifies a stopped worker after restart, enabling an explicit same-job resume rather than an endless poll.

Reopening an already-ready cut jokelet now uses its source-bound saved project through GET, avoiding the redundant project write that was blocked during caption rendering. Every existing identity, source hash, frame range, original byte file and immutable prior pass remains retained. Working Dropbox saves and queued Drive backup remain separate states. Rollback code baseline: `dc1c52863e58e3df3bca006628b12d7294e24580`. Preserve optional attempt history and all project/media records on rollback. Evidence: [CAPTION_RECOVERY_R16.json](../cliplock/CAPTION_RECOVERY_R16.json).

---

## Verified production stages — November 2, 2026

CapLock R16 now produces a captioned composite and opens the same single-joke project in SxLock R31. SxLock saves the editable sound pass and verified jokelet. Clipper R15 remains optional; Studio R2 skips cutting in its normal joke route. Stage-aware lists default to ready inputs with Show all files off. Originals, layers, captions and prior versions are retained. The locked player equipment is unchanged. [Operation, file extensions, rebuild contract and rollback](../studio/PRODUCTION_STAGES_R16.md). Earlier release sections remain historical.

## Direct jokelet caption workflow — Clipper R14 / CapLock R15, November 2, 2026

Owner correction: Clipper is optional equipment. A saved joke video (for example Slide test 2.mp4) opens directly in CapLock through Files or Photos and becomes its own project. Existing projects remain selectable. A whole-video import preserves the exact source bytes and soundtrack; it does not render, stitch, transcribe or require a visit to Clipper. Its source-bound full range is recorded with origin cut ID `whole-video`, using the existing verified bed-save route. Reopening the same bytes resumes the same project; names never establish identity.

For a source that needs cuts, Clipper's visible **Next → CapLock** sends the named video cuts to the jokelet picker. Each selected cut still owns an independent caption project. This replaces the hidden-footer-only handoff as the normal instruction; the footer remains compatible. The locked right rail, editable IN/OUT boxes, exact source frames, media engines and Save/Resave stay intact.

In the opened CapLock joke, **Import captions → Import Gemini video** preserves the blue provider original in that project and opens Caption Clipper with the project and return target already bound. Mark/add the animation ranges, then **Next → CapLock** saves any pending transparent components and returns to the waiting editor tab. A changed caption pass adds its unplaced component tray to the same scene, preserving bed transforms, existing layers and prior placements. Reopening the same pass restores its active item. Previous/Next caption navigation and Insert remain separate actions.

The caption sheet also offers **Joke text · Gemini handoff → Copy Gemini handoff**. Existing JokeLab text is reused. Imported videos with no text do not get a fabricated transcript: literal text may be saved before copying the brief. The existing Gemini app performs creation; no paid generation or automatic Gemini request is triggered. Blue source, numbered alpha clips and editable placements remain independent assets. In Studio, the caption round trip uses the existing Cut/Captions adapters; no parallel shell or new project is created from inside a selected Studio module.

Cloud working saves use the existing PreviewLock authentication, byte/hash verification and Dropbox project. Temporary browser staging supports retries; Drive remains pending until separately verified. No production QA upload or source deletion is authorized by this engineering change. No finished layered-video renderer is added. Rollback code baseline: dba4614ee11fd936033242b79358de41ec0aa31b; preserve projects, full-video source origins, cut drafts, media, edit history and caption passes. Evidence: tools-home/tools/cliplock/CAPTION_WORKFLOW_R14.json. Earlier release instructions below remain historical.

---

## Jokelet-first cut projects — Clipper R13 / CapLock R14, November 1, 2026

Owner direction: finish and caption individual jokelets. An episode assembly is not a prerequisite. Existing finished/mixed source cuts retain their picture, soundtrack and exact source range; no new performance or automatic transcript is invented.

In Clipper Video + sound, tap the existing CapLock link. Its saved cut list appears by name in a compact CapLock picker while the existing cutter prepares any missing video files. Prepared outputs are reused. Open project creates or resumes that cut's independent jokelet folder and video bed through the existing authenticated PreviewLock service. Browsing alone does not create cloud projects. Each jokelet owns its caption animations, numbered components and CapLock edits; switching saves the current workspace first. The source fingerprint, native IN/exclusive OUT, timestamps, original filename and saved cut ID remain recorded in cutOrigin. Renaming/reordering a cut preserves identity; a changed source or committed frame range creates a separate project without replacing prior caption work.

The same-origin IndexedDB handoff holds temporary cut bytes until the selected video's Dropbox save and hash/size receipt are verified. Opening a project uses the owner's existing PreviewLock connection. Failed/partial saves retain the staged file for retry and never claim a complete project. A verified bed releases its temporary handoff copy, while the cutter's prepared download remains available. Drive backup stays explicitly pending through the existing mirror workflow. No credentials or media bytes enter navigation URLs.

Saved project schema GS-JokeProject-1 gains optional GS-CutJokelet-1 provenance. POST /api/joke-project/from-cut creates the source-bound project without fabricated joke text, then binds the verified bed. Retries reuse a ready project and preserve its title, text, assets and caption history. Cut workspaces reject a CapLock save bound to another jokelet or bed. Existing canonical joke IDs are not guessed from short cut names. Built-in auto-captioning remains owner-locked; import the created animated caption components as before. This handoff does not add a final layered-video renderer or authorize generation/publication.

Rollback: d984d51b589468a19942a34aa4448f682b40938e. Preserve all original media, prepared downloads, cut drafts, child projects, optional cutOrigin data and edit histories. Verification: tools-home/tools/cliplock/JOKELET_PROJECTS_R13.json. Phone/private-cloud acceptance remains distinct from authenticated fixtures and code deployment.

---
## Owner-locked built-in captioning — November 1, 2026

CapLock R11 hides and disables built-in text captions, transcript segmentation, native caption preview and subtitle export. There is no UI, query-string or saved-project switch that enables native caption rendering. Old text, timing, styles, protocols and nativeCaptions settings are retained for recovery; restored settings cannot activate this path. Gemini-created blue-background animations, numbered clips, alpha layers and their editable placement stay available. This is a bounded lock, not an editor rewrite or a claim that final video export is implemented.

The owner is using **FrameLock** to identify the Episode 4 jokelet IN/OUT frames, then ChatGPT will make the requested cuts with the existing soundtrack intact. Do not rename FrameLock or redirect this production to automatic subtitles. Episode 4 already contains music, which the owner chose to keep. Caption each jokelet separately using the established Gemini animation process. The requested two-second outro remains a separate asset; it has not been generated by this UI lock.

---

# CapLock R9 — editable layers after Insert

Insert adds a timeline layer and keeps it editable. It does not burn in an animation, flatten the video or automatically lock settings. Old R6–R8 locked placements migrate to editable layers without changing timing, geometry or source. Schema6 reads1–5; preserve6 on rollback.

Tap a placed item's name to edit it. Apply settings stays at the sheet top; Move/Rotate closes the modal for canvas work. Previous/Next select components; placed components return paused to their saved insertion. Done or blank space hides the selection box. The row's Hide/Show controls visibility without deleting the layer. Pending layers stay out of ordinary playback; placed layers follow only their saved timeline/visibility. Selecting a row synchronizes the queue so another pending item cannot linger over it.

After loading, project/title/version controls disappear into the drawer. From a scrolled page, pull to return to top, then pull again to reveal controls; tap grip is the explicit accessible alternative. The outer player remains docked and its viewport stays fixed. Independent bed/overlay sizing remains.

[Operation](EDITABLE_LAYERS_R9.md), [release evidence](EDITABLE_LAYERS_R9.json).43 Node checks and full browser suite passed, including Insert→Next→return→edit→deselect→hide/show→recovery, migration, real touch sizing and existing project/clipper/AspectLock regressions. Main CI41087733684 and Pages41087733216 succeeded. Live Pebble/1.webm/2.webm review confirmed insertion, return, editable X37, Done, Hide/Show and tucked drawer, with paused/ready4/error-null video. Phone/private-cloud acceptance remains separate.

Project-first entry, individual asset saves, original bytes and queued backups remain. Full studio adapters, upstream reconciliation, speed/freeze and final video export remain unfinished. Future performance records are planned, not implemented. Clean-start cleanup waits for owner testing. No paid generation, source deletion or schedule changes.

---

# CapLock R8 — independent focused elements and docked project workspace

Open project opens the joke workspace. Its text, scripts/transcripts, clips, sounds, caption originals/cuts, alternate animations, reactions, HeyGen/ElevenLabs outputs and other recorded assets remain individually selectable/savable inside it. Other-folder/device imports belong inside a current project. The empty player provides Open project; loaded projects tuck identity and controls into a pull-down drawer, while the player/transport/seek/placement dock together.

The outer viewport stays fixed. Bed focus enables pinch/size controls25–400% and Move; Overlay focus enables pinch/resize/size controls5–400% of the composition width, beyond the bed edge. Only the outer player clips the display. Pinch/drag starts with one target and keeps it through the gesture. Locked inserted captions require Unlock before resizing. Fit view refits the fixed composition; Reset size affects only the focused element. Source bytes,25fps timing and bed audio rate remain intact.

Schema5 preserves bed transform/focus; legacy1–4 migrate neutrally. R7 rejects5 rather than losing changes. Preserve5 JSON/media on rollback. [Operation and complete project contract](FOCUSED_WORKSPACE_R8.md); [release evidence](FOCUSED_WORKSPACE_R8.json).39 Node checks, actual two-touch/resize/dock/drawer browser checks, individual asset-byte download and earlier CapLock/AspectLock/project/clipper regressions passed. Physical phone and owner-authenticated cloud acceptance remain separate.

Performance records are a future project extension, not implemented metrics. Clean-start cleanup remains pending owner testing. Full studio adapters, historical upstream reconciliation, in-item speed/freeze and final video export remain unfinished. No paid generation, source deletion or posting change.

---

# CapLock R7 — project entry and centered workspace

Load video stays at the top while scrolling and opens the studio project picker, not the phone's photo picker. Search saved joke projects or known existing catalog jokes; use Grid/List and actual media previews. Open project restores its saved bed/edits and makes its recorded assets available through Assets. Other folders browses the existing Dropbox catalog; Import from device remains optional inside the picker. The old silent PreviewLock-library control is replaced.

Saved text-only and bed-only projects also open. Known catalog sources enter a missing joke project only on explicit Open project: literal recorded text first, then existing originals verified against SHA256 and saved using the existing hash-reuse/byte-verification bridge. Missing text is reported, not invented. Browsing creates no projects and uploads no test assets.

Scene sizing uses both available dimensions and preserves9:16, centered and entirely contained. Loading a source resets view pan/zoom; Fit view does the same without changing layer geometry. R6 Insert/Previous/Next semantics and schema4 are retained; SxLock/AspectLock remain unchanged.

[Operating instructions and clean-start direction](../studio/PROJECT_PICKER_R7.md). [Verification receipt](PROJECT_ENTRY_R7.json).34 Node checks plus full branch browser CI41077605656 passed. Physical-phone and owner-authenticated cloud acceptance remain separate.

After owner testing, start a fresh text-first production workspace and keep rejected/test material outside normal active selection with recoverable lineage. Cleanup has not been performed by this release.

---

# CapLock R6 — finished caption placement (October 30, 2026)

This stage imports already-created caption animations and numbered cuts. Source information is removed from the UI; its diagnostic output remains internal. The clock is above the player; the18px seek bar is flush beneath it. The main rail is Import captions, bed/precision/placement controls, Insert, Previous and Next. Transcript tools remain tucked inside the optional built-in-caption panel.

**Latest owner correction controls:** Previous and Next pause the bed and change only the current component. They never insert, lock or advance the bed. **Insert** is a separate action: it commits the current component's timing/position and locks that placement without selecting another. Unlock placement is explicit. Numeric ordering is1,2,10, rather than lexical1,10,2. The first unplaced/lowest component is previewed above the bed while paused; playback shows only inserted timeline items. Paused preview does not create a timeline insertion.

Import captions defaults to the remembered joke project under Dropbox /Grill Sergeant/JokeLab Productions and its caption-asset folder; first use falls back to the existing canonical Pebble project. Choose a finished caption batch, view its original animation and components, or use the connected PreviewLock clipper's Finish clips→CapLock handoff. The saved bed, original source reference and numbered cuts load together. No prompt transfer or caption generation occurs here. Local numbered files/folders are optional ingress. A browser cannot silently choose a device folder; the default is the existing authenticated cloud project folder.

Project version4 preserves caption sequence, active number, source/cut identity, paused playhead and locks. R6 reads v1–v3 without changing old placements. Older R5 rejects v4 rather than silently discarding locks. Inserted geometry/timing cannot change without Unlock; originals remain untouched. Existing Dropbox snapshots/CAS and separately queued Drive backups remain in use. Navigation and locally imported files clearly distinguish browser drafts from cloud saves. Switching jokes flushes prior writes before changing the folder context. Interrupted restores do not save transient frames into the previous project.

Release evidence: code `67da085ebff863aa0d94a7619e5d8922e150f467`, branch CI41061610623 and main CI41062054097 passed; Pages41062052822 succeeded. Live R6 verified with the exact Pebble bed and numbered1/2/9.webm: separate navigation and locked Insert work. Default cloud-folder/save/reopen and real clipper popup pass mocked authenticated browser fixtures; owner-phone cloud acceptance remains unverified. Full receipt: CAPTION_PLACEMENT_R6.json.

Validation:29 Node checks pass (numeric sequencing, Next/Previous without insertion, explicit idempotent Insert, geometry locks, no-autoplay preview, JSON recovery and existing speed/source-save regressions). Script syntax/static controls pass. Full browser/default-folder/handoff checks and live/phone evidence are recorded independently in CAPTION_PLACEMENT_R6.json. No finished-video exporter, within-item freeze/speed ramps or new paid generation. Rollback baseline: `6052c78778c78e931b7ed3d54eb1530f7f508c18`; retain v4 projects and media.

---

# CapLock R5 — multi-item compositor (October 29, 2026)

The owner corrected the interaction model: CapLock is AspectLock with multiple added items, using SxLock's placement matrix, compact insertion list and tap-to-edit properties. The player now opens first. Transcript, phrase directions and Gemini preparation remain available through Transcript; they are no longer the compulsory opening workflow. This supersedes the historical R2 transcript-first entry instruction below.

Added clips appear directly below the player as compact rows. Tap the name for its property sheet: name, IN/OUT, source trim, independent speed, position/size, rotation, opacity, audio volume, looping and order. Row ↤ seeks to that item's insertion and stays paused. The rail provides Start (bed frame0), Item (selected insertion), Play, ±1 frame and existing placement/import tools. Matrix clicks and Home/arrow keys seek paused. Importing, selecting and changing media also pause; only an explicit Play starts playback. Move and Rotate retain their existing independent modes. Close the sheet to position directly on the video.

Source references and geometry remain in the existing version3 project, undo/redo and Dropbox save path; no new schema, library or paid generation. CapLock still has no finished-video exporter, within-item speed ramps or freeze holds. Physical phone and authenticated cloud save/reopen remain separate acceptance checks. Shared matrix: ../../shared/item-matrix.mjs. SxLock is a read-only behavioral reference and its bytes are untouched.

Pre-publication:22 Node checks pass, script syntax and all static control IDs pass. The expanded existing CI browser suite covers multi-item import, property sheets, paused seeking, prior word/style/rotation/undo/recovery, plus AspectLock with actual fixture video/alpha at three viewport sizes. CI/live results are recorded independently in EDITOR_MODEL_20261029.json and the master index. Rollback main: `c24ee364317594ce2da2514494d478024b63123e`; preserve media and saved projects.

---

R4.2 finishing pass: new locally imported overlays/audio and external library layers are copied into this joke project before the edit can reference them. Writes are serialized; failures remain visible. This preserves reconnectable sources, rather than saving only local filenames.

# R4.2 — joke-folder clip tray and durable workspace
Receives numbered alpha clips from PreviewLock, opens the recorded bed or any selected bed, Place at playhead, immutable cloud edit snapshots and revision-guarded Dropbox save. Drive mirror is a separate queued process; no finished-video export or in-clip freeze/speed-ramp claim. See ../jokelab/ANIMATED_CAPTION_WORKFLOW.md.

# CapLock R3 — independent animation speed (October29)

Architect supplied17802.mp4: actual10.000s240-frame1280x720 H.264 animation at24fps, blue background with yellow/black lettering, varied directional entrances, pulsing question mark and expanding HIVES burst. This is evidence of a useful Gemini-app animation workflow. It is not alpha yet. Original source remains untouched.

Selected clip now has independent0.100–8.000x speed, numeric precision0.001x, ±0.01x adjustments and1x reset. Changes apply while the bed continues at its normal rate. Bed IN/OUT remains fixed. Source IN/OUT selects a subrange of the original; Fit to bed IN/OUT computes the exact range/duration ratio. Loop repeats only that source range. The source can be24fps: its presentation time is mapped in seconds onto the25fps bed grid, not relabeled as25fps.

Project version3 preserves playbackRate and optional trimOutFrame; opens v1/v2 at normal speed. Old R2 rejects v3 instead of silently losing timing. Undo/redo/drafts/project JSON retain these fields. Only selected media elements get playbackRate; the bed is never retimed. Native preview remains subject to decode/scheduling tolerance; deterministic exported frame accuracy is not claimed. No finished clip exporter or automatic background removal is introduced by this change.

Creative correction: previous ChatGPT brief overconstrained Gemini to Pillow code, specified fonts and2048output tokens. Calling that unrestricted Gemini creative lead was inaccurate. Let Gemini generate the animation with the requested phrase structure and creative latitude. CapLock handles timing/placement; genuine alpha is preferred, uniform blue is an accepted removable source. Prompts now reflect this rather than forbidding the successful blue-background route. No new paid generation.

17 Node checks pass before deployment, including rate/source-time mapping, trimmed loops, fit ratio, legacy migration/JSON/rejection and native layer-rate isolation. Browser verification is separate. Rollback: restore the CapLock directory from307fefab9673110fd725cc1d9c54feb3b7a19b3e; preserve originals and all version3 projects. PreviewLock/SxLock/AspectLock unchanged.

The Architect’s supplied phone screenshots show PreviewLock R28 connected and playing the actual v03b at F32,56,132. This supplies phone playback evidence missing from the earlier browser-only R28 receipt. It does not approve the caption design or prove native animation quality.

---

# CapLock · GS-TOOL-CAPLOCK · R2

October28,2026 owner revision: **transcript first → Gemini animation production → import transparent media layers**. Rotate means flat2D rotation only. No third-axis behavior, ZLock integration or changes to AspectLock/SxLock engines.

The entry page literally lists every segmented spoken phrase as selectable word buttons. Select words, move within/across neighboring phrases, create a new phrase, and attach Gemini effect directions. Stable word IDs carry directions through movement and JSON recovery. Text edits remap surviving words where possible. Word movement retains existing phrase timing and marks it for speech-timing review; new phrases remain untimed. Nothing fabricates word alignment.

Project visual-protocol notes support draft/owner-approved state. Editing the protocol returns it to draft. Each phrase can inherit it, add its own direction, or opt out completely: the independent phrase prompt omits the global protocol. Copy a segment brief into the owner's Gemini project; generation/first-look approval remain with the owner. The Open Gemini link is ordinary navigation, not an authenticated API or automatic generation integration. A prompt requests actual alpha and tells Gemini to disclose unsupported transparency rather than label a colored background transparent.

The viewer is the next page. Real local-source and existing PreviewLock-library load controls sit inside the bed before loading, then disappear to preserve an unobstructed picture; the right-side Load bed button reveals them. Transparent animation/graphic/audio clips use a reusable independent `layer-track.mjs` controller: per-clip integer IN/exclusive OUT, source trim, position, aspect-preserving width, opacity, volume for audio, visibility, explicit looping and array-based stacking. Video animations are silent by default. Underlying source picture/audio remain unchanged. Viewport pan/pinch never changes clip geometry.

**Rotate is opt-in:** choosing Rotate unlocks the angle field for the selected clip. Default View, Move/size, ordinary dragging and pinch never rotate. Selecting another clip resets the mode to View. Square explicitly sets exactly0°. Rotation, placement and layer order survive project reopening. Undo/redo covers word/direction/protocol/clip edits and drag placement; media resources remain available for undo within the session.

Built-in captions, styling and subtitle transport remain inside the closed **Built-in captions · optional** panel. Their preview is explicitly enabled by checkbox. R1 caption styling/timing is retained. Gemini-generated animations are the primary production path.

Editable project **version2** includes words/effect directions, visual protocol/approval, independent segment direction, clip/media references and geometry. R2 reads R1 projects; older R1 code rejects version2 instead of silently dropping layers. No media bytes or temporary cloud URLs are embedded. Local files reconnect by original filename/size; cloud clips resolve their saved PreviewLock path. Browser drafts are temporary recovery, not cloud backup. Keep independent originals and download the JSON project.

## R2 validation and remaining gates

12 Node checks cover prior caption behavior plus stable word directions across movement/recovery, word ordering, independent protocols, legacy migration and clip boundary/rotation validation. Real Chromium153 at390×844: transcript-first entry, word edits/directions, approved/global versus independent prompt, in-bed loading, collapsed native tools, real VP9 alpha-WebM import, frame controls/play/pause/resume, opt-in Rotate, exact Square reset, position undo/redo, project download/reopen, local clip reconnect and remove/undo. Native alpha readback returned corner alpha0 and opaque-center alpha255. No page-script errors; 9:16 scene ratio0.562502; no horizontal page overflow. A complete test rerun is required after implementation changes; release receipts belong in the master index.

Run: `python tools-home/tools/caplock/tests/make-fixtures.py`, `node --test tools-home/tools/caplock/tests/*.test.mjs`, then serve the repository on localhost8766 and run `node tools-home/tools/caplock/tests/browser.cjs`. Playwright/Chromium required; runtime overrides remain `PLAYWRIGHT_MODULE`, `BROWSER_EXECUTABLE`, `LIVE_URL`. The browser check generates an actual transparent WebM locally, never calling Gemini or paid providers.

R2 remains a preview/editor prototype: no finished-video exporter, cloud project-save bridge or automatic Gemini asset exchange. Overlay playback/seeking uses native media presentation timestamps and can have browser scheduling/seek tolerance; the existing pinned GS1 decoder handles precise paused base sampling. No deterministic export, audio/color/frame-count parity or physical Android acceptance is claimed. Different source rates map seconds to25fps production frames, not one-to-one frame indices. Next: shared deterministic composite renderer/verified final export and durable production-project delivery, without modifying the locked legacy engines.

Baseline/rollback: main `ebdd2eb04f9570a1d8a0d2a440beaade600476d6` (deployed R1). R2 is isolated in its own branch and CapLock directory. Existing AspectLock/SxLock/PreviewLock engines, libraries, projects and sources are untouched. Registry and CapLock workflow changes are scoped to R2 metadata/test coverage.

---

## Historical R1 record

# CapLock · GS-TOOL-CAPLOCK · R1

Functional prototype, October 28, 2026. Independent caption editor at `tools-home/tools/caplock/`.

Owner update during development: abandon ZLock integration; AspectLock already handles picture composition. CapLock does not assign Z0–Z3, consume zoom maps or modify older ZLock implementations. A caption has the separate internal namespace `caplock.caption`. Load the completed AspectLock/SxLock video bed; existing picture, overlays and mixed audio remain in that unchanged source.

## Protected baseline

Main at inspection: `52984f0eaa1e47aba57b87931d753e0973ff751f`. SxLock R27, AspectLock R26, PreviewLock cloud R27. Baseline remains recoverable from Git history. Revert the CapLock feature/navigation commits to roll back; do not clear browser media/project storage.

Protected modules: SxLock `sxlock.js`, `export-engine.mjs` R26, `mp4-duration.js`, `library.json`, both pinned GS1 media dependencies; all existing media and approved sources. Their bytes are unchanged. Existing inline page scripts differ only in release metadata; new navigation is isolated in `shared/caplock-launch.js`. Visible page releases become SxLock R27.1, AspectLock R26.1, PreviewLock R27.1 for navigation; media engines retain their original versions.

Inspected: AGENTS, AI_MUST_READ, root README, master refinement index, phone layout doctrine, SxLock README/HTML/JS/export engine, AspectLock HTML, PreviewLock HTML/cloud page/README, shared navigation/bridge, tools manifests and editable/deployed hub. Existing MotionLock Z names are zoom presets, not a verified compositing-layer registry. No authoritative fixed Z0–Z3 compositing assignment was located; owner subsequently removed that requirement.

Known baseline limitations: physical Android is not established by desktop emulation; older PreviewLock index is a browser catalog prototype; cloud access uses the existing connected PreviewLock session. No cloud storage/backend or existing renderer is changed.

## Implemented

- Centered portrait viewer, padding, pinch zoom/pan and Fit independent of caption coordinates. Dense right-side controls have 44px minimum touch targets. Seek, time/frame readout, phrase strip and selected editor follow the viewer.
- Local video ingress plus existing authenticated PreviewLock catalog/playback. Canonical cloud sources stay remote; no new shadow media library. Local references include filename/size/mtime, never video bytes. Credentials and temporary playback URLs are not written to project JSON.
- TXT/paste segmentation at sentence/clauses before readability fallback. Plain text is explicitly UNTIMED, not estimated speech alignment. SRT/VTT cues retain text and supplied boundaries, quantized to nearest 25fps frame (up to 20ms); original imported seconds remain in JSON until timing edits. Word-level timing is never invented.
- Integer IN, exclusive OUT, duration, selection without retiming, visibility, text/line breaks, split at text cursor and interior current frame, merge-next, duplicate, delete and list reorder. Reordering changes list order, not source timing. Undo/redo covers caption edits; selecting a new source resets edit history to prevent restoring mismatched media references.
- Global font/weight/size/color/outline/shadow/background/alignment/position/width/line-height, emphasis and basic fade/pop preview. Global defaults plus explicit local property overrides. Apply to selected changes only properties edited from its displayed design. Reset selected removes style overrides, retaining text/timing. Named presets and JSON import/export.
- JSON project download/open, temporary browser draft/recovery, SRT/VTT export. Untimed visible phrases block subtitle export. Imported projects are validated; edits and independent source references survive round trip. Reopen cloud sources via stable provider path; reconnect local sources with original file. Save messages distinguish browser draft, requested device download and unavailable cloud save.
- Launch links in Tools, AspectLock and SxLock; PreviewLock exposes CapLock, AspectLock, SxLock and Tools. Named tabs retain active editors instead of reloading them. Navigation itself does not transfer an unfinished composition or mix.

## Frame preview

The unchanged pinned GS1 Mediabunny module provides packet timestamps and paused `VideoSampleSink.getSample(F/25)`. The frame shown is the source sample covering that presentation time. Non-25fps/VFR inputs explicitly map seconds, repeating/skipping source samples as necessary. Native HTML video provides audio/playback; real-time playback remains subject to browser scheduling. Exact paused decode falls back to visibly labeled approximate native seeking when WebCodecs/source decode is unavailable. Final output timing is not claimed: video rendering does not exist in R1.

## Verification

Seven Node core tests pass: segmentation/untimed integrity, imported timing, SRT/VTT boundaries, hidden/untimed behavior, global/local inheritance, JSON recovery and invalid input rejection.

Actual Chromium 153, disposable profile, 390×844 phone viewport: video import; 75 encoded-frame/25fps fixture; explicit 30→25 time mapping; right-hand controls; 9:16 viewer ratio 0.562502; no horizontal page overflow; phrase import/global/local/reset; undo/redo; split/merge preserving outer boundaries; seek/select/frame steps; play/pause/resume; JSON file download/reopen with stable IDs. All five Tools/AspectLock/SxLock/PreviewLock navigation checks passed with zero page-script errors. Frame F25 was decoded and compared to independent FFmpeg frames: closest match is F25; source color equivalence was not established (RGB MAE 10.36 on synthetic high-chroma test pattern). This is a prototype check, not final preview/render color acceptance.

The two project attachments were inspected with FFprobe: `d45c304c031d3413f9199e6ce6555014.mp4` is H.264/AAC 720×1280 at25fps,122.8s; `952b5bdde69df2233c05af1b9c9c0bae.mp4` is HEVC/AAC1080×1920 at30fps,31.811s. No original was modified. These metadata inspections do not establish HEVC support on Android/browser.

Run core tests: `node --test tools-home/tools/caplock/tests/core.test.mjs`.
Run browser tests with a local HTTP server rooted at the repository and Playwright Chromium installed. `BROWSER_EXECUTABLE` and `PLAYWRIGHT_MODULE` override runtime paths. Generate fixtures with `python tools-home/tools/caplock/tests/make-fixtures.py` (3-second testsrc2 portrait H.264270×480 at25/30fps, AAC sine soundtrack on source25). The CapLock prototype workflow runs these checks in GitHub Actions. Browser test: `node tools-home/tools/caplock/tests/browser.cjs`. `LIVE_URL` selects deployed CapLock instead of localhost8765.

## Incomplete / acceptance gates

This is Phase A plus much of Phase B, not production-ready. No burned-in video exporter; no preview/export animation/placement parity or color/audio/frame-count acceptance. Cloud project write routes are implemented; authenticated phone save/reopen and cross-device draft recovery remain unverified. No alignment service, arbitrary timestamped JSON transcript dialect, multi-selection or independent entrance/exit animation parameters. SRT/VTT do not contain visual styles. Android hardware, owner cloud-library auth, pinch usability, codec coverage and full recovery under quota/storage failures remain to verify. No external save is reported without a real receipt.

Next: deterministic separate caption pass using the same caption layout/animation renderer for preview and output; copy original encoded audio when compatible; validate actual frames/audio/color/dimensions independently. Do not reuse MediaRecorder wall-clock capture or alter SxLock's existing engine. Verify the implemented project preservation through the existing authenticated production bridge on the owner’s phone, then physical Android acceptance.

## Shared studio direction

The owner now requires a project-centered studio and robust visual project picker; CapLock/AspectLock are specialized modules. Read [STUDIO_DIRECTION.md](../studio/STUDIO_DIRECTION.md). Shell and unified picker are planned, not deployed by R6. Preserve general animation/graphic/audio ingress as well as caption placement.


