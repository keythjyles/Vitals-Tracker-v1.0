# GS Command Center — GS-TOOL-COMMAND — R1
Status: implementation branch; not deployed. Existing GS service: gs-previewlock-api. Do not modify lex-backend or locked media tools.

## Architecture
Use existing authenticated GS backend and private Dropbox storage, not public GitHub for live records. Public repository contains code and synthetic fixtures only. Store a private revisioned ledger under /Grill Sergeant/Command Center/. Use Dropbox revision compare-and-swap, idempotent event IDs and server-side authorization. Separate owner permissions from per-worker credentials. Never reuse the broad PreviewLock setup key as a worker credential or expose credentials in URLs. Fail closed when credentials are missing. Browser owner access must reuse an established secure session or owner authentication, never ask the owner to copy a setup key.

## Contract
Roles GS-00 through GS-05 are stable; immutable session IDs are distinct from roles and scheduled executions. One task owner at a time; ownership transfer requires owner authorization or acknowledged release. Check-ins report actual run state and time, not inferred liveness. Preserve retired identities, messages, acknowledgments, evidence links, blockers and next action. No automatic publication, deletion or spending. Provide mobile dashboard with compact rows, visible version, pending decisions and stale checks.

## Cutover
1. Inspect current auth and service metadata; implement isolated API and test with synthetic fixtures.
2. Verify unauthorized requests fail, scoped workers cannot impersonate or overwrite other owners, stale revisions reject, repeated event IDs are idempotent, storage survives restart.
3. Privately import Space roster, tasks and complete message history with provenance and readback; no private data in GitHub.
4. Reconfigure existing six scheduled automations, no duplicate timers. Verify actual scheduled read/write receipts without Space. Keep old board read-only after cutover.
5. Integrate dashboard in existing GS tools hub and verify mobile owner access without repeated consent.
6. Record deployment, test receipts, rollback and remaining limitations. Do not claim cutover until all acceptance checks pass.

Current baseline: repository main before branch creation. Existing service uses Node HTTP and Dropbox revisioned uploads. Direct worker credential provisioning and secure delivery to scheduled execution environments remain to be verified. No live changes or private migration yet.
