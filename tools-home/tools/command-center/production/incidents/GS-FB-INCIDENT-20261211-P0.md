# Facebook publishing incident — P0 · R4

Canonical incident: GS-FB-INCIDENT-20261211-P0. Earlier engineering reference GS-FB-NATIVE-RECOVERY-20261211 is an alias of this same incident. Status: OPEN; automated Facebook publishing remains on hold.

Accountable engineering owner: GS-002 / GS-A2-20261130T160519002Z-FZ3TMLCL. Distribution owner: GS-003 / GS-A3-20261130T161537265Z-C6AA8759. This investigation is temporary support by GS-A2-20261211T162725430Z-78341EF3. Existing workers and schedules retain their identities.

## Confirmed failures

1. **The organic Facebook Page is absent from Metricool brand 7457339.** The engineering connected-tool read at approximately December 11 10:27 Central shows Instagram, TikTok, YouTube and Facebook Ads, but no organic Facebook Page. Eight Facebook targets in the December 4–11 window return the exact error `No Facebook page connected`. The wider December 2–11 cleanup snapshot retains ten historical errors. A connected ad account does not establish an organic publishing connection.
2. **The inspected Metricool submissions contain native-video intentions.** All eight failed recent targets specify `facebookData.type: REEL` and an MP4 URL in `media`. Four contain a custom `videoThumbnailUrl`; four omit it, including the December 11 06:00 Five Things C submission 463334672. These records do not show a link-only submission and do not prove a Facebook native upload completed.
3. **The source is accessible.** Eleven distinct source/cover URLs returned HTTP 200 without authentication using a Facebook crawler user agent. Metricool's robots file permits access. A full GET of the hosted C media returned 192,186,987 bytes with SHA-256 `a7b8bee74737918d66222d9e1c721fc05061c5edaefa951796d472c22a09651f`, identical to the approved C source. Independent local probing found 1080×1920, H.264/yuv420p, 25 fps, 63.04 seconds, AAC stereo at 48 kHz. No expiry, authentication or byte-mismatch failure was observed in this check.
4. **The retained native C object was deliberately saved as a private draft.** The preserved exact recovery record identifies video 1694870208966767, business 3011709252530267, asset/Page 1375923085607491, state `Only me / Draft`, and zero public publication attempts. The AI-label save returned `Error performing query`; the fresh editor showed the label OFF. Its custom cover was uploaded but persistence was unverified. This explains that recorded object's draft status; it does not identify every screenshot or establish every reported link-post cause.
5. **The account's link allowance is exhausted.** Prior source-bound native observations and the owner's saved screenshot explicitly show two link posts per month used. This is a verified account notice and a previously observed existing-Reel save blocker. A causal link to the C AI-label query error or every Business Suite failure has not been established.

## New native findings in R2

Root's saved native observation is [Native_Facebook_Draft_Observations_R1.json](https://chatgpt.com/library?file_id=libfile_fde3_f-bc45fc00aee8819183676f82fa1e317d_9675f61bc11081918e656e6e56c81630&account_id=personal). Observer: GS-A0-20261211T162449303Z-7F4E3281. Exact source: 3670 bytes, SHA-256 `6361f277b727af98d7f23e9f6fdeec2eac64de8150bd9df50b8540980a6f8102`. These are attributed live UI observations; this engineering child did not operate the native browser.

- **Say What Matters is an uploaded, playable native Reel draft.** The exact editor for video `2700990903736165` shows Edit reel, a playing father-on-porch/flags preview, and 19 seconds. Its original Say R3 poster visibly appears selected in the Choose suggested thumbnail carousel. The Share step has **Save as draft selected**, with Share now and Schedule unselected. Root attempted no save, publication or metadata change. This establishes the observed draft configuration and presence of the pictured poster; it does not establish downloaded media-byte identity, listening, public visibility or scheduled release.
- **Choose suggested is not evidence that a custom cover disappeared.** In the observed Say editor, the custom poster is present within that section. Inspect the actual image and persistent native state rather than relying on the section label. C's separate saved-cover status remains unverified; Say's result does not prove C's cover is correct.
- **One apparently new Reel row is a reshare.** The December 4 11:28 Central story `122122514391509622` is labeled Reel in the Suite table but Post in its detail view. The feed preview reshares existing Turkey video `1703525754679037`, originally December 2, eight seconds. Preserve its public history. It is not evidence of another unique source production or a new native upload. The native permalink was captured inside Suite but not independently opened outside it.
- **The Page IDs are aliases in that observed object.** The same December 4 feed-preview object renders public Page `61595288664671` and a Create ad link with `page_id=1375923085607491`. Do not infer a wrong Page from those different IDs. The proof applies to the observed object; bind future operations to actual native identity readback.
- **The export is not yet delivered.** The December 3–11 post export job shows Completed 100%; the native export modal uses Pacific Time. Download events/paths and CSV bytes were not received. Do not claim an exported catalog audit or confuse this date range with Central Time publication boundaries.

