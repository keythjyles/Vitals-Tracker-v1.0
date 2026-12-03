# Independent media insertion acceptance

These scripts exercise the native editors and download their actual rendered files using disposable generated sources. They perform no production-media operation, cloud save, paid request or publication.

From the repository root:

```sh
python tools-home/audits/qc/make-media-fixtures.py
python tools-home/tools/sxlock/tests/make_fixtures.py /tmp/sx-media-audit
node tools-home/audits/qc/verify-sx-mix.cjs
node tools-home/audits/qc/verify-media-insert.cjs
node tools-home/audits/qc/verify-media-handoff.cjs
node tools-home/audits/qc/verify-assembly-render.cjs
node tools-home/audits/qc/verify-caption-route.cjs
```

After the actual GitHub Pages deployment succeeds, `node tools-home/audits/qc/verify-live-media.cjs` checks the public Tools/CapLock/SxLock pages with a unique query, matches loaded source hashes, and uses only the disposable local sources. It blocks all HTTP writes and external service requests. This separate live receipt is not produced by the local checks above.

The AspectLock R43 follow-up uses `node tools-home/audits/qc/verify-aspect-r43.cjs` after the standard CapLock fixtures have been generated in `/tmp/caplock-fixtures` and the disposable QC sources above exist. It compares the protected R42 renderer/spec/vendors and prior 38 sources, runs the native positive-PTS/alpha export fixture, independently checks exclusive OUT, then verifies both original-source handoffs and post-render source availability. Its separate receipt records the R43 candidate; it does not claim the follow-up is deployed.

`node tools-home/audits/qc/verify-live-aspect-r43.cjs --prepare` performs only offline prerequisite checks. After an observed successful R43 Pages deployment, set `GS_R43_PAGES_SUCCESS` to that actual run ID and `GS_R43_DEPLOYED_COMMIT` to its deployed merge SHA, then run the same script without `--prepare`. It verifies actual public source bodies, native positive-PTS/alpha and OUT renders, both source handoffs with recipient acknowledgment, and phone viewport layouts. It blocks authentication, external services and HTTP writes. Its separate `LIVE_ASPECTLOCK_R43_20261203.json` receipt preserves the earlier CapLock/SxLock live proof.

Set `PLAYWRIGHT_MODULE` and `BROWSER_EXECUTABLE` to another installed Playwright/Chromium. The supplied defaults are the tested executor installation. `QC_DATA` overrides the generated fixture/output directory; `OFFSET_SOURCE` overrides the SxLock offset source. The handoff test uses the native 30 fps source generated in `/tmp/sx-media-audit`, or `NATIVE30_SOURCE`.

The HTTP server and browser launch in one process because this executor isolates loopback between command sessions. Its runnable headless shell needs `--no-zygote --single-process`; separate fresh browser instances avoid context-recycling limitations. Production app failure is not inferred from an executor socket/context failure.

The final report and JSON receipt bind the reviewed source hashes and observed output hashes. MP4 creation-time metadata can produce a different whole-file output hash on a rerun. Assert frames, timing, pixels, audio and provenance rather than expecting a historical output hash.
