# GS YouTube Access · GS-TOOL-YOUTUBE-ACCESS · R2.1 candidate

Current implementation: [controlled executor R2](YOUTUBE_EXECUTOR_R2.md), integrated
with the existing owner session in the Command R8 candidate. The original grant
and deployed R6/R7 acceptance below remain preserved history. R2 adds exact
authorization, guarded execution and independent receipts for the three existing
preview types; it does not establish a live deployment or authorize a provider
change by itself. Earlier descriptions of the executor as future work are
superseded only for this reviewable candidate.

The integration reuses the existing Google OAuth web client and registered
`/oauth/google/callback` on the PreviewLock service. A separate management grant
allows inventory now and playlist/visibility work under the same connection.
Connection validation uses read requests. It does not use channel mutations as
authentication tests.

## Implementation state

Implemented and covered by provider/storage fixtures:

- Offline OAuth using S256 PKCE, a ten-minute browser-bound state, and a durable
  compare-and-swap consumption before exchanging the one-time code.
- Verification of the exact configured YouTube channel before retaining a grant.
- AES-256-GCM encrypted refresh-token and PKCE storage in private Dropbox,
  guarded revisions, and readback verification. No credentials in GitHub, public
  ledger records, client JavaScript, response JSON, or logs.
- Refresh across process restarts, shared concurrent refresh, and persisted
  refresh-token rotation. An old working connection survives a failed replacement.
- Paginated upload, video, playlist, membership and channel-section inventory.
  Missing video details remain explicit. Duplicate playlist membership is retained.
- Exact previews for playlist additions/removals and video visibility changes,
  including current ETags, previous order hashes and a plan hash. Incomplete
  snapshots, unintended duplicate additions and scheduled-video visibility changes
  require resolution before a preview is issued.
- Authenticated status/inventory/preview routes, owner-only OAuth initiation,
  same-origin cookie checks, and isolation from the existing Google callback flows.

Mounted on the existing GS service in Command R4 and retained in validated R6.
The owner approved the separate management permission and enabled YouTube Data
API in the existing project on December 1. A fresh actual flow verified the exact
configured channel and saved its isolated encrypted refresh grant. Independent
private readback confirmed the encrypted connection and consumed state. Complete
live inventory and an unchanged exact preview passed. After service replacement,
saved-grant refresh and complete inventory passed again; Gmail's separate grant
also remained usable. Scoped scheduled-worker access remains unverified. The
module does not currently execute mutation plans. A
management grant is not an approval record for a particular change. The future
executor must bind approval to the exact plan, recheck current state and record
uncertain outcomes without blindly replaying writes.

## Permission choice

Request `https://www.googleapis.com/auth/youtube.force-ssl` once for the ongoing
management workflow, rather than creating a permanent read-only bottleneck.
Google lists this scope for both playlist-item insertion and video metadata
updates. Do not add Drive, Gmail, partner/CMS, Analytics or unrelated scopes to
this grant. Existing Drive and Command grants are not replaced or expanded.

References:

