/* components/fert-nutrient.js: cost per pound of nutrient on /fertilizer (approved Dec 2, 2026).
 *
 * Pure arithmetic on prices the page already shows. A price per ton becomes a price per pound of
 * N, P2O5, K2O or S:  $/lb = $/ton / (2,000 lb x grade %) = $/ton / (20 x grade).
 *
 * The table lists the seven main products first (anhydrous 82-0-0, urea 46-0-0, UAN 28% and 32%,
 * MAP 11-52-0, DAP 18-46-0, potash 0-0-60), then any other product the shared list prices. Each row
 * uses the co-op price from data/fertilizer-prices.json (named by co-ops, region and date) unless the
 * reader types a price of their own, which then wins for that row and is labelled "your price".
 * Nothing here types a price: a row with no co-op price and no typed price says so.
 *
 * Under the table: which straight nitrogen product is cheapest per pound of N on the prices shown,
 * ranked, with each price's source and date, and the plain application differences.
 *
 * The USDA dealer survey (components/fert-usda.js) uses perLb() and main() for its own per-pound
 * column, inside its own cross-check section. Since Dec 6, 2026 (Sig) a product with no current co-op price can
 * take the survey price for the reader's state, as a row labelled "USDA dealer survey, ..." (fert-sources.js).
 * Tests: test/fert-nutrient.test.mjs (every conversion hand-worked). */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AgFertNutrient = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* The seven products the brief names, in its order, with their grades (a grade, never a price). */
  var MAIN = [
    { key: 'anhydrous', name: 'Anhydrous ammonia', symbol: '82-0-0' },
    { key: 'urea', name: 'Urea', symbol: '46-0-0' },
    { key: 'uan28', name: 'UAN 28%', symbol: '28-0-0' },
    { key: 'uan32', name: 'UAN 32%', symbol: '32-0-0' },
    { key: 'map', name: 'MAP', symbol: '11-52-0' },
    { key: 'dap', name: 'DAP', symbol: '18-46-0' },
    { key: 'potash', name: 'Potash', symbol: '0-0-60' }
  ];
  var NUTS = ['N', 'P', 'K', 'S'];
  var UNIT = { N: 'lb N', P: 'lb P₂O₅', K: 'lb K₂O', S: 'lb S' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function good(x) { return typeof x === 'number' && isFinite(x) && x > 0; }

  /* "82-0-0" -> {N:82,P:0,K:0,S:0}; "21-0-0-24S" -> S 24. null for anything that is not a grade. */
  function grade(sym) {
    var parts = String(sym == null ? '' : sym).trim().split('-');
    if (parts.length < 3) return null;
    var g = { N: +parts[0], P: +parts[1], K: +parts[2], S: 0 };
    if (parts[0] === '' || parts[1] === '' || parts[2] === '' || isNaN(g.N) || isNaN(g.P) || isNaN(g.K)) return null;
    for (var i = 3; i < parts.length; i++) {
      var m = /^([\d.]+)\s*S$/i.exec(parts[i].trim());
      if (m) g.S = +m[1];
    }
    return g;
  }

  /* $/ton and a grade % -> $/lb of that nutrient; null when either is missing or zero. */
  function perLb(pricePerTon, pct) {
    return good(pricePerTon) && good(pct) ? pricePerTon / (20 * pct) : null;
  }

  /* A reader's typed price: "$817", "817.50", "1,050" -> a number of dollars a ton. Anything that is
     not a plain positive amount under $10,000 a ton is not a price (null). */
  function quote(s) {
    var t = String(s == null ? '' : s).replace(/[$,\s]/g, '').replace(/\/?(ton|t)$/i, '');
    if (!/^\d*\.?\d+$/.test(t)) return null;
    var v = parseFloat(t);
    return v > 0 && v < 10000 ? v : null;
  }

  /* The main nutrient of a grade: the largest of N, P2O5 and K2O ('N' for AMS 21-0-0-24S). */
  function main(g) {
    if (!g) return null;
    var best = null;
    ['N', 'P', 'K'].forEach(function (k) { if (g[k] > 0 && (best === null || g[k] > g[best])) best = k; });
    return best;
  }

  /* A straight nitrogen product: N and nothing else (anhydrous, urea, UAN). Only these compete for
     "cheapest nitrogen": the N in MAP or DAP comes with phosphate, and in AMS or Thio-Sul with sulfur,
     that the reader also pays for. */
  function straightN(g) { return !!(g && g.N > 0 && !(g.P > 0) && !(g.K > 0) && !(g.S > 0)); }

  /* rows: FertSources.rows() output ({key, name, symbol, price, as_of, oldest, srcLabel}).
     quotes: {key: number} the reader typed. now (ms, optional): a co-op row whose oldest sheet is over
     STALE_DAYS old on that day (Central) is not a price here (Dec 6, 2026: one age rule with
     components/fert-pick.js; the table said "61 days old" on a price the page no longer counts).
     Returns one line per product: the seven main ones first (present even with no co-op price),
     then every other product with a grade. */
  function build(rows, quotes, now) {
    rows = Array.isArray(rows) ? rows : [];
    quotes = quotes || {};
    var byKey = {}, out = [];
    rows.forEach(function (r) {
      if (!r || !r.key || byKey[r.key]) return;
      var a = now != null ? age(r.oldest && r.oldest < r.as_of ? r.oldest : r.as_of, now) : null;
      if (a != null && a > STALE_DAYS) return;
      byKey[r.key] = r;
    });
    function line(key, name, symbol, r) {
      var g = grade(symbol);
      if (!g) return null;
      var coop = r && good(r.price) ? { price: r.price, as_of: r.as_of || null, label: r.srcLabel || '' } : null;
      var q = good(quotes[key]) ? quotes[key] : null;
      var price = q != null ? q : coop ? coop.price : null;
      var per = {};
      NUTS.forEach(function (k) { per[k] = perLb(price, g[k]); });
      return { key: key, name: name, symbol: symbol, grade: g, coop: coop, quote: q,
        used: q != null ? 'quote' : coop ? 'coop' : null, price: price, per: per };
    }
    MAIN.forEach(function (m) { var l = line(m.key, m.name, m.symbol, byKey[m.key]); if (l) out.push(l); });
    rows.forEach(function (r) {
      if (!r || !r.key || !byKey[r.key] || byKey[r.key] !== r || out.some(function (l) { return l.key === r.key; })) return;
      var l = line(r.key, r.name, r.symbol, r);
      if (l) out.push(l);
    });
    return out;
  }

  /* Straight N lines with a price, cheapest per lb of N first. best is null when none has a price. */
  function cheapestN(lines) {
    var ranked = (lines || []).filter(function (l) { return straightN(l.grade) && l.per.N != null; })
      .sort(function (a, b) { return a.per.N - b.per.N || a.name.localeCompare(b.name); });
    return { best: ranked[0] || null, ranked: ranked };
  }

  function cents(v) { return '$' + (Math.round(v * 100) / 100).toFixed(2); }
  function dollars(v) {
    var r = Math.round(v * 100) / 100;
    return '$' + (r % 1 === 0 ? r.toLocaleString('en-US') : r.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  }
  function whose(l, now) {
    if (l.used === 'quote') return 'your price';
    var n = old(l, now);
    return (l.coop.label || 'co-op price') + (n != null ? ', ' + n + ' days old' : '');
  }

  /* One nutrient cell's class, text and phone label (data-l). */
  function cell(l, k) {
    if (!(l.grade[k] > 0)) return { cls: 'na', text: 'n/a', lab: '' };
    if (l.per[k] == null) return { cls: 'na nq', text: 'no price', lab: '/' + UNIT[k] };
    return { cls: '', text: cents(l.per[k]), lab: '/' + UNIT[k] };
  }
  /* Whole calendar days from a posted date to the day of now in Central time (the day components/fert-pick.js
     and scripts/fetch_coop_fert.py count from); null without a date. */
  function age(asof, now) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(asof));
    if (!m || !isFinite(now)) return null;
    var t = new Date(now), d;
    try { d = t.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); } catch (e) { d = t.toISOString().slice(0, 10); }
    var b = d.split('-');
    return Math.round((Date.UTC(+b[0], +b[1] - 1, +b[2]) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 864e5);
  }
  var OLD_DAYS = 30, STALE_DAYS = 60;
  function old(l, now) { var n = l.used === 'coop' ? age(l.coop.as_of, now) : null; return n != null && n > OLD_DAYS ? n : null; }
  /* The price line under a product's name: the price it is priced at and whose it is, with its age once over 30 days. */
  function src(l, now) {
    if (l.used === 'quote') return dollars(l.price) + '/ton, your price';
    if (l.used === 'coop') { var n = old(l, now); return dollars(l.price) + '/ton, ' + (l.coop.label || 'co-op price') + (n != null ? ', ' + n + ' days old' : ''); }
    return 'No co-op price posted. Type yours.';
  }
  function srcCls(l, now) { return 'fpc-src fn-src' + (l.used === 'quote' ? ' fn-mine' : old(l, now) != null ? ' fpc-asof' : ''); }
  function cellHtml(l, k) {
    var c = cell(l, k);
    return '<td class="' + c.cls + '" data-n="' + k + '"' + (c.lab ? ' data-l="' + esc(c.lab) + '"' : '') + '>' + esc(c.text) + '</td>';
  }
  /* The table body. Inputs carry no value: a reader's price is theirs, never ours. */
  function rowsHtml(lines, now) {
    return lines.map(function (l) {
      return '<tr data-k="' + esc(l.key) + '"><td class="prod">' + esc(l.name) + ' <span class="gr">' + esc(l.symbol) + '</span>' +
        '<span class="' + srcCls(l, now) + '">' + esc(src(l, now)) + '</span></td>' +
        '<td class="fn-q"><input type="text" inputmode="decimal" autocomplete="off" class="fn-in" data-k="' + esc(l.key) +
        '" placeholder="Your $/ton" aria-label="Your price for ' + esc(l.name) + ', dollars a ton"></td>' +
        NUTS.map(function (k) { return cellHtml(l, k); }).join('') + '</tr>';
    }).join('');
  }

  /* The line under the table: the cheapest straight N per lb of N, then the rest in order. */
  function cheapHtml(lines, now) {
    var c = cheapestN(lines);
    if (!c.best) return '<p class="fn-none">No nitrogen product has a price here right now. Type a price per ton above to compare.</p>';
    var b = c.best;
    var head = '<p class="fn-best"><b>' + esc(b.name) + '</b> is the cheapest nitrogen per pound on these prices: <b>' +
      esc(cents(b.per.N)) + ' a lb of N</b> (' + esc(dollars(b.price)) + '/ton, ' + esc(whose(b, now)) + ').</p>';
    var rest = c.ranked.slice(1).map(function (l) {
      return '<li>' + esc(l.name) + ': ' + esc(cents(l.per.N)) + ' a lb of N, ' + esc(cents(l.per.N - b.per.N)) + ' more (' +
        esc(dollars(l.price)) + '/ton, ' + esc(whose(l, now)) + ')</li>';
    }).join('');
    var none = (lines || []).filter(function (l) { return straightN(l.grade) && l.per.N == null; }).map(function (l) { return l.name; });
    return head + (rest ? '<ol class="fn-rank">' + rest + '</ol>' : '') +
      (none.length ? '<p class="fn-miss">No price for ' + esc(none.join(', ')) + '. Type yours above to add it.</p>' : '');
  }

  /* Browser: draw into the page's table and keep it current as the reader types. */
  function mount(doc, rows, now) {
    now = isFinite(now) ? now : Date.now();
    var body = doc.getElementById('fert-nutrient-body'), cheap = doc.getElementById('fert-ncheap');
    if (!body) return null;
    var quotes = {}, lines = build(rows, quotes, now);
    body.innerHTML = rowsHtml(lines, now);
    if (cheap) cheap.innerHTML = cheapHtml(lines, now);
    function redraw() {
      lines = build(rows, quotes, now);
      lines.forEach(function (l) {
        var tr = body.querySelector('tr[data-k="' + l.key + '"]');
        if (!tr) return;
        var s = tr.querySelector('.fn-src');
        if (s) { s.textContent = src(l, now); s.className = srcCls(l, now); }
        NUTS.forEach(function (k) {
          var td = tr.querySelector('td[data-n="' + k + '"]'), c = cell(l, k);
          if (!td) return;
          td.className = c.cls; td.textContent = c.text;
          if (c.lab) td.setAttribute('data-l', c.lab); else td.removeAttribute('data-l');
        });
      });
      if (cheap) cheap.innerHTML = cheapHtml(lines, now);
    }
    body.addEventListener('input', function (e) {
      var t = e.target;
      if (!t || !t.classList || !t.classList.contains('fn-in')) return;
      var k = t.getAttribute('data-k'), v = quote(t.value);
      if (v != null) quotes[k] = v; else delete quotes[k];
      t.setAttribute('aria-invalid', t.value.trim() !== '' && v == null ? 'true' : 'false');
      redraw();
    });
    return { lines: function () { return lines; }, redraw: redraw };
  }

  return { MAIN: MAIN, grade: grade, perLb: perLb, quote: quote, main: main, straightN: straightN, build: build,
    cheapestN: cheapestN, cell: cell, src: src, age: age, STALE_DAYS: STALE_DAYS, rowsHtml: rowsHtml, cheapHtml: cheapHtml, mount: mount, cents: cents, dollars: dollars };
});
