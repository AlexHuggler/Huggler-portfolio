---
name: portfolio-design-system
description: The design system, honesty conventions, and measurement provenance rules for this portfolio monorepo. Read before changing any visual styling in portfolio-site/, adding metrics or claims anywhere in the repo, or restyling charts/diagrams.
---

# Portfolio Design System

This repo is a job-application portfolio aimed at hiring managers for data
engineering / BI / analytics roles. Every design and content decision serves
one goal: **credibility**. Premium visuals earn attention; honest, measured
numbers earn trust. Never trade the second for the first.

## Two readers, two pages

- **Home (`/`) is for recruiters and HR.** They give it seconds and may not be
  technical. It leads with one result, the $900K a year, then the facts they
  check first (roles, dates, degrees, certifications, location). Plain words
  only: no tool names, metrics or acronyms outside the list of tools, no more
  than two short sentences per scene, and one idea per screen.
- **The detailed version (`/story`) is for engineers.** The whole career,
  systems, evidence and stack live there, on the project pages and in
  `/evidence`. New technical depth goes there, never on the home page.
- **The home page is one story**, told by one set of bars: the $900K falls
  apart into a crowd that all looks the same (fraud hides), alerts search it
  and the flagged accounts stand up and are counted, 400 hours of work stack up
  and clear away, and it ends on "$???K", a number the reader can fill in. Each
  move does what its words say. A new beat has to earn its place in that line.
- The $900K and the 1,200 flagged accounts come from **two different systems**
  on the résumé. The bars run from one to the other, so the words must keep
  them apart ("a second system, beside the one that saves $900K").
- A project's `plain` frontmatter line is its description for the first
  reader; `problem`, `approach` and `tagline` are for the second.

## Design tokens — single source of truth

All colors live as CSS custom properties in
`portfolio-site/src/styles/global.css`: light values on `:root`, dark
overrides on `:root.dark`, stored as space-separated RGB triplets so Tailwind
can compose alpha (`rgb(var(--color-accent) / 0.4)`).

- Tailwind maps semantic utilities onto them in `tailwind.config.mjs`
  (`bg`, `surface`, `surface-2`, `border`, `border-strong`, `fg`, `muted`,
  `accent`, `accent-fg`, `accent-2`, `success`, `warn`, `danger`).
- **Never hardcode a hex or `rgba(` in a component.** Chart code reads the
  same tokens at runtime through `viz/theme.ts` (`getTokens`, `cssToken`) and
  re-renders on theme toggle via the shared observer in `viz/store.ts`.
  Diagrams (`diagrams/ArchitectureDiagram.astro`) are SVG styled with token
  classes. `npm run validate` fails the build on a hex or `rgba(` in
  components, pages or layouts (`viz/theme.ts` fallbacks excepted).
- The palette is ink on brushed silver in light mode, silver on deep petrol in
  dark, and **verdigris** (the patina on bronze) for links and controls.
  Bronze, silver and gold are names of data layers here, never decoration:
  they belong to the medallion scene and tiers and nowhere else. There are no
  brand gradients, glows, grids or grain; don't bring them back.
- The mark is two bars in ink and a verdigris one not lined up yet
  (`components/chrome/Mark.astro`, same drawing in `public/favicon.svg`).
- `accent` is for fills/buttons; `accent-fg` is for text and links (it holds
  contrast on the page background). Don't swap them.

### Token groups

| Group | Tokens | Use |
| --- | --- | --- |
| Type scale | `--step--1` … `--step-5` (fluid `clamp`) | `display-1/2`, `heading-1/2`, `lede`; Tailwind `text-step-*` |
| Elevation | `--shadow-2`, `--shadow-3` (tinted by `--color-shadow`) | only things that float: menus, toasts, dialogs. Cards are flat plates with a hairline edge |
| Motion | `--ease-out`, `--dur-1..3` | every transition; motion transitions are dropped under reduced motion |
| Tiers | `--tier-bronze/silver/gold` | medallion layers only, as text and marks |
| Bars | `--bar-ink`, `--bar-plain` | the two tones every scene is drawn in; `.key` and the bar markers use the ink |
| Metals | `--metal-bronze/silver/gold` | the `tiers` scene and its key |
| Studio lights | `--light-*`, `--light-levels` | read by the 3D stage at runtime, like the bar colours |
| Second accent text | `--color-accent-2-fg` | bronze text that holds contrast |
| Solid fill for white text | `--color-accent-solid` | primary buttons, skip link (white holds 5.5:1 in both modes) |
| Corners | Tailwind `rounded-*` (1–8px, overridden in `tailwind.config.mjs`) | tight, like cut metal; `rounded-full` only for real circles |
| Amber as small text | `--color-warn-fg` | stub chips, warn severity, caveats (`--color-warn` stays for fills) |
| Code | `--shiki-*` | Shiki CSS-variables theme (set in `astro.config.mjs`) |

