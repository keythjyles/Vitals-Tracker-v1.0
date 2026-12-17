# Nextdoor Desk · GS-TOOL-NEXTDOOR · R1

Owner request: December 16, 2026, in the active Nextdoor setup conversation. Keyth confirmed the existing personal profile; supplied screenshots identify **Wendell Grill Sergeant**. Preserve this account. A business page or name change is not part of setup.

The private queue lives at `/command/nextdoor/` on the existing GS service. It uses the existing owner session and encryption helper with its own private Command storage record (`nextdoor-private.json`), preserving the household communications file and returning only Nextdoor fields. Nextdoor data has a separate 512 KiB budget. The existing five-minute service clock runs a bounded preparation check at most every fifteen minutes. It starts with Tuesday/Friday 10:00 America/Chicago, adjustable on the page. There is no new worker, timer, paid provider or account. Preparation is independent of household dispatch failures. One bootstrap draft is prepared; subsequent due slots consume an unused source once. A restart makes at most one useful preparation, without replaying missed slots. Pausing preparation does not change other schedules.

## Method

1. Use the existing personal profile and a short neighbor-to-neighbor caption. Rotate fatherhood films, Pensacola stories, humor, and veteran/caregiver resources; never fabricate local incidents, personal experience, benefits advice or engagement.
2. Add existing public approved film links and exact source identity. The three starter references come from `YOUTUBE_TIKTOK_RELEASE_INDEX_20261215_7C1DDBA7.md` on `gs-command-center-r1`; they are previously released films, not new uploads. Preserve **Glasco**. Keep shopping calls contextual and use only the current verified storefront.
3. Automatic preparation creates a cloud-saved READY draft. Edit and save before sharing. Opening Nextdoor durably records HANDOFF_PREPARED, then opens the official ShareKit URL with the saved caption. It does not upload native media, select audience or click Post.
4. Inspect the actual existing profile, local audience, link preview, caption and required native disclosures before publication. The person using Nextdoor finishes the post. An interruption requires checking original activity before retry. Never infer a successful post from a handoff.
5. Save the exact `https://nextdoor.com/p/…` receipt. LINK_RECORDED is owner-reported and explicitly UNVERIFIED; it is not a verified native publication. No automatic resend, comment, invitation, ad or purchase occurs.
6. Review response quality and useful local conversations. Do not invent reach, conversion, follower counts or a historical analytics database. Later API/native access must be actually verified before changing the publishing capability claim.

## Verified platform limit

Official [ShareKit](https://developer.nextdoor.com/reference/share-plugin) supports a prefilled composer and requires the user to finish posting. The body limit is 3,500 characters including URL encoding; the implementation enforces the conservative encoded bound. The last URL supplies the preview. The official [API application](https://forms.gle/i2hHc4A9noKJRBGW9), read December 16, restricts Publish API to public-agency communications, emergency alerts, local news, local events and marketplace listings and excludes promotion of one's own or clients' businesses. Do not misclassify GS film promotion as local journalism to obtain access. No application has been submitted and no unattended Nextdoor publishing connection is established. Native Nextdoor in this session was signed out.

## Validation and recovery

Run `node --test tools-home/services/previewlock-api/gs-nextdoor.test.mjs`, the existing service suite, and the browser fixture. Independently review the exact source manifest, phone layout, stale/concurrent saves, restart deduplication and no-publication claims. Record the deployment and actual preparation/readback separately from sign-in and native publication. Roll back only the added route/page/hook and navigation; preserve the encrypted `nextdoor` record, original comms messages/contacts, film sources and receipts. An old version ignores the added private field.
