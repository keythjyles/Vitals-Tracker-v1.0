# InChat MixLock

**GS-TOOL-INCHAT-MIXLOCK · R1**  
Canonical protocol · December 4, 2026  
Recorded by GS-A0-20261203T042514302Z-2IGZ73CP under Keyth's explicit instruction.

## Invoke in another Work chat

> Open InChat MixLock for [project/video]. Read the canonical InChat MixLock protocol on the existing Command board, retrieve the project's narration and score, and show the mixer in this chat.

Canonical source: https://github.com/keythjyles/Vitals-Tracker-v1.0/blob/gs-command-center-r1/tools-home/tools/command-center/protocols/INCHAT_MIXLOCK.md

This is a reusable workflow, not a globally installed native ChatGPT command. The receiving Work chat needs access to this protocol, the private source kit and the project's audio files, plus execution and in-chat display capabilities. Discover those capabilities before declaring them missing. Preserve that chat's own session identity and existing task ownership. Do not use Spaces, create another board, deploy a website or change SxLock/AspectLock to open this mixer.

## Scope and controls

One pass mixes exactly two components: narration and score. Keep the panel simple: Play/Pause next to the controls; each track has independent start and end percentages, transition start and duration in seconds, and a live **Now** percentage. The common ruler seeks the project under a fixed playhead; dragging an individual waveform changes that source's placement independently. No equalizer or extra tracks in this pass.

The current Five Lessons defaults are instructions, not proposals:

| Component | Start | End | Transition starts | Transition lasts | End level reached |
| --- | ---: | ---: | ---: | ---: | ---: |
| Narration | 75% | 85% | 0 s | 40 s | 40 s |
| Score | 18% | 23% | 0 s | 40 s | 40 s |

All four parameters remain editable independently for each track and for other videos. Decreasing ramps and immediate changes are valid. Clamp gain to the supported 0–100% range. Do not couple an end setting to a start setting.

**Now is the actual applied automation gain at the project playhead**, shown to one decimal place; it is not a loudness meter, a percentage of perceived loudness or a measurement of signal energy. The counter and the audible preview must follow the same project clock when playing, paused, seeking or editing. A source can be silent while its scheduled gain is nonzero.

## Canonical gain and timing

The kit's `envelope.cjs` is the canonical `linear-project-time-v1` definition and is injected into the panel and required by the renderer. Store percentages as linear gains, for example 75% = 0.75. For project time t, transition start s and duration d:

- For d > 0: gain(t) = start_gain + (end_gain − start_gain) × clamp((t − s) / d, 0, 1).
- For d = 0: hold start_gain while t < s, then apply end_gain at and after s.
- Hold the start value before the transition and the end value afterward. Do not add an implicit fade, normalize, limit or compress the rendered automation. The preview uses only its documented brief transport fade when starting or stopping playback; this is separate from the displayed automation gain.

At the current defaults, counters at 0 / 20 / 40 seconds are narration 75 / 80 / 85% and score 18 / 20.5 / 23%. Moving a source does not move its project-time gain envelope. Sample positions use floor(seconds × sample_rate + 0.5).

`source_offset_seconds` is a nonnegative trim-in; `project_offset_seconds` is placement on the project timeline. A positive trim must never expose source audio before its placement. For project sample j, source sample = j − placement_samples + trim_samples; the first audible project sample is at least max(0, placement_samples). Negative placement clips the source at project zero. A signed drag can normalize to trim=max(0,−drag) and placement=max(0,drag).

## Resolve and verify sources

Retrieve the actual current project sources and their provenance from its saved production index. Record each file's identity, full SHA256, duration, sample rate, channels and existing gain or time processing. Do not substitute unrelated media or manufacture a source location. Keep original/raw media, dry stems and previous versions.

Use original high-quality audio for rendering. R1 requires mono or stereo inputs already prepared at the project sample rate and writes stereo output; any necessary resampling must be an explicit preparation step. The panel's compressed embedded listening copies are previews only. A source with known prior gain must be explicitly restored to its unity reference before applying the new envelope; do not compound old and new ramps. Recovery is allowed only when the exact prior processing is documented and invertible. Stop the affected operation if that evidence is missing. Preserve already approved tempo/pitch processing unless Keyth directs a change.

The R1 Five Lessons audition uses the existing **55.4-second lessons-only** reference. It excludes the replacement warm outro and is not the final 59-second composition. Its source references already contain old ramps; the project blueprint records the exact inversions. Do not treat that audition's duration, sources or legacy ramp times as defaults for another video. The user-supplied score in this reference is **Five Lessons of Light**, not a newly chosen track.

Keep project audio, base64 payloads, credentials and private source paths out of public operational documents and the portable source kit. Retrieve project files privately when building a panel.

## Build the panel

Load the current in-chat display guidance. Use the kit's template and builder with verified media; do not recreate the controls or gain math from memory. Display a self-contained in-chat panel, with actual audition audio, unique element IDs and no remote API calls. Keep it within the display size limit. Preserve the tool name, ID and R1 release identity in the visible header and blueprint.

Changing a control auditions parameters; it does not authorize publishing or alter a production file. Preview errors must report the actual error and must not show a false playing state. Source/logic tests and real browser playback are different evidence. Do not claim browser or phone listening checks that were not performed, and do not work around a denied browser action.

