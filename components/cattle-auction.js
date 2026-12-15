/* AGSIST feeder cattle sale barn prices (cattle-auction-prices.html).
 *
 * Reads data/cattle-auction.json, written by scripts/fetch_cattle_auction.py
 * from USDA AMS auction reports. Shows the barns nearest a ZIP (or one state),
 * each with its latest USDA-reported sale by 100 lb class: head, weighted
 * average $/cwt, range, $/head, and the change from that barn's prior sale.
 *
 * Barns USDA does not report (`own` in the data file: the Wisconsin and
 * Minnesota barns, Equity markets and the like) are listed nearest first with
 * their sale day and a link to their own report. A barn-posted price range
 * shows only after the fetch's parser for it was checked against a saved
 * report; until then the card says so and shows no number.
 *
 * The page carries the price glance baked from the data file (bake_seo.py);
 * when the file does not load, the baked glance stays and the "Prices did not
 * load" box shows. Nothing here invents or fills a number.
 *
 * Dec 15, 2026 (fx/cattle-best): the barns USDA reports through My Market News only (`page_barns` in the data file,
 * grades 1 and 1-2 together) list with the rest, so the finder covers every state with a single-barn USDA report;
 * the answer box above the controls says the nearest sale's price for the weight class picked; each card adds the
 * steer over heifer spread and the change from a year ago for that class; "What moved" gives each USDA state
 * summary's week in one line.
 *
 * The pure functions are exported for test/cattle-auction.test.mjs.
 */
