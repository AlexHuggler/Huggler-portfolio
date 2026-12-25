# Changelog

All notable changes to the portfolio site. Versions follow `package.json`.

## 0.6.0 — 2026-12-25

Every page now ends on a name.

- **The footer** is a figure and the line that finishes it, like the first
  screen: "ALEX HUGGLER turns messy data into money and time saved." Email,
  LinkedIn, GitHub and the résumé sit beside it, spelled out, and the links to
  the rest of the site are two short rows.
- **On the home page the story ends there.** The last number, "$???K", waits
  while its words leave. Then its 900 bars, the ones that spelled "$900K" at the
  top, come down and spell the name: the question gets its answer.
- On other pages, on phones, in short windows, with reduced motion and without
  WebGL the name is plain type, cut from the same outline. Phones get it in two
  lines.

## 0.5.0 — 2026-12-25

One story instead of three numbers. The look of 0.4.1 stays as it was; what
changed is what moves, when, and why.

### Home

- **The opening.** "$900K" is readable from the first moment to the last. The
  typed number turns out to be made of 900 bars: rows slide out and back while
  the view swings around it. Before, it burst out of a cloud of loose plates.
- **Fraud hides by looking normal.** On scroll the number falls apart and its
  pieces land in a crowd of identical plates. Move a mouse over the crowd and
  the ones with something to hide give themselves away.
- **So I built alerts that make it stand out.** A line of light searches the
  crowd, 1,200 plates stand up behind it, and they gather into "1,200+". The
  words say plainly that this is a different system from the one behind the
  $900K.
- **400 hours of manual work gone.** The hours stack up as 50 working days,
  then lift off and leave the days empty.
- **Six years at AT&T** opens with one bar for every month, 33 in forecasting
  and 45 in fraud, standing up in order.
- **The ending** is the opening with the digits left open: "$???K saved every
  year at your company?" Pointing at "Contact me" fills them in.
- Captions count along with the bars, exactly. "See what I built" starts the
  story and "Skip to experience" leaves it.

### How it is told

- On screens with room the words stay in one place and change with the scene
  while the page scrolls past. On phones, in short windows, with reduced
  motion and without WebGL the same beats follow each other down the page.
- Each move has its own way of moving: fall, search, gather, stack, lift. The
  same bars go through all of it, forwards and backwards.
- Words and bars never cross: words leave before bars arrive.

### Fixed

- Going back to a page lands where you left it at once. It used to scroll there
  from the top.
- Without WebGL, wide screens no longer show empty space beside the beats.
- The home page prints with its number, and without gaps.

## 0.4.1 — 2026-12-24

Ink instead of gold. The bars are drawn in the colour of the words, so the big
number reads as part of its sentence. No word, number or layout changed apart
from five captions that named a colour.

### The 3D stage

- **Two tones, one rule.** What a scene is about is in ink (`--bar-ink`);
  everything around it is plain plates (`--bar-plain`). Ink is deep petrol on
  a light page and silver on a dark one, as the type is.
- The finish is satin instead of polished: softer reflections, light that
  falls off toward the floor, a bright line only on the upper edges, and a
  sheen instead of a flash when a figure is complete.
- In the opening, plain plates turn to ink as they lock into place. The tower
  at the top of `/story` does the same.
- Only the lakehouse scene keeps bronze, silver and gold, in calmer shades,
  because those are the names of its layers. Bars change finish in flight, one
  by one.

### The rest of the site

- The mark and icons are two bars in ink and one in verdigris.
- Captions no longer name a colour, which would be wrong in one of the themes.
- New link-preview image.

## 0.4.0 — 2026-12-24

A home page anyone can follow in ten seconds. It leads with one result, the
$900K a year in fraud losses avoided at AT&T, in plain words. The 0.3.0 home
page is unchanged at `/story`, for engineers. No measured number, career
figure or project claim changed.

### Home

- **One result first.** "$900K" stands across the opening screen, built from
  900 gold bars at $1,000 each. Beside it are the facts a recruiter looks for
  first: current and previous role, dates, degrees, certifications, location.
- **Two more results** follow the same idea: 1,200 flagged accounts, one gold
  bar each, and 400 hours of manual work removed a month, one bar each.
- Experience, tools (grouped for matching against a job description) and three
  projects come next, with no jargon outside the list of tools.
- The number is typed text from the first paint. The 3D version replaces it
  once loaded, so nobody waits for it and screen readers get the real words.

### The rest of the site

- **`/story`** is the previous home page, now called the detailed version.
  The footer, the search box and the home page link to it.
- The menu is down to Projects, About, Résumé and Contact. Dashboards and the
  evidence ledger stay in the footer and in the pages they belong to.
- Every project has a one-sentence plain description (`plain` in its
  frontmatter), used on the home page and the project list.
