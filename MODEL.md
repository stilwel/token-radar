# radar-2 — 模型说明

模型版本 `radar-2`，快照 `as_of 2026-11-14`（758 个协议，TVL ≥ $5M；watchlist 40 个，floor $50M）。
程序：`main.ts` + `lib/model.ts`（Node 22 标准库 only，运行期无网络、无 `Date.now`、无随机数；
年龄一律用快照 `as_of` 算）。仪表盘接口形状与 starter（radar-1）完全一致，只加字段、不删改。

## 公式

```
implied = TVL × categoryMultiple × sizeMult × growthMult × maturityMult × chainMult
```

| 因子 | 公式 | 常数与理由 |
|---|---|---|
| categoryMultiple | 见下“校准” | 类别估值倍数，用快照自身已发币协议校准，代替 radar-1 的全场固定 0.25 |
| sizeMult | `(TVL / 1e8) ^ -0.07`，夹在 `[0.75, 1.20]` | 凹性规模修正：发行价值随 TVL 增长但次线性；指数小，TVL 仍主导排序，只重排近邻 |
| growthMult | `1 + clamp(change_7d, -50, 150) / 100 × 0.55`，null 计 0 | 7 日 TVL 动量；上夹比下夹宽（+150 / -50），因为 7 日暴涨是最早的动量信号，下跌多为均值回归 |
| maturityMult | `0.55 + 0.45 × ln(1+age) / ln(1+1095)`，age 未知取 365 天 | 对数成熟度（radar-1 为线性）：协议大半“存活证明”在第一年完成，2→3 年增量很小 |
| chainMult | `1 + 0.025 × min(chains-1, 5)`，即 1.00–1.125 | 多链分发是真实发行优势（更多用户与 venue），但每多一条链边际递减 |

全部取整：`implied = max(1, round(乘积))`；四舍五入后若出现并列，按排名顺序每行再减 $1，
保证 board 的 implied 严格递减（调整至多几美元，远小于任一行的值，完全确定性）。

## 校准（categoryMultiple 的来源，可复算）

取快照中全部已发币、非 CEX、且 `mcap_usd > 0`、`tvl_usd > 0` 的协议（119 个；
注意：`autofinance` 的 `mcap_usd` 为 -1，是哨兵脏值，`> 0` 过滤已排除它——
若误含它，全局中位数会从 0.2460 被拉到 0.2410），算 `mcap / TVL` 的**中位数**（不用均值，
因该比值重尾，个别比值超过 10 倍、甚至 400 倍）：

- 全局中位数 **0.2460**（119 个已发币非 CEX 协议）。
- 同类别有 ≥ 5 个已发币可比协议时：`0.5 × 类别中位数 + 0.5 × 全局中位数`，
  再夹到 `[0.08, 0.55]`；样本 < 5 的类别直接用全局 0.2460。50/50 收缩防止 5 样本类别
  把倍数带偏，夹值防止野值尾部漏入。

本快照实际用到的类别倍数（其余类别均为全局 0.2460）：

| 类别 | 可比样本数 | 类别中位数 | 采用倍数 |
|---|---|---|---|
| Lending | 15 | 0.132 | 0.1892 |
| Liquid Staking | 9 | 0.041 | 0.1433 |
| Dexs | 11 | 0.342 | 0.2942 |
| Yield | 9 | 0.180 | 0.2187 |
| RWA | 9 | 0.275 | 0.2604 |
| Bridge | 6 | 0.557 | 0.4014 |
| Basis Trading | 7 | 0.654 | 0.4502 |
| Canonical Bridge | 8 | 0.746 | 0.4962 |

每行的 `model` 块都写明该行实际用的 `category_multiple` 与 `category_samples`，
另有 `size_multiplier`、`chain_multiplier`，可逐行复算。

## 与 starter（radar-1）的区别

1. **倍数不再固定**：0.25 → 快照自校准的类别倍数（全局 0.2460，类别 0.1433–0.4962）。
   新快照进来时倍数自动重算，不用改代码——这正是“发现未来才出现的空投”的关键。
2. **规模凹性**：radar-1 的 implied 与 TVL 严格成正比；radar-2 加 `sizeMult`，
   大协议被轻微打折、小协议被轻微抬升，早期小协议更容易冒头。
3. **成熟度对数化**：radar-1 线性 `0.6 + age/1095×0.4`；radar-2 对数 `0.55 + 0.45·ln`，
   年轻协议不再被线性公式过度惩罚。
4. **动量窗口放宽**：增长夹值由 `[-60, 120]` 改为 `[-50, 150]`，权重 0.5 → 0.55。
5. **多链加分**：新增 `chainMult`（1.00–1.125），radar-1 没有。
6. **board 不再按 TVL 截断早期行**：radar-1 只取 floor 下 TVL 前 160 个；
   radar-2 的 `EARLY_ROWS = 1000`，全部 rankable 的 floor 下协议都进 board
   （rankable = pre-token 且 category ≠ CEX 且名字无版本后缀）。