(function (root) {
  'use strict';
  var DATA = '/data/cattle-auction.json';
  var OWN_ZIPS = '/data/places/zip/', ZIPS = 'https://dnilgis.github.io/bids/data/zips/';
  var KEY = 'agsist-salebarn';
  var CLASSES = [300, 400, 500, 600, 700, 800];
  var NEAR_MILES = 400;
  var MAX_NEAR = 6;
  var PRIOR_DAYS = 21;     // a prior sale older than this is not "last week"
  var MIN_HEAD = 5;        // fewer head than this on either sale: no change shown
  var STALE_DAYS = 14;
  var GONE_DAYS = 60;      // barn_history.gone()'s twin (the town pages' rule); no longer drops a barn from this page
  var OLD_DAYS = 30;       // a barn whose newest sale is older than this says "Last sale <date>" and lists after the rest

  /* ---------- pure ---------- */
  function miles(a, b) {
    var R = 3958.8, rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function daysBetween(a, b) { // ISO dates, b - a in whole days
    return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  }
  function hasSales(b) { return !!(b && b.sales && b.sales.length && b.sales[0].classes); }
  /* every barn the finder lists: the barns read from USDA's PDFs, then the barns read through My Market News only
   * (page_barns, Dec 15), each with a sale on file */
  function finderBarns(D) { return ((D && D.barns) || []).concat((D && D.page_barns) || []).filter(hasSales); }
  /* Barns with a sale, fresh ones first (latest sale within STALE_DAYS of todayIso), then older ones, each group by
   * miles (Dec 6 audit: Mankato 56001 showed Sheldon IA, last sale Sep 17, above Sioux Falls Nov 30 and Denison
   * Dec 3). Without todayIso the order is by miles only. */
  /* isGone is barn_history.gone()'s twin, kept equal by the tests; the town pages still use that rule. This page no
   * longer drops a gone barn (Dec 15): it lists it last with its last sale date (nearest, below). Before: a quiet barn
   * was gone from "nearest" only when the quiet is past GONE_DAYS and not its normal: longer than its
   * longest gap between two sales on file, or a month it never sells in once its history covers a year (b.rest, from
   * scripts/barn_history.py rest(); the town pages use barn_history.gone(), the same rule). Greenville IL (gaps to 98
   * days, sells in December) stays at 85 days quiet; Sheldon IA (April to October) drops in December. */
  function isGone(b, todayIso) {
    if (!todayIso) return false;
    var idle = daysBetween(b.sales[0].date, todayIso), r = b.rest || {};
    if (idle <= GONE_DAYS) return false;
    return idle > (r.gap || 0) || (!!(r.months && r.months.length) && r.months.indexOf(+todayIso.slice(5, 7)) < 0);
  }
  /* How fresh a barn's newest sale is: 0 within STALE_DAYS, 1 within OLD_DAYS, 2 older (the "Last sale <date>" barns).
   * Without todayIso every barn is 0. */
  function tier(b, todayIso) {
    if (!todayIso) return 0;
    var age = daysBetween(b.sales[0].date, todayIso);
    return age > OLD_DAYS ? 2 : age > STALE_DAYS ? 1 : 0;
  }
  function isOld(b, todayIso) { return hasSales(b) && tier(b, todayIso) === 2; }
  /* Dec 15 benchmark (fx/cattle-fresh): no barn is ever dropped. Within range: the max nearest barns with a sale in the
   * last OLD_DAYS, shown fresh first (within STALE_DAYS, then 15 to 30 days, each by miles: the Dec 6 order); after them
   * every barn in range whose newest sale is older than OLD_DAYS, by miles, each card saying "Last sale <date>". The
   * max is taken by miles before the fresh-first order, so a barn in town with a sale 19 days ago is never pushed off
   * by fresher barns farther away. With no barn in range, the 3 closest in the fresh-first order. (Dec 6 dropped a barn
   * quiet past GONE_DAYS, Sheldon IA; it now lists last instead.) */
  function nearest(barns, here, max, within, todayIso) {
    function order(x, y) { return x.tier - y.tier || x.mi - y.mi; }
    var all = (barns || []).filter(function (b) { return hasSales(b) && isFinite(b.lat) && isFinite(b.lon); })
      .map(function (b) { var t = tier(b, todayIso); return { barn: b, mi: miles(here, b), old: t > 0 ? 1 : 0, tier: t, stale: t === 2 }; })
      .sort(function (x, y) { return x.mi - y.mi; });
    var close = all.filter(function (x) { return x.mi <= within; });
    if (!close.length) return { list: all.slice().sort(order).slice(0, 3), far: true };
    var live = close.filter(function (x) { return !x.stale; }).slice(0, max).sort(order);
    return { list: live.concat(close.filter(function (x) { return x.stale; })), far: false };
  }
  /* One state's barns: newest-sale tier first (the "Last sale <date>" barns last), the file's order within a tier. */
  function stateBarns(barns, st, todayIso) {
    return (barns || []).filter(function (b) { return hasSales(b) && b.state === st; })
      .map(function (b, i) { return { b: b, i: i, t: tier(b, todayIso) }; })
      .sort(function (x, y) { return x.t - y.t || x.i - y.i; }).map(function (x) { return x.b; });
  }
  /* barns USDA does not report: those within `within` miles, nearest first, at most max */
  function nearOwn(own, here, max, within) {
    return (own || []).filter(function (b) { return isFinite(b.lat) && isFinite(b.lon); })
      .map(function (b) { return { barn: b, mi: miles(here, b) }; })
      .filter(function (x) { return x.mi <= within; })
      .sort(function (x, y) { return x.mi - y.mi; }).slice(0, max);
  }
  /* a barn-posted sale's ranges for one sex, lightest first; [] without one */
  function ownRanges(b, sex) {
    var s0 = b && b.sales && b.sales[0];
    return s0 && s0.ranges ? s0.ranges.filter(function (r) { return r.sex === sex; }).sort(function (x, y) { return x.lo - y.lo; }) : [];
  }
  /* rows for one sex|grade of a barn's latest sale, with the change from the
   * prior sale when that sale is recent and both have enough head */
  function classRows(barn, key) {
    var s0 = barn.sales[0], s1 = barn.sales[1];
    var c0 = (s0.classes || {})[key] || {};
    var c1 = s1 && daysBetween(s1.date, s0.date) <= PRIOR_DAYS && daysBetween(s1.date, s0.date) > 0 ? (s1.classes || {})[key] || {} : null;
    var out = [];
    CLASSES.forEach(function (c) {
      var r = c0[String(c)];
      if (!r) return;
      var row = { cls: c, head: r.head, avg_wt: r.avg_wt, cwt: r.cwt, lo: r.lo, hi: r.hi, per_head: r.per_head, chg: null, chgWhy: '' };
      var p = c1 && c1[String(c)];
      if (!c1) row.chgWhy = s1 ? 'no sale in the 3 weeks before' : 'first sale on file';
      else if (!p) row.chgWhy = 'class not sold last time';
      else if (p.head < MIN_HEAD || r.head < MIN_HEAD) row.chgWhy = 'too few head';
      else row.chg = Math.round((r.cwt - p.cwt) * 100) / 100;
      out.push(row);
    });
    return out;
  }
  /* the class key a barn's sale is read with: a barn whose report USDA's My Market News gives with grades 1 and 1-2
   * together (`grades: "all"`, the page barns) is read as "<sex>|all" whatever grade is picked */
  function keyFor(b, sex, grade) { return sex + '|' + (b && b.grades === 'all' ? 'all' : grade); }
  /* one class of a barn's latest sale for a sex and grade, or null */
  function classAt(b, sex, grade, cls) {
    var c = ((b.sales[0].classes || {})[keyFor(b, sex, grade)] || {})[String(cls)];
    return c && c.head > 0 && c.cwt > 0 ? c : null;
  }
  /* Steers over heifers at one weight class of one sale, same grade: $/cwt and $/head, both sexes MIN_HEAD head or
   * more; null otherwise. Never two sales or two barns. Pure. */
  function spread(b, grade, cls) {
    if (!hasSales(b)) return null;
    var st = classAt(b, 'steers', grade, cls), hf = classAt(b, 'heifers', grade, cls);
    if (!st || !hf || st.head < MIN_HEAD || hf.head < MIN_HEAD) return null;
    return { cls: cls, cwt: Math.round((st.cwt - hf.cwt) * 100) / 100, per_head: Math.round((perHead(st) - perHead(hf)) * 100) / 100,
      steers: st, heifers: hf };
  }
  /* The barn's change from about a year ago for one sex and class (data file `year_ago`, written by the fetch from the
   * barn's history: grades 1 and 1-2 together on both sales, 5 head or more on each), only when it belongs to the sale
   * on screen; null otherwise. Pure. */
  function yearAgo(b, sex, cls) {
    var y = b && b.year_ago, s0 = hasSales(b) && b.sales[0];
    var r = y && s0 && y.of === s0.date && y[sex] && y[sex][String(cls)];
    if (!r || !(r.cwt > 0) || !(r.then > 0)) return null;
    return { date: y.date, cls: cls, cwt: r.cwt, then: r.then, chg: Math.round((r.cwt - r.then) * 100) / 100,
      per_head: r.per_head, then_per_head: r.then_per_head,
      chg_head: r.per_head > 0 && r.then_per_head > 0 ? Math.round((r.per_head - r.then_per_head) * 100) / 100 : null };
  }
  /* The nearest-sale answer: the first barn in the page's own order (`list`, as nearest() gives it, the old barns left
   * out) whose latest sale sold the picked class; `closer` names the barns ahead of it that did not. null when none
   * did. Pure. */
  function answer(list, sex, grade, cls) {
    var closer = [];
    for (var i = 0; i < (list || []).length; i++) {
      var x = list[i];
      if (x.stale) continue;
      var c = classAt(x.barn, sex, grade, cls);
      if (c) return { barn: x.barn, mi: x.mi, row: c, closer: closer, pooled: x.barn.grades === 'all' };
      closer.push(x.barn.name || x.barn.state);
    }
    return null;
  }
  /* What moved at one USDA state summary: its latest report against the one before (within PRIOR_DAYS), every class
   * with MIN_HEAD head or more on both, the latest within STALE_DAYS of todayIso. null when nothing compares. Pure. */
  function moved(b, key, todayIso) {
    if (!hasSales(b) || !b.sales[1]) return null;
    var s0 = b.sales[0];
    if (todayIso && (daysBetween(s0.date, todayIso) > STALE_DAYS || daysBetween(s0.date, todayIso) < 0)) return null;
    var rows = classRows(b, key).filter(function (r) { return r.chg != null; });
    if (!rows.length) return null;
    var big = rows.slice().sort(function (x, y) { return Math.abs(y.chg) - Math.abs(x.chg) || x.cls - y.cls; })[0];
    return { state: b.state, date: s0.date, prior: b.sales[1].date, n: rows.length, receipts: s0.receipts || 0,
      up: rows.filter(function (r) { return r.chg > 0; }).length, down: rows.filter(function (r) { return r.chg < 0; }).length, big: big };
  }
  function money(x, dp) {
    if (x == null || !isFinite(x)) return '';
    var s = Math.abs(x).toFixed(dp == null ? 2 : dp).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (x < 0 ? '-' : '') + '$' + s;
  }
  function signed(x) {
    if (x == null) return '';
    if (x === 0) return 'unch';
    return (x > 0 ? '+' : '-') + Math.abs(x).toFixed(2);
  }
  function niceDate(iso) {
    var d = new Date(iso + 'T12:00:00Z');
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + ' ' + d.getUTCDate() + ', ' + d.getUTCFullYear();
  }
  function shortDate(iso) { return niceDate(iso).replace(/, \d{4}$/, ''); }
  function clsName(c) { return c + '-' + (c + 99) + ' lb'; }
  /* "Dec 13 against Dec 7: all 6 weight classes down; biggest move 800-899 lb, down $12.90 to $324.95." Pure. */
  function movedText(m) {
    var flat = m.n - m.up - m.down, how;
    if (m.n === 1) how = 'one weight class compares';
    else if (m.up === m.n) how = 'all ' + m.n + ' weight classes up';
    else if (m.down === m.n) how = 'all ' + m.n + ' weight classes down';
    else how = [m.up ? m.up + ' up' : '', m.down ? m.down + ' down' : '', flat ? flat + ' unchanged' : ''].filter(Boolean).join(', ') + ' of ' + m.n + ' weight classes';
    var b = m.big, mv = b.chg > 0 ? 'up ' + money(b.chg) + ' to ' : b.chg < 0 ? 'down ' + money(-b.chg) + ' to ' : 'unchanged at ';
    return shortDate(m.date) + ' against ' + shortDate(m.prior) + ': ' + how + '; ' + (m.n === 1 ? '' : 'biggest move ') + clsName(b.cls) + ', ' + mv + money(b.cwt) + '.';
  }
  /* the plain mark on a barn whose newest sale is more than OLD_DAYS old: "Last sale Oct 15, 2025" */
  function lastSale(b) { return 'Last sale ' + niceDate(b.sales[0].date); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* The no-ZIP first line (2026-10-17 search-terms check: "cattle prices today" 655, "feeder calf
   * prices today" 109 saw no price before a ZIP). The USDA state summaries already in the data
   * file, largest receipts first, sales within STALE_DAYS of today: for one sex|grade, the 500 and
   * 700 lb classes (or whichever of 300 to 800 the report has, lightest first). Pure. */
  var GLANCE_N = 3, GLANCE_CLS = [500, 700];
  function glance(states, key, todayIso) {
    return (states || []).filter(function (b) {
      return hasSales(b) && daysBetween(b.sales[0].date, todayIso) <= STALE_DAYS && daysBetween(b.sales[0].date, todayIso) >= 0 &&
        (b.sales[0].classes || {})[key];
    }).sort(function (a, b) { return (b.sales[0].receipts || 0) - (a.sales[0].receipts || 0) || (a.state < b.state ? -1 : 1); })
      .slice(0, GLANCE_N).map(function (b) {
        var rows = classRows(b, key), pick = rows.filter(function (r) { return GLANCE_CLS.indexOf(r.cls) >= 0; });
        if (!pick.length) pick = rows.slice(0, 2);
        return { state: b.state, date: b.sales[0].date, receipts: b.sales[0].receipts || 0, source_url: b.source_url,
          cells: pick.map(function (r) { return { cls: r.cls, cwt: r.cwt, head: r.head }; }) };
      }).filter(function (g) { return g.cells.length; });
  }


  var ST = { AL: 'Alabama', AR: 'Arkansas', CO: 'Colorado', FL: 'Florida', GA: 'Georgia', IA: 'Iowa', ID: 'Idaho', IL: 'Illinois',
    IN: 'Indiana', KS: 'Kansas', KY: 'Kentucky', MN: 'Minnesota', MO: 'Missouri', MS: 'Mississippi', MT: 'Montana', NC: 'North Carolina', ND: 'North Dakota',
    NE: 'Nebraska', NM: 'New Mexico', OK: 'Oklahoma', OR: 'Oregon', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas',
    UT: 'Utah', VA: 'Virginia', WA: 'Washington', WI: 'Wisconsin', WY: 'Wyoming', SC: 'South Carolina', PA: 'Pennsylvania', NY: 'New York',
    WV: 'West Virginia', MD: 'Maryland' };
  /* One glance line (Dec 6: no "today" in the box; a report more than AGE_DAYS old carries its age, e.g. "South
   * Dakota, report of Nov 23 (13 days old, 31,118 head)"). Pure. */
  var AGE_DAYS = 7;
  function glanceItem(x, todayIso) {
    var age = daysBetween(x.date, todayIso);
    return '<li><b>' + esc(ST[x.state] || x.state) + '</b>, report of ' + esc(niceDate(x.date).replace(/, \d{4}$/, '')) + ' (' +
      (age > AGE_DAYS ? age + ' days old, ' : '') + x.receipts.toLocaleString('en-US') + ' head): ' +
      x.cells.map(function (c) { return c.cls + '-' + (c.cls + 99) + ' lb <b>$' + c.cwt.toFixed(2) + '</b>'; }).join(' &middot; ') + '</li>';
  }

  /* A place saved anywhere on the site (saved-place.js) when this page has none of its own (Oct 19 rule: "a saved
   * ZIP still works at once"): {zip} first, else {here, label} from the saved coordinates, else {state}; null
   * when nothing usable is saved. Pure. */
  function sitePlace(p) {
    if (!p || typeof p !== 'object') return null;
    if (/^\d{5}$/.test(p.zip || '')) return { zip: p.zip };
    if (p.lat != null && p.lon != null && isFinite(+p.lat) && isFinite(+p.lon)) return { here: { lat: +p.lat, lon: +p.lon }, label: p.town || 'your place' };
    if (/^[A-Z]{2}$/.test(p.state || '')) return { state: p.state };
    return null;
  }

  /* Value of gain from one report (2026-10-20, panel seat C): what the barn paid for each pound a
   * calf added, from that report's own lighter and heavier class of the same sex and grade.
   *   (heavy $/head - light $/head) / (heavy avg wt - light avg wt)
   * $/head is the report's dollars over head (cwt price times weight, row by row); without it,
   * cwt x avg wt / 100. Light is the 500 lb class (else 400, else 600), heavy the 800 lb class
   * (else 700), each with VOG_MIN_HEAD head or more, at least VOG_MIN_GAP lb apart. Withheld, with
   * the reason, when the sale is more than STALE_DAYS old or a class is missing or thin. One report
   * only: never two barns, two sales or steers against heifers. Pure. */
  var VOG_LIGHT = [500, 400, 600], VOG_HEAVY = [800, 700], VOG_MIN_HEAD = 10, VOG_MIN_GAP = 150;
  function perHead(r) { return isFinite(r.per_head) && r.per_head > 0 ? r.per_head : r.cwt * r.avg_wt / 100; }
  function valueOfGain(sale, key, todayIso) {
    if (!sale || !sale.classes) return { ok: false, why: 'no sale on file' };
    var age = todayIso ? daysBetween(sale.date, todayIso) : 0;
    if (age > STALE_DAYS) return { ok: false, why: 'this sale is ' + age + ' days old', stale: true, age: age };
    var c = sale.classes[key] || {};
    function ok(cls) { var r = c[String(cls)]; return r && r.head >= VOG_MIN_HEAD && r.avg_wt > 0 && (r.cwt > 0 || r.per_head > 0) ? r : null; }
    var L = null, lc = null, H = null, hc = null, i;
    for (i = 0; i < VOG_LIGHT.length && !L; i++) if (ok(VOG_LIGHT[i])) { lc = VOG_LIGHT[i]; L = ok(lc); }
    if (!L) return { ok: false, why: 'no 400, 500 or 600 lb class with ' + VOG_MIN_HEAD + ' head or more on this report' };
    for (i = 0; i < VOG_HEAVY.length && !H; i++) {
      var r = ok(VOG_HEAVY[i]);
      if (r && r.avg_wt - L.avg_wt >= VOG_MIN_GAP) { hc = VOG_HEAVY[i]; H = r; }
    }
    if (!H) return { ok: false, why: 'no 700 or 800 lb class with ' + VOG_MIN_HEAD + ' head or more on this report' };
    var lp = perHead(L), hp = perHead(H), lb = H.avg_wt - L.avg_wt;
    return { ok: true, date: sale.date,
      light: { cls: lc, head: L.head, avg_wt: L.avg_wt, cwt: L.cwt, per_head: Math.round(lp * 100) / 100 },
      heavy: { cls: hc, head: H.head, avg_wt: H.avg_wt, cwt: H.cwt, per_head: Math.round(hp * 100) / 100 },
      lb: lb, added: Math.round((hp - lp) * 100) / 100, vog: Math.round((hp - lp) / lb * 100) / 100 };
  }
  /* "background or sell": the reader's cost of gain ($/lb) against one report's value of gain.
   * Gain pays when value of gain is above cost of gain. null without a usable cost. Pure. */
  function gainVerdict(v, cog) {
    if (!v || !v.ok || cog == null || !isFinite(cog) || cog <= 0 || cog > 20) return null;
    var per = Math.round((v.vog - cog) * 100) / 100;
    return { pays: per > 0, even: per === 0, per_lb: per, per_head: Math.round(per * v.lb * 100) / 100 };
  }

  var api = { keyFor: keyFor, classAt: classAt, spread: spread, yearAgo: yearAgo, answer: answer, moved: moved, movedText: movedText, finderBarns: finderBarns, clsName: clsName, glanceItem: glanceItem, sitePlace: sitePlace, AGE_DAYS: AGE_DAYS, pageLink: pageLink, valueOfGain: valueOfGain, gainVerdict: gainVerdict, VOG_MIN_HEAD: VOG_MIN_HEAD, VOG_MIN_GAP: VOG_MIN_GAP, STALE_DAYS: STALE_DAYS, GONE_DAYS: GONE_DAYS, OLD_DAYS: OLD_DAYS, isGone: isGone, isOld: isOld, stateBarns: stateBarns, lastSale: lastSale, today: today, nearOwn: nearOwn, ownRanges: ownRanges, glance: glance, GLANCE_N: GLANCE_N, miles: miles, daysBetween: daysBetween, nearest: nearest, classRows: classRows, money: money, signed: signed,
    niceDate: niceDate, hasSales: hasSales, CLASSES: CLASSES, PRIOR_DAYS: PRIOR_DAYS, MIN_HEAD: MIN_HEAD, NEAR_MILES: NEAR_MILES };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.AgSaleBarn = api;
  if (typeof document === 'undefined') return;

  /* ---------- page ---------- */
  var S = { data: null, sex: 'steers', grade: '1', cls: 500, here: null, label: '', state: '', seq: 0, shown: [], vogPick: '' };
  function $(id) { return document.getElementById(id); }
  function status(msg, err) { var el = $('sb-status'); el.textContent = msg || ''; el.className = 'sb-status' + (err ? ' err' : ''); }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ sex: S.sex, grade: S.grade, cls: S.cls, zip: $('sb-zip').value || '', state: S.state, cog: ($('vog-cog') || {}).value || '' })); } catch (e) {} }
  function getJSON(url, ms) {
    var c = typeof AbortController === 'function' ? new AbortController() : null, to;
    var timer = new Promise(function (_, rej) { to = setTimeout(function () { if (c) c.abort(); rej(new Error('timeout')); }, ms || 9000); });
    var req = fetch(url, c ? { signal: c.signal } : {}).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    return Promise.race([req, timer]).then(function (j) { clearTimeout(to); return j; }, function (e) { clearTimeout(to); throw e; });
  }
  /* the Central day (Dec 7: an evening in Iowa read as tomorrow in UTC, so a barn aged a day early) */
  function today(now) {
    var d = now ? new Date(now) : new Date(), p = {};
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      if (p.year && p.month && p.day) return p.year + '-' + p.month + '-' + p.day;
    } catch (e) {}
    return d.toISOString().slice(0, 10);
  }

  function title(b) { return b.name || (b.state + ' auctions, ' + (b.label || 'weekly summary').replace(/ summary$/, '')); }
  function sexWord() { return S.sex === 'steers' ? 'steers' : 'heifers'; }
  function vogLine(v) {
    if (!v.ok) return '<p class="sb-src sb-vogno">Value of gain not shown: ' + esc(v.why) + '.</p>';
    return '<p class="sb-vog"><b>Value of gain ' + money(v.vog) + ' a lb</b> from ' + v.light.avg_wt + ' to ' + v.heavy.avg_wt + ' lb ' + sexWord() + ': ' +
      money(v.heavy.per_head, 0) + ' a head minus ' + money(v.light.per_head, 0) + ', over ' + v.lb + ' lb. <a href="#vog">Background or sell?</a></p>';
  }
  /* the barn's own page (/cattle-auction/<state>/<barn>: its sales by 50 lb class and its recent sales), named in the barn file */
  function pageLink(b) {
    return typeof b.page === 'string' && /^\/cattle-auction\/[a-z-]+\/[a-z0-9-]+$/.test(b.page)
      ? '<p class="sb-page"><a href="' + esc(b.page) + '">' + esc(b.name) + ' sales and price history &rarr;</a></p>' : '';
  }
  /* a barn with no sale in the last OLD_DAYS: its name, where, and "Last sale <date>", no price table (its own page
     keeps every sale on file); listed after the barns with a recent sale under OLD_HEAD */
  var OLD_HEAD = 'No USDA sale in the last ' + OLD_DAYS + ' days';
  function oldCard(b, mi) {
    var where = b.town ? esc(b.town) + ', ' + esc(b.state) : esc(b.state) + ' ' + esc(b.label || 'weekly summary');
    return '<section class="sb-card sb-gone"><header><h3>' + esc(title(b)) + '</h3>' +
      '<p class="sb-where">' + where + (mi != null ? ' &middot; ' + Math.round(mi) + ' mi' : '') + '</p></header>' +
      '<p class="sb-sale"><span class="sb-last">' + lastSale(b) + '</span></p>' +
      '<p class="sb-src">No newer USDA report from this barn. Reported by USDA AMS, not the barn.</p>' + pageLink(b) + '</section>';
  }
  function gradeWords(b) { return b.grades === 'all' ? 'Medium and Large 1 and 1-2 together' : 'Medium and Large ' + S.grade; }
  /* the picked class's extra lines on a card: steers over heifers, and the change from a year ago */
  function moreLine(b) {
    var out = [], sp = spread(b, S.grade, S.cls), ya = yearAgo(b, S.sex, S.cls);
    if (sp) out.push('Steers over heifers at ' + clsName(S.cls) + ': <b>' + money(sp.cwt) + ' a cwt</b>' +
      (sp.per_head ? ', ' + money(sp.per_head, 0) + ' a head' : '') + '.');
    if (ya) out.push(clsName(S.cls) + ' ' + sexWord() + ' against a year ago (sale of ' + niceDate(ya.date) + '): <b>' +
      (ya.chg > 0 ? 'up ' + money(ya.chg) : ya.chg < 0 ? 'down ' + money(-ya.chg) : 'unchanged') + ' a cwt</b>, ' + money(ya.then) + ' then, ' +
      money(ya.cwt) + ' now' + (ya.chg_head != null && ya.chg ? ' (' + (ya.chg_head > 0 ? '+' : '-') + money(Math.abs(ya.chg_head), 0) + ' a head)' : '') +
      (b.grades === 'all' ? '' : ', grades 1 and 1-2 together on both') + '.');
    return out.length ? '<p class="sb-more">' + out.join(' ') + '</p>' : '';
  }
  function card(b, mi) {
    var s0 = b.sales[0], key = keyFor(b, S.sex, S.grade);
    var age = daysBetween(s0.date, today());
    if (age > OLD_DAYS) return oldCard(b, mi);
    var rows = classRows(b, key);
    var kind = b.label || 'weekly summary';
    var where = b.town ? esc(b.town) + ', ' + esc(b.state) : esc(b.state) + ' ' + esc(kind);
    var h = '<section class="sb-card"><header><h3>' + esc(title(b)) + '</h3>' +
      '<p class="sb-where">' + where + (mi != null ? ' &middot; ' + Math.round(mi) + ' mi' : '') + '</p></header>';
    h += '<p class="sb-sale">Sale of <b>' + niceDate(s0.date) + '</b>' + (s0.prelim ? ' (preliminary)' : '') + (s0.receipts ? ' &middot; ' + s0.receipts.toLocaleString('en-US') + ' head on the report' : '') +
      (age > STALE_DAYS ? ' <span class="sb-old">' + age + ' days old</span>' : '') + '</p>';
    if (b.grades === 'all') h += '<p class="sb-src">USDA gives this barn\'s prices with grades 1 and 1-2 together, so both grades show here.</p>';
    var barnWhy = rows.length && rows.every(function (r) { return r.chg == null && /sale/.test(r.chgWhy) && r.chgWhy === rows[0].chgWhy; }) ? rows[0].chgWhy : '';
    if (barnWhy === 'first sale on file') h += '<p class="sb-src">First sale on file; the change shows after the next USDA report.</p>';
    else if (barnWhy) h += '<p class="sb-src">No change shown: ' + esc(barnWhy) + '.</p>';
    if (!rows.length) {
      h += '<p class="sb-none">No ' + (S.sex === 'steers' ? 'steers' : 'heifers') + ' graded ' + gradeWords(b) + ' in the 300 to 899 lb classes on this report.</p>';
    } else {
      h += '<div class="sb-tw"><table class="sb-t"><thead><tr><th scope="col">Weight<small>lb</small></th><th scope="col">Head</th><th scope="col">Avg $/cwt<small>range</small></th><th scope="col">$/head<small>at avg wt</small></th><th scope="col">vs prior<small>$/cwt</small></th></tr></thead><tbody>';
      rows.forEach(function (r) {
        var chg = r.chg == null ? (barnWhy ? '' : '<span class="sb-dim">' + esc(r.chgWhy) + '</span>')
          : '<span class="' + (r.chg > 0 ? 'up' : r.chg < 0 ? 'dn' : '') + '">' + signed(r.chg) + '</span>';
        h += '<tr' + (r.cls === S.cls ? ' class="sb-pick"' : '') + '><th scope="row">' + r.cls + '-' + (r.cls + 99) + '</th><td>' + r.head + '</td><td><b>' + r.cwt.toFixed(2) + '</b><small>' +
          r.lo.toFixed(2) + '-' + r.hi.toFixed(2) + '</small></td><td>' + money(r.per_head, 0) + '<small>' + r.avg_wt + ' lb</small></td><td>' + chg + '</td></tr>';
      });
      h += '</tbody></table></div>' + moreLine(b) + vogLine(valueOfGain(s0, key, today()));
    }
    h += '<p class="sb-src">' + (s0.noted_head ? s0.noted_head + ' head with a note on the report (value added, fleshy, unweaned and the like) are left out of the averages. ' : '') +
      'Reported by USDA AMS, not the barn.</p>' + pageLink(b) + '</section>';
    return h;
  }

  function ownCard(b, mi) {
    var rs = ownRanges(b, S.sex), s0 = b.sales && b.sales[0];
    var h = '<section class="sb-card sb-own"><header><h3>' + esc(b.name) + '</h3><p class="sb-where">' + esc(b.town) + ', ' + esc(b.state) +
      (mi != null ? ' &middot; ' + Math.round(mi) + ' mi' : '') + '</p></header>';
    if (b.sale) h += '<p class="sb-sale">Sale day: ' + esc(b.sale) + '</p>';
    if (s0 && rs.length) {
      h += '<p class="sb-sale">Barn report of <b>' + niceDate(s0.date) + '</b>' + (s0.receipts ? ' &middot; ' + s0.receipts.toLocaleString('en-US') + ' head' : '') + '</p>' +
        (s0.note ? '<p class="sb-src">' + esc(s0.note) + '.</p>' : '');
      h += '<div class="sb-tw"><table class="sb-t"><thead><tr><th scope="col">Weight<small>lb</small></th><th scope="col">Range<small>$/cwt</small></th></tr></thead><tbody>';
      rs.forEach(function (r) { h += '<tr><th scope="row">' + r.lo + '-' + r.hi + '</th><td>' + r.plo.toFixed(2) + '-' + r.phi.toFixed(2) + '</td></tr>'; });
      h += '</tbody></table></div><p class="sb-src">Posted by the barn, not USDA: a low and high, no average or head count by class. Source: the barn&#x27;s own market report.</p>';
    } else {
      h += '<p class="sb-none">Prices: USDA does not report this barn, and AGSIST has not read and checked its own report yet, so no price is shown here.</p>' +
        '<p class="sb-src">Ask the barn for its latest market report.</p>';
    }
    return h + '</section>';
  }

  function renderGlance(states) {
    var el = $('sb-glance');
    if (!el) return;
    var g = S.here || S.state ? [] : glance(states, S.sex + '|' + S.grade, today());
    if (!g.length) { el.hidden = true; el.innerHTML = ''; return; } /* no fresh report: its held room goes (sb-gwait comes off in init) */
    var who = 'Medium and Large ' + S.grade + ' ' + (S.sex === 'steers' ? 'steers' : 'heifers'), t = today();
    el.innerHTML = '<p class="sb-gh"><b>Latest state auction reports</b>, ' + esc(who) + ', $/cwt</p><ul>' +
      g.map(function (x) { return glanceItem(x, t); }).join('') + '</ul>';
    el.hidden = false;
  }

  /* The answer box (Dec 15): the nearest sale's price for the weight class picked, first on a phone screen. ZIP: the
     first barn in the list's order that sold the class; state: the same over the state's list (its USDA summary first). */
  function clsSelect() {
    return '<select id="sb-cls" aria-label="Weight class">' + CLASSES.map(function (c) {
      return '<option value="' + c + '"' + (c === S.cls ? ' selected' : '') + '>' + clsName(c) + '</option>';
    }).join('') + '</select>';
  }
  function renderAnswer(list, where) {
    var el = $('sb-answer');
    if (!el) return;
    if (!list) { el.hidden = true; el.innerHTML = ''; return; }
    var a = answer(list, S.sex, S.grade, S.cls), h = '<p class="sb-ah">' + where + ': ' + clsSelect() + ' ' + sexWord() + '</p>';
    if (!a) {
      h += '<p class="sb-src">None of these barns sold ' + clsName(S.cls) + ' ' + sexWord() + ' on its latest sale. Pick another weight.</p>';
    } else {
      var b = a.barn, s0 = b.sales[0], r = a.row, key = keyFor(b, S.sex, S.grade);
      var pr = classRows(b, key).filter(function (x) { return x.cls === S.cls; })[0], ya = yearAgo(b, S.sex, S.cls), sp = spread(b, S.grade, S.cls);
      var ch = [];
      if (pr && pr.chg != null) ch.push((pr.chg > 0 ? 'Up ' + money(pr.chg) : pr.chg < 0 ? 'Down ' + money(-pr.chg) : 'Unchanged') + ' from ' + shortDate(b.sales[1].date));
      if (ya) ch.push((ya.chg > 0 ? 'up ' + money(ya.chg) : ya.chg < 0 ? 'down ' + money(-ya.chg) : 'unchanged') + ' from a year ago' + (b.grades === 'all' ? '' : '*'));
      if (sp) ch.push('steers over heifers ' + money(sp.cwt));
      if (ch.length) ch[0] = ch[0].charAt(0).toUpperCase() + ch[0].slice(1);
      h += '<p class="sb-ap"><b>' + money(r.cwt) + '</b> a cwt <span class="sb-dot">&middot;</span> <b>' + money(perHead(r), 0) + '</b> a head</p>' +
        '<p class="sb-aw"><b>' + esc(title(b)) + '</b>' + (b.town ? ', ' + esc(b.town) + ', ' + esc(b.state) : '') + (a.mi != null ? ', ' + Math.round(a.mi) + ' mi' : '') +
        '. Sale of ' + niceDate(s0.date) + ': ' + r.head + ' head at ' + r.avg_wt + ' lb.</p>' +
        (ch.length ? '<p class="sb-ac">' + ch.join(', ') + ' a cwt.</p>' : '') +
        '<p class="sb-src">' + esc(gradeWords(b)) + ', USDA AMS.' + (ya && b.grades !== 'all' ? ' *Grades 1 and 1-2 together on both sales.' : '') +
        (a.closer.length ? ' ' + (a.closer.length === 1 ? 'One barn listed ahead' : a.closer.length + ' barns listed ahead') + ' sold none.' : '') + '</p>';
    }
    el.innerHTML = h;
    el.hidden = false;
  }
  /* What moved this week, by state: each USDA state summary's latest report against the one before, one line each,
     most head first, for the sex and grade picked */
  var MOVED_TOP = 6;
  function renderMoved(states) {
    var box = $('sb-moved');
    if (!box) return;
    var key = S.sex + '|' + S.grade, t = today();
    var ms = states.map(function (b) { return moved(b, key, t); }).filter(Boolean)
      .sort(function (x, y) { return y.receipts - x.receipts || (x.state < y.state ? -1 : 1); });
    if (!ms.length) { box.hidden = true; return; }
    $('sb-moved-k').textContent = 'Medium and Large ' + S.grade + ' ' + sexWord();
    var li = ms.map(function (m) { return '<li><b>' + esc(ST[m.state] || m.state) + '</b>, ' + esc(movedText(m)) + '</li>'; });
    $('sb-moved-l').innerHTML = li.slice(0, MOVED_TOP).join('') + (li.length > MOVED_TOP ? '<li class="sb-mall"><details><summary>All ' + li.length +
      ' states</summary><ul>' + li.slice(MOVED_TOP).join('') + '</ul></details></li>' : '');
    box.hidden = false;
  }

  function render() {
    var out = $('sb-results'), D = S.data;
    if (!D) return;
    var barns = finderBarns(D), states = (D.states || []).filter(hasSales), own = D.own || [];
    if (!barns.length && !states.length) return;
    renderGlance(states);
    $('sb-empty').hidden = true;
    var h = '', shown = [], gone = '';
    if (S.state) {
      var t0 = today();
      var inState = barns.filter(function (b) { return b.state === S.state; });
      var sum = states.filter(function (b) { return b.state === S.state; });
      var ownIn = own.filter(function (b) { return b.state === S.state; });
      var sl = stateBarns(sum.concat(inState), S.state, t0);
      renderAnswer(sl.map(function (b) { return { barn: b, mi: S.here ? miles(S.here, b) : null, stale: isOld(b, t0) }; }), 'Latest sale in ' + esc(ST[S.state] || S.state));
      sl.forEach(function (b) {
        shown.push(b);
        if (isOld(b, t0)) gone += card(b, S.here ? miles(S.here, b) : null); else h += card(b, S.here ? miles(S.here, b) : null);
      });
      if (ownIn.length) {
        h += '<h3 class="sb-ownh">' + esc(ST[S.state] || S.state) + ' barns USDA does not report</h3>';
        ownIn.forEach(function (b) { h += ownCard(b, S.here ? miles(S.here, b) : null); });
      }
      if (gone) h += '<h3 class="sb-ownh">' + OLD_HEAD + '</h3>' + gone;
      $('sb-head').textContent = inState.length || sum.length || ownIn.length ? 'Barns in ' + S.state : 'No barn on file in ' + S.state + ' yet';
    } else if (S.here) {
      var n = nearest(barns, S.here, MAX_NEAR, NEAR_MILES, today());
      renderAnswer(n.list, n.far ? 'Closest sale on file' : 'Nearest sale');
      n.list.forEach(function (x) {
        shown.push(x.barn);
        if (x.stale) gone += card(x.barn, x.mi); else h += card(x.barn, x.mi);
      });
      var no = nearOwn(own, S.here, MAX_NEAR, NEAR_MILES);
      if (no.length) {
        h += '<h3 class="sb-ownh">Near you, not in a USDA report</h3>';
        no.forEach(function (x) { h += ownCard(x.barn, x.mi); });
      }
      /* the barns with no USDA sale in OLD_DAYS go last, below the barns USDA does not report (Dec 15) */
      if (gone) h += '<h3 class="sb-ownh">' + OLD_HEAD + '</h3>' + gone;
      $('sb-head').textContent = n.far ? 'No barn on file within ' + NEAR_MILES + ' miles of ' + S.label + '. The closest:' : 'Nearest barns to ' + S.label;
    } else {
      renderAnswer(null);
      $('sb-head').textContent = 'Enter a ZIP or pick a state';
    }
    renderMoved(states);
    out.innerHTML = h;
    unhold();
    S.shown = shown.length ? shown : states.slice().sort(function (a, b) { return (b.sales[0].receipts || 0) - (a.sales[0].receipts || 0); });
    renderVog();
    var latest = barns.concat(states).map(function (b) { return b.sales[0].date; }).sort().pop();
    var nst = {};
    barns.concat(states).forEach(function (b) { nst[b.state] = 1; });
    $('sb-asof').textContent = barns.length + ' barns in ' + Object.keys(nst).length + ' states with a sale on file' + (own.length ? ', and ' + own.length + ' more listed that USDA does not report' : '') +
      '. Newest sale ' + niceDate(latest) + '. Checked ' + niceDate(String(D.updated).slice(0, 10)) + '.';
  }

  /* "Background or sell": one report at a time, picked from the reports on screen (the state
   * summaries, biggest first, before a ZIP or state is picked). */
  function renderVog() {
    var box = $('vog'), sel = $('vog-barn'), out = $('vog-out');
    if (!box || !sel || !out) return;
    var t = today();
    var opts = S.shown.map(function (b) { return { b: b, v: valueOfGain(b.sales[0], keyFor(b, S.sex, S.grade), t), id: b.id || b.state }; })
      .filter(function (o) { return o.v.ok; });
    box.hidden = false;
    var keep = S.vogPick || sel.value;
    sel.innerHTML = opts.map(function (o) {
      return '<option value="' + esc(o.id) + '">' + esc(title(o.b)) + ', ' + esc(niceDate(o.v.date).replace(/, \d{4}$/, '')) + '</option>';
    }).join('');
    sel.disabled = !opts.length;
    if (!opts.length) {
      out.innerHTML = 'No report on screen has both a lighter and a heavier class of Medium and Large ' + esc(S.grade) + ' ' + sexWord() +
        ' (10 head or more each) from a sale in the last 14 days, so no value of gain is shown.';
      return;
    }
    var pick = opts.filter(function (o) { return o.id === keep; })[0] || opts[0];
    sel.value = pick.id;
    var v = pick.v, raw = String($('vog-cog').value || '').replace(/[$\s]/g, '');
    var cog = raw === '' ? null : parseFloat(raw), g = gainVerdict(v, cog);
    var who = esc(title(pick.b)) + ' (sale of ' + niceDate(v.date) + ')';
    var base = 'At ' + who + ', ' + v.light.avg_wt + ' lb ' + sexWord() + ' brought ' + money(v.light.per_head, 0) + ' a head and ' +
      v.heavy.avg_wt + ' lb ' + sexWord() + ' ' + money(v.heavy.per_head, 0) + ': ' + money(v.added, 0) + ' more for ' + v.lb +
      ' more lb, a value of gain of <b>' + money(v.vog) + ' a lb</b>.';
    if (raw === '') { out.innerHTML = base + ' Type your cost of gain to compare.'; return; }
    if (!g) { out.innerHTML = base + ' Type your cost of gain in dollars a pound, more than zero (not cents).'; return; }
    var yours = ' Your gain costs ' + money(cog) + ' a lb';
    if (g.even) out.innerHTML = '<b>Even at these prices.</b> ' + base + yours + ', the same.';
    else if (g.pays) out.innerHTML = '<b>Gain pays at these prices.</b> ' + base + yours + ', so you keep about ' + money(g.per_lb) +
      ' a lb, or ' + money(g.per_head, 0) + ' a head over the ' + v.lb + ' lb.';
    else out.innerHTML = '<b>Gain does not pay at these prices.</b> ' + base + yours + ', ' + money(-g.per_lb) + ' a lb more than the sale paid, or about ' +
      money(-g.per_head, 0) + ' a head short over the ' + v.lb + ' lb. Selling at ' + v.light.avg_wt + ' lb brings more.';
  }

  function byZip() {
    var z = String($('sb-zip').value || '').replace(/\D/g, '').slice(0, 5);
    if (z.length !== 5) { status('Enter a 5-digit ZIP.', true); return; }
    $('sb-zip').value = z; S.state = ''; $('sb-state').value = ''; save();
    status('Looking up ' + z + '...');
    var my = ++S.seq;
    [OWN_ZIPS, ZIPS].reduce(function (prev, base) {
      // our own ZIP table first, then the bids repo's copy of the same points (2026-10-29: no outside geocoder)
      return prev.catch(function () { return getJSON(base + z.slice(0, 2) + '.json', 6000).then(function (t) {
      var p = t && t[z];
      if (Array.isArray(p) && isFinite(+p[0]) && isFinite(+p[1]) && !(+p[0] === 0 && +p[1] === 0)) return { lat: +p[0], lon: +p[1] };
      throw new Error('not in table');
      }); });
    }, Promise.reject()).then(function (p) { if (my !== S.seq) return; S.here = p; S.label = 'ZIP ' + z; status(''); render(); })
      .catch(function () { if (my === S.seq) { unhold(); status('Could not find ZIP ' + z + '. Check it and try again.', true); } });
  }
  function seg(attr, set) {
    var bs = document.querySelectorAll('[' + attr + ']');
    for (var i = 0; i < bs.length; i++) bs[i].addEventListener('click', function () {
      set(this.getAttribute(attr)); sync(); save(); render();
    });
  }
  function sync() {
    var a = document.querySelectorAll('[data-sex]'), g = document.querySelectorAll('[data-grade]'), i;
    for (i = 0; i < a.length; i++) a[i].setAttribute('aria-pressed', String(a[i].getAttribute('data-sex') === S.sex));
    for (i = 0; i < g.length; i++) g[i].setAttribute('aria-pressed', String(g[i].getAttribute('data-grade') === S.grade));
  }
  function init() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (saved) {
      if (saved.sex === 'steers' || saved.sex === 'heifers') S.sex = saved.sex;
      if (saved.grade === '1' || saved.grade === '1-2') S.grade = saved.grade;
      if (CLASSES.indexOf(+saved.cls) >= 0) S.cls = +saved.cls;
      if (/^\d{5}$/.test(saved.zip || '')) $('sb-zip').value = saved.zip;
      if (/^[A-Z]{2}$/.test(saved.state || '')) S.state = saved.state;
      if ($('vog-cog') && /^\$?\d{0,2}(\.\d{0,3})?$/.test(saved.cog || '')) $('vog-cog').value = saved.cog || '';
    }
    if (!$('sb-zip').value && !S.state) {
      var sp = null;
      try { sp = sitePlace(root.AgSavedPlace && root.AgSavedPlace.read()); } catch (e) {}
      if (sp && sp.zip) $('sb-zip').value = sp.zip;
      else if (sp && sp.here) { S.here = sp.here; S.label = sp.label; }
      else if (sp && sp.state) S.state = sp.state;
    }
    if ($('vog-cog')) {
      $('vog-cog').addEventListener('input', function () { save(); renderVog(); });
      $('vog-barn').addEventListener('change', function () { S.vogPick = this.value; renderVog(); });
    }
    sync();
    seg('data-sex', function (v) { S.sex = v; });
    seg('data-grade', function (v) { S.grade = v; });
    if ($('sb-answer')) $('sb-answer').addEventListener('change', function (e) {
      if (e.target && e.target.id === 'sb-cls' && CLASSES.indexOf(+e.target.value) >= 0) { S.cls = +e.target.value; save(); render(); var c = $('sb-cls'); if (c) c.focus(); }
    });
    $('sb-go').addEventListener('click', byZip);
    $('sb-zip').addEventListener('keydown', function (e) { if (e.key === 'Enter') byZip(); });
    $('sb-state').addEventListener('change', function () { S.state = this.value; save(); render(); });
    getJSON(DATA + '?t=' + Math.floor(Date.now() / 6e5), 9000).then(function (d) {
      if (!d || !(finderBarns(d).length || (d.states || []).some(hasSales))) return unwait();
      S.data = d;
      var st = {}, sel = $('sb-state');
      finderBarns(d).concat(d.states || []).forEach(function (b) { if (hasSales(b)) st[b.state] = 1; });
      (d.own || []).forEach(function (b) { if (/^[A-Z]{2}$/.test(b.state || '')) st[b.state] = 1; });
      Object.keys(st).sort().forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = k; sel.appendChild(o); });
      $('sb-controls').hidden = false;
      if (S.state && st[S.state]) sel.value = S.state; else S.state = '';
      if (!S.state && $('sb-zip').value) byZip(); else render();
      unwait();
    }).catch(unwait);
  }
  /* the page holds the controls and the glance from the first paint (sb-wait, sb-gwait in the page); once the file has
     loaded or failed they take their real state. Without a file: no heading, the failure box ("Prices did not load"),
     and the glance baked into the page (bake_seo.py auction-glance), the only prices there are */
  /* a saved place: the page held a screen of room for the barn list (sb-zhold) so the cards land without moving what
     is on screen; it goes once they are drawn or the lookup fails */
  function unhold() { var a = document.querySelector('.sb-zhold'); if (a) a.classList.remove('sb-zhold'); }
  function unwait() {
    var a = document.querySelector('.sb-wait');
    if (!a) return;
    if (!S.data) {
      unhold();
      $('sb-head').textContent = '';
      $('sb-empty').hidden = false;
      var g = $('sb-glance');
      if (g && g.querySelector('li')) g.hidden = false;
    }
    a.classList.remove('sb-wait', 'sb-gwait');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})(typeof self !== 'undefined' ? self : this);
