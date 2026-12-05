## Audio Mixer v3.0 — manual progression and passage mixing, December4,2026

Owner explicitly directs the existing dedicated Audio Mixer upgrade. Automatic speech-triggered ducking defaults OFF; fixed passage reductions include narration pauses. Independent role/layer masters multiply rather than rewrite progression. Adjustable ramp/ease durations, source trim/rate, live Now gain, nearby playback, browser recovery, portable recipes and one-button WAV/MP4 rendering extend v2.8. Reuses unchanged SxLock mix-cue scheduling, clip fades, PTS-preserving source decode and existing export engine. No protected SxLock source or original production media changed. Baseline/rollback fbe939b9; retain v3 recipes and originals. See [operation](mixer/README.md); exact validation/deployment evidence is recorded in mixer/review/. Source numerical checks6passed. Independent current Chromium execution passed16 actual audio/control/recovery/race/export checks and5 existing original-source insertion checks, job145524449052/run47472586652, candidatecea6d629. SxLock PR47472165908, CapLock47472165913 and Command47472165912 passed; latest actual ClipLock push47472586531 passed. Earlier ClipLock exported-cut identity failures are retained as prior flaky-check evidence; no production cutter source was changed. Physical Android, subjective listening and verified cloud save are not claimed. Live deployment is recorded separately in the release receipt.

## December 3 — SxLock R51 / Audio Mixer 2.8 duration and level repair

Owner reports unknown OUT duration, remote playback controls, unclear channel labels and a bed level that fails to reduce playback. Branch `gs-sx-mixer-20261204`, baseline/rollback `e7159c64b25ed6e7aae9cba5f136e9594a491c29`. Show exact video/source seconds and same-rate end trim beside timing; add local mix/selection playback. SxLock masters now scale complete cue envelopes. Optional cueBase/visualCues preserve old saved sound on migration; enabled new insertion-video sound follows the added channel in preview/WAV/MP4. Original recording/media, song source ranges, Scribe, schemas and existing owners remain. Independent source/native audio/export/recovery/mobile review and exact CI/deployment evidence follow in [R51 release receipt](../audits/SXLOCK_MIXER_R51_RELEASE_20261203.json). Physical phone validation remains separate.

## December 3 — SxLock R50 music underlay selection

Owner-directed branch `sxlock-song-trim-r50-20261203`, base/rollback `69fee155d70db2e4d0909bf5f0d71fbf703c027a`. Native insertion card adds source seeking/marks, source versus selected-section audition, blank-OUT natural-end recovery and Trim to video end at the existing rate. Earlier trims, independent placements, saved SxLock-1.0 projects, recording, Scribe, R49 mixed-WAV alignment and default MP4 engine are retained. Independent exact-candidate/browser/export/mobile/recovery review and protected regressions are required before release. Actual source/CI/deployment receipts and limits: [SONG_SECTION_R50.json](sxlock/SONG_SECTION_R50.json). Production song/video are not replaced by synthetic verification fixtures.

## R43 final shared Insert adapter — December 3, 2026

The all-tools alignment's first release is deployed at `f42243855137eb802033b644198ffa2432a506ba` after all six PR checks and independent review passed. Pages `47154725131` succeeded; fresh live browser verified CapLock R39/SxLock R49/Tools R6 and all 38 reviewed live files matched source hashes. Its detailed receipt is [MEDIA_INSERT_RELEASE_20261203.json](../audits/MEDIA_INSERT_RELEASE_20261203.json).

The existing AspectLock team separately completed R42 (`5a8ae19b`) with real-render independent QC before that merge. The final R43 alignment now adds an explicit shared Insert media route for original bed/overlay plus a complete R33 checkpoint; native video-overlay controls remain under Overlay. Separate engineer/reviewer passed actual post-render byte/time/recipe handoffs, positive-PTS, alpha-tail and exclusive-OUT rendering, and fixed the metadata-only source availability gate. Export/composition/media-source/toolbox/CSS and pinned vendors stay byte-identical to R42. R43 merged as `0d24a37b4658d3c62ae4851ed24088f6c0e4f2c5`; all final-head checks passed, Pages `47162074554` succeeded, and independent live browser/actual decoded-output review passed. Fresh public bytes matched all 45 reviewed/protected files. [Live R43 acceptance](../audits/qc/LIVE_ASPECTLOCK_R43_20261203.json). [R43 source receipt](aspectlock/MEDIA_INSERT_R43.json) · [independent QC](../audits/qc/ASPECTLOCK_R43_QC_20261203.json).

## December 3, 2026 — initial universal media insertion checkpoint (superseded by verified release above)

Candidate implementation and independent review are complete. [Integrated release evidence](../audits/MEDIA_INSERT_RELEASE_20261203.json) indexes exact per-tool receipts and [the source-hash-bound independent QC](../audits/qc/MEDIA_INSERT_QC_20261203.md). Initial hosted checks retained old direct-Insert test assumptions and exposed one cloud-caption initializer regression; the existing handler was restored and the complete caption-to-Sx production route independently passed. Final hosted checks and actual Pages/live acceptance remain separate required results. AspectLock's existing repair ownership and original media remain preserved.


Owner directed all-tools image/video/sound Insert alignment, editable timeline placements and careful SxLock mixing repair, with temporary engineering and independent QC. Baseline main `a975a2c6d618e707c4c02fa628071a35de11e312`; isolated branch `gs-media-alignment-20261203`. Follow [the insertion contract](../shared/MEDIA_INSERT_CONTRACT.md) and [the dated capability audit](../audits/MEDIA_INSERT_AUDIT_20261203.md).

The audit established that CapLock R38 and SxLock R48 already contain all-three placement engines. Initial demonstrated gaps: SxLock's Insert routing and omitted visual timeline entries; CapLock's still preview/geometry and type-specific property access; specialist media handoff is missing. A real delayed-soundtrack fixture reproduces a 978 ms early mixed-WAV bed from `decodeAudioData`; finished-video decoding retains packet timestamps. Creator fixes and independent output verification are in progress. AspectLock remains with its separate active repair engineer and reviewer; no competing source change is authorized by this entry.

This checkpoint records authorized work and a measured baseline, not a completed release. Preserve SxLock R24 equipment, previous projects and all original media; no new worker, schedule, provider generation, cloud media write or paid infrastructure. Append actual candidate, checks, independent QC and deployed receipts below before reporting completion.

## Sound Scrubber R14.15 — Table to Farm review batch

Owner-requested 70-item review slate, ten per category: turkey calls, single axe/cleaver-style wood chops, egg-timer dings, fluttering bird wings, pitter-patter footsteps, sighs and quick comedy scores. Audio source files were downloaded, decoded and SHA-256 checked before publishing. FSD50K archive entries were additionally checked against their archive byte counts and CRCs. Attribution and license data are retained on each row; Commons and Freesound recordings are identified as source recordings. Music previews stop at eight seconds, while explicit approval downloads the complete original. No row is pre-approved. The Table to Farm batch opts into a device download after approval while retaining the existing browser library and Drive queue behavior.

42 existing Sound Scrubber frontend state checks pass. Deployment and live batch loading are pending. Rollback: remove the R14.15 opt-in download code and batch intake JSON; preserve any owner-approved library assets.

## R38 — phone green-screen transparency

The owner reported an opaque green phone screen over a scrolling card. The sampler previously looked only at frame edges, failed on the surrounding room, and retained the default blue key. Explicit Transparent and Sample clip now detect a substantial connected flat green/blue patch inside the frame. Ordinary imports retain the established edge-only detection. Green screen and Blue screen controls repair an existing wrong key directly; they set background opacity to 0% and retain layer opacity, geometry, timing and source files. The existing per-frame alpha compositor keeps the finger above the card in both preview and MP4 export.

Source baseline/rollback: `5562cc9c1cf4b971b5d2f4cfded2181d21cba37c`. Saved project schema is unchanged. Recover the existing edit with `recover=local`, then reconnect original files if needed. No source generation or new paid render is required. Local checks: 14 background/project checks passed, plus module syntax. See `SCREEN_BACKGROUND_R38.json` for source, recovery and verification evidence. Physical Android and the owner's actual source video remain unverified until the owner opens the revised tool.

Release verified: code `5f6284bf6e559debe2d931cf0614b3e70f09bad9`; branch CapLock45152247185 (73 code checks and full browser media/export/recovery suite), Studio45152247254 and ClipLock45152247164 passed. Pages45152759707 succeeded. The actual published R38 default Layer 0 workflow detected the internal green screen, applied Green screen at 0% background opacity, and completed an MP4 download. Independent FFprobe verified 180×320, 25 video frames at 25 fps and an audio track; decoded screen/finger/camera/room pixels matched the expected composite. Main Studio45152759940 and ClipLock45152760021 passed; the repeated main CapLock45152760180 job was still installing packages at this record. Physical Android and the owner's actual footage remain unverified. No paid service or production media was changed.


## SxLock R47 — restore direct Scribe access

Owner request: restore the important Scribe tool and compare it with the other editors. The shared editors expose a named Scribe button; native SxLock had moved its section into a hidden dock and collapsed it on every reload. A permanent gold Scribe button now opens the original editor below the player. Preserve frame marks, Clear/Copy, History and handoff controls, existing saved notes, and source-bound projects. Remember Scribe's visibility; legacy dock preferences reopen Scribe. Other modules remain collapsed on launch.

Branch `sxlock-r47-restore-scribe`, baseline/rollback `c6729268a8ea4344d5ecdbb97d326eba777832c3`. Five local duration/mix checks and JavaScript syntax checks passed. The browser preview verified named access, 320px primary actions, exact F169 / 6.760s marking, Copy, native Pause, source-bound reload, History recovery and reopening from Mixer. Branch `23b267e122730e1da419691c82300ab68e89c379` passed SxLock media regression 45122550168 (113 Node checks, media exports and phone/dock/recovery regression), Studio 45122550281 and ClipLock 45122550250. The first added reload assertion ran before asynchronous recovery; its corrected wait passed. Deployed code `dfb07308502d35372935c38b4206a3d56558a7fa`; Pages 45122946670 succeeded. The actual public R47 page reopened the old hidden Scribe dock visibly, kept its named button after Hide, reopened it directly and retained the open panel after reload. Physical Android and authenticated cloud sync were not performed. [Release receipt](sxlock/SCRIBE_RESTORE_R47.json). Preserve original media, projects and Scribe records on rollback.

## Drive Manager R1 — direct Drive access from Vitals and Tools

Owner requested one accessible file manager after repeated missing/trashed-folder links. The existing Render service serves a phone-friendly Drive browser with current paths, whole-Drive search, sort, pinned folders, explicit file changes, resumable uploads and original-folder restoration. The existing Google client receives a separate full-Drive offline grant; encrypted HttpOnly credentials survive service restarts and refresh access without routine logins. Google consent remains required for the broader permission. No new service or plan is introduced. Sound, video, source assets and existing OAuth flows are preserved.

All 108 service tests pass, including nine focused Drive provider-fixture tests. Browser fixture checks passed for inherited Trash restoration, original IDs, report renaming, connection retention on reload and a 390px phone layout. The owner's live Google grant remains a separate verification step. [Operation and rollback](drive-manager/README.md). Source baseline `215c8adbdaf5248d862236c00044c84206ff0ba5`.

## Sound Scrubber R14.14 — clear during an active decision

The owner's R14.13 screenshot showed 931 candidates and “Finish the current recording or decision, then clear all.” That guard blocked clearing whenever an approval, deletion or playback capture was unfinished. R14.14 removes the guard. Clear all cancels unfinished approvals and capture immediately, empties the decision slate and removes its audio/metadata without a history or blacklist. Completed library approvals and already-started managed cloud cleanup remain in their existing workflows.

Late source downloads, capture decoding, interrupted-save lookups and approval callbacks cannot repopulate the slate, overwrite the new decision, release a newer operation's lock or write cleared audio back into the cache. Recording cancellation releases its tracks; its old completion cannot interrupt a new capture. SxLock, WavLock, cloud endpoints and source catalogs are unchanged.

42 frontend state tests pass, including slow approvals completing successfully or failing after Clear, reusing the same ID for a new decision, a stuck cloud deletion alongside 1,000 candidates, active recording cancellation, late audio decoding and interrupted-save recovery after clearing. Full page-script syntax and diff checks pass. Browser and deployment verification are recorded separately. Rollback: revert this release's source changes while retaining approved library audio; cleared candidates have no recovery archive.


R14.14 deployment verified: code `2093339c24725a7462e2dcf45ac080520237e773`; Pages `44186364999`, Studio `44186367007` and ClipLock `44186367115` all succeeded. A disposable browser fixture using the shipped script held one approval and one managed deletion open at once: Clear all removed the 1,000 candidates immediately, kept zero visible rows, and ignored the released old approval. No provider request was sent by that fixture. The actual published R14.14 then loaded 1,000 candidates, cleared to zero and reloaded with zero rows. A live-page inspection timeout was recovered with a fresh tab. Physical Android and live provider deletion are not claimed. Rollback source baseline: `fb90b7678d2bebdf0df15f060278c30b1d972790`; keep approved library audio.

## Sound Scrubber R14.13 — clear the decision slate

**Clear all** deletes every undecided candidate and current search result, including filtered and unrendered rows. It removes their browser audio, captured originals, metadata and old rejection IDs. There is no archive, undo snapshot, deletion list or search ban. Clear stops playback, resets the search/filter controls and cancels old search/intake responses so they cannot refill the slate. An explicit new search or batch load may find those sounds again.

Approved sounds leave review immediately and stay in the reusable audio libraries. The approved-count banner and lingering approved filename are removed. Audio backup controls live inside the collapsed Search scope & licensing section. Existing library approvals and unfinished save/delete transactions remain available to their existing background workflows; Clear all creates no cloud deletion job.

36 frontend state checks passed, including a 1,000-candidate clear, cached/orphan audio cleanup, no retained candidate history, reload, rediscovery, old-response cancellation and approval disappearance. The actual browser preview loaded 1,000 candidates, filtered them out, cleared the whole slate and reloaded at zero. Physical Android and authenticated provider operations are not claimed. Baseline/rollback: `2db992d6d8ce06be60b4bc815c12d15b2d07ec4b`; source rollback must retain approved audio/library records. A software rollback cannot restore cleared candidates.

Deployment verified November 17, 2026: code `4c407e31d4a75f1898830149ef38157453bffcbf`; GitHub Pages run `44162443866` succeeded, as did Studio `44162445396` and ClipLock `44162445437`. The published R14.13 loaded 1,000 candidates, cleared to zero, retained zero after reload, returned fresh Commons search results, and cleared those results and the search field again. The public page was left empty with Clear all visible. This is browser verification; no physical-phone or authenticated cloud deletion was performed.

## WavLock R1.8 — waveform editor and saved clips

The audio editor uses a short, full-width waveform with its controls below. Pinch to zoom, drag the zoomed view to pan, tap to seek, and use Fit to see the whole source. Open audio file sits in the empty bed. Pull down or tap the grip to show the hidden file picker. Shared Scribe opens below the player.

