# GS Command Center · GS-TOOL-COMMAND · R7

R7 completes the supported board transport using the six existing helpers' already-connected GitHub access. The existing regression workflow obtains a short-lived GitHub OIDC identity; the current service verifies it and applies only guarded board operations. No worker secret is copied into a prompt or new environment. Read [GITHUB_BOARD_PROTOCOL.md](GITHUB_BOARD_PROTOCOL.md) for exact requests, identity preservation and saved-receipt verification. Public board reads exclude mailbox records, grants, private-to messages and raw imported source. The current owner's dashboard and its email/YouTube controls retain their existing authentication.

Deployment/import/cutover are distinct acceptance steps. The pinned source preserves sequence160 with all240 source blocks, 13 registered identities, six task mappings and the six existing schedule references. Initial import cannot overwrite an existing ledger; cutover is rejected until every existing helper has a saved authenticated check-in. Current authority is reported by /api/gs-command/public. The initial candidate passed all169 service checks, mobile browser, Studio and ClipLock CI. Live R7 acceptance is recorded in RELEASE_R7.json when verified.

The R6 release and connection evidence below is retained as history.

[Shareable operating instructions](OPERATING_INSTRUCTIONS.md) · [Scheduled-access decision for GS 00](SCHEDULED_ACCESS_DECISION.md). Keyth permits public routine GS instructions, assignments, progress and deliverables. Credentials and unrelated personal correspondence remain protected. The existing live board remains authoritative until verified cutover.

R6 fixes the browser return from YouTube authorization. Both success and failure redirect to the same owner dashboard with a fixed outcome, clear the pending browser cookie and remove the one-time callback data from the resulting address. The connection panel opens automatically and preserves a specific recovery message; an earlier saved grant remains distinct from a failed replacement. See [R6 verification](RELEASE_R6.json) for candidate, CI and actual deployment evidence.

The owner approved the separate YouTube management permission and enabled YouTube Data API in the existing project. A fresh actual flow verified the exact Grill Sergeant channel and saved the isolated encrypted refresh grant. Independent private provider readback confirmed the encrypted connection and consumed state. Complete live inventory and an unchanged exact preview passed; after service replacement, saved-grant refresh and complete inventory passed again. Gmail also refreshed and opened its real inbox/body after that same replacement. Supported access for the existing six schedules, private import and GS 00 cutover authority remain separate gates.

Implementation continues the existing GS service and branch. Deployment and cutover evidence are tracked in [IMPLEMENTATION_LEDGER.md](IMPLEMENTATION_LEDGER.md). GS 00 Command retains architectural oversight and the cutover decision. This implementation session is its technical execution arm.

## Owner access
The dashboard is served by the existing backend at https://gs-previewlock-api.onrender.com/command/ so its API and secure cookie share an origin. The tools hub links there; the GitHub Pages copy redirects there. Sign in with the existing owner Google account. The existing Google OAuth client and registered callback are reused with only openid/email scopes, a signed state cookie, PKCE, verified email and a seven-day Secure/HttpOnly/SameSite session. No setup-key entry or credential in a URL, public source or browser storage is required. Session signatures use a separate domain and may use GS_COMMAND_SESSION_KEY or the existing server-only signing secret. POST requests using cookies require the exact backend Origin and the command CSRF header.

## Identity and ownership
Ledger schema 2 indexes sessions by their immutable registered ID, not role. The role, worker type (chat, scheduled, implementation), session reference, reported state and timestamps remain separate. Retired identities are retained. A numbered task has one explicit chat owner. Scheduled and implementation workers provide support only. Changing an owner requires a manager's explicit authorization reference or a release acknowledged by its named recipient. Last check-in is an observed report, never a heartbeat or proof of continuous execution.

Worker bearer credentials are individually bound in the private Render variable GS_COMMAND_WORKERS_JSON. Its JSON array contains tokenHash (SHA-256 of a random token with at least 256 bits of entropy), sessionId, role, workerType and scopes. Supported scopes are command.read, command.write, command.manage, mail.read, mail.send and youtube.read. Only a role-00 chat principal may receive command.manage; only chat principals may receive mail.send. Duplicate hashes, ambiguous matches, invalid scopes and malformed configuration fail closed. Legacy role-only tokens and the broad PreviewLock setup credential cannot authenticate workers. The optional GS_COMMAND_OWNER_TOKEN is an independently provisioned automation/admin credential, not the browser login.

Provision secrets only through a supported private credential mechanism. A public issue, automation prompt, board message or URL is never a credential channel. Existing automations expose no secret-delivery field in their available tool contract; scheduled credential delivery and actual scheduled API execution are acceptance blockers until a supported mechanism is verified. Do not solve this by adding a timer, service or worker.

