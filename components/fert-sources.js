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
        srcLabel: p.src_label || p.srcLabel || shortDate(p.as_of) };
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
        low: p.low, high: p.high, region: reg, coops: (p.coops || []).slice(), src_label: label });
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
      var g = x.src === 'usda' ? 'USDA dealer survey, ' + (x.region || '') + ', not a co-op price'
        : (x.region || 'Co-op') + ' co-ops\u2019 middle cash price';   // set as textContent: a real apostrophe, not an entity (2026-10-16)
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(x.name);
    });
    return order.map(function (g) { return list(groups[g]) + ': ' + g + '.'; }).join(' ') +
      (r.some(function (x) { return x.src === 'usda'; }) ? ' Each price names its source and date.' : ' Each price names its co-ops, region and date.');
  }

  /* Dec 6, 2026: when no co-op price for a product is 60 days old or less, the USDA dealer survey price for
     the reader's state leads, in a labelled box, and the calculators may use it only with that label. These helpers
     only shape a report the page already read; they read no file. A state with no report of its own takes the nearest
     region USDA reports (the report index's own "nearest" table), named as such. */
  var ALL = {};
  ('AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|' +
    'ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|' +
    'MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|' +
    'ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|' +
    'UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming').split('|').forEach(function (x) { ALL[x.slice(0, 2)] = x.slice(3); });
  var SHORT = { anhydrous: 'Anhydrous', urea: 'urea', uan28: 'UAN 28%', uan32: 'UAN 32%', dap: 'DAP', map: 'MAP', potash: 'potash', ams: 'AMS',
    '10-34-0': '10-34-0', thiosul: 'Thio-Sul' };
  var SYM = { urea: '46-0-0', anhydrous: '82-0-0', uan28: '28-0-0', uan32: '32-0-0', dap: '18-46-0', map: '11-52-0', potash: '0-0-60',
    ams: '21-0-0-24S', '10-34-0': '10-34-0', thiosul: '12-0-0-26S' };
  /* {id, own, st} of the report for state st from the report index; null when USDA reports nothing near it. */
  function usdaPick(idx, st) {
    st = String(st || '').toUpperCase();
    var n = idx && idx.nearest && idx.nearest[st];
    if (n && n.id) return { id: String(n.id), own: !!n.own, st: st };
    var rs = (idx && idx.reports) || [];
    for (var i = 0; i < rs.length; i++) if (rs[i] && rs[i].id && (rs[i].states || []).indexOf(st) >= 0) return { id: String(rs[i].id), own: true, st: st };
    return null;
  }
  /* Price rows (the shape rows() returns) from one USDA report, for the product keys given (those with no current co-op
     price), each labelled "USDA dealer survey, <region>, <date>". None when the report is over 60 days old on today. */
  function usdaRows(rep, keys, pick, today) {
    if (!rep || !isDate(rep.published) || !Array.isArray(rep.products) || !pick) return [];
    var a = days(rep.published, isDate(today) ? today : rep.published);
    if (a == null || a < 0 || a > STALE_DAYS) return [];
    var where = rep.region + (pick.own || !ALL[pick.st] ? '' : ' (nearest report to ' + ALL[pick.st] + ')');
    var label = 'USDA dealer survey, ' + where + ', ' + shortDate(rep.published, true), out = [];
    ORDER.forEach(function (o) {
      if ((keys || []).indexOf(o[0]) < 0) return;
      var p = rep.products.filter(function (x) { return x && (x.key === o[0] || (o[0] === 'thiosul' && x.key === 'ats')) && good(x.avg); })[0];
      if (p) out.push({ key: o[0], name: o[1], symbol: SYM[o[0]], price: p.avg, as_of: rep.published, oldest: rep.published, src: 'usda',
        region: rep.region, where: where, srcLabel: label });
    });
    return out;
  }
  /* The box above the co-op cards (Dec 6, 2026): two short heading lines, "USDA dealer survey, Nov 27" and the
     region ("Oklahoma (nearest report to Kansas)"), then one product a line in this order, whole dollars a ton, at most these
     six, then one short line. No link to the report (no links to data sources). partial: some co-op prices are current.
     '' when none of the six has a row (the other products still reach the calculators, labelled). */
  var BOX = [['anhydrous', 'Anhydrous'], ['urea', 'Urea'], ['uan32', 'UAN 32%'], ['map', 'MAP'], ['dap', 'DAP'], ['potash', 'Potash']];
  function usdaLead(us, partial) {
    var by = {}, li = [];
    (us || []).forEach(function (r) { by[r.key] = r; });
    BOX.forEach(function (b) { var r = by[b[0]]; if (r) li.push('<li>' + esc(b[1]) + ' <b>$' + Math.round(r.price).toLocaleString('en-US') + '</b> a ton</li>'); });
    if (!li.length) return '';
    var r0 = us[0];
    return '<p class="fl-h">USDA dealer survey, ' + esc(shortDate(r0.as_of)) + '<br>' + esc(r0.where || r0.region || '') + '</p>' +
      '<ul class="fl-l">' + li.join('') + '</ul>' +
      '<p class="fl-s">No co-op has posted a price' + (partial ? ' for ' + (li.length === 1 ? 'it' : 'these') : '') + ' in the last ' + STALE_DAYS + ' days.</p>';
  }

  /* The whole lead for a page: coopRows are the current co-op rows (rows() output); idx the report index; rep the report
     usdaPick chose (or null); st the reader's state. {rows, html}: the labelled USDA rows for the products with no current
     co-op price, and the box. One function for the page and the bake (scripts/bake_fert_page.mjs), so they match. */
  function lead(coopRows, idx, rep, st, today) {
    var have = {};
    (coopRows || []).forEach(function (r) { have[r.key] = 1; });
    var miss = ORDER.map(function (o) { return o[0]; }).filter(function (k) { return !have[k]; });
    var pk = miss.length ? usdaPick(idx, st) : null;
    var us = pk && rep && String(rep.id) === pk.id ? usdaRows(rep, miss, pk, today) : [];
    return { rows: us, html: usdaLead(us, (coopRows || []).length > 0), pick: pk };
  }

  /* Dec 6, 2026 (benchmark seat C): the one chooser for every price box on /fertilizer. The page's own rows, the Your area
     box (components/near-coop.js) and the hero line all call this with the same files, so the page shows one anhydrous
     price and one N:corn ratio. FC is components/fert-coops.js; co the co-op file; prices the shared price list (used only
     when the co-op file does not load); idx and rep the USDA report index and the report usdaPick chose for st; today the
     reader's day (Central). {coop, usda, rows, html, pick}: rows is coop then usda, each row labelled with its source. */
  function current(FC, co, prices, idx, rep, st, today) {
    var v = co && FC ? FC.valid(co, today) : null;
    var cur = v ? fromCoops(v) : (co && FC && FC.empty(co, today)) ? { prices: [], generated: today } : (prices && prices.prices) ? prices : null;
    if (!cur) return null;
    var coop = rows(cur, today), pk = idx ? lead(coop, idx, null, st, today).pick : null;
    var L = pk && rep && String(rep.id || pk.id) === pk.id ? lead(coop, idx, rep, st, today) : { rows: [], html: '' };
    return { doc: cur, coop: coop, usda: L.rows, rows: coop.concat(L.rows), html: L.html, pick: pk };
  }

  var api = { rows: rows, lead: lead, current: current, usdaPick: usdaPick, usdaRows: usdaRows, usdaLead: usdaLead, ORDER: ORDER, fromCoops: fromCoops, coverNote: coverNote, shortDate: shortDate, days: days, STALE_DAYS: STALE_DAYS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FertSources = api;
})(typeof window !== 'undefined' ? window : this);
