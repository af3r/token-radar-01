// Token Launch Radar dashboard. Pure static: all data arrives in
// window.RADAR (data.js, written by main.ts from the same board the gate
// checks). No network, no libraries; charts are hand-drawn SVG.
// Layout puts the board first: the ranked pre-token protocols with implied
// values, launch-propensity peer odds and Farm / Watch / Track verdicts.
// A second tab shows launched peers (actual market cap vs this model's
// estimate) so a reader can check the model against protocols whose token
// already trades. The evidence section below the board states the model,
// its held-out validation.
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
    return '$' + n;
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
  // Coverage identity, computed from the same accounting the integrity
  // strip below renders: every snapshot protocol lands in exactly one
  // bucket, so the equation closes by construction.
  var launchedN = 0, excludedN = 0, totalN = 0;
  R.accounting.forEach(function (a) {
    totalN += a.count;
    if (a.label === 'already launched a token') launchedN = a.count;
    else if (a.label !== 'on the board') excludedN += a.count;
  });
  $('kpis').outerHTML = '<div class="identity"><strong>' + totalN + ' snapshot protocols</strong> = ' +
    '<strong>' + R.board_size + ' ranked</strong> + <strong>' + launchedN + ' launched</strong> (separated) + ' +
    '<strong>' + excludedN + ' excluded</strong> (reason-coded below)' +
    '<span class="sub2">official watchlist 40 / 40 on the board &middot; ' + farmN +
    ' Farm verdicts &middot; 0 name-based rules — every value is f(snapshot fields)</span></div>';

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
    var capital = $('capital').value ? Number($('capital').value) : 0;
    var out = rows.filter(function (r) {
      if (cat && r.detail.category !== cat) return false;
      if (chain && r.detail.chains.indexOf(chain) < 0) return false;
      if (watch && !r.detail.watchlist) return false;
      if (verdict && r.detail.verdict !== verdict) return false;
      if (capital && r.detail.plan_capital_usd > capital) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var sort = $('sort').value;
    out.sort(function (a, b) {
      if (sort === 'expected') return b.detail.expected_usd - a.detail.expected_usd;
      if (sort === 'perhour') return b.detail.plan_per_hour_usd - a.detail.plan_per_hour_usd ||
        b.detail.expected_usd - a.detail.expected_usd;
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
      '<th class="num">Peer odds</th><th class="num">Expected</th>' +
      '<th class="num">Plan net $/h' + ($('sort').value === 'perhour' ? ' ↓' : '') + '</th><th>Verdict</th></tr>';
    var sortNote = { rank: 'Ranked by implied launch value', expected: 'Sorted by expected value (implied value × peer odds)',
      perhour: 'Sorted by plan net $/h (net per wallet ÷ 8 upkeep hours); the # column still shows implied-value rank',
      propensity: 'Sorted by peer-odds index', tvl: 'Sorted by TVL', change: 'Sorted by 7-day TVL change',
      age: 'Sorted by tracked age' }[$('sort').value] || 'Ranked by implied launch value';
    $('board-note').textContent = sortNote + '. Rank range = where the row lands when the board is re-ranked at its ' +
      'plausible value band. Verdicts follow expected value and peer odds, not rank — so a Watch can outrank a Farm. ' +
      'Peer odds = launched share of similar-age, same-category protocols, shrunk toward the age-band rate ' +
      '(raw count under each index). Click a row for the breakdown.';
    var out = currentRows();
    $('count').textContent = out.length + ' of ' + rows.length + ' pre-token protocols';
    var chips = [];
    if ($('verdict').value) chips.push('verdict = ' + $('verdict').value);
    if ($('capital').value) chips.push('farm capital ≤ $' + Number($('capital').value).toLocaleString('en-US'));
    if ($('cat').value) chips.push('category = ' + $('cat').value);
    if ($('chain').value) chips.push('chain = ' + $('chain').value);
    if ($('watchonly').checked) chips.push('official watchlist only');
    if ($('sort').value === 'perhour') chips.push('sorted by plan net $/h ↓');
    else if ($('sort').value !== 'rank') chips.push('sorted by ' + $('sort').selectedOptions[0].textContent.replace('Sort: ', '') + ' ↓');
    $('chips').innerHTML = chips.map(function (c) {
      return '<span class="chip">' + esc(c) + '</span>';
    }).join('');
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
        (d.peer_total >= 3 ? '<span class="sub">raw ' + d.peer_launched + '/' + d.peer_total + ' launched</span>' : '') + '</td>' +
        '<td class="num">' + money(d.expected_usd) + '</td>' +
        '<td class="num">$' + d.plan_per_hour_usd.toFixed(1) + '/h</td>' +
        '<td><span class="verdict verdict-' + d.verdict.toLowerCase() + '">' + d.verdict + '</span></td></tr>';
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
    // Why this rank: the same fitted factors that produced the value,
    // applied in order. Bars are log-scaled so each multiplier's push
    // is visible; labels come from the detail record, not display copy.
    var afterCat = d.size_curve_usd * d.category_effect;
    var afterGrowth = afterCat * d.growth;
    var stages = [
      ['Size curve at ' + money(d.tvl_usd) + ' TVL (scale × TVL^0.49)', d.size_curve_usd, ''],
      ['× category effect ' + d.category_effect.toFixed(3) + ' (' + esc(d.category) + ', fitted on ' + d.peers + (d.peers === 1 ? ' launched peer' : ' launched peers') + ')', afterCat, d.category_effect >= 1 ? '' : 'down'],
      ['× growth ' + d.growth.toFixed(3) + ' (7d ' + chg + ')', afterGrowth, d.growth >= 1 ? '' : 'down'],
      ['× maturity ' + d.maturity.toFixed(3) + ' (' + ageText(d.age_days) + ') = implied value', r.implied_value_usd, d.maturity >= 1 ? '' : 'down'],
      ['× peer odds ' + (d.propensity * 100).toFixed(1) + '% = expected value', d.expected_usd, 'down'],
    ];
    var maxStage = Math.max.apply(null, stages.map(function (s) { return s[1]; }));
    var attr = '<div class="attr"><h3>Why rank #' + r.rank + ' — value built field by field</h3>' +
      stages.map(function (s) {
        var w = Math.max(3, Math.round(100 * Math.log10(s[1] + 1) / Math.log10(maxStage + 1)));
        return '<div class="attr-row"><span class="lab">' + s[0] + '</span>' +
          '<span class="track"><i class="' + s[2] + '" style="width:' + w + '%"></i></span>' +
          '<span class="val">' + money(Math.round(s[1])) + '</span></div>';
      }).join('') + '</div>';
    $('detail').innerHTML =
      '<button class="close" id="dclose">Close</button>' +
      '<h2>#' + r.rank + ' ' + esc(r.name) + (d.watchlist ? ' <span class="badge">official watchlist</span>' : '') +
      ' <span class="verdict verdict-' + d.verdict.toLowerCase() + '">' + d.verdict + '</span></h2>' +
      '<div class="kv">' +
      field('Implied launch value', money(r.implied_value_usd)) +
      field('Plausible range', money(d.low_usd) + ' – ' + money(d.high_usd)) +
      field('Rank range', '#' + d.rank_lo + ' – #' + d.rank_hi) +
      field('Peer odds (shrunk index)', (d.propensity * 100).toFixed(1) + '%' +
        (d.peer_total > 0 ? ' (raw ' + d.peer_launched + ' of ' + d.peer_total + ' similar peers launched)' : '')) +
      field('Expected value', money(d.expected_usd)) +
      field('TVL', money(d.tvl_usd) + ' (7d ' + chg + ')') +
      field('Category', esc(d.category) + ' (effect fitted on ' + d.peers + (d.peers === 1 ? ' launched peer' : ' launched peers') + ')') +
      field('Effective multiple', d.multiple.toFixed(3) + 'x TVL') +
      field('Tracked age', ageText(d.age_days)) +
      field('Chains', esc(d.chains.join(', '))) +
      '</div>' + attr +
      '<div class="planbox">' +
      '<div><b>Farm plan capital</b><span>' + money(d.plan_capital_usd) + '</span><small>one working-capital pool, 6-8 weeks</small></div>' +
      '<div><b>Gas over the plan</b><span>$' + d.plan_gas_usd.toFixed(2) + '</span><small>28 transactions × $' + (d.plan_gas_usd / 28).toFixed(2) + ' on its cheapest chain</small></div>' +
      '<div><b>Net per wallet (stated assumptions)</b><span>' + money(d.plan_net_usd) + '</span><small>5% of expected ÷ 20,000 wallets, minus gas</small></div>' +
      '<div><b>Net per hour</b><span>$' + d.plan_per_hour_usd.toFixed(1) + '/h</span><small>net ÷ 8 h total (~1 h/week × 8 weeks)</small></div>' +
      '</div>' +
      '<p>How the number is made: scale &times; ' + money(d.tvl_usd) + ' TVL<sup>0.49</sup> &times; category ' +
      'effect (fitted on ' + d.peers + (d.peers === 1 ? ' launched peer' : ' launched peers') + ') &times; ' + d.growth.toFixed(3) + ' growth &times; ' +
      d.maturity.toFixed(3) + ' maturity &asymp; ' + money(r.implied_value_usd) +
      ' — an effective ' + d.multiple.toFixed(3) + '&times; TVL at this scale. Read the plausible band, ' +
      'not the point. Peer odds: ' + (d.peer_total > 0
        ? d.peer_launched + ' of ' + d.peer_total + ' protocols of this tracked age and category already ' +
          'record a token; shrunk toward the age-band rate that is the ' + (d.propensity * 100).toFixed(1) + '% index. '
        : 'the ' + pct(d.propensity) + ' index is the age-band launched share. ') +
      'Expected value ' + money(r.implied_value_usd) + ' &times; ' + (d.propensity * 100).toFixed(1) + '% &asymp; ' +
      money(d.expected_usd) + ' earns the <strong>' + d.verdict + '</strong> verdict.</p>' +
      '<h3>Farm plan — concrete steps, costed</h3><ol>' + steps + '</ol>';
    $('detail').classList.remove('hidden');
    $('dclose').addEventListener('click', function () { $('detail').classList.add('hidden'); });
    $('detail').scrollIntoView({ block: 'start' });
  }

  ['q', 'cat', 'chain', 'sort', 'verdict', 'capital', 'watchonly'].forEach(function (id) {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
  });
  render();

  // --- Evidence: model, held-out validation, ablation, peer odds. ---
  $('method').innerHTML =
    '<p>Implied value = <strong>scale &times; TVL<sup>0.49</sup> &times; category effect &times; growth ' +
    '&times; maturity</strong>, fitted on the snapshot&rsquo;s 128 launched peers (protocols with a ' +
    'recorded market cap). Market cap grows far slower than TVL — the log-log slope of mcap/TVL on TVL ' +
    'is &minus;0.478 — so value follows a fitted <em>size curve</em>, not a linear multiple: the linear ' +
    'variant is about 10 points worse held out (factor ablation in MODEL.md). The category effect is the median log ' +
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
    'at $8M+ expected value with 30%+ peer odds and a positive net per wallet after plan gas, ' +
    '<strong>Watch</strong> at $1.5M+ expected or 45%+ odds, ' +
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
  var km = /capital=(\d+)/.exec(hash);
  if (km) { $('capital').value = km[1]; render(); }
  if (/watch=1/.test(hash)) { $('watchonly').checked = true; render(); }
  var sm = /sort=([a-z]+)/.exec(hash);
  if (sm) { $('sort').value = sm[1]; render(); }
  if (/view=live/.test(hash)) $('tab-live').click();
})();
