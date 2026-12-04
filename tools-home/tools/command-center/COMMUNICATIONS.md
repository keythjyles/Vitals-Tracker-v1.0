# GS Messages · GS-TOOL-COMMS · R1.1

## Personal SMS setup checkpoint — December 4, 2026

The owner clarified that this is personal messaging and that any working SMS method is acceptable. ClickSend's [account policy](https://help.clicksend.com/en/articles/42262-managing-your-account) excludes personal/non-business messaging, and its [self-service 10DLC path](https://help.clicksend.com/en/articles/86652-10dlc-self-service) requires a registered business and EIN. An SSN is not an EIN. Do not continue this path with invented business details or substitute an SSN in the EIN field. The earlier ClickSend API-access prompt is superseded by this eligibility finding, not an approval or refusal.

The owner withdrew the proposed Vitals Tracker support contact change because it would not solve SMS access. PR76 was closed without merging; index.html was restored exactly to blob927d40cb6d0ea46e303e916bde5495465d74c801. A fresh live read confirmed the unchanged 12,432-byte Home with no added phone. Do not resume that contact publication.

Textbelt's [direct SMS API](https://docs.textbelt.com/) offers the public key textbelt for one free SMS per day, without a new signup; free-key replies are unavailable. Its [compliance guidance](https://docs.textbelt.com/compliance) explicitly permits identifying a person as sender. This is the current bounded delivery-check candidate, not an established GS provider connection. Automatic approval review blocked the initial API validation request, classifying it as a live SMS without exact provider/message/send authorization; the command did not execute. One exact Textbelt SMS approval question is pending in the owner conversation under GS-COMMS-ACTIVATE-R1. Only the actual response to that question may authorize its send. Do not bypass the rejection or infer delivery.

Twilio's [individual/hobbyist registration](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/quickstart) is another verified no-EIN route, but no account, number, carrier registration or charges have been created. It is not a selected or connected provider.

The existing app inbox, GS email configuration and encrypted cloud journal remain. SMS/email-to-SMS and external cloud-to-SMS producers are not yet active. No SMS, provider purchase or recurring charge has occurred. Preserve message receipts and consent; add a real reviewed adapter before describing an alternative provider as integrated.

## R1.1 — preserve delivery evidence during an in-flight send

GS002's independent deterministic review reproduced a concurrency defect in R1: a provider-history refresh could verify DELIVERED/native ID while a send callback was still pending; finalizing that callback then replaced the stronger saved receipt with older ACCEPTED or UNKNOWN data. R1.1 merges per recipient/channel/destination, retains stronger evidence and native IDs, records mismatching native IDs as an explicit conflict, and returns the durable merged result. Conflicting receipts retain the compose operation ID and a readable warning. The existing storage schema, contacts, connections and send authorization remain unchanged. Three deferred-provider regressions cover accepted, uncertain and conflicting-ID callbacks, each with exactly one send.

R1.1 baseline: `f80edac3d8b6bc0615029c99807c091a1f91d665`. Preserve the encrypted communications file and all receipt/conflict evidence on rollback; R1 does not contain this correction, so do not resume live SMS on that baseline. Exact correction validation/deployment belongs in `COMMUNICATIONS_R1_1.json`; `COMMUNICATIONS_R1.json` retains the first release's history. Provider signup and number activation remain separate and unverified.

Owner direction, December 4, 2026: set up communication through SMS, SMTP/email, in-app messages and cloud. This module extends the existing GS service and Command Center. It does not replace the board or change numbered owners, schedules, media tools, Google clients, grants or service plans.

Initial R1 source baseline: `e9bb6ebba9b4d0dc53c8fb6e067f26b8c14bef77`. Preserve the private communications file and original provider receipts during rollback. This release adds the GS Messages page and a navigation link; Command Center visible navigation revision is R8.2.

## Entry and channels

Open `/command/messages/` on the existing `https://gs-previewlock-api.onrender.com` service. Use the established owner Google session. Private contacts, settings and messages require the authenticated owner; existing worker scopes and public board reads do not grant access. New chats discover this module through this protocol and the Command Center link; Keyth does not need to relay a configuration between chats.

| Channel | Implementation | Activation and real boundary |
| --- | --- | --- |
| App inbox | Private cloud journal, saved messages and per-channel receipts | Works after deployment and owner sign-in. It is an app inbox, not an OS push subscription. |
| Email | Existing verified GS Gmail connector over HTTPS; exact compose content and recipients are reserved before sending | Reuses the established isolated Gmail grant; Gmail ACCEPTED is not recipient delivery. Replies to `grill.sergeant.collection+gs00@gmail.com` from saved contacts can be retrieved. |
| SMS | ClickSend REST API, dedicated sending number and opted-in recipient numbers | Requires the actual ClickSend account, API connection, recipient details and applicable number approval. Account setup, trial credit, carrier approval and a real test are distinct from code completion. |
| SMTP/email to text | GS Gmail sends a normal email to `{E164-phone}@sms.clicksend.com` | Existing Gmail HTTPS handles submission; ClickSend receives the email gateway traffic. This app does not host a public SMTP listener or bypass Render's SMTP port limits. Allow the GS mailbox in ClickSend and choose the intended subject/body settings. Gateway email acceptance does not prove SMS delivery. |
| Cloud events | Owner-authenticated `POST /api/gs-comms/events`, app-inbox-only | Prepared API; no external fax/worker/cloud producer is automatically connected by deploying it. Existing helpers retain their exact permissions. A message does not wake a ChatGPT chat or authorize protected actions. |