## Private persistence and import
Live records belong only under the existing private Dropbox /Grill Sergeant/Command Center/ledger.json. Every mutation reads the current revision, uses Dropbox add/update compare-and-swap, validates its save receipt and independently downloads the saved revision to compare exact bytes. Storage errors never become an empty ledger; failed/uncertain writes never report persistence. Event retries are idempotent for the same actor and canonical payload.

POST /api/gs-command/import accepts an explicitly authorized manager import into an empty ledger only. It verifies every source block's SHA-256, preserves the entire original snapshot, requires mappings for every observed registered ID, retains retired identities and original schedule references, rejects invented identities and conflicting task owners, and returns a saved readback receipt. A repeated identical import is idempotent. Correspondence imported from the old board has no instruction authority. Unregistered workers remain unregistered; do not manufacture IDs for them. Migration preserves source provenance and does not declare cutover.

## API
- GET /api/gs-command/session: public connection/configuration status without credentials.
- GET/POST /api/gs-command: private ledger snapshot or revision-guarded event.
- POST /api/gs-command/import: guarded initial private import.
- GET/POST /api/gs-mail: role-scoped untrusted mail reads and exact authorized send operations.
- POST /api/gs-command/logout: clear the owner cookie.

The dashboard shows separate sessions, one task owner, stale reports, pending decisions and messages. It provides owner messaging, explicit assignment/transfer and mailbox correspondence. Inbound HTML is shown as inert text; no external images or instructions execute.

## Validation and recovery
Run node --test tools-home/services/previewlock-api/*.test.mjs and the focused command-center/tests/browser.cjs fixture using Playwright. The command workflow runs the full service suite and mobile fixture; existing Studio/ClipLock workflows continue to protect media behavior. All fixtures are synthetic and make no live sends, production test uploads or provider generation calls.

Rollback application code to main baseline 682c33f284a732e7b8783c4e7a4cd909abb3c5e8 if required. Preserve all private Dropbox records, source snapshots and history. That baseline has no command routes and cannot interpret schema 2, so rolling code back must not delete or downgrade the ledger. Existing service settings, credentials, media tools and the root VA backend remain separate.

Keep the old board authoritative until GS 00 verifies owner access, storage across restart, mailbox account/scopes, private import and actual read/write receipts from the existing six scheduled executions. Do not mark cutover complete based on code or synthetic tests.

## R3 acceptance controls
Owner-only Import saved board history previews the prepared private JSON and calls the guarded import endpoint with the current revision. Source-file errors and stale revisions retain the selected payload for retry. Import is offered only for an empty ledger; the original board retains authority until cutover. Refresh/reconcile ownership before preparing the actual migration file.

Connect GS Gmail opens a dedicated minimal-scope Google grant. The existing client/callback can be reused with a separate encrypted GS-mailbox refresh grant; existing Drive grants and environment credentials remain untouched. Check connection verifies the mailbox profile without sending a message. See EMAIL.md for exact storage, scope and consent requirements.

## R4 YouTube integration
The existing Engineering connector is mounted on this same service. YouTube connection provides owner-only management OAuth using the existing Google client/callback. The exact public Grill Sergeant channel is pinned by default; GS_YOUTUBE_CHANNEL_ID is an explicit override. Its private encrypted grant is separate from Gmail, Drive and exported Command views. Connection is verified using a read request before persistence.

Check YouTube connection distinguishes a saved grant from a fresh live read. Load channel inventory exhausts pages, preserves exact IDs and duplicate memberships, and reports missing items. Preview exact change reads current state again and describes playlist additions/removals or a video visibility change. Editing the form hides the old preview. This release executes no YouTube mutation, and a preview or OAuth grant does not authorize one. See [YOUTUBE_ACCESS_R1.md](../../services/previewlock-api/YOUTUBE_ACCESS_R1.md) for routes, scope, storage, validation and the remaining executor handoff.

The earlier Testing-audience and API-activation gates were resolved. Both isolated Gmail and YouTube grants have passed actual account/channel verification, encrypted persistence and readback, provider reads and refresh after service replacement. Test-mode grants have a limited lifetime; do not promise permanent unattended access from a test grant. The owner session and both saved grants survived the acceptance replacement.

## R5 connection diagnostics
Test-user admission was subsequently resolved and the approved real Gmail permissions were submitted. The Gmail profile request then failed before credential persistence. R5 distinguishes an explicitly disabled Gmail API from permission denial, rejected access and an unavailable provider using safe allowlisted classifications. The dashboard displays the callback's concrete recovery instruction after checking connection status. Provider messages, tokens and metadata remain server-side and are not added to redirects, logs or public records. Existing verification and encrypted storage requirements are unchanged.
