# Portfolio Site

Static portfolio for [Alex Huggler](https://github.com/alexhuggler) built with
Astro 5, Tailwind CSS, MDX, React islands, and TypeScript. Deploys to
GitHub Pages, fronted by Cloudflare for HTTPS and analytics. See
[CHANGELOG.md](CHANGELOG.md) for what changed in each version.

## Stack

- Astro 5 with view transitions (`ClientRouter`)
- React 19 islands, hydrated `client:visible`, only where state is needed
- Tailwind CSS 3 mapped onto CSS-variable design tokens (`src/styles/global.css`)
- TypeScript strict
- A 3D stage in plain WebGL2, no 3D library (`src/scripts/stage/`); see [The 3D stage](#the-3d-stage)
- Archivo (headings set wide, text at normal width) and JetBrains Mono (code only) via `@fontsource-variable`
- Apache ECharts 5, tree-shaken through `src/components/viz/EChart.tsx`
- Shiki with a CSS-variables theme, so code blocks follow light and dark mode

## Getting started

```bash
npm install
npm run dev        # http://localhost:4321
```

| Script | What it does |
| --- | --- |
| `npm run build` | Production build to `./dist` |
| `npm run preview` | Serve the production build |
| `npm run check` | `astro check` (types and templates) |
| `npm run validate` | Guardrail: no hard-coded colours, no banned claims, every metric id resolves, data files agree |
| `npm run data:check` | Regenerates the telecom scenario in memory and fails if `src/data/viz/telecom.json` drifts |
| `npm run data:viz` | Regenerates `src/data/viz/telecom.json` |
| `npm run measure` | Re-runs every project's make targets and rewrites `measured.json` (needs `uv` and PyPI access) |
| `npm run measure:render` | Re-renders metric labels from the stored evaluations only |
| `npm run qa` | Release QA against `npm run preview`: axe (WCAG 2.2 AA) in both themes at 1280 and 375 wide, keyboard flows, reduced motion, console errors, third-party requests, CLS, two-page résumé print. `--shots <dir>` also saves screenshots at four widths. Needs Chromium: `npx playwright install chromium`, or point `CHROMIUM_PATH` at an existing Chromium |

CI (`.github/workflows/site-ci.yml`) runs `check`, `validate`, `data:check` and
`build` on every pull request that touches the site.

## Where the numbers come from

Every figure on the site traces to one of three sources, and the site says
which:

1. **Measured** — `src/data/measured.json`, written only by
   `scripts/measure.py`. It runs each project's own make targets, keeps the
   raw transcripts in `src/data/measurements/`, and cross-checks the
   exporters against them. Components read it through `src/data/measured.ts`
   (`metric(id)`, `projectMetrics()`, `evaluation()`). Never hand-edit it.
2. **Exported artifacts** — `scripts/artifacts/{sqlopt,fraud,telecom}.py`
   export the real corpus, evaluation set, DAGs, dbt graph and sample rows
   into `src/data/{sqlopt,fraud,lakehouse}/`. Each has `--check`.
3. **Scenario** — `scripts/generate_viz_data.py` simulates a year of telecom
   traffic with the lakehouse's dbt pricing and churn rules (seed 42). Charts
   built on it carry a "Scenario" chip.

Career figures from AT&T appear only on narrative pages (Home, the detailed
version at `/story`, About, Résumé) and are kept visibly apart from the reproducible numbers. The
`/evidence` page lists every metric, its method, its transcript, and what is
not measured.

## Editing content

| To change | Edit |
| --- | --- |
| Site name, links, résumé path | `src/site.config.ts` |
| Home page (plain words, for recruiters) | `src/pages/index.astro` |
| The end of every page: the name and the line under it | `src/components/Footer.astro` |
| The detailed version (for engineers) | `src/pages/story.astro` + `src/components/home/*` |
| 3D scenes: what they count and their captions | `src/data/stage.ts` |
| 3D scenes: how the bars stand | `src/scripts/stage/formations.ts` |
| 3D figures: which characters they can use | `CHARS` in `scripts/generate_numerals.py`, then run it (needs `pip install fonttools brotli`) |
| Experience, credentials, stack, principles | `src/data/{experience,credentials,stack,principles}.ts` |
| Project copy and narrative | `src/content/projects/*.mdx` |
| Case-study pages | `src/pages/projects/*.astro` + `src/components/{sqlopt,fraud,lakehouse}/*` |
| Architecture diagrams | `src/data/architecture.ts` |
| Capability matrix | `src/data/capability-matrix.ts` |
| Command-palette index | `src/data/search-index.ts` |
| SQL reference rewrites | `src/data/sqlopt/rewrites/*.sql` + `rewrite-notes.ts` |
| Dashboards | `src/pages/visualizations.astro` + `src/components/viz/*` |
| Résumé PDF | `public/Alexandre_Huggler_Resume.pdf` |
| OG image | with `npm run preview` running, `node scripts/generate-og.mjs` (it photographs the home page) |
| Favicons | edit `public/favicon.svg`, then `node scripts/generate-icons.mjs` |
| Colours, type, spacing | tokens in `src/styles/global.css` (Tailwind maps them in `tailwind.config.mjs`) |

## The 3D stage

One canvas draws 5,040 bars. As a reader scrolls, the bars leave one
arrangement and settle into the next, and every arrangement is a chart: a bar
stands for something countable, and the caption beside it says what. What a
scene is about is in ink, the colour of the words; the rest is plain plates.

| Scene | What it counts | Where the count comes from |
| --- | --- | --- |
| `flat`, `money` | $900K a year in fraud losses avoided, $1,000 a bar; seen from the front, then in the round | `src/data/experience.ts` |
| `crowd`, `found`, `accounts` | 1,200 flagged accounts: hidden, standing up, counted (the crowd isn't to scale) | `src/data/experience.ts` |
| `days`, `free` | 400 hours of manual work removed a month, in stacks of eight | `src/data/experience.ts` |
| `yours` | nothing yet: the same 900 bars as `money`, with the digits left open | `src/data/stage.ts` |
| `name` | the same 900 bars once more, spelling the name in the footer | `src/site.config.ts` |
| `tower`, `finish` | the 5,040 bars themselves | `BARS` in `formations.ts` |
| `three`, `forecasts` | leadership forecasts, 3 then 25 (the curves are illustrative) | `src/data/experience.ts` |
| `field` | 1,200 accounts surfaced | `src/data/experience.ts` |
| `wall` | test accounts and the ones caught | `measured.json` |
| `tiers` | rows in Bronze, Silver and Gold | `measured.json` |
| `code` | lines of SQL and the ones with findings | `src/data/sqlopt/corpus.json` |

Figures (`money`, `accounts`, `yours`, `name`) are spelled in bars. `numerals.ts` slices
the outline into rows and cuts the rows into exactly as many bars as it counts.

An element with `data-scene` puts its scene on the stage; several on one page
make a scroll story. With `data-over` the scene stands on its words and
scrolls away with them. The canvas survives page navigation, so opening a case
study carries the bars over from the page before.

### The home page's story

The first nine scenes in the table are one story, told by the same bars from
beginning to end. Where the window has room (900 by 560 or more), words and
scene stay put while the page scrolls past; on phones, in short windows and
with reduced motion the same beats follow each other down the page.

| To change | Edit |
| --- | --- |
| The words | the `Beat`s in `src/pages/index.astro` |
| The captions, and how far you scroll per scene | `keys` and `pace` in `src/data/stage.ts` |
| Where bars stand, and when each one moves | `story()` in `src/scripts/stage/formations.ts` |
| How a move looks (falls, is searched, clears away) | `MOVES` in `stage.ts` and its function in `shaders.ts` |

The stage is an extra, not a dependency. It loads after the page, when the
browser is idle, and is skipped under Save-Data and where WebGL2 is missing;
the page reads complete without it. The renderer stops when nothing moves and
re-lights itself when the theme changes. Its colours are tokens in
`global.css`.

Some readers get one still per scene instead of motion: those who ask for
reduced motion, machines too slow to keep up, and machines without a graphics
chip (virtual desktops, remote sessions, and most Lighthouse runs), where a
worker draws the stills so the page never waits for them.

## Interactive surfaces

- **Command palette** (⌘K, Ctrl+K or `/`): pages, case-study sections,
  dashboard tabs and metrics, plus quick actions. Vanilla script, no React.
- **SQL optimizer:** a query workbench over the five corpus queries with the
  analyzer's real findings, a labelled reference rewrite with a diff, and the
  exact payload Claude would receive.
- **Fraud signals:** a replay of the real evaluation feed with verdicts, the
  real detector source, and a precision/recall threshold explorer.
- **Telecom lakehouse:** medallion tiers with real schemas and masked rows,
  the three Airflow DAGs, a clickable dbt lineage graph, and the data-contract
  surface.
- **Dashboards:** tabbed and hash-linked. Every chart has a computed takeaway,
  a provenance chip, a data table, CSV export, full-screen view and a copy-link
  action; the telecom dashboard cross-filters by market.

All motion follows one policy (`src/scripts/motion.ts`,
`src/hooks/usePausable.ts`): it respects `prefers-reduced-motion`, pauses
off-screen and in hidden tabs, and every looping animation has a pause
control. The 3D stage follows the same policy (`src/scripts/stage/director.ts`).

## Environment

Copy `.env.example` to `.env` (gitignored) and set:

```
PUBLIC_CF_ANALYTICS_TOKEN=...   # optional; Cloudflare Web Analytics beacon
```

The site builds and runs without it.

## Deploying to Cloudflare-fronted GitHub Pages

The recommended setup is GitHub Pages for hosting + Cloudflare for DNS,
HTTPS in front, analytics, and the optional API Worker. The order of
operations matters because Cloudflare's proxy will block GitHub's
Let's Encrypt provisioning if enabled too early.

### 1. DNS at Cloudflare (first-time)

| Type | Name | Value |
| --- | --- | --- |
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| AAAA | @ | 2606:50c0:8000::153 |
| AAAA | @ | 2606:50c0:8001::153 |
| AAAA | @ | 2606:50c0:8002::153 |
| AAAA | @ | 2606:50c0:8003::153 |
| CNAME | www | REPLACE_USERNAME.github.io |

**Critical:** set the orange cloud (proxy) to OFF (DNS only / gray
cloud) for both records initially. GitHub Pages provisions a
Let's Encrypt cert directly, and the Cloudflare proxy interferes with
that handshake.

### 2. GitHub Pages

1. **Settings → Pages** → set source to "GitHub Actions". The included
   `.github/workflows/deploy.yml` builds and publishes on every push to
   `main`.
2. Add your custom domain in the same panel.
3. Wait for the green "DNS check successful" badge.
4. Wait for the "Enforce HTTPS" checkbox to become enabled (Let's Encrypt
   provisioning takes up to ~10 minutes once DNS resolves).
5. Enable "Enforce HTTPS".
6. Verify `https://your-domain.com` loads cleanly.

### 3. Switch Cloudflare to proxied

1. Back in Cloudflare → DNS, flip the orange cloud ON (Proxied) for both
   the apex and `www` records.
2. **SSL/TLS → Overview**: set encryption mode to **Full**. Do NOT use
   Flexible — it causes redirect loops with GitHub Pages' HTTPS.
3. **SSL/TLS → Edge Certificates**: enable "Always Use HTTPS" and
   "Automatic HTTPS Rewrites".

### 4. Cloudflare Web Analytics (cookieless)

1. **Web Analytics → Add a site** → enter your domain.
2. Copy the beacon's site token.
3. Set `PUBLIC_CF_ANALYTICS_TOKEN` in your `.env` (local builds) and as
   a GitHub repo secret (CI builds).
4. The base layout reads the env var and only injects the beacon when
   it is set. Cookieless, no consent banner needed.

### 5. Optional: deploy the SQL optimizer Worker

The Worker at `src/workers/sql-optimizer-proxy/` proxies the Anthropic
API without exposing keys. **The site does not call it as of 0.2.0**: the
SQL workbench shows the exact payload Claude would receive instead of a
live response. The Worker is kept for a future live mode.

```bash
cd src/workers/sql-optimizer-proxy
npm install
wrangler login
wrangler kv:namespace create RATE_LIMIT
# paste the printed namespace id into wrangler.toml under [[kv_namespaces]]
wrangler secret put ANTHROPIC_API_KEY
# paste the key when prompted; never commit it
wrangler deploy
```

Then in Cloudflare → Workers Routes, bind the Worker to
`your-domain.com/api/sql-optimize/*`.

See `src/workers/sql-optimizer-proxy/README.md` for the full Worker
setup, response schema, rate-limit knobs, and security checklist.

### Verifying

After all steps:

```bash
curl -sI https://your-domain.com | head -10
# expect: HTTP/2 200, server: cloudflare, strict-transport-security present
```

Also visit `https://your-domain.com` and confirm:
- "$900K" on the home page turns out to be made of bars, and falls apart as you scroll.
- Each project page interactive demo plays smoothly.
- View transitions animate between routes.
- Cloudflare Web Analytics shows page views (allow ~5 min).
- Reduced-motion mode (system-level) replaces motion with static views.

## Security headers

`public/_headers` ships these on every response:

```
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

GitHub Pages itself ignores `_headers`, but Cloudflare honors it via
the Pages-style format when the site is proxied. If you migrate
hosting to Cloudflare Pages directly, the file becomes authoritative.

## SEO + meta

- Per-page `<title>` and `<meta description>` come from `BaseLayout.astro` props.
- Open Graph and Twitter Card meta tags are emitted on every page.
- JSON-LD `Person` schema renders only on the home page.
- `robots.txt` and `sitemap-index.xml` (via `@astrojs/sitemap`) ship at the root.

## Conventions

- No third-party tracking scripts. Cloudflare Web Analytics is cookieless and is the only analytics permitted.
- No emojis in code, copy, or icons.
- No hard-coded colours in components; read tokens (`npm run validate` enforces it).
- No number in copy that isn't in `measured.json` or computed from an exported artifact. Simulated data always carries a chip.
- No real API keys committed. The optional Worker is the only path to live API calls.
- Every chart has a table view; every looping animation has a pause control.
- Every 3D scene shows a real count and says what one bar stands for.

## Performance budget

Per-page Lighthouse desktop targets:

| Metric | Target |
| --- | --- |
| Performance | ≥ 90 |
| Accessibility | ≥ 95 |
| Best Practices | ≥ 95 |
| SEO | 100 |

Verify with `npm run build && npx serve dist` then run Lighthouse on
`http://localhost:3000/projects/fraud-signals` (and the other two).
