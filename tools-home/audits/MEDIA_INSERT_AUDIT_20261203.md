# GS media insertion audit — December 3, 2026

Audit ID: GS-MEDIA-INSERT-AUDIT-20261203. Baseline: `a975a2c6d618e707c4c02fa628071a35de11e312` on main. This is an internal engineering audit supporting GS00's owner-directed alignment; it does not take over numbered owners or the separate AspectLock repair.

## Finding and implementation direction

The requested common behavior is already partly implemented, but its entry points and timeline coverage disagree. CapLock is already the intended multipurpose composition editor: its own operating notes say “multiple independent caption, graphic and media placements,” and its standalone Toolbox places image, video and audio as independent editable clips. SxLock can also place all three types, but its main timeline paints only audio effects. AspectLock accepts one video overlay. CamLock's Insert creates a camera instruction. FrameLock's Insert creates blank correction frames. Changing picker filters alone would not make those engines into equivalent compositors.

Use the existing CapLock composition model and renderer as the shared media workspace. Extend common media selection and exact-source handoff around existing native tools. Retain their specialist jobs and recipes. Do not create another application with independent project storage, rewrite protected SxLock equipment, or put a broad approval gate in front of the owner's explicit instruction.

A specialist's **Insert media** must either place directly into its composition or open the shared composition with exact media and timeline context carried automatically. Its UI must identify when that workspace opens. A navigation link alone, a fresh blank editor, or asking Keyth to reselect/copy the media is incomplete integration.

## Common acceptance contract

1. Insert pauses and captures the current composition time once, opens the common media chooser, and offers Image, Video and Sound from device and available project assets. Opening/previewing/cancelling does not insert.
2. Every explicit placement receives a stable placement ID referencing the preserved original asset. Reusing an asset creates an independent placement. Originals and prior versions are not overwritten.
3. Every placement appears on the visible timeline and the editable insertion list, including muted video and disabled/hidden items. Type, name and IN/exclusive OUT are identifiable. Tapping an item edits that exact placement. A read-only timeline can seek; it must not silently retime items.
4. Type-appropriate controls use the same timing terms. Display source frame rate separately from composition frame rate. CapLock uses 25 fps; native cutters retain native frames. Map through seconds when crossing those clocks.
5. Preview, saved recipe, reopen, MP4/WebM and WAV where applicable agree on trim, rate, gain, fade boundaries, mute, loop and exclusive OUT.
6. Asset availability, browser draft, project download, rendered file, cloud save and verified backup are distinct states. Existing account routes, permissions and exact provider receipts remain applicable.

| Content | Shared controls | Additional controls | Controls to suppress |
| --- | --- | --- | --- |
| Image | Name, IN/OUT duration, enable/hide, remove, order | Position/size, rotation/mirror, opacity, supported background and picture fades | Audio, source audio diagnostics, playback speed and source-time trim |
| Video | Name, IN/OUT, source IN/OUT, speed, loop, enable/hide, remove, order | Picture geometry/background/opacity/fades; embedded sound mute/level/fades | Audio controls when conclusively no track; unsupported effects |
| Sound | Name, IN/OUT, source IN/OUT, speed, loop, enable, remove | Level, fades, mixer route where supported; explicit Trim/Fit OUT | Picture geometry, key/background, opacity, mirror/rotation |

Video overlays retain the established muted default; explicit sound enable recalls the last audible level. Sound files retain the audible default. No automatic normalization, ducking or source separation should be introduced without a separate explicit choice.

## Baseline inventory

“Timeline” below describes actual source behavior, not a claim that this audit exercised every tool interactively.

