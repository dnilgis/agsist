/* components/fert-prepay.js -- "Mid-December against mid-April, past years" on /fertilizer.
 *
 * Loaded only when the reader opens the box: it fetches data/fert-prices/prepay.json
 * (each past year's USDA Iowa dealer survey price nearest Dec 15 against the one nearest
 * the next Apr 15, per product; the pairing and the withholding are done where the file
 * is written) and prints the record: each year, the change in dollars and percent, and
 * how many of the years April was higher. A product with fewer years than the file's
 * min_years is withheld here too, whatever the file carries. No advice.
 *
 * Tests: test/fert-prepay.test.mjs.
 */
(function (root) {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function short(iso, yr) { var p = String(iso).split('-'); return MON[+p[1] - 1] + ' ' + (+p[2]) + (yr ? ', ' + p[0] : ''); }
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + money(Math.abs(n)); }
  function pct(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1) + '%'; }
  function years(n) { return n + (n === 1 ? ' year' : ' years'); }

  function ok(p) {
    return p && Array.isArray(p.pairs) && p.pairs.every(function (x) {
      return x && x.dec && x.apr && x.dec.avg > 0 && x.apr.avg > 0 && typeof x.change === 'number' && typeof x.pct === 'number';
    });
  }

  function block(p, min) {
    var head = '<h3 class="fpp-h">' + esc(p.label) + '</h3>';
    var n = ok(p) ? p.pairs.length : 0;
    if (p.withheld || n < min) {
      var k = p.withheld ? (+p.n || 0) : n;
      return '<div class="fpp-p">' + head + '<p class="fpp-note">' + k + ' paired ' + (k === 1 ? 'year' : 'years') +
        ' on file. Shown from ' + min + ' years.</p></div>';
    }
    var hi = 0, lo = 0, eq = 0;
    p.pairs.forEach(function (x) { if (x.change > 0) hi++; else if (x.change < 0) lo++; else eq++; });
    var rest = [];
    if (lo) rest.push('lower in ' + lo);
    if (eq) rest.push('the same in ' + eq);
    var line = 'April was higher in ' + hi + ' of ' + years(n) + (rest.length ? ', ' + rest.join(', ') : '') +
      ' (' + esc(p.pairs[0].season) + ' to ' + esc(p.pairs[n - 1].season) + ').';
    var rows = p.pairs.slice().reverse().map(function (x) {
      return '<tr><th scope="row">' + esc(x.season) + '</th>' +
        '<td class="r">' + money(x.dec.avg) + '<span class="fpp-sub">' + esc(short(x.dec.published)) + '</span></td>' +
        '<td class="r">' + money(x.apr.avg) + '<span class="fpp-sub">' + esc(short(x.apr.published)) + '</span></td>' +
        '<td class="r">' + signed(x.change) + '<span class="fpp-sub">' + pct(x.pct) + '</span></td></tr>';
    }).join('');
    return '<div class="fpp-p">' + head + '<p class="fpp-line">' + line + '</p>' +
      '<table class="fpp-t"><thead><tr><th scope="col">Season</th><th scope="col">Mid-Dec</th><th scope="col">Mid-Apr</th>' +
      '<th scope="col">Change</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function html(doc) {
    if (!doc || !Array.isArray(doc.products)) return '<p class="fpp-note">The record has not been built yet.</p>';
    var min = Math.max(5, +doc.min_years || 0), win = +doc.window_days || 10;
    return '<p class="fpp-note">Each year pairs the ' + esc(doc.region || 'Iowa') + ' report nearest Dec 15 with the one nearest the next Apr 15, ' +
      'each within ' + win + ' days. Average dealer asking price per ton, as USDA printed it. Past years only, not a forecast.</p>' +
      '<div class="fpp-grid">' + doc.products.map(function (p) { return block(p, min); }).join('') + '</div>' +
      '<p class="fpp-src">Source: ' + esc(doc.source || 'USDA AMS') + '. Asking prices, not quotes.</p>';
  }

  var CSS = '.fert-prepay{margin:.25rem 0 1.25rem;border:1px solid var(--border);border-radius:var(--r-lg);padding:.2rem .9rem}' +
    '.fert-prepay>summary{cursor:pointer;color:var(--gold);font-weight:700;padding:.65rem 0;min-height:44px;box-sizing:border-box}' +
    '.fpp-note,.fpp-src{font-size:.8rem;color:var(--text-dim);line-height:1.5;margin:.25rem 0 .75rem}' +
    '.fpp-line{font-size:.85rem;color:var(--text);margin:0 0 .35rem;line-height:1.45}' +
    '.fpp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:1rem;margin-bottom:.5rem}' +
    '.fpp-p{min-width:0}.fpp-h{font-size:.9rem;margin:0 0 .35rem;color:var(--text)}' +
    '.fpp-t{width:100%;border-collapse:collapse;font-size:.78rem;font-variant-numeric:tabular-nums}' +
    '.fpp-t th,.fpp-t td{text-align:left;padding:.3rem .35rem;border-bottom:1px solid var(--border);vertical-align:top}' +
    '.fpp-t thead th{color:var(--text-muted);font-size:.7rem;text-transform:uppercase;letter-spacing:.04em}' +
    '.fpp-t td.r,.fpp-t thead th:not(:first-child){text-align:right;white-space:nowrap}' +
    '.fpp-t tbody th{font-weight:600;color:var(--text);white-space:nowrap}' +
    '.fpp-sub{display:block;color:var(--text-muted);font-size:.72rem}';

  function boot() {
    var doc = root.document, el = doc && doc.getElementById('fert-prepay');
    if (!el) return;
    var st = doc.createElement('style'); st.textContent = CSS; doc.head.appendChild(st);
    var body = el.querySelector('.fpp-body'), done = false;
    el.addEventListener('toggle', function () {
      if (!el.open || done) return;
      done = true;
      body.innerHTML = '<p class="fpp-note">Loading the record&hellip;</p>';
      fetch('/data/fert-prices/prepay.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (d) {
        if (!d) { body.innerHTML = '<p class="fpp-note">The record did not load. Close and open this again to retry.</p>'; done = false; return; }
        body.innerHTML = html(d);
      });
    });
  }

  var api = { html: html, block: block, CSS: CSS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.FertPrepay = api; if (root.document) { if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', boot); else boot(); } }
})(typeof window !== 'undefined' ? window : this);