SMS and email-to-text are mutually exclusive for a given send, preventing two texts for one requested notification. App/email may accompany one text transport. SMS is capped at three segments per recipient per request; GSM extension characters and UTF-16 Unicode are counted separately. Gateway counting includes subject plus body. No SMS, number purchase, subscription or operational email is sent as a deployment probe.

## Private settings and persistence

Save verified Keyth/Timmy email addresses, international mobile numbers and actual texting consent through Connections and recipients. Do not infer consent from having a phone number. The default Keyth email is the existing owner account; Timmy's details and both phone numbers remain unset until verified. Provider account email and allowed gateway sender are separate settings.

The ClickSend API username and API key are submitted to the owner-only settings endpoint and checked with read-only `/account`. A blank key preserves the saved key. Raw keys are never returned in API reads or committed to GitHub. Do not paste credentials into chat, public source, URLs, board events or logs. Number approval is performed by ClickSend; a saved configuration alone is not carrier verification.

The existing Dropbox connection stores `/Grill Sergeant/Command Center/communications.json` as an AES-256-GCM encrypted envelope using the existing server session secret with a separate encryption context. Contacts, provider credentials, message bodies, delivery reservations and receipts are encrypted together. Writes use provider revision compare-and-swap, validate path/size/revision and independently compare exact saved revision bytes before success. A storage/authentication/decryption failure is not an empty journal. The 2 MiB plaintext bound requires an explicit preservation/archive extension when reached; messages are never silently truncated or deleted.

## Routes and recovery

- `GET /api/gs-comms`: owner-only sanitized settings and newest 100 saved messages. `?before=N` retrieves older saved pages; no API key is returned.
- `POST /api/gs-comms/settings`: owner-only exact revision update; changing account identity requires its matching key. Saving sends no message.
- `POST /api/gs-comms/send`: owner-only exact message ID, recipients, channels, subject, body and current revision. Review the visible destinations and compose text, then Send. The same ID with changed content is rejected.
- `POST /api/gs-comms/events`: same owner authorization, in-app-only events; it cannot dispatch SMS/email on a cloud producer's behalf.
- `POST /api/gs-comms/sync`: retrieves SMS provider history/receipts and role-00 emails. Partial-provider failures stay explicit.
- `POST /api/gs-comms/clicksend`: public, rate-limited refresh hint for a ClickSend inbound URL rule. Request message content is ignored; saved SMS content is read again through the authenticated provider API. It exposes no private response. Configure the rule after the account is connected.

All external sends have a durable SENDING reservation before the first provider call. A repeated operation returns the existing receipt and never repeats the provider call. A missing/ambiguous response stays UNKNOWN or SENDING, including after restart. Receipt persistence retries do not retry delivery. The UI retains the same pending operation after uncertainty; New message explicitly clears the old compose text. Definite unsent preflight errors can be corrected. Do not invent a new ID to work around an uncertain delivery.

Saved does not mean delivered. App SAVED, provider ACCEPTED, handset DELIVERED, provider REJECTED, delivery FAILED, and UNKNOWN/SENDING are distinct. Specific ClickSend receipts are checked independently of inbound send-date windows, with a rotating bounded pending-ID scan. Code201 means delivered; code301 means failed/cancelled; code300 remains pending because the provider can retry delivery. This app never resubmits that SMS automatically. UNKNOWN operations without a provider ID may be recovered from matching provider history when encountered; otherwise reconcile the actual provider history manually before any new send.

SMS history uses a durable fixed date window and page cursor, with an overlap after a completed scan; repeated Get replies calls continue older pages. Email retrieval saves its next-page token and processes the complete returned page. Known contact replies retain provider timestamps when available plus ingestion time, remain untrusted correspondence and cannot approve actions. STOP/STOPALL/UNSUBSCRIBE/CANCEL/END/QUIT disables that recipient's saved SMS consent. Older saved app records remain accessible through pagination. Empty recent callback scans do not rewrite the private file except when advancing a genuine scan cursor or hourly watermark.

## Verification and release

Run the existing complete service suite, existing Command Center browser fixture and `tests/communications.cjs`. Provider/storage/browser fixtures are synthetic and do not establish a real SMS or email delivery. The communications fixture covers private entry, escaped content, older-message access, 390/360/320px layouts, ambiguous-send deduplication and correction of a rejected preflight. Independent review must bind the exact source hashes and recheck fixes. Record code, CI, deployment, live private storage/provider checks and remaining activation dependencies separately in `COMMUNICATIONS_R1.json`.

Every commit uses `[skip render]`. Verify the ignored automatic deploy, then target only the existing GS service for the authorized release. Do not deploy the separate VA or voice service, create a new server, upgrade a plan, add a worker or alter a schedule.

Primary provider references: [ClickSend SMS API](https://developers.clicksend.com/docs/messaging/sms), [API authentication](https://developers.clicksend.com/docs), [email to SMS](https://help.clicksend.com/en/articles/42193-email-to-sms), [inbound rules](https://help.clicksend.com/en/articles/42270-inbound-messaging-rules), [delivery codes](https://help.clicksend.com/en/articles/42318-sms-error-codes), [U.S. sending](https://help.clicksend.com/en/articles/43598-united-states-of-america-1), [number registration](https://help.clicksend.com/en/articles/43447-how-to-register-a-toll-free-number), [Render SMTP limits](https://render.com/articles/can-i-send-email-over-smtp-from-render).
