// check-board.mjs -- independent local gate check for radar-2 output.
// Usage: node check-board.mjs <snapshot.json> <board.json> [data.js]
// Node 22 standard library only. Exits non-zero on any failure.
import { readFileSync } from 'node:fs';

const [snapshotPath, boardPath, dataPath] = process.argv.slice(2);
if (!snapshotPath || !boardPath) {
  process.stderr.write('usage: node check-board.mjs <snapshot.json> <board.json> [data.js]\n');
  process.exit(2);
}
const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const boardDoc = JSON.parse(readFileSync(boardPath, 'utf8'));
const rows = boardDoc.rows;
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`);
  if (!ok) failures.push(msg);
};

check(Array.isArray(rows), 'board.json has rows array');
check(rows.length >= 100 && rows.length <= 4000, `board rows ${rows.length} in 100..4000`);
const slugs = new Set(rows.map((r) => r.slug));
const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
check(missing.length === 0, `watchlist coverage ${snapshot.watchlist.length - missing.length}/${snapshot.watchlist.length}` + (missing.length ? ` missing ${missing.join(',')}` : ''));
check(new Set(rows.map((r) => r.slug)).size === rows.length, 'no duplicate slugs');
check(rows.every((r, i) => r.rank === i + 1), 'rank strictly 1..n in file order');
check(rows.every((r, i) => i === 0 || r.implied_value_usd < rows[i - 1].implied_value_usd), 'implied_value_usd strictly decreasing');
check(rows[0].implied_value_usd !== rows[rows.length - 1].implied_value_usd, 'first and last implied differ');
check(rows.every((r) => Number.isSafeInteger(r.implied_value_usd) && r.implied_value_usd > 0 && r.implied_value_usd <= 1e14), 'every implied is a positive safe integer <= 1e14');
check(rows.every((r) => r.token_status === 'pre-token'), 'every row pre-token');
check(rows.every((r) => r.farm_steps.length >= 3 && r.farm_steps.length <= 12), `farm steps 3..12 (all ${rows[0].farm_steps.length})`);
const stepLens = rows.flatMap((r) => r.farm_steps.map((s) => s.length));
check(Math.min(...stepLens) >= 20 && Math.max(...stepLens) <= 600, `farm step length ${Math.min(...stepLens)}..${Math.max(...stepLens)} chars in 20..600`);
check(rows.every((r) => r.model && typeof r.model.category_multiple === 'number'), 'model block carries category_multiple');
const top5 = rows.slice(0, 5).map((r) => `${r.rank}. ${r.name} $${r.implied_value_usd.toLocaleString('en-US')}`);
console.log('TOP5: ' + top5.join(' | '));
console.log(`STATS rows=${rows.length} watchlist=${snapshot.watchlist.length} early=${rows.length - snapshot.watchlist.length} implied_top=${rows[0].implied_value_usd} implied_bottom=${rows[rows.length - 1].implied_value_usd} farm_steps_per_row=${rows[0].farm_steps.length}`);
if (dataPath) {
  const data = readFileSync(dataPath, 'utf8');
  check(data.startsWith('window.RADAR='), 'data.js starts with window.RADAR=');
  const radar = JSON.parse(data.slice('window.RADAR='.length).replace(/;\s*$/, ''));
  check(radar.model_version === 'radar-2', `data.js model_version ${radar.model_version}`);
  check(radar.rows.length === rows.length, `data.js rows ${radar.rows.length} == board rows ${rows.length}`);
  check(radar.live_size === radar.live.length && radar.live.length === 24, `data.js live ${radar.live.length}`);
}
if (failures.length > 0) {
  process.stderr.write(`check-board: ${failures.length} failure(s)\n`);
  process.exit(1);
}
console.log('check-board: ALL PASS');