Together, the two source-bound native examples (prior C and current Say) support native uploaded Reel drafts, not a blanket URL-to-link conversion theory. The observed Say draft-selection setting explains its current draft treatment. The Metricool disconnection is separately confirmed. The exact root cause of every reported unusable link post, C's prior query error, and all other drafts is still unresolved.

## Subsequent native reconciliation · R3

At December 11 10:50:11 Central (16:50:11 UTC), root saved [Native_Facebook_Publication_Reconciliation_R1.json](https://chatgpt.com/library?file_id=libfile_fde3_f-85161c84f6bc8191acf794d3c947a962_9675f61bc11081918e656e6e56c81630&account_id=personal): 2876 bytes, SHA-256 `79b263c4987fe63411f4d209cb19511a6c972b4f256edfb3bc9b3170f2c0a237`. The read-only method searched exact IDs in native Published, opened object insights and inspected the feed preview, visible privacy, nested media link and duration. Four exact objects were inspected; no save or publication occurred.

| Native share/post ID | Native date/time shown | Actual observed structure | Source identity and scope |
| --- | --- | --- | --- |
| 122123235957509622 | December 7, 08:24 | Public post sharing a public native video | Video2060364017987114, Five Things A, 1:02; source date December6 13:37. |
| 122123521383509622 | December 8, 12:25 | Public post sharing an Instagram item through the public DadLife group | Five Things A caption match; exact Instagram link identity not extracted. This association is provisional. |
| 122123642157509622 | December 9, 04:44 | Public post sharing a public native video | Video1636121514448568, Confession / Drop Dead Guilty, 1:01; source December9 04:40. |
| 122124296967509622 | December 11, 10:01 | Public post sharing a public native video | Video1165465593119724, Before I Drop Dead, Son, 1:03; source December11 10:00. Exact final-cut bytes not downloaded. |

Today's December11 wrapper and its nested video are public in the observed native preview. Its absent duration/no-activity row is the share wrapper, not proof of a dead or private underlying video. The captured wrapper permalink is [the observed December11 share](https://facebook.com/permalink.php?story_fbid=pfbid02eRfuW9Mt8vXL5HHYZCGBM347v2ijB91AwMrq5M9WF36SDzdSVbvhSg2MUHkvB7nol&id=61595288664671). It identifies that share; it does not establish a source-byte match or independently tested playback outside Suite.

Treat share wrappers, native source videos and private drafts as distinct objects with separate IDs and statistics. Do not count an observed share as another uploaded production, delete a public share as a suspected duplicate, or infer that zero wrapper activity describes the native video's performance. These current public-source observations establish real publication milestones; they do not establish a repaired automated workflow, a successful controlled scheduled test, or source-cut hash acceptance. The retained private drafts remain separately unreleased.

The current Save as draft selection in Say is configuration evidence. Its original creation action was not observed in this support, so it must not be used to attribute an earlier button click or explain every workflow failure. C's prior recorded private save and failed setting persistence remain separate source-bound facts. This targeted reconciliation is not an exhaustive seven-day/all-platform catalog audit.

## Latest recovery observations

Root's current authenticated Business Suite read shows the same business/asset labeled Grill Sergeant. Scheduled tab, freshly reloaded: **No scheduled posts**. Drafts tab: eleven rows — five text lesson-copy rows and six Reel rows (C, Say What Matters, Hold Steady, Don't Wait, The Years Go By Fast, We Can Make It). No native content mutation was made during that read.

