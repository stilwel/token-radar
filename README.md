# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/stilwel/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/stilwel/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar — a pre-token protocol radar built for make.fun's "Build the best token launch radar" bounty ($1,325 in USDC). It reads a sealed DefiLlama snapshot (758 protocols, 2026-11-14), ranks 226 pre-token protocols by a calibrated implied-value model (radar-2: TVL × category multiple × size × growth × maturity × chain breadth), and ships a sortable, filterable dashboard with a detail view and a six-step farm plan per protocol. The watchlist (40 protocols) is fully covered; 186 early rows below the $50M floor are added by the same model. Implied value is a model estimate, not a market price and not an airdrop promise.

## Run it

```sh
# in the grading container the sealed snapshot is at /input/snapshot.json:
node main.ts
# locally, with a snapshot file:
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input snapshot.json
```

Node 22.18 or later, standard library only. The program writes `board.json`, `data.js`, the dashboard and screenshots, and `dossier.json` to the output directory (default `/output`, or `$MAKEFUN_OUTPUT_DIR`).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
