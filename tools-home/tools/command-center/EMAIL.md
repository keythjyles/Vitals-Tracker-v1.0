# GS email integration · R2
Use the existing operational mailbox grill.sergeant.collection@gmail.com with +gs00 through +gs05 aliases. Existing labels/filters are accepted as owner-configured; no redundant alias probes are part of this implementation.

Backend credentials remain server-only: GS_GMAIL_CLIENT_ID, GS_GMAIL_CLIENT_SECRET, GS_GMAIL_REFRESH_TOKEN. They are separate from the existing Drive OAuth credentials. Required Google scopes are gmail.readonly and gmail.send; no modify/delete scope is needed. The connector verifies the actual Gmail profile before each list, body read or send. Configuration presence alone is not a verified mailbox connection.

Worker mailbox reads require mail.read and a registered, nonretired, session-bound principal. A role cannot request another role's mailbox. Full MIME text and attachment metadata are returned with trusted=false and instructionAuthority=false. Inbound headers or text cannot authenticate a worker, claim a task, authorize a send or trigger an external operation. HTML is rendered only as text; remote images and scripts never execute.

Sending requires the owner to approve the exact canonical recipient list, subject and plain-text body for a named operation. Authorization lasts 15 minutes and names either the owner or a particular registered chat session with mail.send. Scheduled/implementation helpers cannot send. The dashboard uses two explicit actions: authorize the exact email, then send it. Editing the content invalidates the pending send button.

The private ledger durably reserves SENDING before the sole provider call. Gmail's accepted message/thread IDs, stable RFC Message-ID, mailbox and time become the delivery receipt. Repeated operations return the existing result. Unknown delivery or a failure to persist the receipt remains explicitly unresolved and cannot resend automatically. Read the private operation record and reconcile with Gmail before proposing a new attempt. ACCEPTED means Gmail accepted the request; it is not proof of recipient delivery.

No live operational email was authorized by the implementation task itself. Tests use synthetic mailbox/provider fixtures and cannot establish real mailbox access or delivery. Check IMPLEMENTATION_LEDGER.md for actual provisioning and live verification evidence.

## R3 direct connection (implementation candidate)
The owner connects the operational mailbox through /oauth/gs-gmail/start. This route requires the existing owner session and reuses /oauth/google/callback with a separate state namespace, signed/encrypted HttpOnly state and PKCE. Requested scopes remain gmail.readonly and gmail.send. The callback verifies the actual GS mailbox, both scopes and offline access before saving anything. No probe email is sent.

GS_GMAIL_CLIENT_ID/SECRET remain supported as a dedicated client override. When absent, the already configured Google OAuth client identity is reused; the Drive refresh grant is never read or reused. The new GS refresh grant is encrypted independently at the private Command Center gmail-grant.json path. It uses revision CAS, metadata/size verification and exact saved-revision readback. The encrypted grant is bound to the client identity and mailbox. Stored GS grants take precedence over environment refresh credentials for an explicit reconnect; existing environment values are preserved. No raw token is displayed, downloaded to the browser, logged or committed.

GET /api/gs-mail/connection is owner-only and verifies the mailbox profile without an alias test or send. Google consent and API availability remain live acceptance requirements. Provider references: https://developers.google.com/identity/protocols/oauth2/web-server and https://developers.google.com/workspace/gmail/api/auth/scopes.
