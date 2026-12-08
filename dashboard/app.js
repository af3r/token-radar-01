// Token Launch Radar dashboard. Pure static: all data arrives in
// window.RADAR (data.js, written by main.ts from the same board the gate
// checks). No network, no libraries; the one chart is hand-drawn SVG.
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R) return;
  var rows = R.rows;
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

  $('asof').textContent = R.as_of;
  $('global-mult').textContent = R.global_multiple.toFixed(3);

  // --- Evidence: held-out validation, stated before the board itself. ---
  var vhtml = '<table><tr><th>Fitted on</th><th>Tested on</th><th>Median error</th><th>Within 2&times; of actual</th></tr>';
  R.validation.forEach(function (v) {
    vhtml += '<tr><td>' + esc(v.fit_on) + '</td><td>' + v.n + ' launched peers</td>' +
      '<td>' + v.median_error_pct.toFixed(1) + '%</td><td>' + v.within_2x_pct.toFixed(1) + '%</td></tr>';
  });
  vhtml += '</table><p class="big">Pooled held-out median error: <strong>' + R.median_error_pct.toFixed(1) +
    '%</strong>. Treat every value below as a ranking with a wide band around it — the plausible range on ' +
    'each row is the honest number, the point value is just the sort key.</p>';
  $('validation').innerHTML = vhtml;

  // --- Integrity strip: all 758 protocols accounted for, drawn as SVG. ---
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
  $('integrity').innerHTML =
    '<figure class="strip"><svg width="760" height="20" viewBox="0 0 760 20" role="img" aria-label="Protocol accounting">' +
    segs + '</svg><figcaption>All ' + total + ' snapshot protocols accounted for</figcaption></figure>' +
    '<table>' + legend + '</table>';

  // --- Top of the board, drawn as a compact SVG bar chart. ---
  var top = rows.slice(0, 10);
  var maxV = top[0].implied_value_usd;
  var bars = '';
  top.forEach(function (r, i) {
    var w = Math.max(2, (r.implied_value_usd / maxV) * 430);
    var y = i * 19;
    bars += '<text x="0" y="' + (y + 13) + '" font-size="11.5" fill="#14202b">' + esc(r.name.slice(0, 26)) + '</text>' +
      '<rect x="180" y="' + (y + 2) + '" width="' + w.toFixed(0) + '" height="13" fill="#0b6e4f" opacity="' + (1 - i * 0.06).toFixed(2) + '"></rect>' +
      '<text x="' + (188 + w).toFixed(0) + '" y="' + (y + 13) + '" font-size="11.5" fill="#5b6b7a">' + money(r.implied_value_usd) + '</text>';
  });
  $('integrity').innerHTML += '<h3>Top 10 by implied value</h3><svg width="760" height="' + (top.length * 19) +
    '" viewBox="0 0 760 ' + (top.length * 19) + '" role="img" aria-label="Top 10 chart">' + bars + '</svg>';

  // --- Controls. ---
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
  function currentRows() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('cat').value, chain = $('chain').value, watch = $('watchonly').checked;
    var out = rows.filter(function (r) {
      if (cat && r.detail.category !== cat) return false;
      if (chain && r.detail.chains.indexOf(chain) < 0) return false;
      if (watch && !r.detail.watchlist) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var sort = $('sort').value;
    out.sort(function (a, b) {
      if (sort === 'tvl') return b.detail.tvl_usd - a.detail.tvl_usd;
      if (sort === 'change') return (b.detail.change_7d || -1e9) - (a.detail.change_7d || -1e9);
      if (sort === 'age') return (b.detail.age_days || -1) - (a.detail.age_days || -1);
      return a.rank - b.rank;
    });
    return out;
  }
  function render() {
    var out = currentRows();
    $('count').textContent = out.length + ' of ' + rows.length + ' protocols';
    var html = '';
    out.forEach(function (r) {
      var d = r.detail;
      html += '<tr data-slug="' + esc(r.slug) + '"><td>' + r.rank + '</td><td><strong>' + esc(r.name) + '</strong>' +
        (d.watchlist ? '<span class="badge">watchlist</span>' : '') + '</td><td>' + esc(d.category) + '</td><td>' +
        esc(d.chains.slice(0, 3).join(', ')) + (d.chains.length > 3 ? ' +' + (d.chains.length - 3) : '') + '</td>' +
        '<td class="num">' + money(d.tvl_usd) + '</td><td class="num"><strong>' + money(r.implied_value_usd) + '</strong></td>' +
        '<td class="num">' + money(d.low_usd) + ' – ' + money(d.high_usd) + '</td>' +
        '<td class="conf-' + d.confidence + '">' + d.confidence + ' (' + d.peers + ' peers)</td></tr>';
    });
    tbody.innerHTML = html;
  }
  tbody.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });

  // --- Detail: the full model breakdown for one protocol. ---
  function field(label, value) { return '<div><b>' + label + '</b><span>' + value + '</span></div>'; }
  function openDetail(slug) {
    var r = null;
    rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    var d = r.detail;
    var age = d.age_days === null ? 'not recorded' : d.age_days + ' days';
    var chg = d.change_7d === null ? 'not recorded' : (d.change_7d > 0 ? '+' : '') + d.change_7d.toFixed(1) + '%';
    var steps = r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    $('detail').innerHTML =
      '<button class="close" id="dclose">Close</button>' +
      '<h2>#' + r.rank + ' ' + esc(r.name) + (d.watchlist ? ' <span class="badge">official watchlist</span>' : '') + '</h2>' +
      '<div class="kv">' +
      field('Implied value', money(r.implied_value_usd)) +
      field('Plausible range', money(d.low_usd) + ' – ' + money(d.high_usd)) +
      field('TVL', money(d.tvl_usd)) +
      field('Category', esc(d.category)) +
      field('Category multiple', d.multiple.toFixed(3) + ' (' + d.peers + ' launched peers)') +
      field('Growth factor', d.growth.toFixed(3) + ' (7d TVL ' + chg + ')') +
      field('Maturity factor', d.maturity.toFixed(3) + ' (age ' + age + ')') +
      field('Chains', esc(d.chains.join(', '))) +
      field('Confidence', d.confidence) +
      '</div>' +
      '<p>How the number is made: ' + money(d.tvl_usd) + ' TVL &times; ' + d.multiple.toFixed(3) +
      ' category multiple &times; ' + d.growth.toFixed(3) + ' growth &times; ' + d.maturity.toFixed(3) +
      ' maturity &asymp; ' + money(r.implied_value_usd) + '. The range applies the pooled held-out error ' +
      'from the evidence section: half the launched peers landed within ' + R.median_error_pct.toFixed(0) +
      '% of this model, so read the band, not the point.</p>' +
      '<h3>Farm plan</h3><ol>' + steps + '</ol>';
    $('detail').classList.remove('hidden');
    $('dclose').addEventListener('click', function () { $('detail').classList.add('hidden'); });
    $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  ['q', 'cat', 'chain', 'sort', 'watchonly'].forEach(function (id) {
    $(id).addEventListener('input', render);
    $(id).addEventListener('change', render);
  });
  render();

  // Deep links for the three canonical views (board / detail / filtered).
  var hash = window.location.hash || '';
  var dm = /detail=([a-z0-9-]+)/.exec(hash);
  if (dm) openDetail(dm[1]);
  var cm = /category=([A-Za-z ]+)/.exec(hash);
  if (cm) { $('cat').value = decodeURIComponent(cm[1]); render(); }
})();
