# GS performance grid — strict rendering requirement · R1

Method: **GS-METHOD-PERFORMANCE-GRID**. Document version: **1.0.0**.
Authority: Keyth's direct instruction, December 12, 2026 (America/Chicago).
Reference: **GS-GRID-STRICT-20261212-C2D7B4E9**.
Scope: every GS social-media screenshot update.

This is a mandatory analytics operating method in the existing GS Methods Library. The owner contract below is preserved verbatim. It supersedes older five-column layouts and earlier mobile rules that prohibited horizontal scrolling. Preserve established production titles, numeric recipe prefixes, single-line rows and headers, aggressive ellipsis with the full publication identity retained, and adjustable column widths where supported.

## Owner contract — verbatim

GS PERFORMANCE GRID — STRICT RENDERING REQUIREMENT

Every social-media screenshot update MUST produce an actual rendered, interactive, compact six-column data grid.

Never output a Markdown table, pipe-separated text, CSV, code block, or simulated table.

Six columns — exact order

Title | Qty | Gain | Growth % | VPM | VPM Δ%

Rendering

Use native interactive UI components to construct the grid.

- Render each publication as one compact row.
- Use 0–2 px vertical padding.
- Use 2–4 px horizontal padding.
- Use the smallest legible font.
- No blank space between rows.
- All six columns must remain accessible on mobile.
- Use horizontal scrolling if required.
- Column headers must be sortable.
- Default sort: Gain descending.
- Facebook rows: dark blue.
- Instagram rows: burgundy.
- No redundant platform labels.
- All supplied publications must be included.
- Keep separate publications and derivatives separate.
- A bold TOTAL row must always be the last row.

Do not substitute plain text when the native grid is available.

Calculations

Gain = Current Qty − Previous Qty

Growth % = Gain ÷ Previous Qty × 100

VPM = Gain ÷ minutes since previous matching snapshot

VPM Δ% = (Current VPM − Previous VPM) ÷ Previous VPM × 100

VPM requires two observations. VPM Δ% requires two consecutive measured intervals, normally three observations.

Maintain a rolling history of each publication's measurements.

Never use midnight as the default baseline.

Totals

- Total Qty: sum of all displayed current views.
- Total Gain: sum of comparable gains.
- Total Growth %: aggregate gain divided by aggregate comparable baseline.
- Total VPM: sum of row VPM only when measurement intervals are identical.
- Total VPM Δ%: compare aggregate velocities across comparable intervals.
- Never sum percentages.
- Show unavailable values as —.

Mandatory chart

After the grid, render a compact chart showing measured Gain or VPM for the included publications.

Use Facebook blue and Instagram burgundy where supported.

Output validation

Before sending, confirm:

1. The output is a rendered grid, not raw Markdown.
2. All six columns exist.
3. Every identifiable publication is included.
4. Rows are tightly packed.
5. Colors distinguish platforms.
6. Sorting works.
7. Totals appear at the bottom.
8. The chart is present.

If the available interface cannot render an interactive grid, explicitly report that limitation. Do not pretend a text table is interactive.

The rendered grid is mandatory. Commentary is secondary.

## Execution and evidence

1. Discover the native interactive rendering capability actually available in the current conversation. Use a real sortable data-grid component and a real chart when supported. A linked app, downloadable HTML, image, code sample or text imitation does not establish that the requested native in-chat grid was rendered. If the native interface is unavailable, state that exact limitation without a replacement text table or a false compliance claim.
2. Resolve every identifiable supplied publication separately by platform, account and native publication ID when available. Preserve distinct derivatives, reposts and platform publications even when display titles match. Deduplicate only a repeated observation of the same exact publication; never merge different publications by title.
3. Retrieve the latest valid matching observation and its actual capture time from the existing rolling history. Append the new source-bound measurement without replacing earlier measurements. Record source reference, publication identity, observed quantity, observation time/timezone and any screenshot-reading uncertainty. A missing timestamp stays unknown; never invent an interval or use midnight.
4. Use the immediately preceding valid observation for Gain and Growth %. Divide Gain by the measured elapsed minutes for VPM. VPM Δ% compares that current measured interval with the preceding consecutive measured interval for the same publication. Round display values only. Missing/uncertain inputs, a zero percentage denominator or a nonpositive elapsed interval produce — for the affected derived field. Preserve actual zero measurements and negative measured changes; do not replace them with missing values or projected gains.
5. Present the tightly packed six-column native grid as the primary delivered update; keep commentary secondary. Keep all rows and headers on one visual line with ellipsis where needed. Sort numeric values numerically, keep unavailable values after measured values, default to Gain descending, and keep the bold TOTAL row last under every sort. Use platform row colors while keeping text legible. Avoid extra platform-label columns.
6. Total Qty covers every displayed current quantity. Total Gain and Growth % use only rows with comparable current/baseline quantities; divide the sum of those gains by the sum of those same baseline quantities. Total VPM is available only when the included comparable rows share identical start and end timestamps. For Total VPM Δ%, use the same publication cohort across both consecutive aggregate intervals, each aligned across rows, with a nonzero prior aggregate velocity. Otherwise show —. Never sum row percentages or blend unequal intervals into a misleading total.
7. Render the compact measured Gain or VPM chart immediately after the grid. Retain the included-publication identities and platform colors; unavailable measurements remain explicit gaps, never fabricated zero bars. When no comparable measurements exist, render the chart's honest no-measured-data state alongside the complete grid.
8. Check all eight owner validation items against the actual rendered result, including tapping/clicking each sortable header when the interface exposes that test. Record any control/style/test limitation honestly. Preserve exact source/history references, method version, displayed-publication count, comparable cohorts/intervals, output/component reference and actual review scope. A saved prompt or document is not proof of a rendered grid or another agent's adoption.

## Repository and rollout status

This file and its entry in the methods index document the required analytics procedure. They do not change the activated four-method media evidence catalog (1.1.0), install a renderer, deploy tracker code or establish a successful screenshot-update run. Keep any future native-rendering implementation and actual-output review bound to the exact revision under the existing Engineering/Analytics ownership. Existing workers and schedules apply the current instructions on their own next execution; a board message does not wake a dormant chat.

Independent review of this documentation checks fidelity to the owner contract, calculations, missing-data behavior, totals and claim limits. Runtime grid, phone legibility, sorting, chart interaction and future rolling-history writes require their own actual-output evidence. Preserve current publication/spending boundaries and all historical measurements.

