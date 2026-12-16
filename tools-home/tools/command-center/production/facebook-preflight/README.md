# Facebook controlled-release evidence gate — candidate R1

Incident: GS-FB-NATIVE-RECOVERY-20261211. Engineering owner remains GS-002. Facebook automatic publishing is on hold; Keyth handles Facebook manually during recovery.

This is a read-only, standard-library Python validator for receipts gathered through existing permitted native tools. It does not upload, schedule, reconnect, read credentials, call Meta or Metricool, or claim a publishing repair. It is not wired into a scheduler. Every result retains `automaticPublishingMayResume: false`; GS00 must evaluate real independently verified provider evidence before any hold is lifted.

The three stages keep preparation, a verified native schedule, and an observed controlled publication separate. A scheduler `PENDING` row is insufficient. Required structured evidence binds the exact source and intended Page, confirms organic connection and native upload intent, preserves cover review and required native settings, reconciles duplicates, and checks time, visibility, working playback, initial metrics and all seven independent review criteria. Receipt text and reviewer identity fields remain assertions until checked against their actual providers. This validator is an additional diagnostic, not authentication or an authorization boundary.

Run `python3 -m unittest discover -s tools-home/tools/command-center/production/facebook-preflight -p 'test_*.py'` from the repository root. The historical fixture contains eight actual December 4–11 disconnected-Page failure rows; all success fixtures are explicitly synthetic and are not publication receipts.

Example invocation: `python3 facebook_release_guard.py actual-evidence.json --stage published --at 2026-12-11T18:00:00-06:00`. Output is JSON. Exit 2 means blocked; exit 0 means only that the supplied evidence passed the structural checks. Valid stages are `preflight`, `scheduled`, and `published`. Use current timezone-aware timestamps and actual same-production receipts; never use the unit-test fixtures for release work.

The engineering incident and source-bound technical evidence were saved separately, with independent review. All seven native publication acceptance criteria remain unresolved. This candidate has no provider permissions, paid operations, persistent worker, service or schedule.
