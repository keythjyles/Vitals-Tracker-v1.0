# InChat MixLock

**GS-TOOL-INCHAT-MIXLOCK · R2**  
Canonical protocol · December 4, 2026  
Recorded by GS-A0-20261203T042514302Z-2IGZ73CP under Keyth's explicit instruction.

## Invoke in another Work chat

> Open InChat MixLock for [project/video]. Read the canonical InChat MixLock protocol on the existing Command board, retrieve the project's narration and score, and show the mixer in this chat.

Canonical source: https://github.com/keythjyles/Vitals-Tracker-v1.0/blob/gs-command-center-r1/tools-home/tools/command-center/protocols/INCHAT_MIXLOCK.md

This is a reusable workflow, not a globally installed native ChatGPT command. The receiving Work chat needs access to this protocol, the private source kit and the project's audio files, plus execution and in-chat display capabilities. Discover those capabilities before declaring them missing. Preserve that chat's own session identity and existing task ownership. Do not use Spaces, create another board, deploy a website or change SxLock/AspectLock to open this mixer.

## Scope and controls

One pass mixes exactly two components: narration and score. Keep the panel simple: Play/Pause next to the controls; each track has independent start and end percentages, transition start and duration in seconds, and a live **Now** percentage. The common ruler seeks the full project/video duration under a fixed playhead, including silent time beyond a shorter source/reference; dragging an individual waveform changes that source's placement independently. No equalizer or extra tracks in this pass.

**General default: EOF.** A new project's transition runs to the end of its video. With a transition beginning at zero, it lasts the full project duration; changing its start updates the remaining duration to EOF. Resolve EOF against project/video duration, never a source file's length or the shorter audition reference. In EOF mode the transition start must be within the project, including its end; reject or clamp a later start. A start exactly at EOF is a zero-duration change.

Five Lessons retains Keyth's explicit **40-second** transition as this project's override:

| Component | Start | End | Transition starts | Transition lasts | End level reached |
| --- | ---: | ---: | ---: | ---: | ---: |
| Narration | 75% | 85% | 0 s | 40 s | 40 s |
| Score | 18% | 23% | 0 s | 40 s | 40 s |

Each track offers EOF or an explicit duration, with independent editable endpoints and timing. Decreasing ramps and immediate changes are valid. Clamp gain to the supported 0–100% range. Do not couple an end setting to a start setting.

**Now is the actual applied automation gain at the project playhead**, shown to one decimal place; it is not a loudness meter, a percentage of perceived loudness or a measurement of signal energy. The counter and the audible preview must follow the same project clock when playing, paused, seeking or editing. A source can be silent while its scheduled gain is nonzero.

## Canonical gain and timing

The kit's `envelope.cjs` is the canonical `linear-project-time-v1` definition and is injected into the panel and required by the renderer. Resolve an EOF duration from project end before evaluating this same curve. Record the EOF/explicit-duration choice in the captured blueprint as `automation.duration_mode` (`eof` or `seconds`), along with numeric `ramp_duration_seconds`. EOF stores the resolved duration at capture; the validator rejects a stale snapshot or a start beyond project EOF so a later renderer cannot silently reinterpret it. Store percentages as linear gains, for example 75% = 0.75. For project time t, transition start s and duration d:

- For d > 0: gain(t) = start_gain + (end_gain − start_gain) × clamp((t − s) / d, 0, 1).
- For d = 0: hold start_gain while t < s, then apply end_gain at and after s.
- Hold the start value before the transition and the end value afterward. Do not add an implicit fade, normalize, limit or compress the rendered automation. The preview uses only its documented brief transport fade when starting or stopping playback; this is separate from the displayed automation gain.

For the Five Lessons 40-second override, counters at 0 / 20 / 40 seconds are narration 75 / 80 / 85% and score 18 / 20.5 / 23%. Moving a source does not move its project-time gain envelope. Sample positions use floor(seconds × sample_rate + 0.5).

`source_offset_seconds` is a nonnegative trim-in; `project_offset_seconds` is placement on the project timeline. A positive trim must never expose source audio before its placement. For project sample j, source sample = j − placement_samples + trim_samples; the first audible project sample is at least max(0, placement_samples). Negative placement clips the source at project zero. A signed drag can normalize to trim=max(0,−drag) and placement=max(0,drag).

## Resolve and verify sources

Retrieve the actual current project sources and their provenance from its saved production index. Record each file's identity, full SHA256, duration, sample rate, channels and existing gain or time processing. Do not substitute unrelated media or manufacture a source location. Keep original/raw media, dry stems and previous versions.