7. **farm 计划更贴协议**：仍为 6 步、每步含成本与耗时；第 1 步写明 TVL 档位与年龄判断，
   第 3 步在多链协议上复用到第二条链（单链协议则为每周一次合格动作），
   持有天数按年龄分档（<180 天 60 天、<365 天 45 天、<730 天 30 天、≥730 天 21 天、未知 45 天），
   资金档位按 TVL 分档（≥$5B $250、≥$1B $150、≥$100M $100、≥$25M $75、其余 $50）。
   无任何协议名/slug 硬编码：全部步骤只由 category / chains / TVL / age 派生。

## Board 统计（实测，见 `out/board.json`）

- 行数 **226**：watchlist 40 + floor 下 rankable 186；live 视图 24 个已发币协议（按市值排）。
- **关于 240–320 行目标的说明**：任务目标 240–320 行在本快照上不可达——
  快照里 floor 下 rankable 的 pre-token 协议一共只有 186 个（pre-token 共 342 个，
  其中 floor 下 210 个，再扣 CEX 与版本后缀名剩 186 个），40 + 186 = 226 即为上限。
  为凑 240 行而纳入 CEX 或版本后缀协议会违反 rankable 定义，故 board 取 226 行；
  该行数仍在 gate 的 100–4000 范围内，覆盖全部 40 个 watchlist slug。
- implied 合计 $3,780,124,081；首行 $570,093,671，末行 $927,600。
- 前 5 名：1. Steakhouse Financial $570,093,671；2. Gauntlet $354,398,144；
  3. Veda $328,612,365；4. USDD $219,126,038；5. Upshift $125,466,009。
  （TVL 前 5 的 Nonce Capital 在 radar-2 排第 6，$87,046,367——被类别倍数与规模修正压低。）
- 类别分布前 8：Risk Curators 33、Dexs 20、Liquid Staking 20、RWA 15、Yield 15、
  Onchain Capital Allocator 14、Lending 14、Bridge 13。
- 每行 farm 步骤 6 条，长度 124–346 字符（gate 要求 3–12 条、20–600 字符）。

## 自验结果（香港服务器，Node v22.23.5）

```
$ MAKEFUN_OUTPUT_DIR=out node main.ts --input <kit>/input/snapshot.json
token radar: 758 protocols, 40 on the watchlist, 226 rows scored (186 early, 24 live set aside)
token radar: wrote out/board.json, out/data.js
token radar: no dashboard/ or screenshots/ in this tree, dossier deferred to the dashboard run
运行 0.16 秒。
```

两次运行逐字节比对：`cmp out/board.json` → BOARD_IDENTICAL，`cmp out/data.js` → DATA_IDENTICAL。
`sha256sum`：board.json `3d6eae9aecd767e0a5a3ed7494e2eefff7c7d647ca012a3fe3c922300d2aa60e`，
data.js `9ec6bf58ec79cbaec5222ce4de4b1bf104fafbf7da90aba746ec30c5740e5e71`。

`node check-board.mjs <snapshot> out/board.json out/data.js` 全部通过（16 项 PASS）：

```
PASS board.json has rows array
PASS board rows 226 in 100..4000
PASS watchlist coverage 40/40
PASS no duplicate slugs
PASS rank strictly 1..n in file order
PASS implied_value_usd strictly decreasing
PASS first and last implied differ
PASS every implied is a positive safe integer <= 1e14
PASS every row pre-token
PASS farm steps 3..12 (all 6)
PASS farm step length 124..346 chars in 20..600
PASS model block carries category_multiple
PASS data.js starts with window.RADAR=
PASS data.js model_version radar-2
PASS data.js rows 226 == board rows 226
PASS data.js live 24
check-board: ALL PASS
```

## 文件清单（`/root/makefun/token-radar-01/build/`）

- `main.ts`、`lib/model.ts`：radar-2 程序（亲手写出）。
- `vendor/makefun-board.ts`：唯一从 kit 复制的文件，sha256 与 kit 一致
  `9ca51b6e5cd84fe46cb0efa61e2ea99365a1fb0e21f2b75e6007f977f0dc326e`。
- `out/board.json`、`out/data.js`：实际运行产物。
- `check-board.mjs`：独立校验脚本（Node 标准库 only）。
- `MODEL.md`：本文件。
- 未留 dossier：本目录暂无 `dashboard/` 与 `screenshots/`，`main.ts` 在此情况下
  只写 board/data 并提示 dossier 待仪表盘工人补齐后统一生成；待仪表盘工人加入
  dashboard/screenshots 后，同一 `main.ts` 会复制它们并写出 `dossier.json`。