### Status vocabulary

`.status-chip[data-status]` is the one way to state what something is:
`measured` (re-measured, in `measured.json`), `implemented` (code exists, no
number), `stub` (code exists but is a placeholder), `needs-infra` (needs
Kafka/Spark/a warehouse to run), `planned` (not built), `defined` (a rule or
contract that exists but isn't enforced), `count` (a plain count), `career`
(a résumé figure). Status colours are reserved for these states and never
reused as chart series.

## Typography

One family, two widths, plus one for code. All via `@fontsource-variable/*`,
imported at the top of `global.css`.

- **Archivo Variable** — everything. Headings use the wide cut
  (`font-stretch: var(--wide)`, weight 500–600, tight tracking); text you read
  is set at normal width.
- **JetBrains Mono Variable** — code, commands, identifiers and terminal
  output only. Never for labels, captions or figures.
- Sentence case everywhere. No all-caps labels above headings, no numbered
  section markers unless the content is a real sequence, no decorative arrows.

## The 3D stage

One WebGL2 canvas (`#stage` in `BaseLayout.astro`) draws 5,040 bars and
survives page navigation, so the bars carry over from page to page. No 3D
library; the whole thing is `src/scripts/stage/`:

| File | Job |
| --- | --- |
| `formations.ts` | where every bar stands in each scene (`SCENES`) and the camera (`VIEWS`) |
| `numerals.ts` | cuts a figure such as "$900K" out of exactly as many bars as it counts; outlines come from `scripts/generate_numerals.py` |
| `shaders.ts` | placement, movement between scenes, lighting, shadows |
| `stage.ts` | the renderer |
| `open.ts`, `worker.ts` | how the renderer starts: on the page with a graphics chip, in a worker (stills only) without one |
| `director.ts` | connects scroll, pointer, theme and page changes to the renderer |

Rules:

- **Every scene is a unit chart.** The counts come from `src/data/stage.ts`,
  which reads `experience.ts`, `measured.json` and the SQL corpus; its `keys`
  hold the captions. Each scene is shown with its key ("one bar is …"). A bar
  count that isn't a real count, or a scene without a key, breaks the promise
  the home page makes.
- **Two tones.** What a scene is about is in ink, the colour of the words;
  everything around it is plain plates. Ink is dark on a light page and pale
  on a dark one, so a caption must never name a colour: say "the ones that
  step out", not "the dark ones". The one exception is `tiers`, which is about
  layers called Bronze, Silver and Gold (`METALLIC` in `stage.ts`).
- **To use a scene**, put `data-scene` (and `data-side`, the side the words are
  on) on an element, or use `home/Beat.astro` / `shared/PageHeader.astro`.
  Several on a page make a scroll story; one holds still. `data-cue` previews
  a scene on hover or focus. `data-over` stands the scene on its words (the
  element marked `data-ground`) and scrolls it away with them.
- **Figures.** `money` and `accounts` spell out the number they count, one bar
  per thing; `yours` is the same figure with the digits left open, and `name`
  spells the name in the footer with the same 900 bars. Keep the
  typed number in the page as well (`home/Figure.astro`, cut from the same
  outline): it is what people see before the stage loads and without WebGL, and
  the heading carries it for screen readers. Text and bars both come from
  `src/data/stage.ts`.
- **Moves that mean something.** Between two scenes bars simply fly, unless the
  pair is listed in `MOVES` (`stage.ts`): then `shaders.ts` has a move for it
  (falls apart, is searched, is counted, stacks up, is gone). Give a bar the
  same index in every scene of a story and it can be followed all the way.
- **Told on the spot.** Inside `[data-story]` the words stay put above the
  scene and change with it while the page scrolls past (`data-told`, set by
  `director.ts` when the window is at least 900 by 560 and motion is welcome).
  Everywhere else the same markup is told down the page. `pace` in
  `src/data/stage.ts` says how far the reader scrolls before and during each
  scene; `data-cue` when the words change. Words and bars never share a place:
  words leave before bars arrive, and wait until they have gone. A scene that
  stands on its words waits for them to leave with `data-under`; one that ends
  the page after the story (`data-coda`, the footer) plays only on such a page.
- **The footer is a signature**, the same on every page: the name as a figure,
  the line that finishes the sentence, and where to write. Keep it to that.
- **Captions that count** (`tally` on `Beat.astro`) follow the bars exactly:
  the scene itself says when each one has stood up or gone (`tallies`). Screen
  readers and print always get the whole number.
- **Layers.** `.act` is transparent and plays in front of the stage; `.sheet`
  is opaque and slides over it. Below 900px the scene takes the top half and
  the text scrolls underneath, so the two never overlap.
- **Motion.** Bars move only while the reader scrolls, points or changes page;
  scrolling back plays it backwards. Nothing moves while there is something new
  to read, and nothing is worth waiting for: a fast scroll catches up within a
  second. The one looping motion is the opening tower; wherever it plays, include
  `shared/StageToggle.astro`. Reduced motion, slow machines and machines
  without a graphics chip get one still per scene behind a short fade.
- **It is an extra.** It loads after the page, when the browser is idle, and
  not at all under Save-Data. Without WebGL2 every page still reads complete.
- Colours and light levels are tokens, so a theme switch re-lights the scene.

## Charts

Categorical series colors are the `--viz-series-1..6` tokens, validated per
mode with the dataviz six-checks validator (CVD separation, lightness band,
chroma floor, contrast) against the actual card surfaces (#10272a dark,
#f4f6f5 light). If you change any series color, re-validate BOTH modes and
keep the slot order — the ordering is the CVD-safety mechanism.

All charts go through `viz/EChart.tsx` (tree-shaken ECharts): it provides
theme tracking, resize handling, and the visually-hidden table fallback.
Do not reintroduce a second chart library.

Wrap dashboard charts in `viz/ChartCard.tsx`: title, one-line **takeaway
computed from the data** (never a sentence written beside it), provenance
chip (`real` or `synthetic`), and the Show data / CSV / Expand / Copy link
actions. Mark specs follow the dataviz skill: one y-axis, bars at most 24px
with a 4px data-end radius, 2px lines, ringed markers, a legend for two or
more series, text in text tokens rather than series colours.

## Honesty conventions (non-negotiable)

- **Synthetic data is always labeled.** Demo charts carry a `.data-chip`
  ("Synthetic demo data · seed 42") with the full disclaimer in `title`.
  Never present synthetic numbers as production results.
- **Measured numbers have one source:** `portfolio-site/src/data/measured.json`
  (schema v2; typed accessor `src/data/measured.ts`: `metric(id)`,
  `projectMetrics()`, `evaluation()`, `allMetrics()`). Every value there was
  produced by running a project's make target; the method is recorded per
  metric. To change a number, re-measure — never hand-edit:
  - `npm run measure` (`scripts/measure.py run`) re-runs every project's make
    targets, stores transcripts in `src/data/measurements/`, runs the
    exporters in `scripts/artifacts/`, and exits non-zero if an exporter
    disagrees with its transcript.
  - `npm run measure:render` re-renders labels from stored evaluations via
    `scripts/measure_spec.py`. Edit wording there, not numbers.
  - MDX and components cite figures as `metric("fraud.geo.pr").value`;
    `npm run validate` fails on an unknown id.
- **Caveats travel with the number.** A metric with a known weakness (an
  upper-bound score, a detector with low precision) carries a `caveat`, and
  the stricter figure is shown beside it. Things that were never measured
  live in `notMeasured` and on `/evidence`, not as placeholders.
- **Scenario data** (`scripts/generate_viz_data.py`, seed 42) must use the
  projects' own rules and pass its self-checks; `npm run data:check` fails if
  the committed JSON drifts.
- Project READMEs keep unmeasured ambitions under explicit "not measured" /
  "Planned evaluation" headings rather than placeholder values.
- Real career numbers ($900K+/yr fraud-loss reduction, $2.2B portfolio) come
  from AT&T work (`src/data/experience.ts`, tagged `realized` or `projected`)
  and appear only on Home, the detailed version (`/story`), About and Résumé —
  visibly separate from the reproducible numbers. Do not attribute them to the demo projects.
- Never publish the phone number from the résumé PDF.

## Accessibility bar (extend, never remove)

Skip link, `:focus-visible` outlines, `aria-current` nav state,
"opens in new tab" labels, `prefers-reduced-motion` honored in both CSS and
React (`useReducedMotion`), hidden table fallback for every chart, and still
scenes (or none) from the 3D stage when motion is reduced.

Since 0.2.0 also: one motion policy (`scripts/motion.ts` + `[data-motion]`,
`hooks/usePausable.ts`) that pauses off-screen, in hidden tabs and on user
request; ARIA tabs with roving focus (`scripts/tabs.ts`); a combobox command
palette on native `<dialog>` that returns focus to its opener; a single
polite toast region; and no `aria-live` on anything that updates faster than
every few seconds.

## Regenerating brand assets

- OG image: `node portfolio-site/scripts/generate-og.mjs`, with
  `npm run preview` running. It photographs the home page.
- Favicon PNG set: `node portfolio-site/scripts/generate-icons.mjs`, from
  `public/favicon.svg`.
Regenerate both after any token change.

## Companion skill

`.claude/skills/frontend-design/` (vendored from anthropics/skills,
Apache-2.0) carries the general premium-design guidance; this file carries
the decisions already made for this repo. When they conflict, this file wins.
