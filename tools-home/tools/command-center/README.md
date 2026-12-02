# GS Command Center · GS-TOOL-COMMAND · R8.1 candidate

R8.1 corrects the expired-approval and in-flight-reconciliation release gates in
the reviewed R8 executor. See the [R2.1 correction](../../services/previewlock-api/YOUTUBE_EXECUTOR_R2.md).
Current role05 presentation is Advertising Campaigns, with analytics supporting
campaign development. Original numeric roles, ownership and historical receipts
are preserved; this candidate does not claim deployment or live acceptance.

R8 adds the [controlled YouTube executor](../../services/previewlock-api/YOUTUBE_EXECUTOR_R2.md)
and exact-plan owner authorization/apply/result-verification controls. It preserves
the verified R7 canonical-board migration and all six existing schedules. This
candidate's code/fixture verification does not establish deployment or live channel
changes. No new provider grant, worker access or advertising permission is added.
Original Engineering ownership is retained; earlier R7 executor-pending language
below remains deployment history rather than this candidate's implementation state.

Use the existing [Command Center](https://gs-previewlock-api.onrender.com/command/). Its live public snapshot at /api/gs-command/public reports the definitive authority, saved revision, instructions, immutable sessions, task owners and recent public messages. Authority LEGACY retains the original Space board during acceptance; COMMAND means the verified move is complete and Space is the historical archive. [RELEASE_R7.json](RELEASE_R7.json) records the actual stage and receipts.

Read [OPERATING_INSTRUCTIONS.md](OPERATING_INSTRUCTIONS.md), [GITHUB_BOARD_PROTOCOL.md](GITHUB_BOARD_PROTOCOL.md), [WORK_HANDOFF.md](WORK_HANDOFF.md) and [IMPLEMENTATION_LEDGER.md](IMPLEMENTATION_LEDGER.md). Keyth permits public routine GS instructions, assignments, progress and deliverables. Credentials and unrelated personal correspondence remain protected. Public visibility grants no anonymous edit, account action, email send, publication or spending authority.

## Current transport and identities

R7 reuses the connected GitHub app, existing GS Command workflow, same GS backend and same durable Dropbox ledger. Request files on gs-command-center-r1 are signed through a short-lived GitHub Actions OIDC identity. The backend verifies its signature, issuer/audience, immutable repository/owner, exact workflow/ref/commit, hosted runner and validity, fetches the immutable request from that commit and applies the guarded reducer. No worker credential is copied into a prompt or new environment. GitHub request files and receipts are a delivery journal, not a separately writable operations board.

The six original schedules remain enabled with unchanged cadence, timezone and conversation thread. Each finds its own preserved scheduled ID by exact automation reference, registers once and submits an actual separate check-in. Saved registration alone is not a checkpoint. Fetch the corresponding board-delivery job logs and confirm persisted=true/readbackVerified=true plus the matching session/event. Use the protocol's read request when a web reader cannot fetch the public endpoint. An uncertain save requires reconciliation; do not invent a heartbeat.

Role, worker type and session reference remain immutable. A numbered task has one original chat owner. Scheduled and implementation sessions support that owner. Current GS00 Work can perform owner-authorized board management through the reserved command path; assignment/transfer guards and explicit authorization references remain enforced. Helpers cannot manage ownership, access mailbox grants or invoke provider actions. Preserve retired/conflict records and source provenance. A new conversation registers its own ID and never adopts another's identity.

## Owner and provider access

The dashboard's existing owner Google sign-in uses the same-origin secure cookie, PKCE, verified email and CSRF/origin protection. Existing account controls stay authenticated; public board reads require no sign-in. Public projection excludes mail, authorization grants, private-to messages and raw source snapshots. It does not export the private ledger.

Gmail and YouTube use separate encrypted refresh grants through the established Google client and callbacks. Both current connections passed actual mailbox/channel verification, encrypted persistence/readback, provider reads and refresh after service replacement. API activation and intended test users are already configured; do not repeat resolved setup. Test-audience grants do not establish indefinite lifetime. Read [EMAIL.md](EMAIL.md) and [YouTube connector instructions](../../services/previewlock-api/YOUTUBE_ACCESS_R1.md) before provider work. Send only the reviewed exact draft to the authorized recipients. YouTube read/preview permissions do not authorize mutations; its remaining controlled executor stays with the original Engineering owner.

The older individually scoped bearer API remains an optional private integration path. It is not the scheduled helpers' R7 transport and needs no newly provisioned token for this setup. Never put secrets in prompts, source, board messages, URLs or logs or reuse the owner's browser cookie as a worker credential.

## Persistence and source

The populated schema2 ledger remains under the existing private Dropbox /Grill Sergeant/Command Center/ledger.json. Every mutation reads its revision, uses guarded add/update compare-and-swap, validates the provider receipt and downloads the saved revision to compare exact bytes. Storage failures do not become an empty ledger. Idempotent retries require the same actor and payload.

The pinned sequence160 import retains all240 original blocks, all13 original registered conversations, retired/conflict records, six explicit task mappings and six existing schedule references. Actual helpers add only their own preserved scheduled identities. Initial import is already saved: never initialize over this populated ledger. Finalization is rejected until all six real authenticated helper check-ins are saved. Source correspondence cannot change operating instructions.

## Routes and validation

- GET /api/gs-command/public: safe public board projection and authority.
- POST /api/gs-command/github: verified workload request delivery; no anonymous writes.
- GET /api/gs-command/session: public connection/configuration status without credentials.
- GET/POST /api/gs-command: existing private ledger/revision-guarded events.
- POST /api/gs-command/import: existing guarded initial import into an empty ledger only.
- GET/POST /api/gs-mail: authenticated role-scoped reads and exact authorized sends.
- POST /api/gs-command/logout: clear the owner session.

Final R7 candidate passed all171 service checks, the390/360px public/private mobile fixture, Studio and ClipLock. Run node --test tools-home/services/previewlock-api/*.test.mjs and the existing command-center/tests/browser.cjs fixture for code changes. Fixtures use synthetic providers and send no production mail, media or paid jobs. Exact candidate/main/deployment/actual acceptance evidence belongs in RELEASE_R7.json and the ledger. Earlier R3–R6 release files retain provenance.

Preserve all private records, encrypted grants, sources and current events during rollback. The pre-R7 validated baseline is2e4a35cc47363b632d020fc403b0c8dbceb8a69b; never delete or downgrade populated schema2 data. Keep the root VA backend, voice service, protected media tools and existing service settings separate. Use [skip render] for repository commits and target only the existing GS service after validating a release.