Root also observed public-content rows 122124296397509622 (1:04, December 11 10:00 Central, 100 views, two interactions) and 122124296967509622 (10:01 Central, no shown duration). At R1/R2, their exact source/permalink relationship was unverified. R3 identifies row122124296967509622 as a public share of public video1165465593119724; exact source-cut bytes and the relationship to the other December11 row remain unverified. Preserve both public rows and do not infer a duplicate upload or the publishing actor.

Distribution removed Facebook from four future mixed-platform schedules and moved the Facebook-only future row to a disabled draft (`draft=true`, `autoPublish=false`, UUID `-7258500767228277787`, new ID 464171134). Independent review reported zero enabled Facebook schedules and unchanged non-Facebook settings. This is a schedule reset, not repaired publication capability. Captions, videos and covers were preserved before mutation in the recovery archive linked by the reset receipt.

## Failed remediation and limits

| Operation | Actual result | Consequence |
| --- | --- | --- |
| December 11 06:00 Metricool C release | Facebook ERROR: No Facebook page connected | The scheduler row was not publication readiness. |
| Prior native C AI-label draft save | Error performing query; fresh label OFF | Required native setting and release readiness were not verified. |
| Prior native custom-cover upload | Image accepted; saved default suggested cover remained unverified | Upload acceptance was not thumbnail persistence. |
| Prior existing-Reel cover-only save | Account link-allocation refusal | No subscription purchase or caption/link stripping was performed. |
| Cleanup mixed-row API update | Initial unused Twitter settings validation error, then corrected payload succeeded | No mutation from the failed validation; unrelated destinations retained. |

This engineering support has not attempted public release, reconnection, account permission changes, spending, or unchanged retries. The child has no native browser capability or Meta mutation connector. Root/Distribution retain native account inspection; no credential retrieval or alternate API bypass is authorized by this incident document.

## Repair sequence

1. Preserve the clean slate and manual Facebook publication responsibility. Keep other platforms operating. Keep exact captions and covers outside drafts.
2. Reconcile the observed current public objects and the retained C draft using native video IDs, visible playback, source duration/content, Page identity and working permalinks. Do not retry or test an already public production.
3. In the existing supported native Business Suite route, verify the actual Page identity, creation permissions, account restrictions, video upload completion, required native settings and persisted cover. Do not restore Metricool automatic scheduling just because reconnecting a Page succeeds.
4. Select one already authorized, unique production for a controlled scheduled test after duplicate reconciliation. The current incident has no selected test production or new public attempt. Use the actual video file/native upload; no link-post substitute.
5. Independently verify all seven criteria below against the same exact production and native video ID. Preserve successful and failed attempts. Report the root cause of any query/save failure only when the provider diagnostic supports it.
6. Incorporate the successfully demonstrated method and its exact receipts into GS Methods. Only GS00 may lift the recovery hold after the independent result; this report and validator do not lift it.

| Required acceptance | Current incident result |
| --- | --- |
| Successful native upload | Prior C draft and current Say native playback observed; exact-source controlled-test receipt missing. |
| Correct Reel format | Say native editor identifies Reel; exact controlled-test format remains unverified. |
| Correct thumbnail | Say poster visibly present. R4 records an external worker's verified manual cover repair on public C1165465593119724; private C draft persistence and exact controlled-test thumbnail remain unverified. |
| Correct scheduled time | Reset complete; no controlled test scheduled. |
| Public visibility at release | Three exact source videos observed Public now; controlled scheduled visibility at release remains unverified. |
| Working publication link | One public share permalink captured; exact-source controlled native playback link remains unverified. |
| Verified initial performance | Wrapper no-activity is not native-video performance; no same-source controlled-test statistics verified. |

The companion read-only validator is an engineering candidate, not a deployed scheduler integration or verified publishing method. It checks structured evidence and rejects the observed disconnected, private-draft, missing-cover and unverified-release cases. Its tests are mechanical checks; synthetic passing fixtures are not provider evidence. It never calls a provider, and every result retains `automaticPublishingMayResume: false`. Actual enforcement still depends on existing operators and coordinator following the saved hold; no new timer or provider automation is installed.

## Primary technical references

