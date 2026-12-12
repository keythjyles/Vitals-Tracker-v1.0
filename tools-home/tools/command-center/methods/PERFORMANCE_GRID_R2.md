# GS Live Performance Monitor — permanent interactive grid R2

Method: **GS-METHOD-PERFORMANCE-GRID 2.0.0**. Authority: Keyth's direct updated plan, December 12, 2026 (America/Chicago). Reference: **GS-GRID-R2-20261212-C2D7B4E9**.

Apply automatically to every social-media performance screenshot update. The primary deliverable is the actual native interactive grid, immediately followed by the measured chart and brief analysis. Preserve [R1](PERFORMANCE_GRID_R1.md) as history; R2 supersedes its scrolling allowance, palette, column proportions and zero-velocity display rules. Do not substitute Markdown, pipe-separated text, CSV, code blocks, KPI cards, a plain list or narrative for a supported native grid. State a genuine interface limitation honestly.

## Fixed six-column layout

Exact order: **Title, Qty, Gain, Growth %, VPM, VPM Δ%**.

All six columns remain simultaneously visible on a phone without horizontal scrolling. Keep the grid left-aligned. Put **8px left and 8px right outer padding** around the same header/body/TOTAL container; calculate widths from the remaining inner space. The grid never touches the screen edges. Do not compensate with extra padding inside cells.

Target widths: Title31%, Qty16%, Gain14%, Growth14%, VPM12%, VPMΔ13%. Adjust proportions for the device when needed to keep all six visible and preserve readable numbers. Use no width floor that forces scrolling. Support draggable header dividers where available; redistribute adjacent widths while retaining the same total inner width.

Every header and row occupies exactly one line. Use zero or minimum vertical padding, approximately2px horizontal cell padding, compact legible typography and tabular numerals. Left-align titles and right-align numbers. Truncate titles with ellipses and retain full publication identity internally. Do not wrap or expand rows, waste title space, add blank rows, cards, shadows, oversized controls or decoration.

## Required colors

- Facebook background **#193A5B**.
- Instagram background **#57263D**.
- Bold TOTAL background **#102638**.
- White or high-contrast text.
- Acceleration **#80E6A1**, deceleration **#FF7777**, unchanged/unavailable neutral gray.

Color both VPM and VPMΔ from the comparison with the preceding measured interval, never merely from positive views or gain.

## Real interactions

Every heading sorts its column; default **Gain descending**. Clicking the active heading reverses direction. Include a compact **All / FB / IG** filter. Sorting/filtering update actual displayed rows and the chart. Recalculate totals for the selected filter. Keep the footer bold, pinned at the bottom and outside sorting, labeled **TOTAL · [displayed publication count]**. Preserve repeated titles/thumbnails as distinct publications. Never add decorative controls without handlers.

## Measurements and velocity

Use the immediately preceding valid matching observation:
- Gain = current Qty minus previous Qty.
- Growth % = Gain / previous Qty ×100.
- VPM = Gain / actual elapsed minutes.
- VPMΔ% = (current VPM minus previous measured interval VPM) / previous VPM ×100.

Two observations establish VPM; normally three establish two consecutive intervals and VPMΔ. Never default to midnight or another arbitrary baseline. Missing history, invalid elapsed time and undefined denominators stay unavailable. Preserve actual zero values. When an older valid observation is recovered, insert it chronologically and recompute the consecutive intervals; retain the earlier reported result as a historical receipt.

Velocity display:
- Increased: green VPM; green **↑ +35.2%** style VPMΔ.
- Decreased: red VPM; red **↓ −18.6%** style VPMΔ.
- Unchanged: gray VPM and **0.0%**.
- Missing preceding velocity: gray VPM and gray **—**.
- Prior0/currentpositive: green VPM and **↑ NEW**; no infinite percentage.
- Priorpositive/current0: red VPM and **↓ −100%**.
- Both0: neutral **0.0%**.
- Negative view revisions: retain actual quantities/gains/velocities and explicitly identify the revision; do not interpret it as ordinary audience deceleration. A neutral REV marker may distinguish this state while the underlying actual values remain preserved.

## Publication identity and rolling history

Store platform, stable publication identifier, full title, production family, derivative/version identifier, timestamp, cumulative views, gain, interval VPM, previous interval VPM and available engagement/retention/shares/follows/watch-time observations with their own times and sources. Unknown native or version identifiers remain null; screenshot-linked identities must say so. Match platform/account/publication, title, thumbnail and version together. Never merge separate publications because they use the same source video. Keep Facebook/Instagram separate. Deduplicate only exact screenshot overlap, not repeated covers.

Keep every historical reading. An obscured current count stays — rather than a guessed number or carried-forward Qty. Do not use old engagement figures against a newer views denominator as if they shared a measurement time.

## Comparable totals

- Qty sums all known displayed current values; explicitly disclose any missing current counts.
- Gain sums valid matching current/baseline gains.
- Growth is aggregate comparable gain divided by those same comparable baseline views ×100.
- VPM sums row velocities only across compatible aligned intervals.
- VPMΔ compares aggregate velocities for the same cohort across comparable consecutive intervals.

Never sum percentages or treat missing history as zero. Mixed incompatible intervals require — for combined velocity totals, or separately valid platform totals. Filtering must recalculate the cohort, displayed count and totals.

## Chart and analysis

Immediately beneath the grid, render a compact actual measured Gain or VPM chart, including all comparable publications when feasible. Use platform blue/burgundy where supported, clear publication identification, real observations only, and explicit gaps for unavailable data. It supplements the grid.

Then give brief analysis of leading gains, highest current VPM, largest accelerations/decelerations, emerging breakouts and meaningful changes in engagement, retention, shares and follows. Separate observations from hypotheses about known creative treatments/editorial objectives. When retention and like-timing graphs are supplied, analyze Ovation and Fan score separately with compatible cohorts; do not invent the required measurements. Avoid repetitive status narration.

## Required validation

Before each response, check actual interactive rendering; exactly six visible phone columns; one-line headers/rows; minimum vertical padding; correct platform backgrounds; green acceleration/red deceleration based on prior measured VPM; all identifiable separate publications/derivatives; working six-column sorting/defaultGain-desc; working All/FB/IG filters; correct aggregate calculations; bold final TOTAL; compact chart; no invented history; and no Markdown substitution.

Record exact source/output hashes and honest review limits. Source/math/syntax checks do not prove phone rendering or control interaction. Discover actual available native capabilities; state an unsupported interaction rather than replacing the entire grid with text. No extra general owner-approval stop is added.

**Permanent execution rule:** SIX-COLUMN INTERACTIVE GRID → COLOR-CODED VELOCITY → BOLD TOTAL ROW → PERFORMANCE CHART → BRIEF ANALYSIS. Do not ask again, redesign, or omit previously approved requirements.

This operating supplement uses the existing methods repository, Command system, owners and schedules. It does not rewrite the activated four-method media catalog1.1.0 or claim dormant-agent adoption.