- The stack list keeps Claude Code (used at AT&T) apart from the Claude API
  (used in the SQL Optimizer), as the résumé does.

### The 3D stage

- `numerals.ts` slices the outline of any figure in the site's typeface into
  exactly as many bars as the figure counts. `scripts/generate_numerals.py`
  exports the outlines.
- A scene can stand on its words and scroll away with them (`data-over`).
  Bars never cross the words above or below them.
- Gold in the figures and the closing tower is polished, and a highlight
  crosses each figure once when it is complete.

### Tooling

- `npm run qa` covers `/story` and the new opening: it builds, comes to rest
  on its own, and reads as text before the stage loads and without WebGL.

## 0.3.0 — 2026-12-24

The site tells its story in 3D. One canvas of 5,040 metal bars re-forms as you
scroll, and every arrangement is a chart of a real count. No measured number,
career figure or project claim changed.

### Home

- **A scroll story** replaces the stacked sections: raw records winding into a
  tower, three forecasts becoming twenty-five, the accounts that stand out in
  a field, one scene per project, and the same bars in place at the end. Each
  scene has a caption saying what one bar stands for.
- Evidence, principles and stack follow as plain pages, with career figures
  still kept apart from reproducible ones.

### The 3D stage

- `src/scripts/stage/`: a small WebGL2 renderer with no 3D library. Scenes
  are built from `src/data/stage.ts`, which reads `experience.ts`,
  `measured.json` and the SQL corpus, so a re-measured project changes its
  scene and its caption together.
- The canvas survives page navigation. Each case study, the project list,
  About and Contact open with their own scene, and the bars travel there from
  the page before. Pointing at a project in the list previews its scene.
- It loads after the page when the browser is idle, and never under Save-Data.
  Without WebGL2 every page reads complete.
- Same motion policy as before: nothing runs off-screen or in a hidden tab,
  the one looping scene has a pause control, and reduced motion gets still
  scenes. So do machines that can't keep up, and machines without a graphics
  chip, where a worker draws the stills.

### Design system

- New palette from the metals in the scene: brushed silver (light), deep
  petrol (dark), verdigris for links and controls. The blue-cyan gradient,
  grid, glow and grain are gone.
- One typeface in two widths (Archivo), with JetBrains Mono kept for code.
  Space Grotesk and Inter are removed. Small all-caps monospace labels became
  sentence-case text at a readable size.
- Tight corners, flat plates with a hairline edge, and shadows only on things
  that float.
- New chart colours, re-validated in both themes for colour-blind separation
  and contrast. New mark, favicons and link-preview picture.

### Other pages

- A shared page header carries the scene and its caption. The project list
  replaces the screenshot cards. The case studies keep every demo, metric and
  caveat; captured terminal output now sits under the metrics it belongs to.

### Tooling

- `npm run qa` also checks the stage: it starts, pauses, holds still with
  reduced motion, survives navigation, and the pages work without WebGL.
- `scripts/generate-og.mjs` photographs the home page instead of a separate
  template.
- Removed: `HeroPipeline`, `WorkRow`, `ExperienceTeaser`, `reveal.ts`,
  `og-template.html`, two terminal screenshots whose output is on the pages as
  text, and the Inter and Space Grotesk packages.

## 0.2.1 — 2026-10-05

