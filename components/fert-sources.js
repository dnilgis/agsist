/* components/fert-sources.js -- the price rows on /fertilizer.
 *
 * data/fertilizer-prices.json (scripts/build_fert_prices.py) is the one list
 * every page prices from: the middle cash price of the co-ops the owner sent that
 * post each product, and nothing else (2026-10-15). This file only turns
 * its rows into the calculator's rows and writes the note under the
 * cheapest box. Until 2026-10-15 a hand-typed dealer sheet was merged here;
 * until 2026-10-16 it also drew a USDA AMS Illinois box. Both are gone.
 *
 * RULES
 *   * Until the file exists and holds at least one real price, nothing is
 *     drawn from it.
 *   * Every row names its co-ops, region and date.
 *   * A price is never moved to a date it was not posted on.
 */
(function (root) {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function shortDate(iso, withYear) {
    if (!isDate(iso)) return '';
    var p = iso.split('-');
    return MON[+p[1] - 1] + ' ' + (+p[2]) + (withYear ? ', ' + p[0] : '');
  }
  function good(x) { return typeof x === 'number' && isFinite(x) && x > 0; }

  /* Whole calendar days from iso to today (both YYYY-MM-DD); null without both. */
  function days(iso, today) {
    if (!isDate(iso) || !isDate(today)) return null;
    var a = iso.split('-'), b = today.split('-');
    return Math.round((Date.UTC(+b[0], +b[1] - 1, +b[2]) - Date.UTC(+a[0], +a[1] - 1, +a[2])) / 864e5);
  }
  var STALE_DAYS = 60;   // scripts/fetch_coop_fert.py STALE_DAYS, components/fert-pick.js, components/fert-coops.js

  /* data/fertilizer-prices.json -> [{name, symbol, price, as_of, oldest, src, srcLabel}]
     in the file's order. A row without a real price or date is left out, and so is a row whose oldest sheet
     is over 60 days old on today (Dec 6, 2026: one age rule, counted from the reader's day; the file is
     written on weekdays only). today missing: the file's own build day, else no age check. */
  function rows(prices, today) {
    var t = isDate(today) ? today : String((prices && prices.generated) || '').slice(0, 10);
    return ((prices && prices.prices) || []).filter(function (p) {
      if (!(p && p.name && p.symbol && good(p.price) && isDate(p.as_of))) return false;
      var a = days(isDate(p.oldest) && p.oldest < p.as_of ? p.oldest : p.as_of, t);
      return a == null || a <= STALE_DAYS;
    }).map(function (p) {
      return { key: p.key, name: p.name, symbol: p.symbol, price: p.price, as_of: p.as_of,
        oldest: isDate(p.oldest) && p.oldest < p.as_of ? p.oldest : p.as_of, src: p.src, region: p.region || null,
        srcLabel: p.src_label || shortDate(p.as_of) };
    });
  }

  /* The price list from the co-op file itself, as it stands on the reader's day (FertCoops.valid(doc, today)),
     in data/fertilizer-prices.json's shape and with scripts/build_fert_prices.py build()'s rules and labels, so
     the cards, the lede and every price below them rest on the same rows (Dec 6, 2026 audit A2). */
  var ORDER = [['urea', 'Urea'], ['anhydrous', 'Anhydrous ammonia'], ['uan28', 'UAN 28%'], ['uan32', 'UAN 32%'], ['dap', 'DAP'],
    ['map', 'MAP'], ['potash', 'Potash'], ['ams', 'AMS'], ['10-34-0', '10-34-0'], ['thiosul', 'Thio-Sul']];
  var STATES = { IA: 'Iowa', IL: 'Illinois', IN: 'Indiana', KS: 'Kansas', MN: 'Minnesota', MO: 'Missouri', ND: 'North Dakota', NE: 'Nebraska',
    OK: 'Oklahoma', SD: 'South Dakota', TX: 'Texas', CO: 'Colorado', WI: 'Wisconsin' };
  function span(lo, hi) {
    if (!isDate(lo) || lo > hi) lo = hi;
    if (lo === hi) return shortDate(hi, true);
    return lo.slice(0, 4) === hi.slice(0, 4) ? shortDate(lo) + ' to ' + shortDate(hi, true) : shortDate(lo, true) + ' to ' + shortDate(hi, true);
  }
  function fromCoops(d) {
    if (!d || !Array.isArray(d.summary) || !Array.isArray(d.coops)) return null;
    var by = {}, sum = {}, out = [];
    d.coops.forEach(function (c) { if (c && c.id) by[c.id] = c; });
    d.summary.forEach(function (p) { if (p && p.key) sum[p.key] = p; });
    ORDER.forEach(function (o) {
      var p = sum[o[0]];
      if (!p || !isDate(p.newest) || !p.n) return;
      var n = p.n, price = n >= 2 ? (p.median != null ? p.median : Math.round((p.low + p.high) / 2 * 100) / 100) : p.low;
      var sts = [];
      (p.coops || []).forEach(function (id) { var st = (by[id] || {}).state || '?'; if (sts.indexOf(st) < 0) sts.push(st); });
      var names = sts.sort().map(function (st) { return STATES[st] || st; });
      var reg = names.length === 1 ? names[0] : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
      var lo = isDate(p.oldest) ? p.oldest : p.newest, label = n === 1
        ? ((by[(p.coops || [])[0]] || {}).name || 'one co-op') + ', ' + reg + ', posted ' + span(lo, p.newest)
        : reg + ' co-ops, ' + (n === 2 ? 'average' : 'middle') + ' of ' + n + ', posted ' + span(lo, p.newest);
      out.push({ key: o[0], name: o[1], symbol: p.symbol, price: price, unit: '$/ton', as_of: p.newest, oldest: lo, src: 'coop', n: n,
        low: p.low, high: p.high, region: reg, src_label: label });
    });
    return { prices: out, generated: d.today || d.generated };
  }

  /* The note under "Cheapest of the products priced here". */
  function coverNote(prices, today) {
    var r = rows(prices, today);
    if (!r.length) return 'No product has a live price right now.';
    function list(xs) { return xs.length < 3 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }
    var groups = {}, order = [];
    r.forEach(function (x) {
      var g = (x.region || 'Co-op') + ' co-ops\u2019 middle cash price';   // set as textContent: a real apostrophe, not an entity (2026-10-16)
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(x.name);
    });
    return order.map(function (g) { return list(groups[g]) + ': ' + g + '.'; }).join(' ') +
      ' Each price names its co-ops, region and date.';
  }

  var api = { rows: rows, fromCoops: fromCoops, coverNote: coverNote, shortDate: shortDate, days: days, STALE_DAYS: STALE_DAYS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FertSources = api;
})(typeof window !== 'undefined' ? window : this);
