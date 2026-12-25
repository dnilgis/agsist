/* components/fert-answer.js: the reader's state answer at the top of /fertilizer, and every state survey side by side
 * (Dec 15, 2026).
 *
 * 1. The answer (#fert-answer). When fewer than two co-ops have a posted price 60 days old or less, the USDA dealer
 *    survey for the reader's state leads (the state saved on this device, else Iowa; a state USDA does not survey takes
 *    the nearest report, named). One line first: the state's nitrogen price, its change in about a month and in a year,
 *    every figure dated. Under it one table: each product's average, its change since the report about a month back and
 *    since a year back, and the product cost an acre at the fertility bill's starting rates (180-bu corn). Then the
 *    nitrogen to corn price ratio on next December's corn. Co-op prices stay below, labelled as posted prices; nothing
 *    here is mixed into them. With two or more co-ops current, the section is hidden and the co-op cards lead.
 * 2. Every state survey (#fert-states): one table per product, one row per USDA report we read (newest report each, its
 *    date) and one row per state for current co-op posted prices. States are never mixed together.
 *
 * Figures are USDA's as printed (to the cent); a change compares the same survey, same product, same freight term.
 * The page bakes both sections from the files on disk (scripts/bake_fert_page.mjs) with this same code; the answer
 * redraws live for a reader whose saved state is not Iowa, and when the reader picks another state.
 * Tests: test/fert-answer.test.mjs. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.AgFertAnswer = api; if (root.document) api.start(root); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var NAMES = {};
  ('AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|FL Florida|GA Georgia|HI Hawaii|' +
    'ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|' +
    'MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|' +
    'NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|' +
    'TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming')
    .split('|').forEach(function (s) { NAMES[s.slice(0, 2)] = s.slice(3); });
  /* the products a farmer prices, in this order; grade N-P-K */
  var PRODUCTS = [['anhydrous', 'Anhydrous', [82, 0, 0]], ['urea', 'Urea', [46, 0, 0]], ['uan28', 'UAN 28%', [28, 0, 0]],
    ['uan32', 'UAN 32%', [32, 0, 0]], ['dap', 'DAP', [18, 46, 0]], ['map', 'MAP', [11, 52, 0]], ['potash', 'Potash', [0, 0, 60]]];
  /* nitrogen products in the order the one line and the ratio pick from */
  var N_ORDER = ['anhydrous', 'urea', 'uan32', 'uan28'];
  /* the fertility bill's starting rates on this page (180-bu corn: 0.9 lb N, 0.38 lb P2O5, 0.29 lb K2O a bushel; the
     removal figures are UW Extension A2809 Table 4.2), so the per-acre column and the bill start from the same numbers */
  var YIELD = 180, RATE = { N: Math.round(0.9 * YIELD * 10) / 10, P: Math.round(0.38 * YIELD * 10) / 10, K: Math.round(0.29 * YIELD * 10) / 10 };
  var MIN_COOPS = 2, STALE_DAYS = 60, MONTH_MIN = 21, MONTH_MAX = 45;

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function isDay(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function num(v) { return typeof v === 'number' && isFinite(v) && v > 0; }
  function dayN(s) { return Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5; }
  function days(a, b) { return isDay(a) && isDay(b) ? Math.round(dayN(b) - dayN(a)) : null; }
  function md(s, year) { return MON[+s.slice(5, 7) - 1] + ' ' + (+s.slice(8, 10)) + (year ? ', ' + s.slice(0, 4) : ''); }
  function money(v) { return '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function dollars(v) { return '$' + Math.round(v).toLocaleString('en-US'); }
  function low(v) { return Number.isInteger(v) ? '$' + v.toLocaleString('en-US') : money(v); }
  function r2(v) { return Math.round(v * 100) / 100; }
  function andList(xs) { return xs.length < 3 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }
  function ctToday(now) {
    var t = now == null ? new Date() : new Date(now);
    try { return t.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); } catch (e) { return t.toISOString().slice(0, 10); }
  }

  /* Current co-op sheets, the rule components/fert-pick.js sheets() uses: a co-op's first row per product with a cash
     price, dated, not stale or flagged, stale_days (60) old or less on today. {ids, rows: [{id, st, key, price, date}]} */
  function coopRows(doc, today) {
    var stale = (doc && doc.stale_days) || STALE_DAYS, ids = [], rows = [];
    ((doc && doc.coops) || []).forEach(function (c) {
      var seen = {};
      (c && c.rows || []).forEach(function (r) {
        var k = r && r.product;
        if (!k || seen[k] || !num(r.cash) || !isDay(r.date) || r.stale || (r.flags && r.flags.length)) return;
        var a = days(r.date, today);
        if (a != null && (a > stale || a < 0)) return;
        seen[k] = 1;
        if (ids.indexOf(c.id) < 0) ids.push(c.id);
        rows.push({ id: c.id, st: String(c.state || '').toUpperCase(), key: k, price: r.cash, date: r.date });
      });
    });
    return { ids: ids, rows: rows };
  }

  /* The report for state st from data/fert-prices/index.json: its own, else the nearest named in the index. */
  function pick(idx, st) {
    var n = idx && idx.nearest && idx.nearest[st];
    if (n && n.id) return { id: String(n.id), own: !!n.own };
    var rs = (idx && idx.reports) || [];
    for (var i = 0; i < rs.length; i++) if (rs[i] && rs[i].id && (rs[i].states || []).indexOf(st) >= 0) return { id: String(rs[i].id), own: true };
    return null;
  }

  function product(rep, key) {
    var ps = (rep && rep.products) || [];
    for (var i = 0; i < ps.length; i++) if (ps[i] && ps[i].key === key && num(ps[i].avg)) return ps[i];
    return null;
  }

  /* The same survey about a month back: the newest earlier report 21 to 45 days before this one that priced the product
     with the same freight term and unit. {published, avg, change} or null. */
  function monthBack(rep, p) {
    if (!rep || !p || !isDay(rep.published) || !Array.isArray(rep.reports)) return null;
    var best = null;
    rep.reports.forEach(function (r) {
      var it = r && r.items && r.items[p.key], a = r && days(r.published, rep.published);
      if (!it || a == null || a < MONTH_MIN || a > MONTH_MAX || !num(it.avg)) return;
      if ((it.freight || '') !== (p.freight || '') || (it.unit || '') !== (p.unit || '')) return;
      if (!best || r.published > best.published) best = { published: r.published, avg: it.avg };
    });
    if (best) best.change = r2(p.avg - best.avg);
    return best;
  }
  function yearBack(p) {
    return p && p.year && isDay(p.year.published) && num(p.year.avg) && typeof p.year.change === 'number'
      ? { published: p.year.published, avg: p.year.avg, change: r2(p.year.change) } : null;
  }

  /* '+$21.65', '-$4.00', 'no change' */
  function chg(c) { return c === 0 ? 'no change' : (c > 0 ? '+' : '-') + money(c); }
  function chgWords(c) { return c === 0 ? 'no change' : (c > 0 ? 'up ' : 'down ') + money(c); }
  /* a change cell; the date shows under it unless the column head already names that date (same) */
  function cell(b, yr, same) {
    if (!b) return '<td class="usda-c usda-na">no report then</td>';
    var cls = b.change > 0 ? 'up' : b.change < 0 ? 'dn' : 'eq';
    return '<td class="usda-c ' + cls + '">' + esc(chg(b.change)) + (same && b.published === same ? '' : '<span class="usda-was">since ' + esc(md(b.published, !!yr)) + '</span>') + '</td>';
  }

  /* the month and year changes stacked in one cell (the every-state tables, narrow on a phone) */
  function chgCell(mb, yb) {
    function ln(b, yr) {
      if (!b) return '<span class="fs-c usda-na">' + (yr ? 'no report a year back' : 'no report a month back') + '</span>';
      var cls = b.change > 0 ? 'up' : b.change < 0 ? 'dn' : 'eq';
      return '<span class="fs-c ' + cls + '">' + esc(chg(b.change)) + ' <span class="fs-since">since ' + esc(md(b.published, yr)) + '</span></span>';
    }
    return '<td class="fs-cc">' + ln(mb, false) + ln(yb, true) + '</td>';
  }

  /* Product cost an acre at the bill's starting rates: the product's main nutrient only (MAP and DAP on phosphate). */
  function perAcre(key, avg) {
    var g = null;
    PRODUCTS.forEach(function (x) { if (x[0] === key) g = x[2]; });
    if (!g || !num(avg)) return null;
    var lb = g[0] > g[1] && g[0] > g[2] ? RATE.N / (2000 * g[0] / 100) : g[1] > 0 ? RATE.P / (2000 * g[1] / 100) : RATE.K / (2000 * g[2] / 100);
    return r2(lb * avg);
  }
  function perLbN(key, avg) {
    var g = null;
    PRODUCTS.forEach(function (x) { if (x[0] === key) g = x[2]; });
    return g && g[0] > 0 && num(avg) ? avg / (2000 * g[0] / 100) : null;
  }

  /* Next December corn from data/prices.json quotes: the dated contract dies the 15th of December (the roll
     scripts/contract_calendar.py and the page's ratio line use), so from Dec 15 next year's December is the one.
     {px, label, date, kind} or null. */
  function decCorn(q, today) {
    if (!q || !isDay(today)) return null;
    var y = +today.slice(0, 4), m = +today.slice(5, 7), d = +today.slice(8, 10), dec = (m === 12 && d >= 15) ? y + 1 : y;
    var yy = String(dec).slice(2), tk = function (x) { var mm = x && /^ZCZ(\d{2})\b/.exec(String(x.ticker || '')); return mm ? mm[1] : null; };
    var dk = q['corn-dec' + yy], al = q['corn-dec'], cn = null;
    if (dk && dk.close != null && (tk(dk) === yy || !dk.ticker)) cn = dk; else if (al && al.close != null && tk(al) === yy) cn = al;
    if (!cn) return null;
    var px = parseFloat(cn.close);
    if (!(px > 0)) return null;
    if (px > 50) px = px / 100;
    var dt = isDay(String(cn.close_date || '').slice(0, 10)) ? String(cn.close_date).slice(0, 10) : null;
    if (!dt) return null;
    return { px: px, label: "Dec '" + yy + ' corn futures', date: dt, kind: cn.close_kind === 'settle' ? 'settle' : snapWords(cn) || 'latest trade' };
  }
  /* CME DS-45 (owner option a, Dec 21, 2026): a trade price is the hourly snapshot taken at HH:05 CT
     (prices.json snapshot_at), named with its hour: "hourly snapshot at 1:05 pm CT". '' without one. */
  function snapWords(q) {
    var t = q && q.close_kind === 'last' && q.snapshot_at ? new Date(q.snapshot_at) : null;
    if (!t || isNaN(t)) return '';
    try {
      var o = {};
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(t).forEach(function (x) { o[x.type] = x.value; });
      var h = +o.hour % 24;
      return 'hourly snapshot at ' + ((h % 12) || 12) + ':' + o.minute + (h < 12 ? ' am' : ' pm') + ' CT';
    } catch (e) { return ''; }
  }

  function where(rep, st, pk) {
    return pk && pk.own ? (NAMES[st] || rep.region) : (NAMES[st] || st) + ' (nearest USDA survey: ' + rep.region + ')';
  }
  function coopLine(cr, st) {
    var n = cr.ids.length;
    if (!n) return 'No co-op has posted a fertilizer price in the last ' + STALE_DAYS + ' days.';
    var sts = [], ds = [];
    cr.rows.forEach(function (r) { if (sts.indexOf(r.st) < 0) sts.push(r.st); ds.push(r.date); });
    ds.sort();
    var names = sts.sort().map(function (s) { return NAMES[s] || s; });
    return 'Only one ' + andList(names) + ' co-op has a price from the last ' + STALE_DAYS + ' days (newest ' + md(ds[ds.length - 1], true) +
      '). Its prices are below, as the co-op lists them.';
  }

  /* The answer for state st. o = {coops, idx, rep, st, today, quotes}. {lead, html}: lead true when the USDA survey
     leads (fewer than two co-ops current and a report 60 days old or less); html is the section's inside ('' to hide). */
  function answer(o) {
    var st = o.st && NAMES[o.st] ? o.st : 'IA', today = o.today, cr = coopRows(o.coops, today);
    if (cr.ids.length >= MIN_COOPS) return { lead: false, html: '', st: st };
    var pk = pick(o.idx, st), rep = o.rep;
    var picker = stateSelect(st);
    if (!pk) return { lead: false, st: st, html: '<p class="fa-one">USDA has no fertilizer dealer survey for ' + esc(NAMES[st]) + ' or a state near it.</p>' + picker };
    if (!rep || String(rep.id) !== pk.id || !isDay(rep.published)) return { lead: false, st: st, html: '' };
    var age = days(rep.published, today);
    var wh = where(rep, st, pk);
    if (age == null || age < 0 || age > STALE_DAYS)
      return { lead: false, st: st, html: '<p class="fa-one">The newest USDA dealer survey for ' + esc(wh) + ' is from ' + esc(md(rep.published, true)) +
        ', over ' + STALE_DAYS + ' days old, so it does not lead here.</p>' + picker };
    var rows = [], first = null, month = null, year = null;
    PRODUCTS.forEach(function (x) {
      var p = product(rep, x[0]);
      if (!p) return;
      var mb = monthBack(rep, p), yb = yearBack(p), pa = perAcre(x[0], p.avg);
      if (!month && mb) month = mb.published;
      if (!year && yb) year = yb.published;
      rows.push({ key: x[0], label: x[1], p: p, mb: mb, yb: yb, pa: pa });
    });
    if (!rows.length) return { lead: false, st: st, html: '' };
    N_ORDER.forEach(function (k) { if (!first) rows.forEach(function (r) { if (!first && r.key === k) first = r; }); });
    if (!first) first = rows[0];
    var one = esc(wh) + ' ' + esc(inText(first)) +
      ': <b>' + esc(money(first.p.avg)) + '</b> a ton on ' + esc(md(rep.published, false)) +
      (first.mb ? ', ' + esc(chgWords(first.mb.change)) + ' since ' + esc(md(first.mb.published, false)) : '') +
      (first.yb ? ', ' + esc(chgWords(first.yb.change)) + ' on the year' : '') + '.';
    var body = rows.map(function (r) {
      return '<tr><th scope="row">' + esc(r.label) + '</th><td class="usda-v"><b>' + esc(money(r.p.avg)) + '</b></td>' +
        cell(r.mb, false, month) + cell(r.yb, true, year) + '<td class="fa-pa">' + (r.pa != null ? esc(dollars(r.pa)) : 'n/a') + '</td></tr>';
    }).join('');
    var head = '<tr><th scope="col">Product</th><th scope="col">Average a ton</th><th scope="col">Since ' + esc(month ? md(month, false) : 'a month back') +
      '</th><th scope="col">Since ' + esc(year ? md(year, true) : 'a year back') + '</th><th scope="col">Per acre</th></tr>';
    var coopHave = {};
    cr.rows.forEach(function (r) { coopHave[r.key] = 1; });
    var ratio = '', nr = null;
    N_ORDER.forEach(function (k) { if (!nr) rows.forEach(function (r) { if (!nr && r.key === k) nr = r; }); });
    var corn = o.quotes ? decCorn(o.quotes, today) : null;
    if (nr && corn) {
      var lbN = perLbN(nr.key, nr.p.avg), rt = lbN / corn.px;
      ratio = '<p class="fa-r">Nitrogen to corn: ' + esc(inText(nr)) + ' at ' + esc(money(lbN)) + ' a pound of nitrogen. ' +
        esc(corn.label) + ' at ' + esc(money(corn.px)) + ' a bushel (' + esc(corn.kind) + ', ' + esc(md(corn.date, true)) + '). Ratio: <b>' + rt.toFixed(3) +
        '</b>. A ton of ' + esc(inText(nr)) + ' costs about ' + Math.round(nr.p.avg / corn.px).toLocaleString('en-US') +
        ' bushels. The higher the ratio, the dearer nitrogen is against corn.</p>';
    }
    var states = (rep.states || []).map(function (s) { return NAMES[s] || s; });
    var html = '<p class="fa-one">' + one + '</p>' +
      '<p class="fa-why">USDA dealer survey: asking prices dealers gave USDA for ' + esc(andList(states.length ? states : [rep.region])) +
      ', newest report ' + esc(md(rep.published, true)) + '. ' + esc(coopLine(cr, st)) + '</p>' +
      '<div class="usda-tw"><table class="usda-t fa-t"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>' + ratio +
      '<p class="fa-src">Source: ' + esc(rep.credit || rep.source || 'USDA AMS') + '. Changes compare the same survey, product and freight term. Per acre is product only, for ' + YIELD +
      ' bushel corn at the fertility bill&rsquo;s starting rates below. Those are ' + Math.round(RATE.N) + ' lb N, ' + Math.round(RATE.P) +
      ' lb P&#x2082;O&#x2085; and ' + Math.round(RATE.K) + ' lb K&#x2082;O an acre. Each product is priced on its main nutrient. Not a rate recommendation.</p>' + picker;
    return { lead: true, st: st, html: html, id: pk.id };
  }

  /* a product's name inside a sentence: anhydrous, urea, UAN 32%, MAP */
  function inText(r) { return /^[A-Z]{2}/.test(r.label) ? r.label : r.label.toLowerCase(); }

  function stateSelect(st) {
    var opts = Object.keys(NAMES).sort(function (a, b) { return NAMES[a] < NAMES[b] ? -1 : 1; }).map(function (s) {
      return '<option value="' + s + '"' + (s === st ? ' selected' : '') + '>' + esc(NAMES[s]) + '</option>';
    }).join('');
    return '<p class="fa-pick"><label for="fa-st">Another state</label> <select id="fa-st">' + opts + '</select></p>';
  }

  /* Every state survey, one table per product. reps: the report files listed in idx (newest each); co-op rows per state
     from the co-op file. Lowest average first. '' when nothing to show. */
  function national(idx, reps, coops, today) {
    var cr = coopRows(coops, today), out = [];
    var list = ((idx && idx.reports) || []).map(function (r) { return r && reps[String(r.id)]; }).filter(function (d) { return d && isDay(d.published); });
    PRODUCTS.forEach(function (x) {
      var rows = [];
      list.forEach(function (d) {
        var p = product(d, x[0]);
        if (!p) return;
        var sts = (d.states || []).map(function (s) { return NAMES[s] || s; });
        var age = days(d.published, today);
        rows.push({ v: p.avg, html: '<tr' + (age != null && age > STALE_DAYS ? ' class="fs-old"' : '') + '><th scope="row">' + esc(d.region) +
          (sts.length > 1 || sts[0] !== d.region ? '<span class="usda-r">' + esc(andList(sts)) + '</span>' : '') +
          '<span class="usda-r">USDA survey, ' + esc(md(d.published, true)) + '</span></th>' +
          '<td class="usda-v"><b>' + esc(money(p.avg)) + '</b><span class="usda-r">' + esc(p.thin ? 'one price' : low(p.low) + ' to ' + low(p.high)) + '</span></td>' +
          chgCell(monthBack(d, p), yearBack(p)) + '</tr>' });
      });
      var bySt = {};
      cr.rows.forEach(function (r) { if (r.key === x[0]) (bySt[r.st] = bySt[r.st] || []).push(r); });
      Object.keys(bySt).sort().forEach(function (s) {
        var rs = bySt[s], ps = rs.map(function (r) { return r.price; }).sort(function (a, b) { return a - b; }), n = ps.length;
        var v = n % 2 ? ps[(n - 1) / 2] : r2((ps[n / 2 - 1] + ps[n / 2]) / 2), ds = rs.map(function (r) { return r.date; }).sort();
        var when = ds[0] === ds[n - 1] ? md(ds[0], true) : md(ds[0], false) + ' to ' + md(ds[n - 1], true);
        rows.push({ v: v, html: '<tr class="fs-coop"><th scope="row">' + esc(NAMES[s] || s) + '<span class="usda-r">' +
          (n === 1 ? 'one co-op&rsquo;s cash price' : 'midpoint of ' + n + ' co-ops&rsquo; cash prices') +
          ', ' + esc(when) + '</span></th><td class="usda-v"><b>' + esc(money(v)) + '</b>' +
          (n > 1 ? '<span class="usda-r">' + esc(low(ps[0]) + ' to ' + low(ps[n - 1])) + '</span>' : '') + '</td>' +
          '<td class="usda-c usda-na">co-op price, no survey history</td></tr>' });
      });
      if (!rows.length) return;
      rows.sort(function (a, b) { return a.v - b.v; });
      out.push('<details class="fs-p"' + (x[0] === 'anhydrous' ? ' open' : '') + '><summary>' + esc(x[1]) + ' <span class="fs-n">' + rows.length +
        (rows.length === 1 ? ' source' : ' sources') + '</span></summary><div class="usda-tw"><table class="usda-t fs-t"><thead><tr><th scope="col">Where</th>' +
        '<th scope="col">Average a ton</th><th scope="col">Change</th></tr></thead><tbody>' +
        rows.map(function (r) { return r.html; }).join('') + '</tbody></table></div></details>');
    });
    if (!out.length) return '';
    return '<h2 class="fert-related-title" id="fs-h">Every state survey, side by side</h2>' +
      '<p class="usda-lede">The newest USDA dealer survey from each region we read, and each state&rsquo;s current co-op cash prices. One table per ' +
      'product, lowest first. Each row is one source with its own date; states are never mixed together. USDA figures are dealer asking ' +
      'prices, F.O.B., as USDA printed them, shown to compare. As of ' + esc(md(today, true)) + '.</p>' + out.join('');
  }

  /* Browser: the baked answer is Iowa's; a saved state (or a pick) redraws it from the same files. */
  function start(w) {
    var doc = w.document, box = doc.getElementById('fert-answer');
    if (!box) return;
    var P = w.AgFertPick, st0 = (P && P.visitorState && P.visitorState()) || 'IA', FC = w.FertCoops;
    var today = FC && FC.ctToday ? FC.ctToday() : ctToday();
    function getJ(u) { return w.fetch(u).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); }
    var co = getJ('/data/fertilizer-coops.json'), idx = getJ('/data/fert-prices/index.json'), pr = getJ('/data/prices.json'), seq = 0;
    function draw(st) {
      var n = ++seq;
      return idx.then(function (x) {
        var pk = pick(x, st);
        return Promise.all([co, x, pk ? getJ('/data/fert-prices/' + pk.id + '.json') : null, pr]);
      }).then(function (a) {
        if (n !== seq || !a[0]) return;
        var A = answer({ coops: a[0], idx: a[1], rep: a[2], st: st, today: today, quotes: a[3] && a[3].quotes });
        if (!A.html) { box.hidden = true; box.innerHTML = ''; box.classList.remove('fa-on'); return; }
        box.innerHTML = A.html; box.hidden = false;
        box.classList.toggle('fa-on', !!A.lead);
        var sel = doc.getElementById('fa-st');
        if (sel) sel.addEventListener('change', function () { draw(sel.value); });
      });
    }
    var sel0 = doc.getElementById('fa-st');
    if (sel0) sel0.addEventListener('change', function () { draw(sel0.value); });
    /* redraw on load only when it can differ from the bake: another state, or the reader's own day */
    var first = draw(st0);
    /* a link to #usda-<state> waits on this first draw before it lands (fertilizer.html fert-hold, components/fert-usda.js) */
    if (w.AgFertWait && w.AgFertWait.push) w.AgFertWait.push(first);
  }

  return { answer: answer, national: national, coopRows: coopRows, monthBack: monthBack, yearBack: yearBack, perAcre: perAcre, perLbN: perLbN,
    decCorn: decCorn, pick: pick, ctToday: ctToday, MIN_COOPS: MIN_COOPS, RATE: RATE, start: start, NAMES: NAMES };
});