## Capture settings and render

Use **Copy settings** to capture the actual current blueprint, including endpoints, timing, offsets, duration and source identities. Report clipboard success only when it succeeds and offer the panel's manual fallback otherwise. There is no verified automatic bridge from client-local control state to another chat or to the renderer. Do not infer that settings were saved just because the user moved a slider.

When Keyth instructs the agent to apply/render the captured settings, execute that exact pass without another general approval stop. Validate against the kit schema and runtime validator, resolve sources, verify hashes, recover documented prior gain, and render offline from the original high-quality audio. No hidden normalization, limiter, new pitch processing or new tempo processing. The renderer reports sample peaks and clipping; return a clipping issue for correction instead of silently changing the mix.

Preserve an immutable blueprint copy and render receipt with source, envelope and output hashes, output duration/rate/channels, placement bounds and peak/clipping evidence. Save the resulting audio, requested stems and receipt with a new pass/version ID. If replacing audio on a locked video, copy the video stream and preserve timing; verify the video packets/timing rather than unnecessarily re-encoding the picture.

One command sequence is documented in the kit README. Use `build_widget.cjs` for the preview and `render_mix.cjs` for high-quality audio. Do not render the production mix merely to demonstrate the panel or run the kit's synthetic tests.

## Subsequent passes

Preserve dry components and the prior blueprint so existing narration/score levels can be revised without compounding processing. For an explicitly requested later add-track pass, the renderer can accept `pass_kind: append` and `allow_baked_base: true`: the previously rendered `base_mix` remains untrimmed at unity, and one `added_track` receives its own envelope. Never silently apply the default narration 75→85% ramp to a baked mix. This does not add another mode picker to the two-track panel.

## Independent review and board ledger

Use an independent reviewer for the exact final panel, kit and renderer version. Check the default counters at 0/20/40 s, arbitrary transition timing, pre/post holds, decreasing ramps, duration-zero changes, pause/seek/edit behavior, source trim versus placement and gain-clock independence. Render meaningful tiny numerical fixtures to verify actual samples and receipts, including an append base at unity. Verify source recovery against recorded hashes and reject source mismatches. Label mock/static checks as such; they do not prove browser playback or artistic quality.

Record protocol location, kit identity/hash, exact panel hash, source identities, current defaults, test evidence, actual limits and next action on the existing Command board. Verify delivery receipts and a fresh board read before claiming synchronization. Do not create new persistent workers or schedules. Send routine defects to the creator, then recheck the correction independently.

For Five Lessons, retain the production order: approve B-roll and subtle per-scene KB first, then graphics, then score. Do not use this audio-panel task to change the picture, replace sources, generate music or run a new vidIQ report. No new vidIQ report until Keyth orders it.

## Verified package record

- Portable source package: `InChat_MixLock_R1_Source_Kit.zip`, 27,915 bytes, 12 media-free source/test files.
- Package SHA256: `853a3381cc4c538c1ef952b9e8edd399ab24a92287db12aecca28a55dee00a95`.
- Private package retrieval: [InChat_MixLock_R1_Source_Kit.zip](https://chatgpt.com/library?file_id=libfile_fde3_f-335f322c19408191b4eb56242c56c227_9675f61bc11081918e656e6e56c81630&account_id=personal). Native file ID: `libfile_fde3_f-335f322c19408191b4eb56242c56c227_9675f61bc11081918e656e6e56c81630`.
- Exact displayed R1 panel: 789,673 bytes; SHA256 `1158e419629b9206f885e5016e680b7d2f1ae9f79c307a731bab268b99803708`.
- Canonical envelope SHA256: `1f5e5c40fa4c15b6aaeecd252b46cac4fe1fae41e9cc6307c27fad548f05b3e3`.
- Initial Five Lessons reference blueprint SHA256: `d11e5f27b610c5a72aaac3d92110c386f830363d58e73769f83bbb6173952f97`; private reference [InChat_MixLock_R1_FiveLessons_Reference.json](https://chatgpt.com/library?file_id=libfile_fde3_f-fc4c3d2ac48c8191a85a747cda48feaa_9675f61bc11081918e656e6e56c81630&account_id=personal).
- Independent review: [INCHAT_MIXLOCK_R1_QA.json](https://chatgpt.com/library?file_id=libfile_fde3_f-86cfe4bac1d48191893c1e176491e9c4_9675f61bc11081918e656e6e56c81630&account_id=personal), SHA256 `b3f914b9a0779d9713f1be3e1cc66ff3db2811722062c210012c117baa240f5f`. Complete numerical/source-test evidence: [InChat_MixLock_R1_Review_Evidence.zip](https://chatgpt.com/library?file_id=libfile_fde3_f-2a072af27a208191b96fc5edf2a2c15d_9675f61bc11081918e656e6e56c81630&account_id=personal), SHA256 `7f25a1500101354074823fe6ffd924b73db78675599f07e4c5cf68a0de90f37b`.
- Actual scope: source, schema, deterministic audio-rendering and explicitly mocked interface checks. Real browser playback and phone layout remain unverified because the available browser route was denied; no workaround was attempted. No production mix was rendered for this panel release.