| Surface / observed version | Intended purpose | Baseline Insert/media behavior | Timeline/editability and alignment action |
| --- | --- | --- | --- |
| CapLock R38 | Multipurpose portrait composition, caption/graphic/media layers | Standalone Toolbox imports and places image/video/audio. Insert captures paused frame. Layer 0 initially requires a video. Studio/legacy entry uses the existing project path. | All placed clip types go to item matrix and list. Best shared composition base. Fix still-image audition, audio source-trim access, and type-specific controls. |
| SxLock R48 | Sound placement, microphone/camera recording and mix, with visual overlays | Toolbox accepts all three media types. + Effect opens sound-only picker. Images/video use visual placements; sound uses clips. | Main painted timeline loops only audio clips; visuals have a separate editable Toolbox list and influence extent. Add all placement types to timeline and a common Insert entry. Preserve recording, Scribe, existing gain routes and native export tests. |
| AspectLock R41 | Single overlay framing/keying against a bed | Video-only toolbox, one overlay. Shared visual insertion settings cover timing, source span, geometry, background, embedded audio and fades. | One overlay matrix/list. Independent renderer repair already owned by GS-A0-20261203T042514302Z-2IGZ73CP engineer/QC. Read-only here; integrate common media only after that exact repair is reconciled. |
| CamLock V1.7 | Touch-directed camera performance on source time | Insert means “Insert camera move”; source picker is video-only. No image/audio media layers. | Camera path is editable instructions, not a media-placement timeline. Preserve native Action. Add explicit Insert media through shared composition handoff; never imply raw-source handoff applies a recorded camera path. |
| Clipper R18 | Native-frame named video/caption cuts | Loads video; no media-composition Insert. Saves original-preserving independent cuts. Existing Next → CapLock can stage prepared cut projects. | Editable cut queue is a cutter, not overlapping composition tracks. Keep native IN/OUT; add exact selected-source/verified-cut Insert media handoff. Preserve cut project IDs/history and optional existing cloud handoff. |
| FrameLock / AnchorLock v1.4.11 | Frame inspection, trim, notes and correction plans | Insert frames creates black/green/transparent-style blank frames; not external-media insertion. Source video only. | Plan lists correction events. Retain named Insert frames. Add explicit Insert media handoff using original source or verified exported trim; do not claim correction plan is already rendered. |
| MotionLock v0.1.9 | Source-timed zoom/pan/B-roll plan | Video-only B-roll picker and event buttons. B-roll loops until next marked cut. No image or standalone sound insertion. | Editable cut sequence; JSON plan only, page explicitly says flatten-to-MP4 absent. Shared composition handoff may use source and exact playhead; preserve Z/B-roll plan separately and state unrendered status. |
| WavLock R1.8 | Precise reusable audio cuts | Audio-only source; named cut save/reopen. No layered media Insert. | Waveform, source selection and cuts remain audio workflow. Offer Insert media into shared composition with exact audio/trim when appropriate; do not turn picture controls into an audio-editor prerequisite. |
| Sound Scrubber R14.15 | Find, audition, rename, approve/reject sounds | Audio intake/approval ledger; approval makes sound available to SxLock/WavLock but deliberately does not insert. | Review queue, not a composition timeline. Add explicit Use/Insert handoff for selected approved sound if desired; approval alone must never create a placement. Existing managed deletion/storage semantics stay intact. |
| Audio Cue Mixer title v2.6; visible/settings v2.5 | Simple timed audio audition against video | Video bed plus native audio tracks (audio or MP4 sound); no picture layers. | Timed numeric track fields; no painted timeline or final media export. JSON cue plan only. Route general composition/mixing to existing composer/SxLock and correct version ambiguity; do not claim JSON export is rendered media. |
| PreviewLock cloud R34 | Review exact saved asset and Scribe/editor handoff | Saved/local video playback; editor links. Legacy index is separately R0.3. | Review player, not editable media composition. Add explicit Insert media handoff preserving current saved asset/playhead. Review approval must remain bound to exact finished file/version. |
| GS Studio R2 | Retain one project through native phases | Project-bound iframe adapters; rendering delegated. No general all-type Insert contract on shell. | Route Insert media to existing composition phase with same project ID/asset, await adapter acknowledgement, retain specialist snapshot. Do not create another shell. |
| Jokelet Assembly (no visible release/unique ID in page) | Sequence clean jokelets, image/video B-roll and outro | Add asset accepts image/video; audio-only file has no supported assembly route. B-roll placement is before first/after a jokelet. | Sequence/chapter list, image duration and original-preserving plan; real-time render separate. Hand off exact verified output or sequence recipe to composition. Do not infer seamless exact-frame export from real-time preview. |
| Media Library / Jokelet Wizard (no visible release/unique ID in page) | Browse reusable assets; combine voice/performance/reaction | Media libraries and fixed wizard stages; selected media identities separate from composer. | Not a freeform timeline. Offer selected exact asset to shared Insert. Preserve Wizard stage approvals and provider originals. |
| JokeLab R5 / Joke Reports | Exact wording, variants, canonical projects | Text/catalog workspace, not a media editor. | Keep project creation/asset discovery; route media editing to shared composition. No reason to manufacture a media timeline inside joke text editing. |
| Field Guide R1 | Fixed caption/timing/provider status reference | Reference/status UI | Keep frame cues and media editor link. No composition engine. |
| GS Command R7 runtime, manifest R6 | Registered coordination and receipts | Operations board, not media editing | Preserve owner/session/schedule rules. Media Insert does not apply to board messages. |
| Drive Manager R1 | Browse/save/rename/move actual files | File management, not media editing | File selections can feed shared picker through authorized route; do not add a timeline to file management. |
| Fax Desk R5 | Fax packets and delivery receipts | Document transmission | Outside media-editing Insert scope; no change. |
| Jet Standby v1.0.1 | Recording readiness / screen wake lock | Utility | Outside composition scope; no change. |
| Vitals Tracker, Angel Code, Birthday Code | Health records / calculators linked from hub | Non-media utilities | Outside composition scope; preserve. |

