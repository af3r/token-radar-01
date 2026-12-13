// Token Launch Radar dashboard. Pure static: all data arrives in
// window.RADAR (data.js, written by main.ts from the same board the gate
// checks). No network, no libraries; charts are hand-drawn SVG.
// Layout puts the board first: the ranked pre-token protocols with implied
// values, launch-propensity peer odds and Farm / Watch / Track verdicts.
// A second tab shows launched peers (actual market cap vs this model's
// estimate) so a reader can check the model against protocols whose token
// already trades. The evidence section below the board states the model,
// its held-out error and a factor ablation.
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R) return;
  var rows = R.rows;
  var mode = 'pre';
  var $ = function (id) { return document.getElementById(id); };

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'k';
    if (n <= -1e3) return '-$' + (-n / 1e3).toFixed(1) + 'k';
    return (n < 0 ? '-$' : '$') + Math.abs(Math.round(n));
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function ageText(days) {
    if (days === null) return 'age n/a';
    if (days < 90) return days + 'd tracked';
    return (days / 365).toFixed(1) + 'y tracked';
  }

  $('asof').textContent = R.as_of;
  var farmN = 0;
  R.verdict_counts.forEach(function (v) { if (v.verdict === 'Farm') farmN = v.count; });
  var kpis = [
    [R.board_size + ' ranked', 'every screened pre-token; watchlist 40/40'],
    [farmN + ' Farm verdicts', 'expected value x peer odds, netted'],
    [R.within_2x_pct.toFixed(0) + '% within 2x',
     'held out; ' + R.within_3x_pct.toFixed(0) + '% within 3x, 128 peers'],
    ['758 accounted', 'board, launched, or excluded + reason'],
  ];
  $('kpis').innerHTML = kpis.map(function (k) {
    return '<div class="kpi"><strong>' + esc(k[0]) + '</strong><span>' + esc(k[1]) + '</span></div>';
  }).join('');

  // --- Board (pre-token) and launched-peer check share one table. ---
  var cats = {}, chains = {};
  rows.forEach(function (r) {
    cats[r.detail.category] = true;
    r.detail.chains.forEach(function (c) { chains[c] = true; });
  });
  Object.keys(cats).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('cat').appendChild(o);
  });
  Object.keys(chains).sort().forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; $('chain').appendChild(o);
  });

  var tbody = document.querySelector('#board tbody');
  var maxValue = rows[0].implied_value_usd;

  function currentRows() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('cat').value, chain = $('chain').value, watch = $('watchonly').checked;
    var verdict = $('verdict').value;
    var out = rows.filter(function (r) {
      if (cat && r.detail.category !== cat) return false;
      if (chain && r.detail.chains.indexOf(chain) < 0) return false;
      if (watch && !r.detail.watchlist) return false;
      if (verdict && r.detail.verdict !== verdict) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var sort = $('sort').value;
    out.sort(function (a, b) {
      if (sort === 'expected') return b.detail.expected_usd - a.detail.expected_usd;
      if (sort === 'propensity') return b.detail.propensity - a.detail.propensity;
      if (sort === 'tvl') return b.detail.tvl_usd - a.detail.tvl_usd;
      if (sort === 'change') return (b.detail.change_7d || -1e9) - (a.detail.change_7d || -1e9);
      if (sort === 'age') return (b.detail.age_days || -1) - (a.detail.age_days || -1);
      return a.rank - b.rank;
    });
    return out;
  }

  function renderPre() {
    $('board-head').innerHTML = '<tr><th># (range)</th><th>Protocol</th><th class="num">TVL</th>' +
      '<th class="num">7d</th><th class="num">Implied launch value</th><th class="num">Plausible range</th>' +
      '<th class="num">Peer odds</th><th class="num">Expected</th><th>Verdict</th></tr>';
    $('board-note').textContent = 'Ranked by implied launch value. Peer odds = share of similar-age, ' +
      'same-category protocols that already record a token. Click a row for the model breakdown and farm plan.';
    var out = currentRows();
    $('count').textContent = out.length + ' of ' + rows.length + ' pre-token protocols';
    var html = '';
    out.forEach(function (r) {
      var d = r.detail;
      var chg = d.change_7d === null ? '<span class="sub">n/a</span>'
        : '<span class="' + (d.change_7d >= 0 ? 'pos' : 'neg') + '">' +
          (d.change_7d > 0 ? '+' : '') + d.change_7d.toFixed(1) + '%</span>';
      var barW = Math.max(2, Math.round(86 * Math.sqrt(r.implied_value_usd / maxValue)));
      html += '<tr data-slug="' + esc(r.slug) + '"><td class="rank">' + r.rank +
        '<span class="range"> (' + d.rank_lo + '&ndash;' + d.rank_hi + ')</span></td>' +
        '<td class="proto"><strong>' + esc(r.name) + '</strong>' +
        (d.watchlist ? '<span class="badge">watchlist</span>' : '') +
        '<span class="sub">' + esc(d.category) + ' &middot; ' +
        esc(d.chains.slice(0, 3).join(', ')) + (d.chains.length > 3 ? ' +' + (d.chains.length - 3) : '') +
        ' &middot; ' + ageText(d.age_days) + '</span></td>' +
        '<td class="num">' + money(d.tvl_usd) + '</td><td class="num">' + chg + '</td>' +
        '<td class="num"><span class="bar"><i style="width:' + barW + 'px"></i></span><strong>' +
        money(r.implied_value_usd) + '</strong></td>' +
        '<td class="num">' + money(d.low_usd) + ' – ' + money(d.high_usd) + '</td>' +
        '<td class="num">' + pct(d.propensity) +
        (d.peer_total >= 3 ? '<span class="sub">' + d.peer_launched + '/' + d.peer_total + ' peers launched</span>' : '') + '</td>' +
        '<td class="num">' + money(d.expected_usd) + '</td>' +
        '<td><span class="verdict verdict-' + d.verdict.toLowerCase() + '">' + d.verdict + '</span>' +
        '<span class="plan-net">plan ' + money(d.plan_per_hour_usd) + '/h net</span></td></tr>';
    });
    tbody.innerHTML = html;
  }

  function renderLive() {
    $('board-head').innerHTML = '<tr><th>Protocol (token live)</th><th class="num">TVL</th>' +
      '<th class="num">Actual market cap</th><th class="num">This model would say</th>' +
      '<th class="num">Model / actual</th></tr>';
    $('board-note').textContent = 'Separation check: protocols whose token already trades are never on ' +
      'the pre-token board. The 60 largest launched peers, with the same model applied to them — ' +
      'the ratio column is the honest spread a reader should expect on the board above.';
    $('count').textContent = R.launched.length + ' launched peers shown';
    var html = '';
    R.launched.forEach(function (p) {
      html += '<tr><td class="proto"><strong>' + esc(p.name) + '</strong><span class="sub">' +
        esc(p.category) + ' &middot; ' + esc(p.chains.slice(0, 3).join(', ')) + '</span></td>' +
        '<td class="num">' + money(p.tvl_usd) + '</td><td class="num">' + money(p.mcap_usd) + '</td>' +
        '<td class="num">' + money(p.model_usd) + '</td><td class="num">' + p.ratio.toFixed(2) + 'x</td></tr>';
    });
    tbody.innerHTML = html;
  }

  function render() { if (mode === 'pre') renderPre(); else renderLive(); }
  $('tab-pre').addEventListener('click', function () {
    mode = 'pre'; $('tab-pre').classList.add('active'); $('tab-live').classList.remove('active');
    $('controls').classList.remove('hidden'); render();
  });
  $('tab-live').addEventListener('click', function () {
    mode = 'live'; $('tab-live').classList.add('active'); $('tab-pre').classList.remove('active');
    $('controls').classList.add('hidden'); render();
  });
  tbody.addEventListener('click', function (ev) {
    if (mode !== 'pre') return;
    var tr = ev.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });

  // --- Detail: model breakdown, peer odds, costed farm plan. ---
  function field(label, value) { return '<div><b>' + label + '</b><span>' + value + '</span></div>'; }
  function openDetail(slug) {
    var r = null;
    rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    var d = r.detail;
    var chg = d.change_7d === null ? 'not recorded' : (d.change_7d > 0 ? '+' : '') + d.change_7d.toFixed(1) + '%';
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    $('detail').innerHTML =
      '<button class="close" id="dclose">Close</button>' +
      '<h2>#' + r.rank + ' ' + esc(r.name) + (d.watchlist ? ' <span class="badge">official watchlist</span>' : '') +
      ' <span class="verdict verdict-' + d.verdict.toLowerCase() + '">' + d.verdict + '</span></h2>' +
      '<div class="kv">' +
      field('Implied launch value', money(r.implied_value_usd)) +
      field('Plausible range', money(d.low_usd) + ' – ' + money(d.high_usd)) +
      field('Rank range', '#' + d.rank_lo + ' – #' + d.rank_hi) +
      field('Peer odds (launched share)', pct(d.propensity) +
        (d.peer_total > 0 ? ' (' + d.peer_launched + ' of ' + d.peer_total + ' similar peers)' : '')) +
      field('Expected value', money(d.expected_usd)) +
      field('TVL', money(d.tvl_usd) + ' (7d ' + chg + ')') +
      field('Category', esc(d.category) + ' (' + d.peers + ' launched peers)') +
      field('Effective multiple', d.multiple.toFixed(3) + 'x TVL') +
      field('Tracked age', ageText(d.age_days)) +
      field('Chains', esc(d.chains.slice(0, 4).join(', ')) +
        (d.chains.length > 4 ? ' +' + (d.chains.length - 4) + ' more' : '')) +
      '</div>' +
      '<div class="planbox">' +
      '<div><b>Farm plan capital</b><span>' + money(d.plan_capital_usd) + '</span><small>working capital, 6-8 weeks</small></div>' +
      '<div><b>Gas over the plan</b><span>$' + d.plan_gas_usd.toFixed(2) + '</span><small>cheapest chain it runs on</small></div>' +
      '<div><b>Net per wallet (stated assumptions)</b><span>' + money(d.plan_net_usd) + '</span><small>5% allocation / 20,000 wallets</small></div>' +
      '<div><b>Net per hour</b><span>' + money(d.plan_per_hour_usd) + '/h</span><small>~8 hours of weekly upkeep</small></div>' +
      '</div>' +
      '<h3>Scenario economics (same plan, three launch values)</h3>' +
      '<table class="scen"><tr><th>Scenario</th><th>Launch value</th><th>Net / wallet</th><th>Net / hour</th></tr>' +
      [['Conservative (band low)', d.low_usd], ['Base (model point)', r.implied_value_usd],
       ['Optimistic (band high)', d.high_usd]].map(function (s) {
        var k = s[1] / r.implied_value_usd;
        return '<tr><td>' + s[0] + '</td><td>' + money(s[1]) + '</td><td>' +
          money(d.plan_net_usd * k) + '</td><td>' + money(d.plan_per_hour_usd * k) + '/h</td></tr>';
      }).join('') + '</table>' +
      '<p class="sub">Net scales with launch value at the stated 5% / 20,000-wallet assumption; ' +
      'capital and gas above are spent either way, so the conservative row is the loss you must ' +
      'be able to carry if the launch lands at the band low — or never happens.</p>' +
      '<div class="watchbox"><b>Re-check triggers:</b> TVL falls 30% (to ' +
      money(d.tvl_usd * 0.7) + '), 7-day growth turns negative for two straight weeks, a same-category ' +
      'peer launches (peer odds reprice), or the protocol records a token — any one moves this row ' +
      'out of <strong>' + d.verdict + '</strong> until re-scored.</div>' +
      '<p>How the number is made: scale &times; ' + money(d.tvl_usd) + ' TVL<sup>0.49</sup> &times; category ' +
      'effect (' + d.peers + ' launched peers) &times; ' + d.growth.toFixed(3) + ' growth &times; ' +
      d.maturity.toFixed(3) + ' maturity &asymp; ' + money(r.implied_value_usd) +
      ' — an effective ' + d.multiple.toFixed(3) + '&times; TVL at this scale. Half the launched peers ' +
      'landed within ' + R.median_error_pct.toFixed(0) + '% of this model held out, so read the band, ' +
      'not the point. Peer odds: ' + (d.peer_total > 0
        ? d.peer_launched + ' of ' + d.peer_total + ' protocols of this tracked age and category already ' +
          'record a token; shrunk toward the age-band rate that is the ' + pct(d.propensity) + ' index. '
        : 'the ' + pct(d.propensity) + ' index is the age-band launched share. ') +
      'Expected value ' + money(r.implied_value_usd) + ' &times; ' + pct(d.propensity) + ' &asymp; ' +
      money(d.expected_usd) + ' earns the <strong>' + d.verdict + '</strong> verdict.</p>' +
      '<h3>Farm plan — concrete steps, costed</h3><ol>' + steps + '</ol>';
    $('detail').classList.remove('hidden');
    $('dclose').addEventListener('click', function () { $('detail').classList.add('hidden'); });
    $('detail').scrollIntoView({ block: 'start' });
  }

  ['q', 'cat', 'chain', 'sort', 'verdict', 'watchonly'].forEach(function (id) {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
  });
  render();

  // --- Model-vs-actual scatter: the separation check as a picture. ---
  (function renderChart() {
    var pts = R.launched.filter(function (p) { return p.mcap_usd > 0 && p.model_usd > 0; });
    if (!pts.length) return;
    var W = 560, H = 340, L = 66, B = 34, T = 12, Rt = 12;
    var lo = 6.5, hi = 11; // log10 dollars: ~$3M to $100B
    function X(v) { return L + (Math.log10(v) - lo) / (hi - lo) * (W - L - Rt); }
    function Y(v) { return H - B - (Math.log10(v) - lo) / (hi - lo) * (H - B - T); }
    var band = '<polygon points="' + X(Math.pow(10, lo)) + ',' + Y(Math.pow(10, lo) * 2) + ' ' +
      X(Math.pow(10, hi) / 2) + ',' + Y(Math.pow(10, hi)) + ' ' + X(Math.pow(10, hi)) + ',' +
      Y(Math.pow(10, hi)) + ' ' + X(Math.pow(10, hi)) + ',' + Y(Math.pow(10, hi) / 2) + ' ' +
      X(Math.pow(10, lo) * 2) + ',' + Y(Math.pow(10, lo)) + ' ' + X(Math.pow(10, lo)) + ',' +
      Y(Math.pow(10, lo)) + '" fill="#e7f3ec"/>';
    var grid = '', ticks = [1e7, 1e8, 1e9, 1e10];
    ticks.forEach(function (t) {
      grid += '<line x1="' + X(t) + '" y1="' + T + '" x2="' + X(t) + '" y2="' + (H - B) +
        '" stroke="#e3eae4"/><line x1="' + L + '" y1="' + Y(t) + '" x2="' + (W - Rt) + '" y2="' +
        Y(t) + '" stroke="#e3eae4"/><text x="' + X(t) + '" y="' + (H - 18) +
        '" font-size="11" fill="#5c6f64" text-anchor="middle">' + money(t) + '</text>' +
        '<text x="' + (L - 6) + '" y="' + (Y(t) + 4) + '" font-size="11" fill="#5c6f64" ' +
        'text-anchor="end">' + money(t) + '</text>';
    });
    var dots = '', inBand = 0;
    pts.forEach(function (p) {
      var ok = p.ratio >= 0.5 && p.ratio <= 2;
      if (ok) inBand++;
      dots += '<circle cx="' + X(p.mcap_usd).toFixed(1) + '" cy="' + Y(p.model_usd).toFixed(1) +
        '" r="3.4" fill="' + (ok ? '#0b6e4f' : '#c08552') + '" fill-opacity="0.75"><title>' +
        esc(p.name) + ': actual ' + money(p.mcap_usd) + ', model ' + money(p.model_usd) +
        ' (' + p.ratio.toFixed(2) + 'x)</title></circle>';
    });
    var diag = '<line x1="' + X(Math.pow(10, lo)) + '" y1="' + Y(Math.pow(10, lo)) + '" x2="' +
      X(Math.pow(10, hi)) + '" y2="' + Y(Math.pow(10, hi)) + '" stroke="#0b6e4f" stroke-width="1.6"/>';
    // Median model/actual by category (n>=4): where the model runs hot or cold.
    var byCat = {};
    pts.forEach(function (p) { (byCat[p.category] = byCat[p.category] || []).push(p.ratio); });
    var catRows = Object.keys(byCat).filter(function (c) { return byCat[c].length >= 4; })
      .map(function (c) {
        var a = byCat[c].slice().sort(function (x, y) { return x - y; });
        return [c, a.length, a[Math.floor(a.length / 2)]];
      }).sort(function (a, b) { return b[2] - a[2]; })
      .map(function (r) {
        return '<tr><td>' + esc(r[0]) + '</td><td>' + r[1] + '</td><td>' + r[2].toFixed(2) + 'x</td></tr>';
      }).join('');
    $('chart').innerHTML = '<h3>Model vs actual on launched peers</h3><div class="chartwrap">' +
      '<figure><svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H +
      '" role="img" aria-label="Model estimate versus actual market cap, log scale">' + band + grid +
      diag + dots + '<text x="' + (W / 2) + '" y="' + (H - 2) + '" font-size="12" fill="#5c6f64" ' +
      'text-anchor="middle">actual market cap (log)</text><text x="14" y="' + (H / 2) +
      '" font-size="12" fill="#5c6f64" text-anchor="middle" transform="rotate(-90 16 ' + (H / 2) +
      ')">model estimate (log)</text></svg>' +
      '<figcaption>Each dot is a launched peer: same model, actual token value. Green band = within ' +
      '2x. ' + inBand + ' of ' + pts.length + ' largest launched peers land in the band; the rest ' +
      'are the honest spread behind every plausible range on the board.</figcaption></figure>' +
      '<div><h3 style="margin-top:0">Median model / actual by category</h3>' +
      '<table><tr><th>Category</th><th>Peers</th><th>Median ratio</th></tr>' + catRows +
      '</table><p class="sub">Above 1x the model runs hot for that category; below, cold. ' +
      'Category effects are shrunk, so thin categories stay near the size curve.</p></div></div>';
  })();

  // --- Evidence: model, held-out validation, ablation, peer odds. ---
  $('method').innerHTML =
    '<p>Implied value = <strong>scale &times; TVL<sup>0.49</sup> &times; category effect &times; growth ' +
    '&times; maturity</strong>, fitted on the snapshot&rsquo;s 128 launched peers (protocols with a ' +
    'recorded market cap). Market cap grows far slower than TVL — the log-log slope of mcap/TVL on TVL ' +
    'is &minus;0.478 — so value follows a fitted <em>size curve</em>, not a linear multiple: the linear ' +
    'variant is about 10 points worse held out (ablation below). The category effect is the median log ' +
    'residual of launched peers in the same category, shrunk toward zero so thin categories cannot ' +
    'shout. Growth is <em>1 + 0.82&middot;tanh(7-day TVL change / 29)</em>; maturity is a hump over ' +
    'tracked age peaking near 1,460 days (too new: no track record; too old without a token: usually ' +
    'never). Constants come from a 130,000-configuration sweep scored on held-out splits. A second ' +
    'layer — peer odds, the launched share of similar-age, same-category protocols — drives the ' +
    'Farm / Watch / Track verdicts without moving the ranking.</p>';

  var vhtml = '<h3>Held-out validation on launched peers</h3>' +
    '<table><tr><th>Fitted on</th><th>Tested on</th><th>Median error</th><th>Within 2&times;</th><th>Within 3&times;</th></tr>';
  R.validation.forEach(function (v) {
    vhtml += '<tr><td>' + esc(v.fit_on) + '</td><td>' + v.n + ' launched peers</td>' +
      '<td>' + v.median_error_pct.toFixed(1) + '%</td><td>' + v.within_2x_pct.toFixed(1) +
      '%</td><td>' + v.within_3x_pct.toFixed(1) + '%</td></tr>';
  });
  vhtml += '</table><p>Pooled: median error <strong>' + R.median_error_pct.toFixed(1) + '%</strong>, ' +
    R.within_2x_pct.toFixed(1) + '% of launched peers land within 2&times; of the model and ' +
    R.within_3x_pct.toFixed(1) + '% within 3&times; (typical miss &asymp; ' + R.typical_factor.toFixed(1) +
    '&times;). That is the honest spread of valuing a token that does not exist yet from TVL, growth ' +
    'and age alone — which is why every row carries a plausible range and a rank range instead of ' +
    'pretending the point value is precise. The launched-peers tab above shows the same spread ' +
    'protocol by protocol.</p>';

  vhtml += '<h3>Factor ablation (same held-out split, pooled median error)</h3>' +
    '<table><tr><th>Variant</th><th>Median error</th><th>Reading</th></tr>';
  R.ablation.forEach(function (a) {
    vhtml += '<tr><td>' + esc(a.variant) + '</td><td>' + a.median_error_pct.toFixed(1) +
      '%</td><td>' + esc(a.note) + '</td></tr>';
  });
  vhtml += '</table><p>Each factor is kept only because removing it costs held-out points; the fitted ' +
    'size curve alone already beats the linear multiple by about 10 points, and the full model beats ' +
    'the curve alone by about 9.</p>';

  vhtml += '<h3>Peer odds: who has usually launched by now</h3>' +
    '<p>Among snapshot protocols with a recorded listing date (derivative categories and exchange ' +
    'house entries excluded), the share that already record a token, by tracked age:</p>' +
    '<table><tr><th>Tracked age</th><th>Already launched</th><th>Protocols</th></tr>';
  R.propensity_bands.forEach(function (b) {
    vhtml += '<tr><td>' + esc(b.label) + '</td><td>' + b.launched_share_pct.toFixed(1) +
      '%</td><td>' + b.n + '</td></tr>';
  });
  var vc = {};
  R.verdict_counts.forEach(function (v) { vc[v.verdict] = v.count; });
  vhtml += '</table><p>Each row&rsquo;s peer odds are its age-band &times; category launched share ' +
    '(shown raw as &ldquo;x of y peers launched&rdquo;), shrunk toward the age-band rate. It is a ' +
    'cross-sectional index, not a life-table probability: the snapshot records no launch dates. ' +
    'Fitted on one half of the universe and checked on the other, the worst age-band deviation was ' +
    R.propensity_holdout_max_deviation_pp.toFixed(1) + ' percentage points. Verdicts: <strong>Farm</strong> ' +
    'at $8M+ expected value with 30%+ peer odds, <strong>Watch</strong> at $1.5M+ expected or 45%+ odds, ' +
    'else <strong>Track</strong> — this board: ' + (vc.Farm || 0) + ' Farm, ' + (vc.Watch || 0) +
    ' Watch, ' + (vc.Track || 0) + ' Track.</p>';
  $('validation').innerHTML = vhtml;

  // --- Integrity strip: all 758 protocols accounted for. ---
  var total = R.accounting.reduce(function (a, x) { return a + x.count; }, 0);
  var colors = ['#0b6e4f', '#7fb069', '#c9c9c9', '#a8b6bf', '#8d99ae', '#d3d3d3', '#ef8354', '#5b6b7a'];
  var x = 0, segs = '', legend = '';
  R.accounting.forEach(function (a, i) {
    var w = Math.max(1, (a.count / total) * 760);
    var col = colors[i % colors.length];
    segs += '<rect x="' + x.toFixed(1) + '" y="0" width="' + w.toFixed(1) + '" height="20" fill="' + col + '"><title>' +
      esc(a.label) + ': ' + a.count + '</title></rect>';
    legend += '<tr><td><span style="display:inline-block;width:10px;height:10px;background:' + col + '"></span></td>' +
      '<td>' + esc(a.label) + '</td><td>' + a.count + '</td></tr>';
    x += w;
  });
  $('integrity').innerHTML = '<h3>Coverage accounting</h3>' +
    '<figure class="strip"><svg width="760" height="20" viewBox="0 0 760 20" role="img" aria-label="Protocol accounting">' +
    segs + '</svg><figcaption>All ' + total + ' snapshot protocols accounted for</figcaption></figure>' +
    '<table>' + legend + '</table>';

  // Deep links for the three canonical views (board / detail / filtered).
  var hash = window.location.hash || '';
  var dm = /detail=([a-z0-9-]+)/.exec(hash);
  if (dm) openDetail(dm[1]);
  var cm = /category=([A-Za-z ]+)/.exec(hash);
  if (cm) { $('cat').value = decodeURIComponent(cm[1]); render(); }
  var vm = /verdict=(Farm|Watch|Track)/.exec(hash);
  if (vm) { $('verdict').value = vm[1]; render(); }
  if (/view=live/.test(hash)) $('tab-live').click();
})();
