# Audio Mixer · GS-TOOL-MIXER · v3.0

Use the existing Vitals Tracker Tools → Audio Mixer page for full production mixing. The page extends v2.8; SxLock's protected interface and export engine remain unchanged.

Automatic speech-triggered ducking is **OFF by default**. It is available only through the explicit checkbox. Fixed reductions act on an entire selected passage, including narration pauses. “Lower by 20%” multiplies the existing progressing level by 0.8. Ease down and Ease back set transition durations. Overlapping passage reductions multiply.

Each original source belongs to Narration, Score or Sound effects. A channel master scales every layer in that channel; a layer master scales that source. Both multiply the independent progression, passage reductions and source fades. Neither changes established timeline points. “Now applied gain” shows the combined scheduled gain, not perceived loudness or a signal meter. A silent source can have a nonzero scheduled gain.

Add progression points with a project start time, target percentage and transition duration. Blank transition means project EOF. Zero means an immediate change. The target holds after the ramp. Moving or replacing a source leaves project-time progression intact. Source IN/OUT, placement, speed and fades remain independent. Blank source OUT means natural EOF. Same-speed end trim only shortens the selection. Rate changes are explicit and also change pitch.

Play mix is beside each level; the project transport and clock remain directly available. From start rebuilds the audio context while retaining the mix. Browser recovery saves sources by SHA256 and settings separately in IndexedDB. This is same-browser recovery, **not cloud backup**. Export settings for a portable recipe; retain original cloud assets and existing project indexes. Opening v2.x settings retains gains, timing and fades. Replacement scores reuse the recipe. Media Insert stages original bytes and a separate unrendered checkpoint through the existing shared composer.

Render final mix produces stereo 48 kHz WAV or a validated MP4 with an exact recipe and output hash receipt. WAV is limited to three minutes on the phone. MP4 uses the existing SxLock timestamp-based offline export and local AAC fallback, preserving supported original integer-CFR H.264 picture packets. Unsupported cadence is rejected rather than silently interpreted as25fps. No normalization, limiter, hidden EQ or automatic tempo change is applied. Over-full-scale output fails with instructions to lower the overlapping levels.

Prepared-session video/music/tracks URL fragments remain supported through HTTPS sources; playback credentials are never copied into recipes. The page never sends media to a paid provider or publishes a social release. Connected cloud account access, physical-phone behavior, subjective musical acceptance and a successful browser export are separate evidence.

Validation: `node --test tools-home/tools/mixer/tests/model.test.mjs`; `python3 tools-home/tools/mixer/tests/qc-fixtures.py /tmp/gs-mixer-v30-qc`; run `qc-production-mixer.cjs` with an installed Playwright/Chromium. The Production mixer regression workflow exercises real WebAudio, PCM, AAC and encoded-picture packet preservation. Exact test and release receipts belong in `review/`.

Rollback: restore source from baseline `fbe939b9`, retaining new recipes, original source files and recovery database. Earlier v2.x clients cannot interpret v3 progression/passages; keep the exported v3 recipe.