## Demonstrated source gaps

| ID / severity | Evidence at baseline | Consequence / fix |
| --- | --- | --- |
| INS-001 / high | `sxlock/sxlock.js:568–572`: duration includes `visualLayer.outlet()`, but timeline paint iterates `clips.forEach` only. `toolbox.mjs:137–151` separately lists visuals. | A video/image can affect output without a corresponding timeline bar. Paint and expose selection for all placements, including mute/hidden status. |
| INS-002 / high | `sxlock/sxlock.js:523` wires + Effect to sound sheet; `toolbox.mjs:158–160` separately opens unrestricted toolbox. `aspectlock/index.html:113` accepts video only. | Identical “insert” expectations reach different media capabilities. One clearly labelled media entry is required; AspectLock change waits on active repair. |
| INS-003 / medium | `caplock/toolbox-ui.mjs:153–157` returns from image Preview with text only. `toolbox-media.mjs:5–7` image inspection returns no dimensions. | Still images do not receive a real audition, despite image placement support. Render image preview with its actual aspect/dimensions. |
| INS-004 / high | `caplock/caplock.mjs:465,470–471`: source trim button is video-only; manual Toolbox hides source trim numeric fields. `toolbox-core.mjs:39–44` fits source rate to OUT for all non-images. | Standalone audio lacks reachable source trim and changing OUT can unintentionally change its rate. Add audio trim and explicit Trim/Fit with clear defaults. |
| INS-005 / medium | `caplock/caplock.mjs:488,528–535` suppresses some audio picture controls, but remaining width/X/Y/opacity/rotation/loop groups are shared broadly. | Show only meaningful settings for selected content and keep every supported control reachable. Independently recheck exact resulting UI. |
| INS-006 / high | `shared/tool-bridge.js` explicitly exports notes/settings, not media. `shared/caplock-launch.js` is navigation only. | Existing links cannot satisfy automatic media insertion. Add source-bound, acknowledged handoff with Blob/File bytes; no manual copy/reselect or cloud setup prerequisite. |
| INS-007 / medium | `tools-manifest.json` lists CapLock R34, SxLock R43, AspectLock R37, FrameLock1.4.10, Sound Scrubber R14.12; live/source are newer. Source hub has still older tool descriptions/versions. | Audit, cache and support may open/describe wrong release. Synchronize both manifests, registry and actual editable/deployed hub for shipped changes. |
| INS-008 / medium | `mixer/index.html:1,9,11` uses title2.6, visible2.5 and settings2.5; Assembly/Factory lack visible tool ID/release. | Fix identity/version drift when those surfaces change; do not describe them as current unified editors. |

These findings are code-established behavior/capability gaps. Source inspection alone does not establish the root cause of Keyth's latest subjective mixing issue. A separate SxLock engineer must reproduce actual preview/export gain behavior, with exact levels and known-time audible fixtures.

## Integration map and recovery requirements

- **Composition-native:** CapLock directly consumes Image/Video/Sound into its existing schema and renderer. SxLock directly consumes its native sound/visual placement routes; retain its schema and audio recorder.
- **Existing Studio projects:** use `studio/adapter.mjs` and `core.mjs` phase checkpoint/acknowledgement rather than creating another project. Asset must remain bound to the same project and source fingerprint.
- **Local specialist source:** stage exact File/Blob, display name, fingerprint/bytes, source/tool identity, native clock, current seconds and specialist snapshot into a same-origin recoverable handoff. Open a unique composition entry, verify readback before acceptance, map seconds to composition F/25, and keep source snapshot separate. Preserve any existing open edit; a new handoff must not replace unrelated current work.
- **Existing shared helpers:** `video-project.mjs` and `cut-jokelets.mjs` offer verified cloud whole-video/cut staging but impose cloud authentication, 40MB and frame-zero assumptions. Reuse for their existing scope; do not make them prerequisites for local Insert.
- **Render preservation:** CamLock's recorded path, MotionLock plan and FrameLock correction plan are not baked into raw source. Use the existing verified render if effects must precede new media, or explicitly carry the unrendered native plan for later application. Never silently substitute an untreated original for treated output.
- **AspectLock:** existing owner engineer/QC must first return exact repaired head/render receipt. This audit leaves its implementation untouched. Future common picker/placement migration is a separately coordinated integration step, not an ownership transfer.

No workflow schedules, workers, credentials, media originals, cloud files, provider jobs or publication settings were changed by this audit.

## Verification performed by this audit