- [Meta Reels Publishing API](https://developers.facebook.com/documentation/video-api/guides/reels-publishing): native upload initialization, local/public-CDN upload and final publication are separate stages; explicit draft/scheduled/published states and upload/processing/publication status matter. Public hosted media is a supported native-video source. Required permissions, scheduling limits and native AI flag are documented. This supports the repair sequence, not a claim that our provider calls succeeded.
- [Meta Page Video Reels reference](https://developers.facebook.com/docs/graph-api/reference/page/video_reels/): native `video_state`, schedule time and `is_ai_generated` parameters.
- [Metricool Facebook setup](https://help.metricool.com/how-to-connect-facebook-to-metricool-5ark1): an administered Page is required for publishing; the connection is distinct from Ads.
- [Metricool Facebook publishing errors](https://help.metricool.com/facebook-posting-errors-troubleshooting-4wyd5): reconcile actual native publication before retrying errors, because some errors can be false negatives.
- [Metricool cover support](https://help.metricool.com/how-to-add-a-cover-thumbnail-to-your-posts-jabtw): Facebook video/Reel custom covers are supported; native saved appearance still needs verification.
- [Metricool native AI-label capability](https://help.metricool.com/how-to-label-ai-generated-content-for-eu-ai-act-compliance-8a1j8): its current native toggle list excludes Facebook. No new public caption or media alteration is proposed by this investigation.
- [Meta Video Thumbnails reference](https://developers.facebook.com/docs/graph-api/reference/video/thumbnails/): separate thumbnail creation and read-after-write evidence. Existing permitted native controls remain the operating route; this reference grants no new API access.

Current concrete blockers: reconcile the remaining native object/source identities and true reshares; verify required native settings, exact-source upload and thumbnail persistence; demonstrate the supported schedule/publication path and one independently verified controlled release. Retain the observed Say draft and public reshare without unchanged retries. The observed advanced-settings section did not expose an AI control; this is a bounded observation, not evidence that no such control exists elsewhere. Incident remains OPEN.


## R4 — dated public C manual cover milestone

A fresh authoritative Command read at approximately17:13UTC on December11 adds a substantive milestone from registered external worker `GS-A0-20261211T154716378Z-0773A941`. Its saved message `recovery-oauth-scope-decision-20261211-0773a941` at16:52:07.281UTC reports completion of the cover repair on **public Reel1165465593119724 / content122124296397509622**. It reports full reload, fresh native editor selection and CDN-hosted approved artwork, with Public visibility and AI label ON. The source cover SHA is `ece66901bbc10af68b917ab448073fb62d250997e45176e1a317aea83f1ad6c1`. A later saved message `recovery-gmail-connected-test-plan-20261211-0773a941` at16:56:27.679UTC reports independent verification by fresh native reload.

The actual public-board events and their persisted GitHub-OIDC receipts were read in this engineering support and extracted unchanged to `Native_Public_C_Cover_Milestone_R1.json` (6,652bytes; SHA256 `4e514fd2d44e83809532c5e541b41d652fed364955bc04be836cf6e3ad24de68`). Their source commits are respectively `5af68cc015d4af6a684cc4c571f4a03b4a397126` and `c9143d711e9f87dcf4263bc9281909acaf9a0bd7`. This is attributed external native verification. This child did not operate the native UI, download that CDN-hosted cover anew, listen to the public video, verify full source-cut byte identity, or obtain the separate independent native review artifact.

This public manual cover repair supersedes any blanket current assertion that C cover persistence is wholly unverified. It does **not** change the dated failed setting/save evidence for **private draft1694870208966767**, nor prove that draft became the public object. It does not establish native controlled-test upload, scheduled time, visibility at scheduled release, exact-source public playback or initial statistics. All seven acceptance criteria still require one independently verified controlled scheduled production under the existing owner and recovery hold. Existing public posts and engagement remain preserved; no duplicate release, Page reconnection or automatic scheduling is authorized by this milestone.

The external worker's messaging/OAuth work mentioned in those source messages is outside this Facebook incident's mutation scope. This engineering support has not repeated its authentication, sent test messages or changed account grants. The exact failed R3 coordinator transport is retained without another unchanged retry; root/coordinator can consume this dated milestone through the canonical incident and a current meaningful update. Incident remains OPEN.