Follows the SQL optimizer's live benchmark and EXPLAIN step (PR #16), and
corrects its keyword-overlap score (PRs #11 and #15).

- **SQL optimizer keyword overlap is 0.33, not 0.67.** `benchmark._score`
  searched the input query text as well as the findings; it now scores tool
  output only — finding messages in a dry run, Claude's rewrite and reasoning
  in a live run. The "upper bound" label, its caveat and the separate
  findings-only re-score are gone: the benchmark figure is now the strict one.
- **Statuses.** `benchmark --no-dry-run` (Claude in the benchmark) is now
  *implemented*, and `benchmark --explain spark|snowflake` is *needs-infra*.
  Neither has a recorded run, so the site adds no new numbers for them.
  Updated the capability list, evaluation panels, architecture lane,
  capability matrix and the not-measured reasons.
- **Re-measured** with `npm run measure` on a different container (CPU in
  `environmentDetail`):
  - SQL optimizer tests 18 → 45, all-project tests 44 → 71;
  - timings moved with the hardware and run to run: transform 0.32 s →
    0.24 s, detector throughput ~100k/s → ~154k/s, analyzer latency
    1.3 ms → 0.9 ms.
- The SQL stack list reads its test count from `measured.json` instead of
  hard-coding it.

## 0.2.0 — 2026-10-05

A credibility-first redesign. Every number on the site is re-measured from
the three projects, every demo runs on artifacts exported from them, and the
presentation moves from a template feel to an editorial one.

### Evidence and data

- **Measurement recorder.** `scripts/measure.py run` re-runs each project's
  own make targets, stores ANSI-stripped transcripts under
  `src/data/measurements/`, and cross-checks exporter output against them.
  `measure.py render` turns the stored evaluations into labels via
  `scripts/measure_spec.py`, so a label edit never involves typing a number.
- **`measured.json` v2** adds metric ids, `kind`, `caveat`, per-project
  evaluations (fraud precision/recall for all three detectors plus a threshold
  sweep; SQL per-category keyword scores plus a findings-only re-score;
  telecom transform timing) and a `notMeasured` list. `measured.ts` gains
  `metric(id)`, `evaluation()` and `allMetrics()`.
- **Artifact exporters** (`scripts/artifacts/*.py`, all with `--check`)
  export the real SQL corpus and analyzer findings, the fraud evaluation set
  and detector source, and the lakehouse DAGs, dbt graph, tests, expectations
  and masked sample rows.
- **Telecom scenario** (`scripts/generate_viz_data.py`) is now a labelled,
  self-checking simulation priced and aggregated with the lakehouse's own dbt
  rules. KPIs and charts share one ARPU definition, and churn uses the
  `churn_signals` thresholds.
- **Honest relabels.** The SQL keyword-overlap score is shown as an upper
  bound next to its findings-only re-score; velocity-detector precision
  (0.26) is published with its sweep; claims about an EXPLAIN runner, a
  1.2 B-row lakehouse and PySpark detectors are removed; the DP-100 label
  matches the certificate.
- **`/evidence` ledger.** Every metric, how it reaches the page, the raw
  transcripts, what is not measured, and the limitations the data exposes.

### Design system

- Token layer extended: fluid type steps, elevation, motion durations and
  easing, tier and status vocabularies, diff colours, and a Shiki
  CSS-variables theme so code follows light and dark mode.
- Shared primitives (`.card`, `.kicker`, `.lede`, `.btn` sizes,
  `.status-chip`, `.segmented`, `.spec`, `.reveal`) and print styles.
- The accent gradient is limited to the nav wordmark plus one hero element
  per page. Roughly 130 hard-coded colours were replaced with tokens.
- `MetricTile` replaces `Stat`, with a "How measured" disclosure that links to
  the ledger.

### Pages

- **Home:** a thesis headline, credential strip, production impact kept
  visibly apart from reproducible demo numbers, an editorial project layout,
  working principles, an experience teaser and a stack explorer.
- **About:** its own narrative and an expandable career timeline.
- **Résumé:** an HTML résumé built from the data files, with print styles and
  an on-demand PDF tab.
- **Projects:** a capability matrix (project × capability, status-coded)
  above redesigned cards.
- **Case studies:** a shared layout with an at-a-glance panel, sticky table
  of contents with scroll-spy, reading progress, heading anchors, code copy
  buttons and token-driven architecture diagrams (Mermaid removed).
  - SQL optimizer: a query workbench over the real corpus with findings,
    reference rewrites (labelled, not Claude output), and the exact Claude
    payload.
  - Fraud signals: a replay of the real evaluation feed with verdicts, the
    real detector source, and a threshold explorer.
  - Telecom lakehouse: medallion, DAG, lineage and data-contract explorers
    over the real project files.
- **Dashboards:** a hash-synced tab workspace; every chart has a computed
  takeaway, a provenance chip, a data table, CSV export, full-screen view and
  copy-link. The telecom dashboard cross-filters by market.
- **Contact** restyled; new **404** page.

### Interaction and accessibility

- ⌘K / Ctrl+K / `/` command palette over pages, sections, dashboards and
  metrics, with quick actions.
- Mobile navigation menu, toast notifications, ARIA tabs with roving focus.
- One motion policy: reduced motion, offscreen and hidden-tab pausing, and a
  user pause control on every animation.
- Every chart has a table view; the live feed announces a throttled summary
  instead of every event.
- Scrollable tables and code blocks are focusable, named regions; small amber
  text and white-on-blue buttons meet 4.5:1 in both themes (`--color-warn-fg`,
  `--color-accent-solid`); the evidence ledger stacks into rows on phones.

### Tooling

- `npm run check`, `validate` (token, phrase, metric-id and data-consistency
  guardrail) and `data:check` (scenario reproducibility).
- Site CI on pull requests: install, type check, validate, data check, build.
- `npm run qa` (`scripts/qa.mjs`): axe-core WCAG 2.2 AA in both themes at desktop and
  phone widths, with the palette, menu, chart dialog and data tables open;
  keyboard flows; reduced motion; résumé prints on two pages. All passing at
  release.
- Removed: Monaco, react-diff-viewer, React Flow, Framer Motion, Mermaid,
  `vite.ssr.noExternal`, and the unused live-demo environment read.

## 0.1.0

Initial site: Astro 5, React islands, three project pages, ECharts
dashboards on synthetic data, measured metrics on the homepage.