Use original high-quality audio for rendering. R2 requires mono or stereo inputs already prepared at the project sample rate and writes stereo output; any necessary resampling must be an explicit preparation step. The panel's compressed embedded listening copies are previews only. A source with known prior gain must be explicitly restored to its unity reference before applying the new envelope; do not compound old and new ramps. Recovery is allowed only when the exact prior processing is documented and invertible. Stop the affected operation if that evidence is missing. Preserve already approved tempo/pitch processing unless Keyth directs a change.

The R2 Five Lessons audition uses the existing **55.4-second lessons-only** reference. It excludes the replacement warm outro and is not the final 59-second composition. Its source references already contain old ramps; the project blueprint records the exact inversions. Do not treat that audition's duration, sources or legacy ramp times as defaults for another video. The user-supplied score in this reference is **Five Lessons of Light**, not a newly chosen track.

Keep project audio, base64 payloads, credentials and private source paths out of public operational documents and the portable source kit. Retrieve project files privately when building a panel.

## Build the panel

Load the current in-chat display guidance. Use the kit's template and builder with verified media; do not recreate the controls or gain math from memory. Display a self-contained in-chat panel, with actual audition audio, unique element IDs and no remote API calls. Keep it within the display size limit. Preserve the tool name, ID and R2 release identity in the visible header and blueprint.

Changing a control auditions parameters; it does not authorize publishing or alter a production file. Preview errors must report the actual error and must not show a false playing state. Source/logic tests and real browser playback are different evidence. Do not claim browser or phone listening checks that were not performed, and do not work around a denied browser action.

## Capture settings and render

The primary handoff is Keyth's ordinary spoken or typed instruction. The agent applies those exact levels and timing to the source-bound saved blueprint, preloads the mixer, and checkpoints that known recipe. Do not require Keyth to paste an invocation, URL, source kit or JSON. Automatically retrieve the protocol, private kit and project sources through the connected tools. Preserve unspecified settings from the verified project recipe.

Current R2 slider edits remain client-local unless a supported host submission actually delivers them. Do not infer that changes were captured just because a slider moved. If an unsubmitted change is genuinely missing, ask for the changed values in ordinary words; never demand a pasted configuration or render guessed values. The optional Copy settings/manual fallback may remain available for users who choose it; it is not Keyth's required workflow. There is no verified automatic bridge from unsubmitted client-local controls to another chat or renderer.

When Keyth instructs the agent to apply/render the exact known settings, execute that exact pass without another general approval stop. Validate against the kit schema and runtime validator, resolve sources, verify hashes, recover documented prior gain, and render offline from the original high-quality audio. No hidden normalization, limiter, new pitch processing or new tempo processing. The renderer reports sample peaks and clipping; return a clipping issue for correction instead of silently changing the mix.

Preserve an immutable blueprint copy and render receipt with source, envelope and output hashes, output duration/rate/channels, placement bounds and peak/clipping evidence. Save the resulting audio, requested stems and receipt with a new pass/version ID. If replacing audio on a locked video, copy the video stream and preserve timing; verify the video packets/timing rather than unnecessarily re-encoding the picture.

One command sequence is documented in the kit README. Use `build_widget.cjs` for the preview and `render_mix.cjs` for high-quality audio. Do not render the production mix merely to demonstrate the panel or run the kit's synthetic tests.

## Subsequent passes

Preserve dry components and the prior blueprint so existing narration/score levels can be revised without compounding processing. For an explicitly requested later add-track pass, the renderer can accept `pass_kind: append` and `allow_baked_base: true`: the previously rendered `base_mix` remains untrimmed at unity, and one `added_track` receives its own envelope. Never silently apply the default narration 75→85% ramp to a baked mix. This does not add another mode picker to the two-track panel.

## Independent review and board ledger

Use an independent reviewer for the exact final panel, kit and renderer version. Check the Five Lessons override counters at 0/20/40 s, the new-project EOF default, EOF recalculation against project rather than source/reference duration, arbitrary transition timing, pre/post holds, decreasing ramps, duration-zero changes, pause/seek/edit behavior, source trim versus placement and gain-clock independence. Render meaningful tiny numerical fixtures to verify actual samples and receipts, including an append base at unity. Verify source recovery against recorded hashes and reject source mismatches. Label mock/static checks as such; they do not prove browser playback or artistic quality.

Record protocol location, kit identity/hash, exact panel hash, source identities, current defaults, test evidence, actual limits and next action on the existing Command board. Verify delivery receipts and a fresh board read before claiming synchronization. Do not create new persistent workers or schedules. Send routine defects to the creator, then recheck the correction independently.

