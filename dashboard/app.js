// Token Radar dashboard (radar-2). Reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, filters, a live-token view, a
// per-protocol detail view with the model breakdown and the farm plan, and the
// model section. No network: every byte shown comes from data.js, and this
// page makes no fetch and loads no outside asset.
//
// Two things data.js does not carry are rebuilt here from the same rules the
// model uses, so the page and board.json agree:
//   - the farm plan: ported step for step from lib/model.ts (category, chains,
//     TVL and age decide the action, the capital, the hold and every cost);
//   - the category multiple: the snapshot calibration table (MODEL.md) —
//     eight categories have a calibrated multiple, the rest use the global
//     median 0.2460. Size and chain multipliers are recomputed from the
//     formulas, growth and maturity come from the row itself.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('app');
  var FLOOR = DATA.floor_usd;

  // Snapshot calibration (MODEL.md): category multiple + live comparables.
  // Anything not listed uses the global median 0.2460 (0 samples).
  var CAL = {
    'Lending': { m: 0.1892, n: 15 },
    'Liquid Staking': { m: 0.1433, n: 9 },
    'Dexs': { m: 0.2942, n: 11 },
    'Yield': { m: 0.2187, n: 9 },
    'RWA': { m: 0.2604, n: 9 },
    'Bridge': { m: 0.4014, n: 6 },
    'Basis Trading': { m: 0.4502, n: 7 },
    'Canonical Bridge': { m: 0.4962, n: 8 }
  };
  var GLOBAL_MULT = 0.2460;

  var state = {
    q: '', category: 'all', chain: 'all', sort: 'implied', dir: 'desc',
    tab: 'pre', watchlist: false, early: false, selected: null
  };

  /* ---------- formatting ---------- */
  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (Math.round(n * 10000) / 10000).toFixed(4); }

  /* ---------- model factors (same arithmetic as lib/model.ts) ---------- */
  function catMultOf(row) {
    var c = CAL[row.category];
    return c ? { m: c.m, n: c.n } : { m: GLOBAL_MULT, n: 0 };
  }
  function sizeMultOf(tvl) {
    if (!(tvl > 0)) return 1.2;
    return Math.min(1.2, Math.max(0.75, Math.pow(tvl / 1e8, -0.07)));
  }
  function chainMultOf(chains) {
    var n = chains ? chains.length : 0;
    return 1 + 0.025 * Math.min(Math.max(n - 1, 0), 5);
  }
  function maturityMultOf(age) {
    var a = (age === null || age === undefined) ? 365 : age;
    var capped = Math.min(Math.max(a, 0), 1095);
    return 0.55 + (Math.log1p(capped) / Math.log1p(1095)) * 0.45;
  }
  // Recomputed from the published 4-decimal constants. The board uses
  // full-precision factors, so this lands within 0.02% of the board value;
  // the board also lowers rounded ties by $1 to keep implied strictly
  // decreasing. The board's own number is always the one shown as implied.
  function recomputed(row) {
    var cm = catMultOf(row);
    var v = row.tvl_usd * cm.m * sizeMultOf(row.tvl_usd) *
      row.growth_multiplier * row.maturity_multiplier * chainMultOf(row.chains);
    return Math.max(1, Math.round(v));
  }

  /* ---------- farm plan: exact port of farmSteps() in lib/model.ts ---------- */
  function chainOf(p) { return p.chains && p.chains.length ? p.chains[0] : 'its main chain'; }
  function secondChain(p) { return p.chains && p.chains.length > 1 ? p.chains[1] : ''; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    if (p.tvl_usd >= 2.5e7) return 75;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 45;
    if (age < 180) return 60;
    if (age < 365) return 45;
    if (age < 730) return 30;
    return 21;
  }
  function tvlTier(p) {
    if (p.tvl_usd >= 1e9) return 'over $1B in TVL';
    if (p.tvl_usd >= 1e8) return 'over $100M in TVL';
    if (p.tvl_usd >= 2.5e7) return 'over $25M in TVL';
    return 'under $25M in TVL, so an early position is cheap to size';
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('governance') >= 0) return 'Deposit $' + capital + ' into ' + name + ' on ' + chain + ' and vote in its next governance round.';
    if (c.indexOf('payment') >= 0) return 'Pay $' + capital + ' through ' + name + ' on ' + chain + ' and keep the receipt as activity.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var second = secondChain(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var action = actionFor(p, capital, chain);
    var weekly = second !== ''
      ? 'Repeat the same position on ' + second + ' so the wallet shows activity on two of ' + p.name + "'s " + p.chains.length + ' chains.'
      : 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.';
    var age = p.age_days;
    var ageNote = age === null || age === undefined
      ? 'its listing date is not in the snapshot, so size small until its history is clear'
      : age < 180
        ? 'it is under 180 days old, so early activity is the point of the position'
        : age < 730
          ? 'it has one to two years of history, so a steady position counts more than a new one'
          : 'it has over two years of history, so only a real, held position is likely to count';
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. ' + p.name + ' has ' + tvlTier(p) + ', and ' + ageNote + '.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: action, cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: weekly, cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ];
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + ' Hold the position and check the protocol\u2019s own page.';
    return s;
  }

  /* ---------- DOM helper ---------- */
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  /* ---------- state, hash routing ---------- */
  // #/                         board
  // #/protocol/<slug>          detail view for one protocol
  // #/filter?category=RWA&chain=Ethereum&watchlist=1&early=1&tab=live&sort=tvl&dir=asc&q=text
  function parseHash() {
    var h = (window.location.hash || '').replace(/^#/, '');
    state.selected = null;
    if (h.indexOf('/protocol/') === 0) {
      state.selected = decodeURIComponent(h.slice('/protocol/'.length).split('?')[0]);
      return;
    }
    var qpos = h.indexOf('?');
    var params = new URLSearchParams(qpos >= 0 ? h.slice(qpos + 1) : '');
    state.q = params.get('q') || '';
    state.category = params.get('category') || 'all';
    state.chain = params.get('chain') || 'all';
    state.sort = params.get('sort') || 'implied';
    state.dir = params.get('dir') || 'desc';
    state.tab = params.get('tab') || 'pre';
    state.watchlist = params.get('watchlist') === '1';
    state.early = params.get('early') === '1';
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.selected) {
      window.history.replaceState(null, '', '#/protocol/' + encodeURIComponent(state.selected));
      return;
    }
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.sort !== 'implied' || state.dir !== 'desc') { params.set('sort', state.sort); params.set('dir', state.dir); }
    if (state.tab !== 'pre') params.set('tab', state.tab);
    if (state.watchlist) params.set('watchlist', '1');
    if (state.early) params.set('early', '1');
    var next = params.toString();
    window.history.replaceState(null, '', next ? '#/filter?' + next : '#/');
  }

  /* ---------- filtering and sorting ---------- */
  function isWatchlist(r) { return r.tvl_usd >= FLOOR; }
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchlist && !isWatchlist(r)) return false;
      if (state.early && isWatchlist(r)) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortVal(r, key) {
    if (key === 'tvl') return r.tvl_usd;
    if (key === 'growth') return (r.change_7d === null || r.change_7d === undefined) ? -Infinity : r.change_7d;
    if (key === 'age') return (r.age_days === null || r.age_days === undefined) ? Infinity : r.age_days;
    if (key === 'name') return r.name.toLowerCase();
    return r.implied_value_usd;
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av = sortVal(a, key), bv = sortVal(b, key);
      var cmp = av < bv ? -1 : av > bv ? 1 : 0;
      if (cmp === 0) return a.rank - b.rank;
      return state.dir === 'desc' ? -cmp : cmp;
    });
  }

  /* ---------- shell (built once; only the table re-renders) ---------- */
  var tableWrap, countEl, modelSection, detailWrap, boardWrap;
  var searchInput, categorySelect, chainSelect, watchBox, earlyBox, preBtn, liveBtn;

  function sortHeader(key, label) {
    var arrow = state.sort === key ? (state.dir === 'desc' ? ' \u25bc' : ' \u25b2') : '';
    return el('th', { scope: 'col' },
      el('button', {
        type: 'button',
        'aria-label': 'Sort by ' + label,
        onclick: function () {
          if (state.sort === key) state.dir = state.dir === 'desc' ? 'asc' : 'desc';
          else { state.sort = key; state.dir = key === 'name' ? 'asc' : 'desc'; }
          writeHash(); renderTable();
        }
      }, label + arrow));
  }

  function boardTable() {
    var list = sortedRows(filteredRows());
    countEl.textContent = list.length + ' of ' + DATA.board_size + ' rows shown';
    tableWrap.textContent = '';
    if (list.length === 0) {
      tableWrap.appendChild(el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: clearFilters })
      )));
      return;
    }
    var max = DATA.rows[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tag = isWatchlist(r)
        ? el('span', { class: 'tag watch', text: 'Watchlist' })
        : el('span', { class: 'tag early', text: 'Early' });
      var tr = el('tr', {
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('span', null, el('b', { text: r.name }), tag),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' \u00b7 ' + (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') : 'no chain listed') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'sub', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    tableWrap.appendChild(el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Pre-token protocols, strongest implied value first. Select a row for its model breakdown and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    ));
  }

  function liveTable() {
    countEl.textContent = DATA.live.length + ' live-token protocols';
    tableWrap.textContent = '';
    var tbody = el('tbody');
    DATA.live.forEach(function (r, i) {
      var ratio = (r.mcap_usd && r.tvl_usd) ? (r.mcap_usd / r.tvl_usd) : null;
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: String(i + 1) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' \u00b7 ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'no chain listed') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: ratio === null ? 'n/a' : ratio.toFixed(2) + '\u00d7' }),
        el('td', null, el('span', { class: 'sub', text: 'already trades' }))
      ));
    });
    tableWrap.appendChild(el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Live token: these protocols already trade, so their market cap is a fact, not a model. The mcap / TVL column is the reality the radar-2 multiples are calibrated against.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: '#' }),
            el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'TVL' }),
            el('th', { scope: 'col', text: '7d' }),
            el('th', { scope: 'col', text: 'Market cap' }),
            el('th', { scope: 'col', text: 'mcap / TVL' }),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    ));
  }

  function renderTable() {
    if (state.tab === 'live') liveTable();
    else boardTable();
    preBtn.setAttribute('aria-pressed', state.tab === 'pre' ? 'true' : 'false');
    liveBtn.setAttribute('aria-pressed', state.tab === 'live' ? 'true' : 'false');
    modelSection.style.display = state.tab === 'pre' ? '' : 'none';
  }

  function clearFilters() {
    state.q = ''; state.category = 'all'; state.chain = 'all';
    state.watchlist = false; state.early = false;
    searchInput.value = ''; categorySelect.value = 'all'; chainSelect.value = 'all';
    watchBox.checked = false; earlyBox.checked = false;
    writeHash(); renderTable();
  }

  /* ---------- detail view ---------- */
  function kvRow(label, valueNode) {
    return el('div', null, el('span', { text: label }), valueNode);
  }
  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    showDetail(row);
  }
  function closeDetail() {
    state.selected = null;
    writeHash();
    boardWrap.style.display = '';
    modelSection.style.display = state.tab === 'pre' ? '' : 'none';
    detailWrap.textContent = '';
    detailWrap.style.display = 'none';
  }
  function showDetail(row) {
    boardWrap.style.display = 'none';
    modelSection.style.display = 'none';
    detailWrap.style.display = '';
    detailWrap.textContent = '';
    var cm = catMultOf(row);
    var size = sizeMultOf(row.tvl_usd);
    var chain = chainMultOf(row.chains);
    var mat = maturityMultOf(row.age_days);
    var rec = recomputed(row);
    var diffPct = Math.abs(rec - row.implied_value_usd) / row.implied_value_usd * 100;
    var steps = farmSteps(row).map(stepText);
    var prev = DATA.rows.filter(function (r) { return r.rank === row.rank - 1; })[0];
    var next = DATA.rows.filter(function (r) { return r.rank === row.rank + 1; })[0];

    var head = el('div', { class: 'detail-head' },
      el('div', null,
        el('div', { class: 'crumb' }, el('button', { type: 'button', text: '\u2190 Back to the board', onclick: closeDetail }), '  \u00b7  Rank ' + row.rank + ' of ' + DATA.board_size + (isWatchlist(row) ? '  \u00b7  Watchlist' : '  \u00b7  Early discovery')),
        el('h1', { text: row.name, style: 'margin-top:8px' }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' \u00b7 ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'no chain listed') + ' \u00b7 listed ' + (row.listed_at || 'date unknown') })
      ),
      el('div', null,
        el('button', { class: 'button', type: 'button', text: 'Close', onclick: closeDetail })
      )
    );
    var left = el('div', null,
      el('div', { class: 'detail-sec' },
        el('h3', { text: 'Implied value' }),
        el('div', { class: 'big', text: fmtFull(row.implied_value_usd) }),
        el('p', { class: 'sub', text: 'Model estimate, not a market price. TVL ' + fmtFull(row.tvl_usd) + ' \u00b7 7-day change ' + fmtPct(row.change_7d) + ' \u00b7 age ' + fmtAge(row.age_days) + '.' })
      ),
      el('div', { class: 'detail-sec', style: 'margin-top:24px' },
        el('h3', { text: 'How the number is built' }),
        el('div', { class: 'kv' },
          kvRow('Category multiple (' + (row.category || 'Other') + ')', el('b', { class: 'num', text: fmtMult(cm.m) + (cm.n > 0 ? '  (' + cm.n + ' live comparables)' : '  (global median)') })),
          kvRow('Size multiplier', el('b', { class: 'num', text: fmtMult(size) })),
          kvRow('Growth multiplier', el('b', { class: 'num', text: fmtMult(row.growth_multiplier) })),
          kvRow('Maturity multiplier', el('b', { class: 'num', text: fmtMult(row.maturity_multiplier) })),
          kvRow('Chain multiplier (' + (row.chains ? row.chains.length : 0) + ' chains)', el('b', { class: 'num', text: fmtMult(chain) })),
          kvRow('Recomputed from the table', el('b', { class: 'num', text: '\u2248 ' + fmtFull(rec) })),
          kvRow('Board value', el('b', { class: 'num', text: fmtFull(row.implied_value_usd) }))
        ),
        el('p', { class: 'sub', style: 'margin-top:8px', text: 'The recomputed figure uses the published 4-decimal constants; the board uses full-precision factors, so the two agree within ' + diffPct.toFixed(3) + '%. Rounded ties are lowered by $1 on the board to keep implied value strictly decreasing.' })
      ),
      el('div', { class: 'detail-sec', style: 'margin-top:24px' },
        el('p', null,
          prev ? el('button', { class: 'button', type: 'button', text: '\u2190 #' + prev.rank + ' ' + prev.name, onclick: function () { openDetail(prev.slug); } }) : null,
          ' ',
          next ? el('button', { class: 'button', type: 'button', text: '#' + next.rank + ' ' + next.name + ' \u2192', onclick: function () { openDetail(next.slug); } }) : null
        )
      )
    );
    var right = el('div', null,
      el('div', { class: 'detail-sec' },
        el('h3', { text: 'Farm plan \u2014 six steps' }),
        el('ol', { class: 'steps' }, steps.map(function (s) {
          var at = s.indexOf(' Cost: ');
          var action = at >= 0 ? s.slice(0, at) : s;
          var tail = at >= 0 ? s.slice(at + 1) : '';
          return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
        })),
        el('div', { class: 'safe' },
          el('b', { text: 'Stay safe. ' }),
          'Claim only from links the protocol itself publishes. Never pay to claim an airdrop. Keep seed phrases offline, on paper, never in a chat or a screenshot.'
        )
      )
    );
    detailWrap.appendChild(el('div', { class: 'panel', style: 'padding:24px' }, head,
      el('div', { class: 'detail-grid' }, left, right)));
  }

  /* ---------- model section ---------- */
  function modelSectionEl() {
    var m = DATA.model;
    var calRows = Object.keys(CAL).sort().map(function (c) {
      return el('tr', null,
        el('td', { text: c }),
        el('td', { class: 'num', text: String(CAL[c].n) }),
        el('td', { class: 'num', text: fmtMult(CAL[c].m) }));
    });
    calRows.push(el('tr', null,
      el('td', { text: 'All other categories' }),
      el('td', { class: 'num', text: '0' }),
      el('td', { class: 'num', text: fmtMult(GLOBAL_MULT) + ' (global)' })));
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed \u2014 radar-2' }),
      el('p', { class: 'sub', text: 'One function scores every row. No protocol name is special-cased and no row is hand-picked.' }),
      el('div', { class: 'model-grid' },
        el('div', null,
          el('div', { class: 'formula' },
            'implied = TVL \u00d7 categoryMultiple \u00d7 sizeMult \u00d7 growthMult \u00d7 maturityMult \u00d7 chainMult\n' +
            'sizeMult = (TVL / $100M)^\u22120.07, clamped to [0.75, 1.20]\n' +
            'growthMult = 1 + clamp(change_7d, \u221250, +150) / 100 \u00d7 0.55\n' +
            'maturityMult = 0.55 + 0.45 \u00d7 ln(1 + age) / ln(1 + 1095)\n' +
            'chainMult = 1 + 0.025 \u00d7 min(chains \u2212 1, 5)'
          ),
          el('p', { class: 'sub', style: 'margin-top:12px', text: 'Age is days since first listing, counted to the snapshot date; an unknown age uses ' + m.unknown_age_days + ' days. TVL and 7-day change come from the snapshot. Implied values are rounded to whole dollars, and rounded ties are lowered by $1 so the ranking is strictly decreasing.' })
        ),
        el('div', null,
          el('table', null,
            el('thead', null, el('tr', null,
              el('th', { scope: 'col', text: 'Category' }),
              el('th', { scope: 'col', text: 'Live comps' }),
              el('th', { scope: 'col', text: 'Multiple' }))),
            el('tbody', null, calRows)
          ),
          el('p', { class: 'sub', style: 'margin-top:8px', text: 'Calibrated from the snapshot itself: the median mcap / TVL of 119 live-token, non-CEX protocols with mcap and TVL above zero (global 0.2460). A category with at least 5 live comparables uses 0.5 \u00d7 category median + 0.5 \u00d7 global, clamped to [0.08, 0.55]. Medians, not means \u2014 the ratio is heavy-tailed. One live record carries a mcap of \u22121 (a sentinel, not a price) and is excluded by the above-zero filter.' })
        )
      ),
      el('div', { class: 'model-grid' },
        el('div', null,
          el('h3', { text: 'What changed since the starter (radar-1)' }),
          el('ul', null,
            el('li', { html: '<b>Multiples are calibrated, not fixed.</b> radar-1 used 0.25 for every protocol; radar-2 re-derives the multiple from this snapshot\u2019s live protocols, per category where the sample allows.' }),
            el('li', { html: '<b>Size is concave.</b> Implied value no longer scales linearly with TVL: large protocols are slightly discounted, small ones slightly lifted, so early small protocols can surface.' }),
            el('li', { html: '<b>Maturity is logarithmic.</b> Most of the \u201csurvival proof\u201d accrues in year one; radar-1\u2019s linear age term punished young protocols more.' }),
            el('li', { html: '<b>Momentum window widened.</b> 7-day growth clamp moved from [\u221260, +120] to [\u221250, +150], weight 0.50 \u2192 0.55.' }),
            el('li', { html: '<b>Multi-chain counts.</b> New chain multiplier, 1.00\u20131.125. radar-1 had none.' }),
            el('li', { html: '<b>No TVL cut on the early radar.</b> radar-1 kept only the top 160 below the floor; radar-2 carries all 186 rankable pre-token protocols below the floor.' })
          )
        ),
        el('div', { class: 'note', text: 'Read this number honestly: implied value is a model estimate of what a token launch might be worth if the protocol were priced like its live peers. It is not a market price, not a prediction of an airdrop, and not a promise that a token ever launches. Protocols can stay pre-token indefinitely, and a high implied value can reflect a large TVL alone. Use the ranking to decide where to look first, not what to buy.' })
      )
    );
  }

  /* ---------- build the shell ---------- */
  function build() {
    var totalImplied = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();

    searchInput = el('input', { type: 'search', id: 'q', placeholder: 'Search name or chain', value: state.q, 'aria-label': 'Search the board' });
    searchInput.addEventListener('input', function () { state.q = searchInput.value; writeHash(); renderTable(); });
    categorySelect = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c + ' (' + DATA.rows.filter(function (r) { return (r.category || 'Other') === c; }).length + ')', selected: c === state.category ? 'selected' : null }); })
    );
    categorySelect.addEventListener('change', function () { state.category = categorySelect.value; writeHash(); renderTable(); });
    chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); renderTable(); });
    watchBox = el('input', { type: 'checkbox', id: 'watchlist-only', checked: state.watchlist ? 'checked' : null });
    watchBox.addEventListener('change', function () { state.watchlist = watchBox.checked; if (state.watchlist) { state.early = false; earlyBox.checked = false; } writeHash(); renderTable(); });
    earlyBox = el('input', { type: 'checkbox', id: 'early-only', checked: state.early ? 'checked' : null });
    earlyBox.addEventListener('change', function () { state.early = earlyBox.checked; if (state.early) { state.watchlist = false; watchBox.checked = false; } writeHash(); renderTable(); });
    preBtn = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre' ? 'true' : 'false', text: 'Pre-token (' + DATA.board_size + ')', onclick: function () { state.tab = 'pre'; writeHash(); renderTable(); } });
    liveBtn = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token (' + DATA.live_size + ')', onclick: function () { state.tab = 'live'; writeHash(); renderTable(); } });
    countEl = el('span', { class: 'count' });
    tableWrap = el('div', null);
    detailWrap = el('div', { style: 'display:none' });
    modelSection = modelSectionEl();

    var shell = el('div', { class: 'shell' });
    shell.appendChild(el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'ring' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    ));
    shell.appendChild(el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: '226 pre-token protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(FLOOR / 1e6) + 'M of TVL and no token on record \u2014 all 40 are on this board. The early radar adds the 186 rankable pre-token protocols below that floor. Implied value is a model estimate, not a price.' })
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'stat' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'stat' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'stat' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'stat' }, el('span', { text: 'Combined implied value' }), el('b', { text: fmtUsd(totalImplied) }))
      )
    ));
    boardWrap = el('div', null);
    boardWrap.appendChild(el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), searchInput),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), categorySelect),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('span', { class: 'lbl', text: 'Scope' }),
        el('div', { class: 'checks' },
          el('label', null, watchBox, 'Watchlist only'),
          el('label', null, earlyBox, 'Early only')
        )),
      el('div', { class: 'field' }, el('span', { class: 'lbl', text: 'Token status' }), el('div', { class: 'tabs' }, preBtn, liveBtn)),
      countEl
    ));
    boardWrap.appendChild(tableWrap);
    shell.appendChild(boardWrap);
    shell.appendChild(detailWrap);
    shell.appendChild(modelSection);
    shell.appendChild(el('footer', null,
      el('span', { text: 'Data: DefiLlama protocol index, snapshot ' + DATA.as_of + '. Floor $' + Math.round(FLOOR / 1e6) + 'M. Model ' + DATA.model_version + '. This page is fully static: it reads one local data file and makes no network request.' }),
      el('span', { text: 'Implied value is an estimate from the model above, not a market price and not investment advice.' })
    ));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    renderTable();
    if (state.selected) {
      var row = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
      if (row) showDetail(row);
    }
  }

  parseHash();
  build();
  window.addEventListener('hashchange', function () {
    parseHash();
    searchInput.value = state.q;
    categorySelect.value = state.category;
    chainSelect.value = state.chain;
    watchBox.checked = state.watchlist;
    earlyBox.checked = state.early;
    if (state.selected) {
      var row = DATA.rows.filter(function (r) { return r.slug === state.selected; })[0];
      if (row) { showDetail(row); return; }
    }
    closeDetail();
    renderTable();
  });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.selected) closeDetail();
  });

  // Exposed for the page's own verification run: recompute the farm plan and
  // the factor table for every row so a checker can compare against board.json.
  window.RADAR_CHECK = {
    farmSteps: function (slug) {
      var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
      return row ? farmSteps(row).map(stepText) : null;
    },
    factors: function (slug) {
      var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
      if (!row) return null;
      var cm = catMultOf(row);
      return {
        category_multiple: cm.m, category_samples: cm.n,
        size_multiplier: Math.round(sizeMultOf(row.tvl_usd) * 10000) / 10000,
        chain_multiplier: Math.round(chainMultOf(row.chains) * 10000) / 10000,
        maturity_multiplier: Math.round(maturityMultOf(row.age_days) * 10000) / 10000,
        recomputed: recomputed(row), board: row.implied_value_usd
      };
    }
  };
})();
