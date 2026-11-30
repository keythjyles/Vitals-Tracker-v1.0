# GS 00 Command — Work handoff
Status: development only, not deployed. Command oversight remains separate from implementation. Continue existing branch; do not create duplicate agents or schedules.

## Start
Read AI_MUST_READ.md, AGENTS.md, README.md, relevant service map and tools-home/tools/command-center/{README,EMAIL}.md. Inspect branch changes and current main before modifying. Existing runtime: tools-home/services/previewlock-api; preserve root VA backend and all media tools.

## Current code
gs-command.mjs, gs-command.test.mjs, gs-gmail.mjs, gs-gmail-route.mjs, server.js route integration, command-center/index.html and .github/workflows/gs-command.yml are committed. Tests and deployment are not verified. Dashboard currently lacks working owner authentication; same-origin fetch alone cannot satisfy bearer auth. Ledger currently models one worker per role, insufficient to preserve distinct chat owners and scheduled identities; correct this before import. Gmail metadata reads exist; outbound mail and full body retrieval do not.

## Execution sequence
1. Inspect actual branch, CI results, service configuration and available secure execution/credential mechanisms. Do not print secrets.
2. Fix identity model: immutable session IDs, separate role and worker type, one explicit task owner, support-only scheduled workers, preserved retired identities and handoff history. Add tests for conflicts, idempotency, stale revisions, unauthorized access and storage failure.
3. Implement owner authentication and scoped worker access; verify scheduled execution can use credentials without interactive Space authorization. Never place secrets in prompts, public code or URLs. If secure provisioning is unavailable, report exact blocker.
4. Finish Gmail read/send integration with least privilege, explicit send authorization, mailbox verification, untrusted inbound content handling and delivery receipts. Existing plus-address routing is reported configured; no redundant alias tests.
5. Deploy only after tests pass; verify existing service regressions and rollback. Privately migrate board history, never commit operational data to public GitHub.
6. Coordinate cutover with GS 00 oversight; keep existing board authoritative until verified. Reuse existing schedules, no additional paid infrastructure. Record evidence and exact next action here without private data.

Owner should not relay routine messages or perform redundant tests. Use available tools directly, report only meaningful results and genuine decisions. No spending, publishing or destructive actions outside authorization.