Save WAV downloads the audio range and keeps a named cut on the device. Tap its name to edit IN/OUT, use Play to audition the cut, or rename it inline. Update WAV replaces the selected cut. New cut starts a separate selection. On reload the list can reopen the stored source. The phone browser check covers the picker, pinch and pan, clip export and edit, reload, playback and shared Scribe recovery. Rollback revision `71c1c97fbd39861078d31a3b0b3e2e340789132a`. Keep original audio, WAV downloads, saved cuts and Scribe history during rollback.

## WavLock R1.7 — device audio and shared Scribe

Open audio file is the first action. Approved effects open on demand with search, preview and Use. Name each IN/OUT selection and download it as a WAV. Shared Scribe keeps Clear, Copy, Mark time and History. A mark can record the paused time, active range and clip name. Restoring that note can restore the audio position and range for the open source.

The compact-player browser check covers the top picker, two WAV downloads and shared History recovery after reload. Rollback revision `6580889048d17a035c457ba8a24303d4bae315ee`. Retain the source, WAV downloads and Scribe history during rollback.

## Sound Scrubber R14.12 and SxLock R41 — Drive saves and direct renaming

## SxLock R46 audio fades and mix cues

Add per-insertion fades and editable Video audio and Effects cues from the playhead. Preview and export use the same timeline gain. Scribe keeps its primary actions below the note field across the video tools. For the specification, see [production issue #42](https://github.com/keythjyles/Vitals-Tracker-v1.0/issues/42). Rollback revision `3e5b257c2601c453747bb7891087762d5958d213`.


In Sound Scrubber, tap the filename to rename a candidate before deciding. Play toggles playback. The compact red REC button captures playback, names the WAV from the chosen filename and approves it in the same action. Approval keeps the audio on this browser, removes the row from review and publishes it to the SxLock and WavLock libraries. A failed capture leaves the decision available.

New approvals save directly to the existing Google Drive Sound Effects folder. Connect Google Drive grants file access to that folder and starts any queued saves. The service verifies Drive file identity, byte count and SHA-256. A Drive failure keeps the approved local audio and exposes a retry outside the review rows. The older Dropbox library and mirror continue to serve legacy records.

In SxLock, tap any sound name in Search, Sound library, Toolbox, Recordings or the audition and insertion panel. The new name is saved by sound ID on the device, with recovered and imported recordings also updated in IndexedDB. Older project placements continue to resolve by ID. A rename can be made while auditioning and preserves the open insertion draft.

Release baseline `10e8a4fd213e02162fb84cbc4c364d317b2e9933`. [Approval and Drive connection](sound-scrubber/AUDIO_SAVE.md).

## CapLock R31 and Tools R2 — device files and export audit

CapLock opens local video through the native device picker. Layer 0 appears in the source readout. Local toolbox media is kept with the browser draft; the existing project JSON and reconnect routes can recover older work. Cloud projects list folder metadata on demand, and open the chosen project or assets separately. Studio links to standalone CapLock for a device-only edit.

The Tools directory now presents one main entry per tool. The [tools and media export audit](../TOOL_REGISTRY.md) records each tool’s purpose, the actual preview and export methods, the SxLock interaction reference, and where the GS1 color repair and AAC timing correction are exercised. Rollback baseline is `0f0e4a11cc44b754160a8309cf52f08d34c6f816`. Device media and draft records are retained on rollback.

## SxLock R40 and Sound Scrubber R14.11 — project Toolbox and sound intake

SxLock starts with the modules collapsed and the player docked. Pulling down from the source grip opens project controls. Start toggles playback and Pause keeps the current position. At the end of the composition, Start returns to zero. Scribe keeps Mark frame and a More menu below the note. Insertion arrows follow timeline order.

Toolbox links recording and project assets to the current edit. Standalone drafts use the verified IndexedDB project snapshot on reload. The Studio sound checkpoint carries toolbox references alongside the existing bed and sound references. Audio cues remain reusable. Caption animations, video clips, images and camera layers can be overlaid or appended at the project end. Camera capture uses a muted bed and stores the raw camera video as a separate layer. Save Rec opens the latest recording's naming and raw download controls. Browser recovery and an explicit cloud project checkpoint have separate save states.

Sound Scrubber R14.11 adds the [1,000-candidate manifest](sound-scrubber/intake/SX-INTAKE-20261114-1000.json). It has 565 human reactions, 129 medical sounds, and 306 weather sounds. The first 12 are Chapter 3 gasp picks. No intake items were approved. The existing Commons search and verified Dropbox approval path remain active. A picker approval uses the same review ledger and adds that sound to the calling SxLock Toolbox. Placement is explicit. Freesound Dataset WAVs are fetched by range and checked against their archive CRC; their individual credits apply. The direct-download CC0 files and designed effects carry their source and type.

Rollback baseline is `14bd7cdec69fc3cec5ca6affbcd298f6e4f2be8e`. Keep existing project and audio stores. Desktop Chromium tests use phone-sized viewports and fixture approvals/capture. Owner phone and authenticated cloud approval still require real use.

## SxLock R39 — visible Scribe cursor

The focused Scribe box has a gold outline and a blinking gold insertion cursor. Browsers that support cursor shape display a block. The browser's reduced-motion preference keeps the cursor steady where its blink can be controlled.

The phone-sized browser check covers the insertion point, both blink phases, typing, focus loss, and reduced motion in Scribe. The previous release is `10aad045e2f5b61f48c24b1da3a9fbe0cddc9372`.

## SxLock R38 — player dock toggle

SxLock opens with the player docked. Its pull-down contains one toggle. Undock player lets the player and its attached section scroll with the page. Dock player pins them again.

The phone regression checks both states, scrolling a docked Sound library in the page flow, and the docked default on reload. The previous release is `245cff9c8e3bbe4a604278b62efc7da141089757`.

## SxLock R37 — docked Scribe placement

The docked note box starts directly below the player. Hide and Undock sit beneath the Scribe actions. Undocking returns the normal Scribe header and Dock button to the original section.

The phone regression checks the note box and control positions, hides and reopens Scribe, and switches docks. The previous release is `e27663c54ae24500b3d9dbca49211a07a08e272e`.

## SxLock R36 — section docking and preview framing

Sound library, Insertions, Mixer, Scribe, Video, and Save and export can dock below the player one at a time. The panel can fold under Docked, and Undock returns it to its original position. The selected dock is a browser preference. The player fills the available width. Pinch, pan, Fit, Fill, and the height grip adjust preview framing. Playback uses its transport controls.

The phone-sized regression checks the player edges, all dockable panels, dock recovery across reload, landscape pinch and drag, height controls, and continued playback during picture gestures. Media regressions compare the exported picture and audio to the source. Rollback baseline is `f3b079849ddd4d2cb9cdedfc9ba58e40a140b7e5`. Preserve project and Scribe records during rollback.

## SxLock R35 — restore module order and tidy controls

On phones, Scribe is a collapsible panel after Mixer and before Save and export. It scrolls with the page. Its six actions use two aligned rows, with Mark frame below the text box. The footer has Library only and Tools. Tools opens a list of production links. The microphone controls read Stop rec and Save take.

The regression checks module order, Scribe layout at 320px, the Tools menu, and note recovery after Clear and reload. Rollback baseline is `a53a3f97db9c321f81927a44b8e9980b9e7391ba`. Keep Scribe history and project data during rollback.

## SxLock R34 — mobile transport and Scribe history

Start sits above recording and transport controls and returns to frame zero paused. Stop holds the current frame. The player shows the source name, playhead and frame directly above Scribe. The source drawer contains the tool identity. The tool navigation is at the page bottom.

Scribe retains edited text and frame marks as append-only revisions. Clear archives the active note and History restores it. Shared revisions use the authenticated PreviewLock Dropbox bridge. The browser queues local writes and migrates surviving project notes. Google sign-in grants access to Scribe history on a fresh device. The R34 contract is in the [SxLock README](sxlock/README.md).

Verification covers phone-sized layout, reload and restore, Stop and Start, audio imports, the media export matrix, and backend storage conflict and authentication tests. Rollback baseline is `779a4387258104335c83ae5d8f6899506f625cc1`. Retain the Dropbox Scribe records and browser storage during rollback.

## SxLock R33 — mixed MP4 audio timing

The R32 phone report reached post-export audio duration validation. The Blue Angels source has 1,064 picture frames at 30 fps and a 35.467 s picture timeline. With that source, a test encoder that added three AAC packets reproduced the rejection at 35.541 s. The bundled AAC encoder produced a validated 35.477 s audio end with the original picture packets. Its 1,024-sample priming adjustment keeps the mix aligned at the start.

SxLock now selects the bundled AAC encoder when it encodes an MP4 soundtrack. Duration validation reports both measured and expected end times when it rejects a file. The browser regression exercises the real export and download on a generated 1,064-frame fixture with device AAC advertised. It verifies packet-identical picture and measures the soundtrack against the source at six points.

Runtime fix `f52608caf513baed21f2d63c325cf66aa19e32f1`. Physical Android and the owner's current mix remain to be verified. Revert the R33 release to return to baseline `cab9950ee299910027d489c59f66384ab031e2e4`. Keep the project backup, original video and sound files.

## SxLock R32 — phone sound import

The shared player moved the file input out of **Import sounds** and into the closed source drawer in R31. The disclosure now shows **Choose audio files**, which opens the system picker. Imported files appear in **My sounds**. Use **Save and export → Save project** before switching versions to carry over an open edit.

Runtime fix `241427b6f10e4bc4137ce071d634e6eec540037b` in [PR #20](https://github.com/keythjyles/Vitals-Tracker-v1.0/pull/20). The branch [SxLock media regression](https://github.com/keythjyles/Vitals-Tracker-v1.0/actions/runs/42577917114) and [ClipLock cutter checks](https://github.com/keythjyles/Vitals-Tracker-v1.0/actions/runs/42577917232) passed. The touch test imported a WAV before and after loading video and verified the library entry and empty timeline. Physical Android testing remains open. To roll back, revert the R32 release changes and keep the browser project data and sound files.

## CapLock R30 and FrameLock v1.4.2

CapLock can prepend a Toolbox clip and move the existing edit together. The export regression covers audio at a shifted frame boundary. FrameLock separates preparing the named cut from downloading it and keeps the result under **Last trim** while the page is open. The phone-sized browser check downloads the prepared file and retries from **Last trim**. [CapLock workflow](caplock/README.md).

## CapLock R29 — first-play audio

CapLock local preview now follows the active media clock during audible playback. The delayed-start Toolbox regression checks for timeline jumps and seeks. The previous assembly release is commit `eb329fe6f9719aea41dc0ea8033f7f12abd8daeb`. [Workflow and verification](caplock/README.md).

## CapLock R28 — local layer assembly and trim

The initial local video is a Toolbox source and editable Layer 0. Native source trims are applied per placement. The shared encoder accepts an explicit CapLock canvas and composition duration so removing or replacing Layer 0 still permits a full-resolution export. SxLock uses the existing source-driven engine route. [Workflow and recovery](caplock/README.md).

## CapLock R26 — portrait preview crop

Owner direction: enlarging or moving an overlay must show only the portion inside the portrait output. The R9 preview allowed layers to paint into the monitor's side margins, although the exporter already clipped them. R26 clips the scene at its exact 9:16 bounds and uses the same black composition background as export. Layer dimensions/position, pinch and size controls, source bytes, timing, sound, toolbox reuse and saved projects remain unchanged. The enlarged layer remains editable within the portrait. SxLock, AspectLock and all media engines are unchanged.

The focused browser check resizes a layer beyond the portrait, confirms its full saved geometry remains, checks that the layer is visible inside but absent from both side margins, and retains existing gesture/recovery checks. No implementation-mirroring unit test or additional manual media walkthrough is added. Verification and deployment: [R26 receipt](caplock/PORTRAIT_CROP_R26.json). Rollback: `eef627ec5149ff04298282c7113702dde755140e`; keep source files, schema8 projects and browser recovery archives. Use `recover=local`, then Reconnect files to retain the current edit.

Code `ce55a808f7a014546b9751d3cab76ed0d1acb175` is deployed. All 64 Node checks and the focused crop/gesture/recovery browser check passed. A 370.84px layer kept its full geometry while the 159.75px portrait showed no layer in either side margin. Branch CapLock41599615588, ClipLock41599615535 and Studio41599615741 passed; main CapLock41599904020, ClipLock41599904031 and Studio41599903997 passed. Pages41599902765 succeeded. Live R26 initialized recovery and loaded the black portrait surface with computed overflow `clip`. No additional manual media walkthrough was repeated.

## CapLock R25 — composition end and source-sound diagnosis

Owner report: the goat has IN 251 / exclusive OUT 523 and Clip audio 70%, but the uploaded `18154.mp4` stops at the bed's 295 frames (11.8 seconds). The composition now ends at the greatest visible placed element OUT or the bed end, whichever is later. For this project that is 523 frames / 20.92 seconds, final visible frame 522. Preview, frame navigation and export share that extent. After bed EOF, hold its final picture and let its soundtrack end naturally; continue animation and sound placements through their OUT. IN/OUT editing, tempo, loop, current geometry and saved gains remain intact. No new source trim or automatic bed loop is introduced.

The uploaded flattened output has no meaningful extra goat signal in the surviving interval when compared with the prior bed export; that does not prove the original screen recording is silent. Its uncut original was not supplied or found. With sound enabled, element settings now inspect that connected original once and report absent audio, an actually silent track, unusually quiet audio or its first meaningful sound time. The existing percentage setting controls preview and export. Original file bytes remain intact.

This request authorizes the minimal optional compositor duration hook in the shared SxLock export engine. Only CapLock supplies it; default SxLock duration/audio routes, its interface and pinned vendors remain unchanged. Extending a CapLock composition uses the existing offline mix so the bed ends without repetition and later source sound is retained. The protected default engine regressions run for this change. AspectLock is unchanged. No paid generation, media upload, deletion or new project is required.

Schema8 is unchanged. Use the R25 `recover=local` link, then Reconnect files to attach the original bed and toolbox sources; do not choose a fresh bed through Files when preserving this edit. The user's placements, transforms, levels and recovery archives remain available. Local 64 Node checks and the focused browser/export regression passed: 30 output frames / 1.2 seconds from a 10-frame bed, real 70% source sound after bed EOF, zero repeated bed tone and matching final-bed pixels. Default SxLock media, ClipLock and Studio branch checks passed. Deployment receipts are recorded separately in [R25 verification](caplock/TIMELINE_TAIL_R25.json). Rollback: `577f5b310cf7d3c008404c7a4f35721a13d0b13c`; retain source files and schema8 projects.

Code `418c1c5401ffedd106fcd10136539e2aef69683b` is deployed. Main CapLock41593397112, SxLock41593397059, ClipLock41593396946 and Studio41593397083 passed; Pages41593396305 succeeded. Live R25 recovery initialized and retained an existing isolated-browser placement with no application-script error. The original goat recording and physical-phone sound remain unverified; the source-audio diagnostic reads that connected file on the owner device. No further manual playback walkthrough was repeated after the focused check passed.

## CapLock R24 — adjustable source-clip sound

Owner direction: imported video audio must remain available, muted by default, with a real level control for layering a goat at the end. R23 forced every video layer muted regardless of its saved volume, and the compositor ignored video-layer sound. R24 previews video/audio at each placement's saved gain and includes enabled embedded video sound in the existing bed mix. Video placements still start at 0%; original source bytes are retained. The bed remains at its existing level. Source IN, OUT, speed and loop also govern the source sound; preview disables pitch preservation to match the offline rate change. No separate extraction step is required.

Element settings now show Clip audio %, an exact 0–100 field and ±5% buttons with immediate preview/save updates. The project retains normalized fractional gain and schema8 compatibility. A known file with no audio track is identified in settings. Toolbox + Files also accepts sound files; these remain reusable with duration/timeline-frame information and start at their established audible sound-file default. Caption video defaults remain muted. Existing cuts, timing marks, framing and toolbox placement are preserved.

Enabled clip sound is decoded with the pinned media library, preserving sample timestamps, edit-list priming and gaps, then scheduled through the existing SxLock compositor hook. The protected SxLock/AspectLock engines are unchanged. An all-muted pass keeps the bed's existing audio-copy route; audible sources are mixed at the requested level without automatic normalization or ducking. No paid service or cloud upload is required. R24 module queries advance together.

Local 61 Node checks passed. The focused browser check exercises real video-source audio at mute, 25% and 50%, tempo/pitch mapping, exact placement boundaries, unchanged bed levels and standalone sound import. Browser/export/deployment results are recorded separately in [R24 verification](caplock/SOURCE_AUDIO_R24.json). Rollback: `46974967c76bdb1cdf5c79123f64b9195bf41696`; retain original media, schema8 projects and all saved clip levels. Upgrading through `recover=local` retains the project; Reconnect files restores its original bytes without starting an empty bed.

## CapLock R23 — bed framing and current-frame timing marks

Owner's `18146.mp4` retains 11.8 seconds, 295 video frames and its soundtrack, but the full-width picture is translated upward about 405 pixels with black below. This is lost picture framing, not half the timeline missing. The flattened export alone does not reveal the original saved bed-transform values. The discovered interaction allowed caption Move mode to carry into a bed touch and shift the bed. Manual focus changes now leave Move mode before editing the bed; deliberate Bed → Move and pinch remain available. Bed → Fit bed restores the complete centered source without changing any caption. The explicit `recover=local&fitBed=1` upgrade link archives the prior draft, restores its placements/toolbox, and fits only the bed. Reconnect original files after recovery; do not load a fresh bed through Files, which intentionally starts an empty workspace.

Element settings now expose Set IN here and Set OUT here beside their editable frame fields, plus the current bed frame. Opening manual settings preserves the paused bed playhead; Item start remains explicit. IN shifts OUT to preserve the current span; OUT fits the complete animation by changing its speed. These controls are outside the locked built-in-caption panel. No built-in captions are enabled. The reusable toolbox and schema8 data remain intact.

Solid-background previews process at most 540 pixels wide to reduce phone work; original media and full-resolution export remain intact. Release module queries advance together. Larger phrase groups, potentially three lines with a longer readable hold, are requested for a later animation pass; no new Gemini generation is initiated here. Protected SxLock/AspectLock engines and source videos are unchanged.

Validation adds an actual first/final exported-frame comparison against the complete nonuniform source picture, 75-frame/audio checks, retained caption recovery, bed-focus gesture isolation, current-frame marks and full-resolution export after a lighter preview. Local 58 Node checks passed; browser/deployment receipts are recorded separately in [R23 validation](caplock/FRAMING_R23.json). Rollback: `cb7750392d55de2bde838272bca8566c3d5ca8d2`; preserve original media, schema8 projects, caption timings and recovery archives.

## CapLock R22 — reusable bed toolbox, November 3, 2026

Owner correction: start fresh, choose the bed locally and play it to verify the picture before adding caption/animation files. The default standalone workspace now offers + Files and a reusable per-bed toolbox. Insert opens that toolbox; tapping a file creates an independent placement at the paused playhead. Used files change color and show a use count but remain insertable, even after a placement is deleted. New bed selection archives the previous editable browser draft, then starts with no inherited placements or toolbox files. Ordinary launch does not recover the wrong bed or contact cloud storage. Explicit saved-project links and Studio keep their established routes.

Each file shows its actual native video-frame count, source cadence and duration. Packet timing excludes audio-only tails. IN moves OUT by the same amount, preserving the current duration and speed. OUT stays editable and automatically adjusts speed to fit the complete animation into the chosen timeline span; speed edits adjust OUT. Source frames remain unchanged. Source trim controls are hidden in this simple manual flow. Background removal, independent position/size, compact player geometry and R21 Save video / Use as new bed remain available.

Schema8 preserves toolbox references/fingerprints and per-placement native frames/duration; versions1–7 migrate without timing or geometry edits. Source files remain separate from project JSON and can be reconnected; reconnect checks known toolbox SHA-256. Prior source media and exported passes are retained. Rollback: `186e224a0ed6e897b8052c97a15e1e3c550c64aa`; retain schema8 JSON and recovery archives. [R22 validation](caplock/TOOLBOX_R22.json). Local CapLock checks: 58 passed. Focused browser and deployment receipts are recorded separately. The owner will verify the intended bed and timing on their phone.

## CapLock R21 — local video passes, November 2, 2026

Owner correction: save the placed captions into a new video bed, then run CapLock over that video again to add any missing caption or animation. A missing first caption need not be merged back into the old queue. Save, recover & export now offers Save video / Resave video and Use as new bed. The existing compositor renders only placed/visible layers, keeps the complete bed and soundtrack, applies R20 background removal, and downloads a distinct MP4 pass. Resave reuses an unchanged completed output. Starting the next pass archives the editable previous workspace and clears its overlay list so rendered captions are not doubled.

No cloud project, upload or credentials are needed for a loaded local video. The original source and component files remain intact. Download project remains the separate editable JSON save. A key cache includes current media connections, so a different same-name file cannot reuse an old render. Cancellation retains edits; starting a pass requires a requested video download and a render matching the current edits.

For the owner's already-open R20 work, keep that tab open and download its project JSON before switching. The explicit R21 `?recover=local` link restores the saved draft; Reconnect files selects the original bed and caption files together by exact filename/size and preserves the six placements, timing, geometry and background settings. Unrelated selected files are not added as layers. Project JSON alone contains references, not video bytes. Normal unbound launch remains cloud-independent and does not auto-open an unrelated project.

R18 compact geometry, R19 named imports, R20 keying, source cuts, existing cloud/Studio routes and adjacent editing engines remain intact. Schema7 is unchanged. Rollback: `4fddec66cac0c0cec32d6c465315b60d23f3b64b`; retain all video downloads, source files, schema7 projects and recovery archives. Verification: [LOCAL_PASSES_R21.json](caplock/LOCAL_PASSES_R21.json). Local 78 Node checks passed; browser/export/deployment receipts are recorded separately.

## CapLock R20 — automatic caption background removal, November 2, 2026

Owner correction: caption/animation imports must remove a solid background inside CapLock, as AspectLock does. A separate transparent ZIP or external conversion is not a prerequisite. R20 follows AspectLock's scratch-canvas compositing approach, automatically samples a uniform solid edge color on visual imports and applies the same alpha operation during preview and the existing captioned-video export. Genuine alpha input remains unchanged. Original bytes, cut marks, source cadence, bed soundtrack and editable placement are preserved. AspectLock itself is unchanged.

Caption background adjustments live inside each item's properties: remove on/off, sampled color, Auto-detect, tolerance and soft edge. The player retains R18's one-line header and short right rail. Local Files/Photos and named caption imports retain R19's cloud-independent workflow. A nonuniform or transparent border is not guessed to be a solid background; manual color controls remain available.

Project schema7 retains the key settings through drafts, JSON, undo/redo and cloud saves; versions1–6 migrate without changing existing timing/geometry. Older clients reject schema7 rather than discarding keys. The production recipe includes enabled background settings so changing a key invalidates a previous captioned output. Baseline/rollback: `771c5fb364f625ae60f050722688ede4718abff6`; preserve all schema7 JSON, source media, projects and recovery data on rollback. Verification: [CAPTION_BACKGROUND_R20.json](caplock/CAPTION_BACKGROUND_R20.json). Local 75 Node checks passed; browser/export/deployment acceptance is recorded separately.

## CapLock R19 — named caption file import, November 2, 2026

The device importer now accepts the owner's numbered descriptive names, including `1 why did test 1.mp4` through `7 slide test 1.mp4`, as well as numbered WebM and saved ALP components. Selection order does not matter: the leading component number determines the queue. Original filenames, media bytes, native cut marks, existing placements and the R18 compact/local workspace remain intact.

Import progress and errors appear directly below the caption-sheet heading. A batch becomes editable only after every selected component decodes; a failed batch leaves the prior queue and edits intact, clears the picker for retry and reports the failure. No cloud connection is required for a local workspace. MP4 import retains its existing background; use the already-provided transparent WebM components for alpha overlays.

Baseline/rollback: `7e6ad7d7d3c20271ddcb14e983b12c73f4c5dc2d`. Restore source only; retain all original media, projects and browser recovery data. Verification: [NAMED_IMPORT_R19.json](caplock/NAMED_IMPORT_R19.json). The 72 local Node checks passed; browser/deployment receipts are recorded separately.

## CapLock R18 — local video loading and compact workspace, November 2, 2026

Owner correction: Files and Photos load a device video immediately. A cloud project, upload, setup key and the former 40 MB cloud limit are not prerequisites for manual placement. Import captions opens the numbered local-file picker in a local workspace. Merely having an old PreviewLock connection no longer auto-opens an unrelated cloud joke. Explicit project links, Open project and Studio retain the existing saved-project routes; `?new=cloud-video` retains explicit agent cloud ingress.

The visible tool identity, filename and clock share one 16 px line with the source grip. Only CapLock uses the owner-requested shorter rows (25 px), paired frame row (32 px) and 4 px gaps; the other editors retain their locked SxLock R24 dimensions. The item map and Undo/Redo are shorter. Original media, imported captions, source timing, precision controls and editable layers remain intact. A late cloud-save response cannot replace a newly selected local workspace. Local edits remain browser drafts until Download project; file loading is not a cloud-save receipt.

Baseline/rollback: `e7f8d6eb7fba1c645631f449d57826240afa691d`. Retain all original media, saved projects and recovery data on rollback. Operation and verification: [LOCAL_ENTRY_R18.json](tools-home/tools/caplock/LOCAL_ENTRY_R18.json). Deployment/browser receipts are recorded separately from the 70 passing local Node checks.

## Caption save recovery — November 2, 2026

Clipper R16 / CapLock R17 repair the six-component field-test failure. The server timed out on the last clip after saving five. Retry reuses the same source-bound cut pass, verifies and retains completed files, and renders only missing components. Stopped or interrupted jobs expose Resume; active jobs expose frame progress. Named partial files remain downloadable. Reopening an already-saved jokelet reads its verified project instead of attempting a blocked write. Lossless encoding is faster with unchanged decoded color/alpha pixels. [Operation and validation](cliplock/CAPTION_RECOVERY_R16.json). Originals, exact native cut marks, prior passes, editor state and the locked player equipment are retained.

## Verified production stages — November 2, 2026

CapLock R16 now produces a captioned composite and opens the same single-joke project in SxLock R31. SxLock saves the editable sound pass and verified jokelet. Clipper R15 remains optional; Studio R2 skips cutting in its normal joke route. Stage-aware lists default to ready inputs with Show all files off. Originals, layers, captions and prior versions are retained. The locked player equipment is unchanged. [Operation, file extensions, rebuild contract and rollback](studio/PRODUCTION_STAGES_R16.md). Earlier release sections remain historical.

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
## Clipper R12 — Save becomes Resave, November 1, 2026

Owner request: after tapping Save, that action must say Resave. Each prepared video clip now remembers its download click for that prepared output in this session. Its visible label, accessible name and tooltip change to Resave; later clicks reuse the same file. Row refreshes, inline preview and preparing another clip keep that indication. A replacement output starts at Save. Save ZIP and the bundle link similarly become Resave ZIP / Resave all after a download request.

Resave records the click, not a device-download completion or cloud-save receipt. The original source, saved cut drafts, visible editable IN/OUT fields, compact layout and media engines remain intact. Rollback: 32893ef97c8c7117548640f2e07854d5052bf87e. Verification: tools-home/shared/review/player-r12-validation.json.

---

## Clipper R11 — restore visible IN and OUT boxes, November 1, 2026

Owner correction: Mark IN and Mark OUT must fill the adjacent editable number boxes with the displayed source frame. R9 incorrectly moved those boxes into the hidden drawer. Restore the original inputs beside their buttons using the existing compact WavLock row pattern: 29px rows in the locked 76px rail, with 29px IN/OUT buttons and the remaining space for exact frame entry. Both boxes stay visible; marking fills only the matching box, and typing commits through the existing native handler. OUT stays exclusive. Do not hide, replace or remove these exact-entry fields again without an explicit owner request.

This correction preserves source media, browser drafts, queued cuts, playback, Prepare/Save/ZIP and inline review behavior. Native export engines and timing are unchanged. Rollback: 5c4dd5aac8389c721553170c0ee1e04f26fcecea. Validation and publication evidence: tools-home/shared/review/player-r11-validation.json.

---

## R10 boundary follow-up — verified native-frame exports

The live F5–10 test exposed a pre-existing frame-rate resampling error: 5 requested frames became 4. Clipper now leaves decoded source samples at their native timing and supplies known CFR cadence only to output track metadata, so the container also retains the last frame's duration. The pinned SxLock vendor library is unchanged. Frame, duration, size, audio and alpha verification remain strict; bad results never become Save links. The exact 50-frame QA source is a small regression fixture, and both MP4/WebM five-frame outputs plus the longer audio-bearing exports are checked. The active row's cancel square remains enabled during preparation.

## Clipper R10 — visible preparation and inline playback, November 1, 2026

Owner reported Prepare flickering without a visible result and requested a changing button, Save, and inline Play/Pause. Cut rows are now keyed and updated in place. Prepare becomes Prep N%, then Save only after the unchanged media engine verifies the output. Errors (including unapplied-editor validation) stay in that row with Retry. The row's stop square cancels its active preparation without deleting the cut. Do not insert/remove a Cancel row in the fixed-height player rail during processing: that was resizing the picture and shifting the list.

Prepared compressed files remain available for unchanged cuts while other clips are prepared or added. Only invalidated results are released after committed edits; source/mode/format changes clear the relevant transient outputs. All N · ZIP shows batch progress, then Save ZIP downloads the already-completed bundle on the next click. Individual Save links remain available. Ready states are session outputs, not cloud-save or device-download receipts.

Video cuts play/pause inline in their own row; Replay is explicit at the end. Before preparation the preview reads the stored source range; afterward it reads the verified exported file. One lazy inline video is active at a time; switching/closing releases its media and frame callback. The editing viewer's playhead, marks and frame geometry are unchanged. Per-cut output recipes remain downloadable from a prepared inline preview. Read-only timelines, exact-frame behavior, sound, source hashes, cut storage, Photos/Files, clipboard and the locked shared shell stay intact.

Rollback: a59e22aabd7cb2c3288a45384d2850d9c094074d. Preserve all source videos and saved cut drafts on rollback. The user's current 1667-frame/seven-cut work is separate from the synthetic fixtures and older 1674-frame recovery.

---

## Clipper R9 — owner refinements, November 1, 2026

Owner requested Samsung edge clearance, filename display, Photos or Files selection, obvious current-frame IN/OUT buttons, ±25-frame jumps, export clarity and hover help. The shared shell now has at least 16px horizontal insets (including safe-area support), a compact source-name row, native hover titles and touch-hold help. The approved SxLock rail/row/frame dimensions remain locked. All eight HTML adapters use compact-player v3 and player-shell v2; native engines and existing drafts/media remain intact.

Clipper keeps full-width IN/OUT buttons showing their marks. Each click stamps the displayed native source frame; OUT remains exclusive. Exact number entry is retained under the hidden drawer's Exact IN / OUT panel. The additional 25-frame buttons use the same authoritative native cursor and one haptic per click; navigation changes no mark. Photos requests video-only media selection; Files deliberately has no MIME filter so Android can use its general chooser. Android controls which media provider appears; do not claim a web page can force a specific Google Photos account/provider.

One clip prepares only its row, followed by Save clip. All N · ZIP prepares the complete set directly, followed by Save all; individual preparation is optional. No output engine, timing, audio, naming, cut-pass or source-hash storage keys changed.

Copy list copies the entire queued data array, including rows outside the scroll panel. It includes source filename, source SHA-256, total source frames, indexed custom names (automatic names use their index), IN/OUT and duration frames, UTC copy timestamp and device-local date/time with timezone. It records snapshot/copy time, never fabricates creation dates for older cuts. Clipboard failure opens a selected read-only full-text fallback. This is a shareable record, not a media upload or proof of finished exports.

The owner's latest screenshot shows a 1667-frame source and seven cuts; older 1674-frame recovery data must never auto-apply to it. Preserve all existing work. Rollback source: b909ce930a6e485ed5093b81f5266f2d2a3c41b1.

---

## Owner correction: lock and reuse SxLock equipment — November 1, 2026

R7's generic compact layout was rejected. It did not match SxLock and left source controls above the player. The accepted reference is SxLock R24's actual equipment: 76px right rail; normal controls fixed at 29px; −/+ paired in one 36px row with 30px glyphs; 7px vertical spacing; intrinsic controls determine monitor height. Never stretch buttons from video/viewport height.

`tools-home/shared/player-shell.mjs` and `player-shell.css` own this locked component. `PLAYER_PROFILE` is frozen, and the component applies the dimensions directly. Native editors provide existing nodes/handlers only. Do not introduce a tool-specific density, header or picker layout. Change this shared equipment only in response to an explicit owner request, preserving the reference and validating every adapter.

File/project selection is a hidden pull-down drawer after opening media. Pull to the top, then pull again on the grip to reveal it; tapping the grip is the equivalent accessible action. Picture/layer gestures never open the drawer. Opening it pauses playback and changes no cut, placement or source. No repeated Load/Saved/mode header occupies working picture space.

Clipper R8 places playback, paired frame steps, explicit frame Go, IN/OUT, preview and cut/export actions in the right rail. Only the compact name row remains beneath the monitor; cuts immediately follow. Source media, native engines, browser draft keys, cloud projects, six-range recovery and output recipes remain intact. A 1667-frame source is not automatically treated as the 1674-frame screenshot source.

Rollback: `307af6a07a4ff3b40339a81da3259fc58d400488`. Keep all media and saved edits on rollback. Older R7 matching/compact claims below are historical and superseded by this correction.

---

Verified release: runtime `7ea3d1b456bde159bfcf7d74871850d8012f047f`; all four native check suites and Pages deployment passed on main. Live HTTPS R7 recovered all six screenshot ranges using a synthetic 1674-frame source, including Slide F0–300. [Release evidence and limits](../shared/COMPACT_PLAYER_R1.json). Owner-phone and actual Episode 4 source acceptance remain separate.

## Shared compact players and protected precision — November 1, 2026

Owner instruction: all editing tools use the same compact picture/clock/right-hand transport pattern. Position bars and painted timeline maps are read-only. Use frame buttons or an explicit Go field; other former sliders use typed values plus Set. No swipe, preview or export commits an unfinished cut. Single-frame buttons carry the large −/+ glyphs and request a short haptic on supported devices. Keep source picture, sound, assets, project IDs and native editing engines intact.

Clipper R7 retains one tool with Video + sound and Caption animation modes. Six Episode 4 ranges are recoverable from its Find a frame panel, including Slide F0–300; these screenshot ranges have no source hash, so they require the same 1674-frame original and owner review. Gaps and the shared F1103 boundary are intentional preserved evidence. Two attached project videos (3070 and 954 frames) are not that source. Export previews are released between cuts; Prepare all clips creates one ZIP containing every clip and the source-bound recovery list. Local download remains distinct from a cloud save.

Shared adapter: `tools-home/shared/compact-player.mjs`, styles and `COMPACT_PLAYER.md`. Releases: ClipLock R7, CapLock R12, SxLock R29, AspectLock R29, PreviewLock R31, FrameLock 1.3.16 (includes AnchorLock), MotionLock 0.1.6, WavLock R1.4. Rollback baseline `1f084ac8f3c075bd3962841d9e8c6a99bc446e46`. Never delete media or browser recovery data during rollback. See the release receipt for verification and deployment status.

---

## Clipper R6 — one cutter, two modes, November 1, 2026

The existing Clipper now has **Video + sound** (`?mode=video`) and **Caption animation** modes. They share the same player, exact source-frame stepping, IN/OUT marks, independent overlapping/gapped cuts and immediate editable cut list. Mode switching pauses playback and retains each mode's source and working cuts in-session. Browser recovery drafts remain bound to mode/project/source hash; after closing the tab, reselect the unchanged source to recover its cuts. Studio's Cut phase remains the caption-specific route.

For Episode 4: Load video, mark IN, mark exclusive OUT, optionally name it, Add cut, then tap Save on that cut's row. Next IN defaults to the previous OUT and remains adjustable. Video exports use the existing local conversion engine, retain source dimensions/timing and the primary soundtrack, and refuse a missing audio track after export. MP4 is offered when the browser can encode H.264/AAC; otherwise use the explicitly labeled WebM option. No blue-key removal is applied in Video mode. General cuts are not subject to the caption renderer's 60-second-source/30-second-cut limits.

Prepare all clips creates playable downloads; it does not mean Dropbox/Drive save. Save video and Save cut recipe are local downloads. Keep the original in its existing saved location. The shared project/folder picker remains available under Saved videos, with device loading as a direct shortcut. No media is uploaded or deleted by selecting a source, switching modes or making a local cut. Gemini-created caption animation and CapLock placement remain the caption workflow; automatic subtitles are hidden/locked in CapLock R11. Final layered export remains a separate unfinished item. FrameLock is available for identifying frame ranges when needed.

---

## Owner-locked built-in captioning — November 1, 2026

CapLock R11 hides and disables built-in text captions, transcript segmentation, native caption preview and subtitle export. There is no UI, query-string or saved-project switch that enables native caption rendering. Old text, timing, styles, protocols and nativeCaptions settings are retained for recovery; restored settings cannot activate this path. Gemini-created blue-background animations, numbered clips, alpha layers and their editable placement stay available. This is a bounded lock, not an editor rewrite or a claim that final video export is implemented.

The owner is using **FrameLock** to identify the Episode 4 jokelet IN/OUT frames, then ChatGPT will make the requested cuts with the existing soundtrack intact. Do not rename FrameLock or redirect this production to automatic subtitles. Episode 4 already contains music, which the owner chose to keep. Caption each jokelet separately using the established Gemini animation process. The requested two-second outro remains a separate asset; it has not been generated by this UI lock.

---

## Authorized GS Studio implementation — October 31, 2026

The owner approved the clarified entrance with **“Right. Make it.”** The app opens at **Select a joke**, using the existing JokeLab selector. Selecting the joke creates/resumes its canonical project; the container then carries it through Joke, Cut, Captions, Scene, Sound and Review. ChatGPT is not a required manual joke-entry stage. This authorizes repository implementation of the container and adapters; it does not approve or revive the earlier unapproved ChatGPT Site, paid generation, source cleanup or schedule changes. Earlier discussion-only stops and ChatGPT-entry framing below are historical for the previous proposal.

Implementation and recovery: [GS Studio R1 operation](studio/README.md). The R1 container uses existing native editors with versioned cloud checkpoints, a recipe-only unrendered-cut save, stable app manifest/icons and same-project asset discovery. Native tool releases: JokeLab R5, Clipper R5, CapLock R10, AspectLock R28, SxLock R28 and PreviewLock R30. Editor engine behavior remains the established baseline; source/media/history are retained. Working Dropbox saves and queued Drive mirrors remain separate states. Automatic Gemini creative handback, within-layer speed/freeze maps and combined final rendering remain separate unfinished milestones.

GS Studio R1 is implemented and deployed from commit `5e1dbf37a1505111719735ece8c1d3e453792a5b`. The release receipt records passing native regressions, the complete authenticated-fixture module round trip, 127 code/transaction tests, Pages verification and the existing Render deployment. The live entry opens the actual JokeLab selector. See `tools-home/tools/studio/RELEASE_R1.json` from the repository root. Do not infer owner-phone installation, production-cloud acceptance or final publishing approval from unit tests. No paid/provider generation, production test upload, cleanup or scheduled-post change.

---

## Studio milestone 0 — live/source inspection and layout review, October 31

[Inspection and first integration review](studio/STUDIO_MILESTONE_0_REVIEW_2026-10-31.md) records the proposed Project → Cut → Captions → Scene → Sound → Review flow, actual Pebble cloud state and exact adapter gaps. Fresh live identities: SxLock R27.1, CapLock R9, AspectLock R27, Clipper R4, PreviewLock R29. Pebble retains nine legacy v1 cuts, a schema4 CapLock edit at frame138 and62 snapshot references; latest manifest backup is pending and the existing receipt covers an earlier snapshot. Proposed first implementation slice: Project/Cut/Captions, including a durable recipe-only Clipper checkpoint. Layout discussion is pending; no shell application, provider call, project migration, cleanup or runtime mutation occurred. This is a design review, not approval of the rejected Site or a completed adapter implementation.

---

## Portable studio handoff — October 31, 2026

[GS Studio Master Handoff](studio/GS_STUDIO_MASTER_HANDOFF_2026-10-31.md) consolidates the project-first production flow, current Clipper R4 / CapLock R9 foundations, native Gemini caption method, proposed module adapters, remaining work, verification and cross-platform recovery. It is a documentation handoff for the next session, not shell implementation or approval of the rejected Site prototype. The pending shell design discussion and existing tool/media preservation requirements remain in force. Older checkpoints below remain historical where superseded.

---

## Caption Clipper R4 — immediate cut list and versioned blank passes, October30

Owner rule: added elements populate their editable list directly under the player, following SxLock's established pattern. Source details, optional controls and explanatory panels do not precede the list. This release applies that rule to Caption Clipper; it does not redesign SxLock or AspectLock.

The active cut list now begins immediately under the player/control dock. Restored work says “Restored vN · N saved clips” or “Restored working draft”. Caption originals in the source selector and shared asset picker are labeled Cut/Draft with their cut-pass version; archived components retain version badges and custom names.

**New pass · v2** (or the next available version) clears the working list only after a durable project save creates the empty next pass. Earlier rendered files, their cut recipe, and any current unsaved working ranges remain recorded under the source's cutHistory. Original animation and existing CapLock snapshots remain unchanged. Reloading the blank pass cannot resurrect a previous pass's browser draft; unmatched temporary drafts are preserved separately. Save clips renders within that new pass; it does not advance another version. Request/revision checks prevent duplicate or stale clears. Pass versions belong to the selected caption original, independently of its filename/source version.

[Operation](cliplock/README.md) · [evidence](cliplock/PASSES_R4.json). Dropbox working project / queued Drive mirror remain distinct from verified dual-cloud backup. No paid generation, production test upload, source deletion, schedule change, SceneLock/AspectLock implementation or shell build. Older list-placement and unversioned-clearing behavior below is historical.

---

## Caption Clipper R3 — source stepping and caption-only scope, October30

Owner correction: this is a caption clipper. General animation clipping belongs with the future SceneLock direction (currently AspectLock); that does not authorize an AspectLock rewrite or rename in this repair.

−1f/+1f always move the source picture exactly one native frame, regardless of the last marked boundary. The selected frame is maintained independently from rounded media currentTime; paused picture seeking goes inside the intended frame. Mark IN/OUT copies that displayed native frame into the range. Handles/numeric fields adjust boundaries independently. Preview stops on the last included frame. Rapid stepping and24fps rounded-time reads have direct browser regressions.

The existing ClipLock URL/tool ID is retained and the page/menu says Caption Clipper R3. It chooses saved caption originals instead of loading the joke bed, supports import into an opened project, keeps numbered/named overlapping caption batches and exact CapLock handoff, and removes general single-video export controls from this caption UI. Existing rendering engine source is retained for reuse; no separate animation clipper or shell was built here. CapLock/PreviewLock clipper links point to this same caption tool.

[Operation](cliplock/README.md) · [evidence](cliplock/CAPTION_R3.json). Existing originals, cuts, editor saves and backups remain intact. Drive remains queued until verified. Physical owner-phone/private-cloud acceptance remains separate from authenticated fixture browser tests. Older R2 hidden-boundary step-mode and general export instructions below are superseded.

---

## ClipLock R2 — owner-authorized caption batch work, October30

The owner explicitly said “Make it work” after agreeing OUT→next IN as an adjustable default, with overlaps/gaps and independent saved ranges. This authorizes extending EXISTING ClipLock, not building the unapproved shell. The shell remains discussion-only.

ClipLock R2 is the normal batch-cutting entry. See [operation](cliplock/README.md) and [release evidence](cliplock/BATCH_R2.json). Native source-frame marks and visual handles queue independent numbered/custom-named cuts, Save clips uses the existing project original/alpha-render/checkpoint path, and Finish opens the exact CapLock project/source batch. Previous OUT is only the starting suggestion for next IN. Earlier no-overlap/source-order-only instructions below are historical and superseded. Prior batch metadata and originals are preserved. Single-cut export stays available. Drive remains queued until verified; owner-phone/private-cloud acceptance is separate from test fixtures. No provider generation, original deletion, schedule change or new shell.

---

## Owner correction — unapproved shell prototype, October 30, 2026

**The separate ChatGPT Site formerly titled “GS Production Shell” is an unapproved, unintended prototype. It is not the Grill Sergeant studio plan, an approved design, the canonical production workspace, or a replacement for the existing tools.** The owner requested a discussion of a shell/container; that session began building before the design discussion was agreed. Its Site display title is now “UNAPPROVED — GS Shell Prototype — Not the Plan” (Site ID `appgprj_6ae4e8b998888191b81f03ac7a45a427`; original Library reference `libfile_57965f2357188191abf94495558928d5`). Preserve this identity so old links and captured text cannot be mistaken for approval. The title correction does not change its historical page content or turn its browser-local storage into an approved workflow.

Do not adopt, extend, integrate, or promote that prototype as the agreed architecture. Do not infer approval from its publication or presence in Library. Preserve it as historical work; no deletion or production migration was requested. Existing owner requirements remain valid: project-first access, all joke assets together, durable working projects in Dropbox with Drive backup, preservation and recovery, editable layers, compact right/bottom phone controls, and reuse of the existing tools. Those requirements do not approve the prototype's layout, implementation, storage model, or tab structure.

**Development is stopped.** The next shell work is discussion: examine the actual existing tools and production process, identify overlap, and agree how one project and its assets move through the modules before implementation is authorized. A request to discuss is not permission to build. Reuse the existing tools rather than recreating their functionality or creating another standalone shell. This record correction changes no application code, assets, scheduled work, or approved release behavior. Earlier shell proposals below remain historical; they do not establish an agreed final design.

---

# GS Audio Tools — Master Work Index v1.2

**Mandatory AI onboarding:** [AI MUST READ](../../AI_MUST_READ.md) — read before any changes. It lists universal and task-specific required documents; preserve source material and follow the master index.


Baseline: 2026-10-27. Original work branch: `gs-tools-refinement-baseline-20261027`. Step 1 was merged to production in PR #1; subsequent Sound Scrubber fixes were committed directly to main. Live GitHub Pages verification is still required.

## Operating rules
- Execute one numbered step at a time, beginning with 0. Review each change before proceeding.
- Every step: preserve original, version change, verify behavior, record outcome and rollback path.
- Phone-first right-handed UX: narrow rows, controls tightly grouped at far right, no controls obscuring central video/waveform. Tap sound name to rename.
- Sound Scrubber: approve removes pending item and saves approved sound for SxLock; reject removes pending item AND deletes rejected recording and all managed stored copies (not merely hiding it). Queue fills the gap without scroll reset. Rejected sounds may be rediscovered later; do not archive rejected audio. Verify all actual storage destinations before claiming deletion.
- Removing a sound from a collection or episode removes its reference, NOT the approved canonical master. Never delete source videos or existing project placements as collateral.
- Do not publish unfinished media or spend on sound generation without authorization.

## Work index
- [x] **0 — Baseline and version control.** Snapshot starting revisions, create isolated work branch and index; no live deployment.
- [ ] **1 — Right-handed interface (Scrubber R14.1 and SxLock CSS merged; mobile verification incomplete).** Compact rows, rightmost thumb controls, unobstructed center, rename by tapping name.
- [ ] **2 — Playback and decisions.** Inline preview, approve/delete actions, immediate queue compaction, stable scroll; actual storage deletion for rejected sounds.
- [ ] **3 — Unified sound index.** Search hosted library, recordings, approved effects from one catalog.
- [ ] **4 — Search and classification.** Names, categories, tags, aliases; reclassify without reupload.
- [ ] **5 — Import destinations.** My Recordings, SX Library, or both; one canonical audio asset.
- [ ] **5A — Custom collections.** Unlimited saved named collections referencing approved canonical sounds.
- [ ] **5B — Episode profiles.** Persistent episode effect manifest, load reusable sound starter profiles, save episode sound selection as profile without modifying original.
- [ ] **6 — Scrubber round trip.** Launch fresh/browse from SxLock, preserve current edit state and return.
- [ ] **7 — Immediate synchronization.** Approval instantly populates SxLock without project reset.
- [ ] **8 — Durable storage.** Verify GitHub, Google Drive, Dropbox writes, recovery and delete propagation; no false durability claims.
- [ ] **9 — Mobile regression testing.** Thumb reach, playback, search, import, saved project, restore, export.
- [ ] **10 — Release and documentation.** Version bumps, changelog, verified deployment, rollback instructions.

## Baseline revisions (default branch at inspection)
- `tools-home/tools/sxlock/index.html` — legacy heading R1.11, but embedded interface revision R24 and sxlock.js?v=25; protected visual reference — blob `149ea2bf568094b66bf5c351b7e47296b14fd01c`
- `tools-home/tools/sxlock/sxlock.js` — blob `d085d4a2f14756340de1a3bba3ae735759798618`
- `tools-home/tools/sxlock/library.json` — blob `7b00457a5957512c6be6fee2e727228d7901e852`
- `tools-home/tools/sound-scrubber/index.html` — Sound Scrubber R14 — blob `a3b83a7aa0a801189bdd984a4dd4800094ae9749`

## Release log
- v1.1 index: branch created; index committed on work branch. No production app modification or live verification implied.

- Step 1 review candidate: Sound Scrubber R14.1 CSS-only right-thumb layout, commit `6a500d6a0ab2a50e9c6a7c874d74fed5c2e99ba2`. Existing queue actions and audio code unchanged. NOT deployed on production main. Requires owner mobile review; SxLock right-hand interface not modified.

- Step 1 second review candidate: SxLock R1.11.1 CSS-only compact right-aligned library, clip and recording rows; commit `041267c7b84c3946e6f7be56dcc148fe9753d6be`. No JS/audio/export changes. Mobile review and production deployment pending. Both apps now have step-1 branch revisions; do not mark complete until owner verifies.

## Reconciliation checkpoint — 2026-10-27
- PR #1 merged to main: `36414db780150b0a41bc3a07f6dca9d543032fbd`. The Step 1 CSS-only SxLock and Scrubber revisions were published to repository main; this supersedes earlier release-log statements saying they were not deployed.
- Sound Scrubber visible-heading correction: `7f8fa64864aab5445051e7ec2fe81a79509ebb2d`. Scrubber R14.2 pending-default/count correction: `273991ae27edbef6209d027e9f04963576aa53d0`. The pending-only filter does NOT establish permanent deletion, dual-cloud save, or cross-device queue sync.
- SxLock visual reference: owner's Android screenshot shows internal interface marker `24`, 124 hosted sounds, 1 connected bee recording, and 141 approved effects. Legacy page title was misleadingly changed to R1.11.1; do not treat this as replacing R24. SxLock JS and library JSON were unchanged in PR #1, as confirmed by repository comparison.
- **Preservation lock:** Do not change SxLock HTML/CSS, JS, library, playback, recording, project recovery or exports during Scrubber work. Any future SxLock integration requires explicit scoped review and verified rollback. Keep existing user projects and source assets intact.
- **Current next action:** verify live Scrubber R14.2 and Step 1 mobile layout; then implement Step 2 on an isolated branch, preserving approved canonical sounds. Rejection deletion must verify actual storage destinations; never claim cloud deletion from a browser-only tombstone.
- **Release method:** create a separate branch for each substantive step; inspect code and backend, test, merge, check GitHub Pages deployment and live label, then log commit and test results. No release is called verified solely from a GitHub commit.

## Documentation registry — master index linkage (2026-10-27)
This index is the authoritative live work status and reconciliation record. Detailed manuals remain in place, preserving technical and historical material; do not erase or rewrite historical evidence simply because release headings are stale.
- [Project AI operating manifest](../../AGENTS.md) — points here; production guardrails.
- [Sound Scrubber README](sound-scrubber/README.md) — points here; discovery, queue and UI documentation.
- [Sound Scrubber AUDIO_SAVE](sound-scrubber/AUDIO_SAVE.md) — points here; audio persistence architecture and historical verification details.
- [SxLock README](sxlock/README.md) — points here; legacy operating instructions; its R1.7 heading is historical, NOT the R24 visual revision.
- Source of truth for current behavior requires actual app code plus live testing; this index tracks what has been verified, not an assumption that docs equal implementation.
- Registry updates committed on main: `9ba49538`, `fc4d441f`, `4c05697c`, `2e8acb1c`. No application code changed in these documentation commits.

## Step 2 implementation log — 2026-10-27
- Sound Scrubber queue viewport-anchor preservation committed to main: `16ed72a2b2104a71ed18e895a9d3dc4831c7f126`. Before replacing queue rows, record first visible sound row and its viewport position; after compaction, restore that anchor when still present. Falls back to previous scroll position when the anchor was removed.
- Scope: `tools-home/tools/sound-scrubber/index.html` only. SxLock untouched. This is a code-level implementation, NOT verified Android browser behavior or completed Step 2.
- Remaining Step 2: mobile test inline play/approve/delete and scroll, plus actual IndexedDB and authenticated cloud deletion for rejected recordings; current rejection remains intake-only. Do not claim deletion of cloud originals.

- Rejection safety fix committed: `ba749376e1a936e838bb6ed620947e6fc705e5d6`. Inline Delete now awaits IndexedDB transaction completion to remove browser-owned sound bytes, removes the in-memory file reference, then rejects/removes the intake row. If IndexedDB deletion fails, the row is retained for retry. Approved or cloud-saved masters and in-progress approvals are protected. Remote third-party originals and cloud copies are not deleted; no cloud deletion endpoint was verified. Mobile verification pending. Step 2 remains open.

- Deletion race guard committed `98223e350fa1ed9ed14dd7ea474aebe9f6c2e425`: while IndexedDB deletion runs, disable the row's Delete button, show progress, and prevent duplicate requests; restore retry on error. This prevents repeated taps from overlapping removal operations. SxLock unchanged. Code-level check only; Android test outstanding.

## Step 2 — approval queue behavior (owner directive)
- Implemented `5aae4ef4c676c979a14287c6495ec09cd9e848d2` and follow-up `feb68c6bb6d6d39fc3d18c3827fa363ee53c5650`: Approve immediately removes the row from pending/search results while saving; successful saves remain out of the review queue. Failures return below pending entries in a labeled FAILED SAVES area with Retry (same approval flow), Hold, and Delete. Hold moves the sound to the end of the pending queue; repeated retry failures return to the failed area. Failure state is persisted in reviewDB. Existing approved cloud masters remain protected from deletion. No SxLock files changed.
- Validation status: committed code only; mobile interactive testing and cloud persistence still unverified. Existing review status and cloud receipts remain distinct; no dual-cloud success claim without receipts.

- Owner correction implemented `5c6185e972a032286a1c6fcae36a9ebbedd9f0d9`: remove blanket approved-master Delete prohibition. Delete removes the selected browser audio and review entry regardless of approval status. Failed-save rows now actually display Hold action (previous code omitted it). Cloud deletion remains an unimplemented backend capability: do not claim cloud copies were deleted. Owner requires managed-cloud copies to be deleted too; implement verified authenticated deletion endpoint next. No SxLock edits.

- Rejection lifecycle correction: `2d0122a3abcc25ccbba78d855b79d07cb2d830ac` removes permanent rejection tombstones, clears legacy exclusion storage, and allows a deleted sound to be found again in a future search without restoring deleted browser bytes. README updated `9a5693f59bde90663518ad8703ea6a72165cc281`. Remaining gap: verified authenticated deletion of existing managed Dropbox and Drive copies. Android verification outstanding. SxLock untouched.

- Save-state reliability fix `89cab70a57887b6f3773278105aef751a11d0c83`: after browser restart, in-flight `saving` rows become failed-save retries instead of disappearing indefinitely. New approvals change status to `approved` only after the Dropbox API returns verified success; saving/failure no longer prematurely publishes approved-library status. Existing verified Dropbox receipts remain respected. No SxLock changes. Android test outstanding.


## Step 2 — managed deletion transaction (R14.3, October 27, 2026)

- Work branch: `gs-scrubber-managed-delete-20261027`, starting at main `e8b755d8ae93edab44c4c144aa709675a91e32e0`. Rollback: revert this stage's application/docs commits; retain durable deletion requests and finish already-authorized removals before enabling an older mirror worker. Do not restore deleted sound bytes from rollback.
- Implemented in the existing PreviewLock audio backend: authenticated `/api/audio-delete`; stable-ID/hash/size/receipt checks; paginated Dropbox listing; durable metadata-only intent under `/Grill Sergeant/Sound Effect Deletions`; individually verified file removals; per-destination pending/failed/verified outcomes; retry after interrupted or partial deletion; refusal to re-save/rename a pending deletion. Completed deletion allows new approval of a rediscovered candidate. No permanent rejection blacklist.
- Sound Scrubber R14.3: immediate removal of approval availability, compact PENDING DELETIONS section with one retry/refresh control, local byte removal after durable cloud intent, retained recovery metadata on failure, reload continuation, and detail-view Delete uses the same transaction. Original hash/cloud identity are recorded before upload so interrupted saves remain identifiable. Normal name/Play/Approve/Delete rows remain compact.
- Drive: authenticated direct Drive deletion is NOT present in the service. Uses the existing daily connected-account mirror action and versioned completion receipt protocol in [AUDIO_DELETE.md](sound-scrubber/AUDIO_DELETE.md). Pending jobs must be processed before mirroring and checked around uploads to avoid resurrection. This is an asynchronous worker protocol, not a claim of immediate dual-cloud removal.
- Tested: `node --test tools-home/services/previewlock-api/*.test.mjs` — 23 automated checks passed. Includes original save/rename tests, content-review regression, deletion auth/origin/method/input checks, scoped deletion, failed checkpoint/provider retry, orphan upload identity, changed-file refusal, stale Drive receipt rejection, repeated approval failure/Hold, cached-byte removal, failed-delete recovery, and rediscovery. Frontend tests execute shipped functions against DOM/storage/provider doubles. `git diff --check` passed.
- Unverified: real authenticated Dropbox/Drive deletion, physical Android playback/layout/scroll/rename, live approval availability across open editors, and release deployment. Playwright browser installation failed (download returned an invalid archive); no browser-pass claim. Step 2 remains open until these acceptance checks are complete. No SxLock file, project, library ID, audio engine, or export was modified.


### R14.3 release checkpoint
- Application/docs commit `ffac0fff2f46ad1d29bf293b6cc33df9bb2cd092`, reviewed in PR #2 and merged to main as `953b3f20cfad8e4c808bf705cc668cb5f6f72e52`. PR changed 12 files; zero SxLock files. Baseline and rollback remain recorded above.
- Existing recurring Drive action `i3j4ji1l9ji1ka21lb5qrb2d3s` was updated and read back: deletion processing precedes mirroring, exact protocol linked, daily recurrence retained. No new automation or schedule change.
- GitHub Pages run `40500263905` for the merge was in_progress at inspection; this is separate from Render backend deployment.
- Live health retrieval failed: direct HTTPS request timed out; web retrieval was unavailable. Backend deployment and authenticated real-cloud deletion are NOT verified. Render MCP has no selected workspace. Workspace discovery returned exactly `My Workspace`, account `kjiles71@gmail.com` (`tea-d6rno2aa214c73bjm3ag`); Render access guidance requires owner confirmation before selecting/inspecting/deploying. No Render resource was changed. Next operator: obtain that selection once, inspect the existing PreviewLock service and its auto-deploy state, verify `audioDeleteVersion:1`, then run a disposable end-to-end fixture and Android acceptance. Do not regenerate or redo committed code.


### R14.3 deployment verification — workspace confirmed October 27, 2026
- Owner confirmed Render workspace `My Workspace` / `kjiles71@gmail.com`, `tea-d6rno2aa214c73bjm3ag`. Reuse this authorization; do not ask again for this existing service.
- Verified exact existing service `gs-previewlock-api`, ID `srv-dberk21srm7s73d4kqr0`, repository/branch main and PreviewLock build/start paths. Auto-deploy is enabled; no redundant manual deploy or configuration change was performed.
- Render deploy `dep-dbg954qjnfac739qaei0`, commit `049a2dc36d56555a6bcb3afc19eff1fa957f8c70`, is LIVE. Runtime logs confirm PreviewLock listening. The deployed public /health was opened in the cloud browser and returned `status:ok`, `audioDeleteVersion:1`, `audioSaveVersion:1`, and `dropboxReady:true`. The live /api/audio-delete rejects an unauthenticated request with `unauthorized`. These observations establish release/configuration/auth gating, not successful authenticated deletion.
- GitHub Pages runs `40500263905` (application merge) and `40500523405` (documentation checkpoint) both completed successfully. Live page visibly identifies Sound Scrubber R14.3.
- Live browser smoke check: Crickets preset returned 50 search candidates, with inline name/Play/Approve/Delete controls. Previewed `Acheta-domesticus-Stridulation.ogg`; DOM-backed media state showed playback started, advanced to the full 2.533878-second duration, ended paused, and reported no media error. Queue remained zero; no sound was approved, renamed, deleted, or written to cloud as part of this read-only smoke check. This is a cloud-browser test, not Android or an auditory-quality judgment.
- Remaining acceptance: real authenticated deletion across Dropbox and Drive and physical-phone regression. The isolated browser has no saved PreviewLock connection; do not request or publish the owner's setup secret or pretend the public health test proves a provider transaction. Existing 23 automated checks remain the state/provider evidence. Step 2 stays open for these remaining checks; SxLock R24 remains unchanged. No owner action is needed for workspace selection anymore.


## Daily Sound Scrubber intake — 2026-10-27
- Seven Wikimedia Commons audio candidates were verified by source page, license, and original-file URL; Dropbox Sound Effects filename searches found no matches. One known Chinook recording was excluded as already present; video-only rescue-helicopter file was excluded.
- New PENDING-only batch: `tools-home/tools/sound-scrubber/intake/SoundScrubberIntake-20261027-am-01.json` (commit `feb0cc7d`), indexed in `tools-home/tools/sound-scrubber/intake/index.json` (commit `72638cd9`). This is a versioned discovery manifest, NOT a verified live queue import, approval, Dropbox/Drive audio save, or SxLock insertion. Source-ID/renamed-file deduplication remains unverified.
- Existing connected Dropbox `/Grill Sergeant/Sound Effects` contains 131 asset-ID folders. Three sampled asset.json records were owner-approved with verified Dropbox receipts and Drive pending. The Drive Sound Effects root listing returned zero files. Deletion-intent root returned NOT_FOUND, which is not proof of completed deletions. No destructive operation or new Drive audio copy was claimed.
- Next: reconcile existing approved audio with Drive using actual file-reference/byte-transfer support and per-asset hash/readback receipts; inspect live pending-deletion intents if the root appears; preserve SxLock R24 unchanged.



## R14.4 — owner correction: redo is the next decision

Failed approval is an in-place redo with the same Play / Approve / Delete controls. No separate Failed Saves list, no Hold control or Hold/Culled filters. During a save, the row remains in place with its decision buttons briefly disabled; on failure it becomes the next decision in that same position. Successful approval removes it and brings the next row into that position. Both queue and search refreshes preserve the decision's viewport anchor, and a search candidate is not duplicated into the queue. Existing held entries migrate to ordinary pending without deleting audio. Backend deletion/storage and SxLock are unchanged.

Ten frontend state tests passed, including repeated redo failures, exactly three inline controls, decision/successor viewport anchoring, and legacy Hold migration. Physical Android scroll behavior remains unverified. Source baseline: main `5a01863953d3adea81120731d8a77b926c8c1bea`; rollback is a revert of this R14.4 UI correction. Latest owner instruction supersedes the earlier Failed Saves/Hold requirements retained above as history.



## R14.5 — intake only, no completed-sound list

Owner correction: Scrubber is the decision tool, not the approved library. Removed All/Pending/Approved view controls. Approved/completed sounds are excluded from the queue AND new search results, including legacy approved entries with stale failed-save flags. Approved ledger records, audio, cloud receipts, SxLock and WavLock availability are preserved. Redo remains in-place for unresolved decisions. Shortened the queue instructions and moved manifest export into the existing collapsed Search scope & licensing section.

Eleven frontend state checks passed, including approved-record preservation and exclusion from both review surfaces. Screenshot's generic invalid audio identity/filename save rejection is not diagnosed by this visibility change; do not claim it is fixed. Physical Android acceptance remains open. Baseline main `da2796fe43b7f8ff1b5fdefb482976d3b1fa91e9`; rollback by reverting this UI-only stage.


## R14.6 — private working saw: capture fallback and tucked-away types

Owner direction: anything left in this list is unfinished. Sound-type pills were replaced by one selector inside a closed Sound types disclosure. No approved-sound view returns. Failed-save rows gain only the explicitly requested Record Playback button (●; ■ while recording), alongside the existing decisions. It captures the selected playing media through the browser's media-capture APIs, stops at end/manual stop, converts to PCM WAV, rejects silent/invalid captures, and leaves the result PENDING for playback and explicit approval. It never claims recording means cloud saved. Capture uses a new hash-based stable asset ID and safe WAV filename, preserves the original browser copy and source provenance, and retains known prior managed identities for deletion of all copies if the owner rejects it. No microphone, new service, timer, paid generation, or credential change.

If media capture is unsupported or cross-origin audio cannot be captured, tell the owner to use the phone screen recorder; do not claim the browser can bypass that limitation. Existing import now accepts screen-recording MP4/WebM/MOV as well as audio, extracts its audio to WAV, caches it and presents a pending review item. The source video stays on the phone; this is not a claim of archiving the original video to cloud.

Tests: 16 frontend/state/PCM checks passed, including collapsed type selector, non-silent WAV encoding, silent/invalid capture refusal, pending captured-take staging, original preservation, unsupported-capture messaging, deletion of current/prior managed copies and original cache, and prior redo/visibility regressions. Full frontend script parses. Actual MediaRecorder capture, screen-video decode compatibility, and physical Android flow remain UNVERIFIED. SxLock and backend routes are unchanged. R14.5 code commit `c2ed76a0b1b878dcf1e4e61128fbe31675b3da0c`; combined stage branch `scrubber-private-saw-r14-5`.



## R14.7 — instant decisions, background work, redo at the current focus

Owner correction supersedes R14.4's wait-in-place behavior. Approve/Delete immediately hide the row, stop and release the audition, close that sound's detail player if open, and bring the next row into the same decision position. Pending network/cache work is invisible. Other rows remain actionable; locks are per sound, not a global review lock. Existing cloud mutation requests serialize in the background to respect the backend's single-operation lock, without making the owner wait.

If a hidden save fails, restore that sound as the next decision at the current cursor. If another sound is already being auditioned, insert the redo directly after it without stopping or moving that audition. No Failed Saves or Pending Deletions section; incomplete deletion attempts also return inline at the current cursor. Queue/search each retain explicit display order, preserve the decision/successor viewport anchor, disable native scroll anchoring, and avoid duplicate queue/search rows. Saving rows and approved records remain excluded from the working list. Saved/deleted decisions stay out; original bytes and interrupted-operation recovery semantics are retained. No SxLock or backend edits.

Validation: 21 frontend/state/PCM checks passed, including immediate approve/delete disappearance and playback stop, two slow saves with continued decisions, failure reinsertion at the latest cursor, failure after the actively auditioned sound without interruption, search redo without duplicate queue rows, viewport anchor selection, serialized provider requests and recovery after a failed request, plus earlier capture/storage regressions. Full frontend script parses. These are deterministic DOM/storage/provider doubles; exact physical Android visual behavior remains unverified. Baseline main `9acf0d8a762fcb53066a7aae0090113d691739e4`; revert this UI stage for rollback.

R14.7 right-thumb follow-through: the optional Record Playback control is inserted to the LEFT of Play, keeping Approve and Delete in the same rightmost positions on normal and failed rows. The 21 frontend checks still pass with that ordering asserted.



## R14.8 — no pending-operation rows

Owner screenshot identified circular-arrow deletion jobs appearing before cleanup had a final outcome. Waiting save/delete operations, including durable Drive-cleanup jobs, now stay hidden from queue/search/counts across refresh and reload. No saving/pending footer progress is emitted by those operations. Only a definitive failed deletion returns inline, with normal Play/Delete controls rather than a circular pending/retry control; a pending destination is not a failure. Known save failures retain the existing ordinary redo and recording fallback. Backend job receipts and recovery records are kept, so this does not discard unfinished cloud work or claim completion.

Validation: 24 frontend/state/PCM checks passed, including hidden pending deletion after reload, successful completion remaining out, and confirmed provider failure returning as Play/Delete with no circular control, plus prior instant decision/redo/capture regressions. Full script parses. Physical Android acceptance and the underlying unrecognized-managed-file deletion conflict are still unverified/unresolved. No SxLock or backend changes. Baseline main `8dd01405ffaed78d56089933eea1e4606f293f66`.

R14.8 interrupted-save follow-through: reload now keeps an in-flight approval hidden as `save_unverified` until the authenticated receipt lookup establishes success or a definite failure. Network/auth lookup errors keep it hidden; a matching verified Dropbox record completes approval, and confirmed 404/no upload started returns a normal redo. No pending row is manufactured on restart. 24 checks pass, including unknown-outcome hiding and verified/404 recovery.



## R14.9 — no Approve means invisible

Owner rule supersedes R14.8's failed-deletion-row exception: the working queue/search/count include only sounds eligible for an approval decision. All deletion records stay invisible, including confirmed failures. Deletion errors remain in recovery metadata; they do not reinsert a row, move the decision cursor, or emit a retry/footer instruction to the owner. A stale pending record already carrying a verified save receipt also stays out unless it is an actual failed save offering Approve again. Nothing is deleted or marked successful merely to hide it; background cleanup and its unresolved filename/storage conflict remain recorded.

Validation: 26 frontend/state/PCM checks passed, including pending/failed deletion invisibility across reload, approval eligibility and count, original preservation, plus earlier instant decision/redo/capture regressions. Full script parses. Physical Android acceptance remains unverified. No backend or SxLock changes. Baseline `d7afb4ad8b5852e47b16cb8bc4a7350d88c4ea10`.


## R14.10 — categorized approved effects and AI enrichment

Owner explicitly authorized this classification integration. SxLock no longer hardcodes approved effects into a status-named category or drops their tags. Shared metadata fallback categorizes existing/new approvals immediately; subcategories, common-name aliases and tags participate in search. A collapsed editor inside approved effects lets the owner correct category/tags, retaining offline edits and syncing metadata through the existing authenticated backend. The existing daily connected-account sound action performs AI metadata classification and backfills versioned, identity-bound private receipts. See [classification protocol](sound-scrubber/CLASSIFICATION.md). No paid model endpoint or additional timer. Approval semantics, SxLock R24 layout, timeline/audio engine, original sounds and cues remain preserved; only approved-library metadata integration and its tucked-away metadata editor change.

Baseline main `d6119539195b0faf2025ad9a93b297da3a4cb19a`; isolated branch `sound-classification-r14-10`. Provider scan listed 186 asset.json records but metadata fetch hit Dropbox rate limits; this is not a claim that all live sounds have AI receipts. Automated verification and deployment evidence are recorded with the release. Physical Android and authenticated classification POST remain unverified. Roll back by reverting this stage while retaining private receipts and deletion compatibility.


Validation before release: all 48 automated state/provider/classification checks passed. Includes 50 scientific-name cricket approvals, category/tag search, AI/owner precedence, offline edits, cloud-refresh deletion races, identity-bound AI receipts, owner-only metadata writes, safe receipt deletion, preservation of decoded buffers and placed cue decisions, and prior review/capture/cloud regressions. Full Scrubber inline script and changed JavaScript parse. Live deployment/browser/cloud checks follow separately.


### R14.10 release verification — October 27, 2026 (America/Chicago)

- Code/test/protocol commit `7728d9a98c06b0ca41b984a5b10ade4f541d3dda`, PR #8, merged main `4d221726270d460994654fa7cf1ac7e0c3994ab8`. All 48 automated checks passed; full Scrubber inline script parses.
- GitHub Pages workflow `40599063701`: build, deploy and report-build-status all completed successfully. Live SxLock DOM verified `effect-classification.js?v=1`, `approved-effects.js?v=2`, `sxlock.js?v=26`; hosted cricket search returns results and selecting the field recording reaches normal effect controls without adding a cue. Separate test browser has zero owner-approved effects, so owner-library editing was not live browser-tested.
- Render auto-deploy `dep-dbgiq895efls73dhgge0` for that merge reached `live`. Live health returns `status:ok`, `audioClassificationVersion:1`, `dropboxReady:true`. No manual deploy or service upgrade. Actual authenticated owner-classification POST remains unverified.
- Existing daily sound calendar action `i3j4ji1l9ji1ka21lb5qrb2d3s` updated and read back with AI classification instructions. Existing DAILY recurrence and boundaries retained; deletion and mirror instructions preserved. No additional timer.
- Initial provider listing returned 186 asset.json records, pagination exhausted. Read 52 records before provider throttling blocked further metadata reads. Completed a semantic AI metadata pass on 20 existing approved assets, re-read their current identities and checked deletion intents before writing separate versioned classification receipts. All 20 uploads reached completed and exact JSON fetch/readback matched; final deletion-intent listing contained none of those asset IDs. No audio bytes, filenames, approvals or asset.json records were changed by this backfill. This is source-metadata classification, not claimed listening or verified Drive mirroring.
- Full historical-library AI backfill is NOT complete. Matching per-asset receipts checkpoint the first 20; the existing daily action resumes remaining assets while immediate metadata-rule categories/search remain available. Physical Android acceptance, cross-device catalog discovery, and the previously unresolved audio-filename storage conflict remain outstanding. These are not repaired merely by category changes.


## SxLock R25 media-integrity repair — 2026-10-28

- Current owner handoff explicitly authorizes SxLock export/timing/colour investigation; captions are suspended. This is separate from Sound Scrubber refinement and does not remove the approved R24 workspace preservation requirement.
- Baseline main `5154f84a8d78faf8caee841ad2247dc7ba4f7b04`; isolated branch `fix/sxlock-media-integrity-20261028`; implementation/evidence commit `440c3f845ed052907b45140466aef8f6c2b12cef`; draft PR #9: https://github.com/keythjyles/Vitals-Tracker-v1.0/pull/9 . No merge/deploy.
- Confirmed old SxLock path always recaptures an RGB canvas with MediaRecorder/timers, uses platform-dependent codecs and final held-frame padding. AspectLock is also a real-time canvas capture, so blindly copying it would retain those mechanisms. See [full findings](sxlock/MEDIA_REPAIR_20261028.md).
- Implemented: lossless encoded-picture pass-through for compliant original-size H.264/CFR exports; sample-timed original soundtrack plus independent effects; explicit AAC priming handling; deterministic offline picture conversion only when required by requested settings; final frame/duration/dimension/colour checks; future-change CI workflow. Workspace layout, library IDs, original media, recording and legacy projects retained.
- Local evidence: 51 prior checks pass; actual Chromium UI/engine matrix and independent FFmpeg/NumPy measurements pass. Seventy 40-second source-speech windows show zero additional offset. Full bee v06 output preserves all 1,667 encoded frames, 540×960 / 25 fps / 66.680 s and zero audio offset at six checkpoints including F863/34.520s. No-op and repeat exports are byte-identical. Exact-frame PCM placement, 44.1 kHz, positive audio PTS, overlaps, move/delete, cancellation and 30→25 fps are covered. GitHub-hosted workflow status is separate from these completed local checks.
- Review copies: GS_BEE_SXLOCK_R25_NO_CHANGES_v01.mp4 and GS_BEE_SXLOCK_R25_SYNC_TEST_v01.mp4. The latter has one quiet 40 ms timing beep at F863; it is not a publication master. Both Dropbox uploads completed in the existing PreviewLock folder. Drive metadata readback confirmed filenames,video/mp4,size and existing Episode 4 review-folder parent; raw cloud SHA/readback and physical Android playback are not claimed. Versioned findings,logs,frame samples and measurements retained.
- OPEN: historical red-cast root cause/provenance and physical Android/native AAC/sharing. The old cast was not reproduced here; recovered 17618 signals different colour metadata from this desktop control. R25 preserves v06's current colour exactly and does not remove a cast already baked into v06. Do not declare full acceptance, deploy or resume captions until those gaps are closed. Main is the rollback baseline; approved masters and v06 audio/video correction remain unchanged.


## Deployment requested and actual AspectLock handoff — 2026-10-28

- Owner follow-up “Why not deploy the fix” supersedes the earlier draft deployment hold. PR #9 was merged as `b2a89ef0e0f9db95b392febd47c820898d9a7601`. GitHub Pages run 40710732929 and main media-regression run 40710734065 completed successfully. Live R25 HTML and script 27 were retrieved; a fresh browser loaded the actual live engine/dependencies and passed import, byte-identical no-change export and F863 effect export/download with no page errors. Tests used a disposable profile and the existing network proxy; physical Android is not claimed.
- The owner's correction is the acceptance target: the same input must retain the colour AspectLock preserves. A recovered full-range BT.709 AspectLock export was passed through the live repaired SxLock. Source and output both retain full-range BT.709 primaries/matrix/transfer. Five matched frames at 0, 2, 16, 34.52, 60 s show only normal compression differences: mean per-channel bias under 0.32 on a 0–255 scale, PSNR 38.7–46.4 dB. Speech offset is zero samples at six checkpoints. These are direct same-source comparisons, not a substitute reference or a claimed reproduction of the historical Android encoder. Measurements retained in sxlock/review/20261028/.
- The same real handoff exposed a validation defect for no-effect exports: AspectLock's soundtrack ends about 57 ms before its picture. Copied audio must be validated against the original audio end, not forced to equal the video duration. R26 corrects this without shifting/padding/reencoding the copied soundtrack. Added a 30 fps source with a shortened audio tail to the independent regression.
- R26 also uses sequential timestamped frame decoding for required picture conversion, closing the iterator on completion/cancel; colour acceptance is checked against the original matched source frames. Corrected the stale mobile 24 marker and made the existing tool name/ID/release line visible, preserving the approved player and right-side controls. Engine R26, script 28, module query 26.
- Local R26 verification: 51 state/provider checks, full browser matrix including short-tail copy, FFmpeg/NumPy measurements and the actual 66.68 s AspectLock source pass. R26 branch: fix/sxlock-aspectlock-release-20261028; release verification follows. Captions remain paused; originals/approved masters and the v06 correction remain unchanged.

### R26 decisive WebM colour finding and correction
- The direct AspectLock alpha WebM control reproduced a redder display in the first replacement conversion path: decoded full-range pixels were tagged limited-range after alpha merge. `Mediabunny1.62.1 media-sink.ts::mergePlanarYuv` and `mergeNv12` omitted `colorSpace` from their new VideoFrame constructors. Changing final transfer tags did not undo the resulting conversion.
- GS1 core preserves `color.colorSpace` in both constructors, with the complete modified MPL source and exact patch retained. The corrected decoded frame matches the AspectLock HTML preview pixel-for-pixel; the finished control has mean RGB bias approximately[-0.039,-0.003,+0.299]/255, rather than the earlier[-0.497,-4.092,-4.658]/255. This is a confirmed defect and verified correction in the replacement WebM/alpha path; it is not a claim that the historical phone encoder has been independently reconstructed.
- A generated native alpha-WebM colour/display regression now runs in the regular browser suite, plus independent FFprobe metadata checks. Pinning remains local, with no paid service, colour grading or approved-master alteration. R26 retains the original-audio-tail validation and source-timed export corrections described above.

### R26 release verified — October 28, 2026
- PR #10 merged as `91c2b76de02f6a79995f4ebe4d37243331f654c6`, including GS1 colour correction `3a9707530f358f23945d41796c11a42a2192ce4b` and explicit cross-browser colour fixture `602d514001fc086cf4f097799a9a2a402608146e`. Hosted PR regression40717855023 passed, including51 state checks, generated alpha-colour case and independent FFmpeg/NumPy checks. The earlier fixture failure was traced to Chromium151 omitting MediaRecorder colour tags; the test now explicitly tags only its input fixture, keeping the full-range case defined across versions. No production metadata is guessed or graded.
- GitHub Pages40718339903 completed build/report/deploy successfully. A fresh browser opened the actual live site and verified the visible `SxLock · GS-TOOL-SXLOCK · R26` line, script28, engine query26 and GS1 dependencies. It passed original import, byte-identical no-change export, F863 effect export/download, the full recovered AspectLock MP4 with its original shorter audio tail, and the raw AspectLock alpha WebM. No page-script errors. This is live desktop Chromium at mobile viewport, not a claimed physical Android test.
- Live alpha-WebM-to-MP4 browser display comparison: mean RGB bias[-0.0363,-0.00294,+0.3027]/255, MAE2.949, PSNR35.676dB. The prior systematic red bias is eliminated within normal encoding tolerance; decoded alpha frames match the source preview exactly. Original full-range metadata is retained. No source/master, saved project, approved recording or caption was changed.
- Production is now R26. This owner-requested release supersedes the old no-deploy draft notes; those remain historical evidence. Do not resume captions without the next instruction. Physical Android/native AAC/sharing and reconstruction of historical phone encoders are separate remaining observations, not a deployment hold. Rollback is the pre-repair main5154f84a8d78faf8caee841ad2247dc7ba4f7b04; retain all approved media and the v06 correction.


## SxLock R27 — uploaded sounds and first-play seek regression, October 28, 2026

Owner reported missing uploaded sounds after R26 and a first-play slider that reaches the end early, correcting on restart. Baseline/rollback is deployed main `df3c8168c86eb9341e411087704c5c1cdae483b3` (R26); branch `fix/sxlock-library-playhead-r27`. This repair is within the existing authorization to fix and release SxLock; it preserves the right-hand layout and R26 export/color fixes.

Confirmed code paths:
- Startup loaded current project metadata but did not call any custom-library restoration. Clean timelines therefore hid previously stored uploads. Importing before any video also called only `saveLocal`, which returns without persisting when no session is active. Old sound-store rows held only `{id,data}`, so their names depended on a project snapshot. `restore` also removed custom library entries when switching projects. Existing retained audio rows were not deleted by those paths; actual owner-device contents have not been remotely inspected.
- `discoverEffectDirectory` used an overescaped extension regex and skipped normal incoming WAV/MP3/M4A files. The current repository incoming directory has only its README, so this is a separate latent defect, not evidence of missing repository audio.
- `duration` fell back to a one-second timeline for unknown/infinite browser duration. Controlled real-playback test with only the browser metadata getter delayed reproduced currentTime1.114667s while slider max/value were both1. Native MP4 was stable in this desktop browser; the owner's exact Android metadata sequence is not claimed reproduced.

Correction:
- Recover the independent custom library from existing sound rows, using current/previous/stored backup metadata for legacy names. Keep orphan audio visible as Recovered recording. Persist name/type/capture beside original audio without changing database identity or audio bytes. Save imports before a video is loaded; preserve the library across project switches. Restore only rows whose audio still exists, so metadata for explicitly deleted recordings does not resurrect them. Existing approved-effects bridge, favorites, source masters and project backups remain preserved.
- Read the selected video track's actual final timestamp before enabling playback. Seek scale, frame stepping, effect cutoffs and restoration share that duration. Do not seek to the end or restart the video to infer it. Fix the incoming filename and display-name regexes. Visible releaseR27 / script29; export engine remains the validated R26 module.

Validation before release:
- Real Chromium/mobile viewport: three retained legacy/orphan/standalone sounds recovered, approved bridge and uploaded-directory fixture present, clean timeline remains empty and recovery project unchanged. Import before video survives reload; project switch retains the library; explicit delete stays deleted after reload. MP4, durationless WebM and delayed browser metadata all keep the first-play slider aligned. In the delayed case currentTime1.104s, slider1.032s/max40s rather than1s/max1s. Restart checks pass. Zero page-script errors. See `sxlock/review/20261028/r27_library_playhead.json`.
- Existing51 state/provider/duration tests pass. Full media matrix and actual UI export/download pass; independent FFmpeg measurements pass exact picture preservation, all audio correlation windows, 44.1kHz, positive source offsets, repeat export and required CFR conversion. See `r27_export_measurements.json`. The UI driver now waits for timing-read completion before inserting, matching the disabled real controls.
- Added persistent-library/first-play regression and durationless WebM fixture to the existing GitHub workflow. Physical Android and the owner's recovered-recording count need observation on their browser; fixture recovery is not a claim of inspecting that private store.
- Committed/deployed/live verification follows below. No production deployment is claimed by this pre-release checkpoint.


### R27 deployed and live-verified checkpoint
- Code commit `5511a89fb82cac1392cfffb4669f7b4ac1ab019a`, PR11, merged as `0e3aa83a9487d8097d7882e938a0f9b6c9ede8a4`. Hosted push40723150088 and PR40723156228 checks both passed. Main regression40723675101 also passed. Pages40723675201 build/report/deploy completed successfully.
- Live page confirms `GS-TOOL-SXLOCK · R27` and script29. The same isolated Chromium test against the deployed HTTPS site passed retained-library recovery, filename recovery, approved/uploaded-directory availability, clean timeline preservation, import-before-video/reload, project switching and explicit-delete persistence. It accessed only synthetic test data in a disposable browser profile.
- Live first-play results: MP4 currentTime1.101333s, slider1.071/max40; durationless WebM1.113966s, slider1.098/max3; delayed browser-duration case1.114667s, slider1.081/max40. Restart passed; zero page-script errors. The old controlled case was pinned at1/max1. Actual owner-phone storage and physical Android remain uninspected; open R27 in the same browser/profile to recover its retained uploads automatically.
- Existing color/export encoding, soundtrack timing, source masters, approved effects, captions hold and established layout are preserved. Rollback remains R26 maindf3c816; reverting does not require clearing browser data. Do not re-run production or recreate source media for this completed repair.

## CapLock R1 prototype — October 28, 2026

Owner explicitly requested an independent caption tool and navigation from Tools, AspectLock, SxLock and PreviewLock. This is new caption work, not a resumption of the old SxLock renderer changes. Baseline main `52984f0eaa1e47aba57b87931d753e0973ff751f`; isolated branch `feature/caplock-r1-20261028`. Owner subsequently removed ZLock integration: AspectLock handles composition. No Z-map/layer migration is included.

Implementation/verification/remaining gates: [CapLock README](caplock/README.md), [protected baseline](caplock/BASELINE.json). Independent caption editor with global styles/local overrides, manual integer frame timing, frame-sample preview where WebCodecs supports it, SRT/VTT and editable JSON/recovery. Navigation-only page releases: SxLock R27.1, AspectLock R26.1, PreviewLock R27.1; existing media engines and source assets unchanged. Legacy PreviewLock catalog labeled R0.3 separately.

Seven core tests and real Chromium153 phone-viewport prototype checks passed. No physical Android, authenticated owner cloud-library operation, cloud project save or burned-in video export is claimed. R1 is a functional prototype, not production-ready. Deployment/commit receipts are separate from these local checks.


### CapLock R1 deployment and live verification

PR #12 merged as `4ce921bd4fdb3819ab94d9c8b6863880b7631e42` from final feature head `86f37ffde024228b08c4af1da4058c1b8ccca64e`. Seven small baseline/implementation/navigation/validation commits are retained on `feature/caplock-r1-20261028`. Rollback is baseline main `52984f0eaa1e47aba57b87931d753e0973ff751f`; keep originals and browser databases.

Main hosted runs all succeeded: CapLock prototype `40754893942`, SxLock full media regression `40754893806`, GitHub Pages build/report/deploy `40754887730`. The existing 51 state/provider tests also passed locally; SxLock engine/dependency/catalog bytes remain identical to baseline. One earlier SxLock job `40754201838` intermittently failed the inherited alpha-color fixture; unchanged-code subsequent branch/main runs passed. No renderer correction or engine replacement was made. An early CapLock CI HTTP startup race was fixed with server readiness checking; two attempts to open the live page before Pages finished are not counted as app verification.

A fresh disposable Chromium153 profile loaded the actual published HTTPS R1, imported generated25/30fps fixtures, passed frame stepping/select/IN/OUT, global/local/reset, undo/redo, split/merge, play/pause/resume, downloaded/reopened project JSON and verified stable IDs/timing. Invalid video is correctly reported as import failure. Phone viewport390×844: right rail,9:16 ratio0.562502, no horizontal overflow. All five live Tools/AspectLock/SxLock/PreviewLock launch entries passed; zero page-script errors. Only synthetic fixture browser state was accessed. Source media were not uploaded or altered.

Direct launch: https://keythjyles.github.io/Vitals-Tracker-v1.0/tools-home/tools/caplock/?v=R1 . This establishes deployed/browser-tested prototype status, not physical Android, cloud project saving, owner-session cloud playback or deterministic captioned-video export. Those remain the explicit next gates in CapLock README. Owner's ZLock-abandonment instruction is preserved; AspectLock remains the picture compositor.


## CapLock R2 — transcript-first Gemini animation workflow, October28,2026

Owner correction: use Gemini for prompt-driven transparent caption animations; CapLock prepares literal segmented transcript/word directions and exposes imported layers over the completed bed. Keep native captions collapsed. Terminology is **Rotate** (flat2D), explicitly selected before editing; Square resets exactly0°. No ZLock/third-axis implementation.

Baseline/rollback: main `ebdd2eb04f9570a1d8a0d2a440beaade600476d6`. Work branch `feature/caplock-r2-gemini-layers-20261028`. Scope is CapLock plus its release metadata/test workflow; no AspectLock/SxLock/PreviewLock media engine, source, audio library or project database is changed. See updated CapLock README for architecture and limits.

Implemented: transcript-first page; stable selectable word IDs/effect directions; move words within/across/new phrases; global draft/approved visual protocol with truly independent per-segment prompts; copy/Open Gemini handoff; second-page viewer with in-bed load controls; separate transparent animation/graphic/audio preview tracks, frame boundaries/source trim, position/width/opacity/visibility/stacking; opt-in Rotate and exact Square; clip/text undo/redo and version2 JSON recovery. R1 reads forward-protected via version2 rejection; R2 imports R1. Native caption controls remain optional/collapsed.

Local checks:12 Node tests pass; disposable Chromium153 phone viewport validates entry/navigation, word movement/effect retention, protocol opt-out, actual VP9 alpha-WebM import (corner alpha0/center255), rotation lock/reset, placement/undo, play/pause/resume and JSON/reconnect/remove/undo. No script errors or horizontal overflow. Source files remain separate. Native overlay timing is preview behavior, not deterministic render acceptance. No finished-video export, cloud project-save receipt, automatic Gemini generation/asset exchange or physical Android acceptance is claimed. Commit/deploy/live receipts follow separately.


### R2 deployed/live verified and owner layer-preservation directive

PR #13 merged as `ac36877bb5007dff31298c5f8f864d280296ca2b` from feature head `b033e19ad9ef10d3c19e0c067135fa7a9b557588`. Hosted main prototype run40762768612 and Pages build/report/deploy40762768837 both completed successfully. The actual published R2 was opened in a disposable Chromium153 profile at390×844 and passed the full browser test: transcript-first navigation, word effects/movement, independent protocol, in-bed file load, real VP9 alpha-WebM (alpha0 corner/255 center), opt-in Rotate and Square, drag/undo, playback, native fallback, project JSON/reconnect and remove/undo. Zero page-script errors,9:16 scene and no page overflow. This establishes deployed desktop-browser/mobile-viewport behavior, not physical Android or final-export acceptance.

Live: https://keythjyles.github.io/Vitals-Tracker-v1.0/tools-home/tools/caplock/?v=R2 . Finished-video export, cloud project save and automatic Gemini exchange remain incomplete.

The owner's subsequent direction is recorded in [the GS layered production model](../CAPLOCK_LAYER_PRODUCTION_MODEL.md): bed, animation, sound and captions remain independent synchronized sources; preview/save never flatten them; explicit final render creates a NEW master and leaves the original bed untouched even at publish. Preserve layer projects after export. Future recorded-performance-to-GS-voice conversion with companion transcription is planned only; no paid voice work is authorized or implemented by this release. The full four-role UI/shared final renderer remains to build, not implied by this architecture record.

## PreviewLock R28 — October29 playback repair and reference layout
Owner reports blank preview and requests tight right-hand controls, explicitly naming SxLock/AspectLock as references. PreviewLock only: stage-left/right82px rail, paired frame steps, compact stacked actions/name-only rows. SxLockR27.1/AspectLockR26.1 remain locked unchanged. Exact file opens before library; backend traverses all Dropbox pages. Auth retained; private Drive saved-copy fallback and explicit playback messages prevent silent blank state. 4 frontend and69 backend checks pass before push. Source/rollback c0df90fe; live browser QA follows deployment. No provider generation/spend or schedules changed.

## CapLock R3 — October29 Architect animation and independent speed
Architect supplied17802.mp4 and Gemini-app prompt. Actual10s24fps1280x720 blue-background animation has directional phrase slides, pulsing question mark, large HIVES burst. Prior text-model/Pillow brief was overconstrained; accept blue-key production route with actual removal before calling it transparent. CapLock only: selected-layer0.100–8.000x speed with0.001 numeric precision, ±0.01/reset, source IN/OUT and exact fit-to-bed range. Bed remains1x and its IN/OUT unchanged. Version3 persists new fields and reads v1/v2.17 Node checks pass. Native browser preview/export limitations retained. PreviewLock/SxLock/AspectLock untouched by this release. Rollback307fefab. Live browser verification follows deployment; no provider generation.

## PreviewLock R29 / CapLock R4 — joke project folders
Owner accepts simple native Gemini animation for clipping; requests saved joke text, canonical project folder, preserved source animation, numbered transparent clips, Finish→CapLock and Dropbox working home/Drive backup. Implemented locally in existing tools;89 Node checks pass, including real alpha encode/CAS/source-preservation. Native provider originals preserved; no paid call. New instructions: jokelab/ANIMATED_CAPTION_WORKFLOW.md. Live/cloud/browser receipts follow in jokelab/runs/GS-CAPTION-PROJECT-20261029-01.json. Rollback2d3ae5b3. SxLock/AspectLock unchanged.

## R4.2 finishing pass — caption project continuity
New overlay/audio and external library imports now enter the same joke project before the editor references them, with serialized writes and visible failures.91 local checks pass. Pebble's17 Drive files are raw-byte/SHA256 verified; nine actual alpha caplets and original bed are in Dropbox. Run GS-CAPTION-PROJECT-20261029-01.json now carries storage receipts and prior live browser metrics. R29 single-column/bottom-row layout and R4.1 real bed/alpha playback passed live; R4.2 code e3df87045f1e83533831c58984dbbc59a2a476b0 is live: GitHub checks40984836802 and Pages40984834870 succeeded; Render dep-dbhuvp2vcj2c73f91o4g is live; browser title confirms R4.2. Authenticated phone handoff remains unverified, rather than inferred from tests. No paid generation, new timer or posting changes.

## AspectLock R26.2 — restore compact precision controls

Owner reports oversized scrolling right-hand controls; source confirms min-height44px from ad1e2a9 plus overflow-y:auto from d4647b6. Replaced only the rail CSS with ten compact fixed rows (maximum32px), all actions in existing order, no inner scrolling; short viewports retain a288px player minimum. Source/export/placement/playback handlers and local alignment key are identical apart from visible/spec releaseR26.2. Script syntax passes. Live verification follows deployment; physical phone not yet verified. Baseline/rollback main7e961d1df43233f990dabf43481d0337e769c5f4. Adjacent tools and production media unchanged. No AspectLock README existed; existing ANIMATION_LAB_RUNBOOK.md is its operating guide.

## Owner correction — CapLock R5 / AspectLock R27

CapLock is the multiple-item version of AspectLock, with SxLock's matrix, compact insertion list and tap-to-edit properties below the player. Player-first entry replaces compulsory transcript-first navigation; existing transcript/Gemini tools remain. Both tools pause on item selection, scrub and source import, with direct bed/item-start seeking. Existing CapLock project schema/references, speed/transform/undo/cloud saves and AspectLock compositor/export remain; SxLock is read-only.22 local Node checks pass, including source-derived property-selection/pause functions and matrix bounds; all static controls and module syntax pass. Existing CI browser suite extended for multi-item behavior and three AspectLock viewport checks. Live/browser/authenticated phone results are independent in caplock/EDITOR_MODEL_20261029.json. Baseline/rollback `c24ee364317594ce2da2514494d478024b63123e`. No source media, paid generation or schedules change.

### CapLock R5 / AspectLock R27 release verified

Code `f9ce6b4323af26874c82fcb00198559ea693f591`; Pages41003781711 success; browser CI41003659943 success (22 Node checks plus complete media/interaction suite). Actual deployed R5 exercised with the preserved Pebble bed plus9.webm/5.webm; two compact rows, sheet edit, F126 paused, all three videos ready4/error-null; rail431px scrollHeight431px. Deployed AspectLockR27 list/sheet/ten-button fixed rail verified347/347px; private media and physical-phone acceptance remain separate. Test media server byte-range handling corrected before final success; same-file bed reselect and actual-frame readiness also repaired before release. Exact evidence: caplock/EDITOR_MODEL_20261029.json. No SxLock file, approved master, provider generation or schedule changes.

## CapLock R6 — finished-caption import and explicit placement

Owner removes Source information and requires clipper→saved source/numbered-components→placement. Latest correction supersedes auto-commit-on-Next: Previous/Next freeze the bed and choose a component; only Insert commits and locks timing/geometry, without advancing. Cloud caption folder defaults to the remembered joke/Pebble project; first pending number is previewed, originals linked and components naturally sorted. Clock above/seek18px flush below player. Version4 persists queue/locks; v1–v3 migrate.29 Node checks and syntax/static control checks pass; browser/deployment receipts follow in caplock/CAPTION_PLACEMENT_R6.json. PreviewLock change is caption-module handoff/cache only, engine/layout R29 preserved. SxLock and AspectLock remain unchanged. Baseline/rollback6052c78778c78e931b7ed3d54eb1530f7f508c18; preserve v4 projects and source media.

## Studio shell — governing owner direction, October 30, 2026

Read [studio/STUDIO_DIRECTION.md](studio/STUDIO_DIRECTION.md). One project/bed loads associated assets; studio-owned grid/list picker with real preview; shared state across top module tabs; Next element/Previous select paused, Insert commits, Next phase saves and advances. CapLock/AspectLock are specialized composition modules. Direction documented; shell/picker adapters are not yet built. Current R6 placement work remains bounded and originals/proven tools stay intact.

### CapLock R6 release verified — October30

Code `67da085ebff863aa0d94a7619e5d8922e150f467`; branch CI41061610623 and main CI41062054097 success,29 Node checks plus existing CapLock/AspectLock media and interaction regressions. Browser fixtures verify default project folder, source preview, natural numeric ordering, paused Previous/Next, separate locked Insert, saved queue/positions and the real clipper Finish popup restoring the same project/caption workspace. Pages41062052822 success; live visible R6 verified with exact preserved Pebble bed plus1/2/9.webm. Next selects2 at pausedF0 while placed count stays0; explicit Insert1 creates exactly one locked row; Next2 leaves that row unchanged. Source information removed; clock above/seek flush below. Live files used optional local ingress; authenticated owner-phone cloud writes and physical-phone acceptance remain unverified. Full evidence: [CAPTION_PLACEMENT_R6.json](caplock/CAPTION_PLACEMENT_R6.json). No SxLock/AspectLock source, original media, paid generation or schedules changed. Studio shell/shared picker remain planned per the direction above; per-item freeze/speed ramps and final CapLock export remain unfinished. Rollback6052c787; preserve v4 projects.

## CapLock R7 — project picker and centered workspace verified, October30

Code `91909fbc545c7c2c0636dac3bb14462593ebe5ee`; branch CI41077605656 and main CI41077810783 passed34 Node checks plus complete CapLock/AspectLock/clipper regressions and new project-entry browser flows. Pages41077810622 succeeded. Primary Load video is sticky at top and opens an immediate searchable project-owned grid/list picker with actual previews, saved text/assets, and optional other-folder/device ingress. Saved projects restore bed and editing state; known catalog originals are hashed and preserved on explicit Open, with duplicate reuse. No source changes on browse. Scene fits available dimensions at9:16 and centers across390×844,360×640,720×390; rails do not scroll. Live R7 actual Pebble catalog preview and preserved bed readyState4/error-null/paused, containment true, center error below0.01px. The separate cloud browser lacks owner-phone auth; fixtures prove connected behavior, not phone-cloud acceptance. Receipt: [PROJECT_ENTRY_R7.json](caplock/PROJECT_ENTRY_R7.json); procedure: [PROJECT_PICKER_R7.md](studio/PROJECT_PICKER_R7.md). Complete studio shell/adapters and historical upstream reconciliation remain unfinished. No SxLock/AspectLock source changes, paid generation, source-media changes or scheduled-post changes.

**Owner clean-start directive:** once owner testing is finished, begin with an empty working project and build from saved joke text. Test/rejected/bad assets belong outside active selection with recoverable lineage. Do not erase approved originals or paid assets as tests. No cleanup was performed and no production fixture files were uploaded by this release. Rollback `e40520366a38bc76a66ffb5fbd1650b97550eba3`; preserve schema4 workspaces/media/history.

## CapLock R8 — focused surfaces and project-only entry verified, October30

Behavior `6a5c596c35e47f0ed76b3436f2ae3fc5ed9db0de`; branch CI41082582464 and main CI41083008855 passed39 Node checks and full browser suite. Real CDP two-touch pinch halves only the bed, resize/controls expand overlay beyond the bed, fixed viewport and paused sources remain unchanged, locked placements reject resizing, schema5 JSON persists transforms, pull/tap reveals tucked project controls, dock remains visible through Save/export, and individual asset download bytes match source. Pages41083007405 succeeded. Live actual Pebble/1.webm tested at bed40.96% and overlay140.625%, ready4/error-null/paused; no original bytes changed. Owner-phone/cloud acceptance remains separate. [Operation](caplock/FOCUSED_WORKSPACE_R8.md), [evidence](caplock/FOCUSED_WORKSPACE_R8.json).

Entry is **Open project**, not a bare-file picker. All recorded project assets are revealed within the suite and individually savable: text/scripts/transcripts, clips, sounds, caption sources/cuts, alternates/reactions, HeyGen/ElevenLabs outputs and settings/lineage. Complete historical upstream reconciliation and the cross-module shell/adapters remain unbuilt. Future performance records bind exact versions/platform post IDs/dates/metrics and separate paid/organic; no analytics job implemented. Clean start remains pending owner testing; no cleanup, production test upload, paid generation, SxLock/AspectLock changes or schedule changes. Rollback1823fc8e; retain schema5 and all sources/history/receipts.


## Current correction — CapLock R9, October 30

Insert records an editable layer; it never flattens media or automatically locks properties. R6–R8 automatic locks migrate without source, timing or geometry loss. Tap a placed name to edit; Apply settings stays at the sheet top. Move / size or Rotate returns to the canvas. Done or blank space clears selection; Hide/Show changes visibility without deletion. Previous/Next returns to placed items paused at their saved insertion. Schema6 reads1–5; preserve schema6 JSON on rollback.

Project/title/version controls hide after load. From a scrolled page, pull to the top, then pull again to reveal; tapping the grip is an explicit alternative. Independent bed/overlay transforms remain. Full studio adapters, in-item freeze/speed mapping, finished-video export and performance metrics remain unfinished/planned.

Behavior commit `34262bb6142c1282975d4d536d5bb99fc26ddf5a`:43 Node tests and full browser regressions passed (branch41087473606, main41087733684); Pages41087733216 succeeded. Live actual Pebble/1.webm/2.webm review verified insertion, return, X37 applied after insertion, deselection, Hide/Show, tucked drawer and paused ready4/error-null video. Owner-phone and owner-private-cloud acceptance remain separate. See CapLock EDITABLE_LAYERS_R9.json for evidence and the fixed restore-selection regression. No original-media mutation, production test upload, paid generation, SxLock/AspectLock change or schedule change. Clean-start cleanup waits for owner testing.

Historical lock instructions below are superseded by this correction.

---

