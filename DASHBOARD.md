# Token Radar dashboard — design notes (radar-2)

Static dashboard for the token-radar-01 board: 226 pre-token protocols
(snapshot 2026-11-14, floor $50M, watchlist 40/40), ranked by radar-2
implied value. Pure static: `index.html` + `app.css` + `app.js` read the
local `../data.js` (`window.RADAR`) and make no network request, no fetch,
no outside asset. Open `out/dashboard/index.html` with `file://`.

## Layout

- Dark "radar-room" theme: near-black blue background, amber accent, mono
  numerals. Own palette and spacing, not the starter's light theme.
- Header: brand + snapshot date, source, model version.
- Lede + stat strip: watchlist 40/40, rows 226, early 186, live 24,
  combined implied value $3.78B.
- Controls row, then the board table, then the model section, then footer.
- Detail view replaces the board (two columns: implied value + factor
  breakdown on the left, six-step farm plan + safety note on the right).

## Interactions

- Sortable columns (click the header): implied value, protocol name, TVL,
  7-day change, age. Default is implied value, strongest first.
- Filters: text search (name / slug / category / chain), category select
  (with per-category counts), chain select, "Watchlist only" (TVL at or
  above the $50M floor — exactly the 40 watchlist slugs), "Early only"
  (the 186 below-floor discoveries), and Pre-token / Live token tabs.
- Live tab: the 24 live-token protocols by market cap, with a mcap / TVL
  column — the reality the radar-2 multiples are calibrated against.
- Detail view: click any board row (or keyboard Enter/Space). Shows rank,
  TVL, 7-day change, age, the implied value, the full factor table
  (category / size / growth / maturity / chain multipliers), a recomputed
  figure from the published 4-decimal constants, and the protocol's
  six-step farm plan with cost and time per step, plus the safety note
  (claim only from the protocol's own links, never pay to claim, keep
  seed phrases offline).
- Hash routing (every state is a shareable URL, screenshots included):
  - board: `#/` (or no hash)
  - detail: `#/protocol/<slug>`
  - filtered: `#/filter?category=RWA&chain=Ethereum&watchlist=1&early=1&tab=live&sort=tvl&dir=asc&q=text`
  - back/forward and Escape return to the board.

## Model section (on the board page)

- The radar-2 formula with every constant, the calibration table (8
  categories with live comparables + the global median 0.2460), the
  calibration method (median mcap/TVL of 119 live-token non-CEX protocols,
  50/50 shrinkage, clamp [0.08, 0.55]; one live record carries a mcap of
  -1, a sentinel, and is excluded by the above-zero filter), the six
  differences from starter radar-1, and an honesty note: implied value is
  a model estimate, not a market price, not a prediction of an airdrop,
  and not a promise a token ever launches.

## How the page stays in agreement with board.json

`data.js` carries no farm steps and no per-row category multiple, so the
page rebuilds both from the same rules the model uses:

- Farm plan: `app.js` ports `farmSteps()` from `lib/model.ts` step for
  step (category action, capital by TVL tier, hold by age tier, second
  chain on step 3). Verified in a headless browser against `board.json`:
  **0 mismatches on all 226 rows x 6 steps**.
- Category multiple: the snapshot calibration table from `MODEL.md`
  (8 categories; everything else the global 0.2460). Size and chain
  multipliers are recomputed from the formulas; growth and maturity come
  from the row itself. Verified: **0 factor mismatches on all 226 rows**;
  recomputing implied value from the published 4-decimal constants lands
  within 0.02% of the board value (max 0.0176% — the board uses
  full-precision factors and lowers rounded ties by $1). The detail view
  shows the per-row difference instead of claiming exact equality.

## Screenshots (Playwright Chromium headless, viewport 1440x900)

| File | URL state | Size | Dimensions |
|---|---|---|---|
| `screenshots/1-board.png` | `#/` (board) | 160,222 bytes | 1440 x 900 |
| `screenshots/2-detail.png` | `#/protocol/steakhouse-financial` | 233,582 bytes | 1440 x 900 |
| `screenshots/3-filtered.png` | `#/filter?category=RWA` (15 rows) | 151,223 bytes | 1440 x 900 |

All three were rendered from `out/dashboard/index.html` (the same files
`main.ts` copies into `out/`), and were visually inspected: none is blank,
and each shows real data (protocol names, values, farm steps).

## Sizes and determinism

- Dashboard source total: 46,019 bytes (`index.html` 376 + `app.css`
  8,938 + `app.js` 36,705) — under the ~60KB budget.
- `out/dossier.json`: 774,387 bytes — under the 1.5MiB cap.
- `main.ts` run twice: `board.json`, `data.js`, `dossier.json` sha256
  identical both runs (board `3d6eae9a…`, data `9ec6bf58…`, dossier
  `724dc0d9…`).
- `node check-board.mjs <snapshot> out/board.json out/data.js`:
  ALL PASS (16 checks).
- No `http`, `fetch(`, or CDN reference anywhere in `dashboard/`.