- Read mandatory repository entry points, master plan, applicable app operating notes, tool registry, both tool manifests, Studio master handoff and actual source routes.
- Fresh public HTTP reads of 19 live tool routes succeeded with status200 on December3. Titles matched the versions in the inventory; this checks route/identity only, not media editing, account authentication or export correctness.
- Baseline inventory and read receipts are retained in `MEDIA_INSERT_INVENTORY_20261203.json`.
- At baseline inventory completion no full browser/media render suite had been executed by the inventory author. The subsequently assigned adapter implementation checks below are separately scoped. Creator and independent reviewer must report their exact candidate hashes, tests, exports and phone-width behavior separately. Physical Android playback and latest production project recovery are not verified here.

## Release acceptance required for the alignment

Use a portrait source with identifiable frame/audio markers, one transparent image, one alpha WebM with sound and one standalone sound. Insert each at different nonzero times, reuse an asset, edit each independently, mute/disable/re-enable, and save/reopen. Verify visible timeline occupancy, type-correct settings, exact source hashes, IN/exclusive OUT, trim/rate/fades, end beyond bed, first/final frames, audio channels and preview/export agreement. Check320/390/430px and existing Studio/Clipper/native SxLock regressions for affected paths. Restore a prior saved project without data loss. Keep local, CI, deployment and phone/cloud evidence separate.

The independent reviewer should recheck any corrected version and return routine defects to the creator. Record which specialist handoffs are implemented and tested, which are planned, and the AspectLock maintenance dependency before presenting a universal-completion claim.


## Additional source adapters — local candidate

After the baseline audit, GS00 assigned this support agent only the Mixer and Jokelet surfaces for implementation. Audio Cue Mixer is now v2.7 with consistent visible/settings identity and GS-TOOL-MIXER. Jokelet Assembly R1 (GS-TOOL-JOKELET-ASSEMBLY) and Media Library/Jokelet Wizard R1 (GS-TOOL-FACTORY) expose Insert media in their header and/or exact asset card. The shared handoff carries captured source bytes/hash/time and a sanitized native checkpoint. Library approval and fixed Wizard stages are unchanged. A raw source is labelled as such, and an actual in-memory current render is a separate choice. No render is initiated by Insert.

Five focused Node checks passed for source immutability, missing-media failure, sanitized checkpoint privacy, rendered/source distinction and filename identity. Five native browser checks passed for real Mixer audio, Assembly video, and Factory image/audio handoffs, exact staged SHA-256, captured Mixer .8s, unchanged native levels/approvals/selection, and a 320px Factory layout. The five native checks were rerun after independent per-handoff draft namespaces were introduced: each destination read its declared draft key, saved the matching source hash, and left an existing ordinary composition draft byte-for-byte unchanged. The test accepts the CI Playwright/browser overrides. No application errors occurred. This does not establish physical Android, native completed-render handoff, deployment or cloud acceptance. Exact candidate file hashes and evidence are in [MEDIA_INSERT_R1.json](../tools/jokelets/MEDIA_INSERT_R1.json). Independent review remains with GS00's separate reviewer.

## Independent candidate acceptance

The independent reviewer passed the final application candidate and bound 38 application-source SHA-256 values in [the QC receipt](qc/MEDIA_INSERT_QC_20261203.json). [The review](qc/MEDIA_INSERT_QC_20261203.md) records real mixed-media, image-first and sound-first MP4 outputs, precise delayed-soundtrack mixing, selected WAV derivative and native-30fps cut handoffs, isolated draft/reload preservation, actual Assembly completed-render transfer and phone-width crops. Routine map-selection and reload defects were returned to the creators and independently rechecked. Factory's completed-render route, physical-device listening and production cloud writes remain unverified; actual cloud-project and Studio behavior is separately covered by authenticated fixtures.

Hosted CI on initial implementation commit `ab44a1c2d07c4e182b97b72ca2a577885e713696` exposed old test interactions and a prefix assertion that need updating for the typed Toolbox and asynchronous placement. These failures are retained in the release record; they are not a successful release check. Root owns the corrected-head CI, deployment and live acceptance. AspectLock integration remains the existing repair owner's dependency in [the exact handoff](ASPECTLOCK_MEDIA_INSERT_HANDOFF_20261203.json).

## Completed-repair reconciliation and final AspectLock adapter

The separate AspectLock engineer/reviewer completed and released R42 at `5a8ae19bf68cf829017bfd3191ef5919bafafe73`, recorded COMPLETE by its owner at 16:40:02 UTC. That repair is preserved in the all-tools merge `f422`. Under the original all-tools authorization, a separate R43 adapter adds the same shared Insert media route after the repair: exact original bed or overlay, current clock, full reversible R33 checkpoint, independent composition draft. Native video overlay insertion is labeled Overlay; its function and geometry remain intact. No stale completed render is offered. Independent QC passed both actual source handoffs and actual R42 positive-PTS/alpha/exclusive-OUT renders with the protected engine bytes unchanged. The metadata-ready overlay gate was corrected after testing the handoff immediately after native Render. See the R43 receipt and independent report; final R43 CI/deployment remains separately recorded.