- [YouTube server-side OAuth](https://developers.google.com/youtube/v3/guides/auth/server-side-web-apps)
- [PlaylistItems.insert authorization](https://developers.google.com/youtube/v3/docs/playlistItems/insert)
- [Videos.update authorization and preservation rules](https://developers.google.com/youtube/v3/docs/videos/update)
- [Playlists.list and pagination](https://developers.google.com/youtube/v3/docs/playlists/list)

## Integration handoff for Command Work

This isolated change does not edit `server.js`, Command authentication, dashboard,
worker configuration, existing OAuth modules, the service plan or schedules.
Command Work owns integration and deployment sequencing on the existing runtime.

1. Recheck the current `gs-command-center-r1` server and authentication changes.
   Mount this module once. Preserve the existing service, Google client, callback,
   environment variables, private records, and all media tools.
2. Reuse the existing server-side `token()` Dropbox access function and secure
   configuration. Set `GS_YOUTUBE_CHANNEL_ID` to the exact public target channel ID.
   Reuse the existing private session/setup key for domain-separated encryption;
   do not expose it to the browser or ask the owner to copy it into chat.
3. Connect the existing authenticated owner session to the Connect action.
   `POST /api/gs-youtube/connect` returns the Google authorization destination and
   sets its Secure/HttpOnly browser state cookie. Cookie requests need the service
   Origin and `x-gs-command: 1`, matching the established Command convention.
4. Let the owner complete the actual Google consent when needed. Routine setup,
   source inspection, testing, deployment and coordination are operator work.
   Do not make the owner run redundant tests, relay messages, copy credentials or
   select infrastructure already identified by the verified service map.
5. Permit scoped workers to read inventory/previews only after Command's existing
   principal validator explicitly allows and provisions `youtube.read`. This module
   does not reinterpret a broad media setup token or `command.read` as YouTube access.
   Owners authenticate as owners, never as numbered workers.
6. Verify consent, exact channel match, encrypted durable storage, restart refresh
   and a complete live inventory. Confirm safe failure for insufficient scope,
   revoked consent and API-not-enabled errors. Provider fixtures are not live proof.

Mounting sketch, using the existing variable names from the inspected server:

```js
import {createYouTubeAccess, createYouTubeStore, createYouTubeRoute} from './gs-youtube.mjs';

const youtubeAccess = createYouTubeAccess({
  key: process.env.GS_COMMAND_SESSION_KEY || ADMIN,
  clientId: process.env.GOOGLE_OAUTH_CLIENT_ID,
  clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
  expectedChannelId: process.env.GS_YOUTUBE_CHANNEL_ID,
  store: createYouTubeStore(token),
  origin: BASE,
});
const youtubeRoute = createYouTubeRoute({access: youtubeAccess, authenticate: commandAuth.authenticate});

// In the existing request handler, before generic googleOAuthRoutes and the
// fallback /api/* media-key handler. Preserve all existing dispatches.
if (await youtubeRoute(req, res, u)) return;
```

Private grant path: `/Grill Sergeant/YouTube connection.json`. Keep it separate
from exported command views and operational board migration imports. The existing
`/Grill Sergeant` parent is reused. Rotating either encryption input invalidates
the sealed record; preserve/recover the original keys or obtain a replacement
grant deliberately. Do not infer that a browser owner cookie is the durable API grant.

## HTTP contract

| Method and path | Access | Result |
| --- | --- | --- |
| GET `/api/gs-youtube/status` | Owner or explicit `youtube.read` | Configuration and saved-grant status; no tokens; no claim of fresh live verification |
| POST `/api/gs-youtube/connect` | Owner | Management-consent destination and an HttpOnly state cookie |
| GET `/oauth/google/callback` with `gs-youtube.` state | Bound initiating browser | Verify channel, seal/save refresh grant, then 303 to `/command/?youtube=connected` or a fixed allowlisted failure; clear browser state cookie |
| GET `/api/gs-youtube/inventory` | Owner or explicit `youtube.read` | Fresh inventory with exact IDs and completeness indicators |
| POST `/api/gs-youtube/preview` | Owner or explicit `youtube.read` | Fresh-state exact change preview; no mutation |

Preview request examples use fixture IDs only:

```json
{"type":"playlist.add","playlistId":"fixture-playlist","videoId":"fixture-video","position":0}
```

```json
{"type":"playlist.remove","playlistId":"fixture-playlist","itemId":"fixture-membership"}
```

```json
{"type":"video.visibility","videoId":"fixture-video","privacyStatus":"unlisted"}
```

Preview hashes are descriptions, not cryptographic proof of owner approval.
Never accept a client-supplied `approved: true` as approval of a write.

## Verification and recovery

Run `node --test gs-youtube.test.mjs` in this service directory. Fixtures perform
no live Google or Dropbox requests. Run the existing service regressions after
mounting or changing its dispatcher/authentication. Record those results separately.

Safe error codes distinguish missing configuration, required consent, wrong channel,
missing management scope, API enablement, quotas, pagination, private-store conflicts,
and unverified writes. On an uncertain storage response inspect the private record
before attempting another consent. Do not retry one-time code exchanges.

Command R6 returns callback errors to its connection panel, including the actual
API-activation failure. Provider error text and unknown exception messages cannot
enter the redirect. A failed replacement retains the earlier saved grant and
shows the failure separately. This is a browser integration correction; PKCE,
state consumption, exact channel verification and encrypted persistence remain
unchanged. [Command release evidence](../../tools/command-center/RELEASE_R6.json).

Rollback before deployment: close/revert the isolated code change. After integration,
remove its import/initialization/dispatch while retaining the encrypted private grant,
existing Google credentials and all prior OAuth routes. This module performs no
grant revocation, video deletion, uploads, publication or schedule changes.

## Initial module implementation ledger (before Command integration)

- Source baseline: `0fc0ba5bdf1ba7d6cc8a832f217657a41263bdb1`.
- Review branch: `gs-002-youtube-read-access-r1` (historical branch name; the
  implemented consent requests management permission).
- Runtime validation: Node 24; provider/storage security and inventory fixtures.
- Verified locally: all 21 tests pass with `node --test gs-youtube.test.mjs`;
  module syntax and whitespace checks also pass. No live provider calls were made.
- Deployment/live-grant verification was pending at this isolated checkpoint; current evidence follows below. This ledger contains no
  private operational records, credentials or session identities.

## Command integration revision

Command Work accepted PR #54 and mounted the module on the existing service
dispatcher, before generic Google OAuth and media routes. The Command R4 owner
dashboard includes connection, status, inventory and exact preview controls.
The existing public Grill Sergeant channel `UCxAxAQfCu8gnDzeRb1gPNcQ` is the
default target; `GS_YOUTUBE_CHANNEL_ID` remains an explicit configuration override.
The client identity and server key are reused without replacing environment
variables. The YouTube grant remains separate from Gmail and Drive.

The principal validator now explicitly recognizes `youtube.read`; it grants no
implicit access through `command.read` and does not provision worker credentials.
Missing or unrelated returned scopes fail closed. Private storage receipts must
match the exact path, byte size and saved revision, followed by independent
revision-byte readback. Two additional regression cases bring this module's
fixture suite to 23 tests before R6 callback regressions. Actual channel, encrypted
grant/readback, complete inventory, unchanged exact preview and post-replacement
refresh are now verified in R6. Scheduled-worker access and the future controlled
executor remain separate work; see [current release evidence](../../tools/command-center/RELEASE_R6.json).

Google's current [Audience documentation](https://support.google.com/cloud/answer/15549945)
states that Testing admits listed test users and expires their grants after
seven days. A test-mode refresh token must not be presented as permanent access.
The existing project's audience/production decision belongs to GS 00 and the
owner. Do not create a duplicate Google project to bypass admission.