For Five Lessons, retain the production order: approve B-roll and subtle per-scene KB first, then graphics, then score. Do not use this audio-panel task to change the picture, replace sources, generate music or run a new vidIQ report. No new vidIQ report until Keyth orders it.

## Verified R2 package · documentation revision1

The source package's README handoff was corrected without changing runtime R2. All11 other package files, the displayed panel and audio remain unchanged. [Docs1 independent review](INCHAT_MIXLOCK_R2_DOCS1_QA.json) and [exact package manifest](INCHAT_MIXLOCK_R2_DOCS1_MANIFEST.json) verify the documentation-only difference. The original R2 archive remains preserved at native file ID `libfile_fde3_f-03e7f0a616948191952c7d9c8479a598_9675f61bc11081918e656e6e56c81630`, SHA256 `ad383ac658e65d07d308a527dfa09819cbc8f0b930844ad0e99c95f1c1ca31c4`; the prior R2 code/renderer QA remains applicable.

- Portable source package: `InChat_MixLock_R2_Docs1_Source_Kit.zip`, 29,959 bytes, 12 media-free source/test files.
- Package SHA256: `b9e7340ad460c45754c64b145453f0789527fa2611849550a92692ee68e2e107`.
- Private package: [InChat_MixLock_R2_Docs1_Source_Kit.zip](https://chatgpt.com/library?file_id=libfile_fde3_f-0a03895621e08191bfcddf2de19d6e0a_9675f61bc11081918e656e6e56c81630&account_id=personal). Native ID: `libfile_fde3_f-0a03895621e08191bfcddf2de19d6e0a_9675f61bc11081918e656e6e56c81630`.
- Exact displayed R2 panel: 792,773 bytes; SHA256 `772fd39b51e477a343ea89a85b1587a942456f1f49ad9a7b6cb9436f5754f336`.
- Shared envelope/EOF helper SHA256: `d2767c263bc2da740ad327697c53ad90ba184b898e5507cd6566b7bddb0e2acb`.
- Initial Five Lessons explicit40s blueprint: [InChat_MixLock_R2_FiveLessons_Reference.json](https://chatgpt.com/library?file_id=libfile_fde3_f-b5a9b92e31148191beaeb4b79e7398d8_9675f61bc11081918e656e6e56c81630&account_id=personal), SHA256 `cd41f54790a15fcb65721be751268adea161fdc0963857f8a01a605822455134`.
- Independent review: [INCHAT_MIXLOCK_R2_QA.json](https://chatgpt.com/library?file_id=libfile_fde3_f-258e49b8f81c8191996a6a74e36286b0_9675f61bc11081918e656e6e56c81630&account_id=personal), SHA256 `48a6f71c43430f7c764514abb053a2c02979cf3824217877ffec489cab496548`.
- Targeted review evidence and startup additions: [InChat_MixLock_R2_Review_Evidence.zip](https://chatgpt.com/library?file_id=libfile_fde3_f-c7fca1052d48819181041f17adfcfe60_9675f61bc11081918e656e6e56c81630&account_id=personal), SHA256 `b7c4ea731e88cca3720875031f89230ee060bb67ca3b72c13a616953eb7a7342`.
- Shared discovery entries: repository `AI_MUST_READ.md` and `tools-home/tools/command-center/OPERATING_INSTRUCTIONS.md` register the name, exact-level workflow, natural-language invocation, required access and canonical protocol. These are project startup instructions, not a global native chat command.
- Review scope: targeted EOF schema/source/static/mock checks and six independent EOF/boundary checks including three actual synthetic FFmpeg renders. Current Five Lessons explicit40s values and unchanged R1 source/preview gain lineage verified. Actual browser playback, phone layout/touch and physical hearing remain unverified under the existing browser security denial; no workaround. No production mix was created.

## Previous R1 release

R1 is retained unchanged. Its general fixed40s example is superseded by the owner's EOF default. Five Lessons' explicit40s choice is retained. [R1 protocol snapshot](https://github.com/keythjyles/Vitals-Tracker-v1.0/blob/27e2265ea16e72f1b2a1257cfff4c93048baf8bb/tools-home/tools/command-center/protocols/INCHAT_MIXLOCK.md). R1 source-kit SHA256 `853a3381cc4c538c1ef952b9e8edd399ab24a92287db12aecca28a55dee00a95`; saved private file `libfile_fde3_f-335f322c19408191b4eb56242c56c227_9675f61bc11081918e656e6e56c81630`. Do not use R1 to infer current defaults.
