/* components/fert-coops.js -- "What co-ops are posting" on /fertilizer.
 *
 * Reads data/fertilizer-coops.json, written by scripts/fetch_coop_fert.py on a
 * GitHub runner (.github/workflows/fertilizer-coops.yml) from the prices farm
 * co-ops post on their own websites. Every statistic (the middle price, the
 * count, the range, stale and flagged rows) is computed there; this file only
 * draws it.
 *
 * RULES
 *   * Nothing is drawn until the file exists and holds at least one current
 *     summarized product: no box, no placeholder, no "coming soon".
 *   * A middle price shows only when the file gives one (enough co-ops).
 *     Otherwise the card shows the co-op count and the range in words.
 *   * Every co-op is named, and linked to its own page when it has one we
 *     checked (a co-op with no url is named with no link). Prices are what
 *     the co-op posts; the copy says to call and confirm.
 *   * Only the co-ops' own prices. No other source is drawn or blended in
 *     (2026-10-15 and 16).
 *   * One age rule (Dec 6, 2026): a price counts while it is stale_days (60) old
 *     or less on the reader's own day (Central), the rule components/fert-pick.js
 *     and scripts/fetch_coop_fert.py use. The file is written on weekdays, so a
 *     price that passes 60 days on a weekend is dropped here and the products are
 *     summed again from the current rows, exactly as the reader would (reage()).
 *     With no today given, the file's own read day is used (the bake: no clock).
 */
(function (root) {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var BASIS = { prepay: 'pre-pay', charge: 'charge', list: 'ton price', cash: 'cash', discount: 'cash discount', cash_pickup: 'cash pickup' };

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
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function cents(n) { return Math.round(n) === n ? money(n) : '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function safeUrl(u) { return /^https:\/\//.test(String(u || '')) ? String(u) : ''; }
  function list(xs) { return xs.length < 3 ? xs.join(' and ') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; }
  var WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
  function count(n, one, many) { return (n < 10 ? WORDS[n] : String(n)) + ' ' + (n === 1 ? one : many); }

  /* Days from a posted date to today, both calendar days (YYYY-MM-DD); null without both. */
  function days(iso, today) {
    if (!isDate(iso) || !isDate(today)) return null;
    var a = iso.split('-'), b = today.split('-');
    return Math.round((Date.UTC(+b[0], +b[1] - 1, +b[2]) - Date.UTC(+a[0], +a[1] - 1, +a[2])) / 864e5);
  }
  /* The reader's day in Central time, the day fert-pick.js counts from. */
  function ctToday(now) {
    var t = now == null ? new Date() : new Date(now);
    try { return t.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }); } catch (e) { return t.toISOString().slice(0, 10); }
  }
  function readDay(d) { var g = String((d && d.generated) || '').slice(0, 10); return isDate(g) ? g : null; }
  function median(xs) {
    xs = xs.slice().sort(function (a, b) { return a - b; });
    var n = xs.length;
    if (!n) return null;
    return n % 2 ? xs[(n - 1) / 2] : Math.round((xs[n / 2 - 1] + xs[n / 2]) / 2 * 100) / 100;
  }
  /* The file as it stands on today: every row aged again (never made younger), and each product summed again
     from the rows still current, with scripts/fetch_coop_fert.py summarize()'s rules (one price per co-op, its
     first current dated unflagged row; a middle from min_median co-ops up; far from the others at 3 or more).
     A product with no current row left is dropped. today missing: the file's own read day (nothing changes). */
  function reage(d, today) {
    if (!d || !Array.isArray(d.summary) || !Array.isArray(d.coops)) return d;
    today = isDate(today) ? today : readDay(d);
    var stale = d.stale_days || 60, minMed = d.min_median || 2;
    if (!today || today <= (readDay(d) || '')) return d;
    var aged = {};   // products with a row that passed stale_days since the file was read
    var coops = d.coops.map(function (c) {
      var o = {}, k;
      for (k in c) if (Object.prototype.hasOwnProperty.call(c, k)) o[k] = c[k];
      o.rows = (c.rows || []).map(function (r) {
        var q = {}, j;
        for (j in r) if (Object.prototype.hasOwnProperty.call(r, j)) q[j] = r[j];
        var a = days(isDate(r.date) ? r.date : r.first_seen, today);
        if (a != null && (q.age_days == null || a > q.age_days)) q.age_days = a;
        q.stale = !!r.stale || a == null || a > stale;
        if (q.stale && !r.stale) { aged[r.product] = 1; delete q.far_from_others; }
        return q;
      });
      return o;
    });
    var summary = [];
    d.summary.forEach(function (p) {
      if (!p || !p.key) return;
      if (!aged[p.key]) { summary.push(p); return; }
      var picks = [];
      coops.forEach(function (c) {
        var r = (c.rows || []).filter(function (x) { return x.product === p.key && good(x.cash) && !x.stale && !(x.flags && x.flags.length) && isDate(x.date); })[0];
        if (r) picks.push({ c: c, r: r });
      });
      if (!picks.length) return;
      var vals = picks.map(function (x) { return x.r.cash; }), far = [];
      if (vals.length >= 3) picks.forEach(function (x) {
        var others = median(picks.filter(function (y) { return y !== x; }).map(function (y) { return y.r.cash; }));
        if (others && Math.abs(x.r.cash - others) / others > 0.25) far.push(x.c.id);
      });
      var ds = picks.map(function (x) { return x.r.date; }).sort();
      summary.push({ key: p.key, name: p.name, symbol: p.symbol, n: vals.length, median: vals.length >= minMed ? median(vals) : null,
        low: Math.min.apply(null, vals), high: Math.max.apply(null, vals), oldest: ds[0], newest: ds[ds.length - 1], undated: 0,
        coops: picks.map(function (x) { return x.c.id; }), far: far });
    });
    var states = {}, out = {}, k2;
    coops.forEach(function (c) { if ((c.rows || []).some(function (r) { return !r.stale; })) states[c.state] = (states[c.state] || 0) + 1; });
    for (k2 in d) if (Object.prototype.hasOwnProperty.call(d, k2)) out[k2] = d[k2];
    out.coops = coops; out.summary = summary; out.states = states; out.today = today;
    out.coops_current = Object.keys(states).reduce(function (n, s) { return n + states[s]; }, 0);
    return out;
  }

  /* The file, or null when it is missing or holds nothing current to show (on today; see reage()). */
  function valid(d, today) {
    d = reage(d, today);
    if (!d || !Array.isArray(d.summary) || !Array.isArray(d.coops)) return null;
    var s = d.summary.filter(function (p) {
      return p && p.key && p.n >= 1 && good(p.low) && good(p.high) && p.low <= p.high &&
        (p.median == null || (good(p.median) && p.low <= p.median && p.median <= p.high)) &&
        ((isDate(p.oldest) && isDate(p.newest)) || (p.oldest == null && p.newest == null && p.undated === p.n));
    });
    if (!s.length) return null;
    var out = {};
    for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) out[k] = d[k];
    out.summary = s;
    return out;
  }

  function byId(d) { var m = {}; d.coops.forEach(function (c) { m[c.id] = c; }); return m; }

  /* The dates the co-ops show. An undated price is listed, never counted (the reader leaves it out). */
  function dateSpan(p) {
    var s = !isDate(p.newest) ? '' : 'newest posted ' + shortDate(p.newest) + (p.oldest !== p.newest ? ', oldest ' + shortDate(p.oldest) : '');
    var u = p.undated > 0 ? (p.undated === p.n ? (p.n === 1 ? 'no date shown' : 'no dates shown') : p.undated + ' with no date shown') : '';
    return s && u ? s + ', ' + u : (s || u);
  }

  function card(p, coops) {
    var big, under;
    if (p.median != null) {
      big = money(p.median);
      under = (p.n === 2 ? 'average of 2 co-ops' : 'middle of ' + p.n + ' co-ops');
    } else if (p.n === 1) {
      var c = coops[p.coops[0]] || {};
      big = money(p.low);
      under = 'one co-op: ' + esc(c.name || '');
    } else if (Math.round(p.low) === Math.round(p.high)) {
      big = money(p.low);
      under = p.n + ' co-ops, same price';
    } else {
      big = money(p.low) + ' to ' + money(p.high);
      under = p.n + ' co-ops, too few for a middle price';
    }
    var range = p.n > 1 && p.median != null
      ? (Math.round(p.low) === Math.round(p.high) ? 'all at ' + money(p.low) : money(p.low) + ' to ' + money(p.high))
      : '';
    return '<div class="fert-price-card fert-coop-card"><div class="fpc-head"><span class="fpc-name">' + esc(p.name) +
      '</span>' + (p.symbol !== p.name ? '<span class="fpc-sym">' + esc(p.symbol) + '</span>' : '') + '</div><div class="fpc-price' + (p.median == null && Math.round(p.low) !== Math.round(p.high) ? ' fcp-range' : '') + '">' + big +
      '</div><div class="fpc-unit">$/ton cash</div><div class="fpc-loc">' + under + '</div>' + (range ? '<div class="fpc-loc">' + range + '</div>' : '') +
      '<div class="fpc-loc">' + dateSpan(p) + '</div></div>';
  }

  function posted(c) {
    if (isDate(c.posted)) return shortDate(c.posted, true);
    var ds = c.rows.filter(function (r) { return isDate(r.date); }).map(function (r) { return r.date; }).sort();
    if (ds.length) return 'by row, to ' + shortDate(ds[ds.length - 1], true);
    return 'not shown';
  }

  function coopTable(d) {
    var rows = d.coops.map(function (c) {
      var cur = c.rows.filter(function (r) { return !r.stale && r.product !== 'other' && r.cash != null; }).length;
      var name = esc(c.name);  // named, not linked: no direct links to data sources
      return '<tr><td class="prod">' + name + (c.town ? '<span class="fcp-town">' + esc(c.town) + '</span>' : '') +
        (c.ok === false ? '<span class="fcp-town">last read failed; older prices shown</span>' : '') + '</td><td>' + esc(c.state) +
        '</td><td>' + esc(posted(c)) + '</td><td>' + cur + '</td></tr>';
    }).join('');
    return '<div class="fert-coop-wrap"><table class="fert-nutrient-table fert-coop-table"><thead><tr><th scope="col">Co-op</th><th scope="col">State</th>' +
      '<th scope="col">Posted</th><th scope="col">Prices</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function rowWhy(r) {
    var w = [];
    if (r.stale) w.push(r.age_days != null ? r.age_days + ' days old, not counted' : 'no date, not counted');
    else if (!isDate(r.date) && r.product !== 'other' && r.cash != null) w.push('no date shown, not counted');
    if (r.flags && r.flags.length) w.push(r.flags.join('; ') + ', not counted');
    if (r.far_from_others) w.push('far from the other co-ops; counted, the middle price is used');
    if (r.product === 'other' && !r.stale) w.push('not summarized');
    return w.join('; ');
  }

  function detail(d) {
    var blocks = d.coops.map(function (c) {
      var trs = c.rows.map(function (r) {
        var when = isDate(r.date) ? shortDate(r.date, true) : (isDate(r.first_seen) ? 'not shown; first seen ' + shortDate(r.first_seen, true) : 'not shown');
        if (r.date_text) when += ' (' + r.date_text + ')';
        var px = Object.keys(r.prices || {}).map(function (b) { return (BASIS[b] || b) + ' ' + cents(r.prices[b]); }).join(', ');
        var why = rowWhy(r);
        return '<li><b>' + esc(r.raw) + '</b> ' + (px || 'not posted per ton') + '<span class="fcp-when">' + esc(when) +
          (why ? '. ' + esc(why) : '') + '</span></li>';
      }).join('');
      var u = safeUrl(c.source_url || c.url);
      var from = u
        ? 'Read from the co-op&rsquo;s own price page' +
          (c.fetched ? ' on ' + esc(shortDate(c.fetched.slice(0, 10), true)) : '')
        : 'The co-op&rsquo;s own prices' + (isDate(c.posted) ? ', dated ' + esc(shortDate(c.posted, true)) : '');
      return '<h3 class="fert-coop-h3">' + esc(c.name) + ', ' + esc(c.state) + '</h3><p class="fert-coop-src">' + from +
        '. Cash price used: ' + esc(c.cash_label || 'cash') + '.</p>' +
        '<ul class="fert-coop-rows">' + trs + '</ul>';
    }).join('');
    return '<details class="fert-coop-math"><summary>Every posted price and how the figures are made</summary>' +
      '<p class="fert-coop-src">' + esc(d.conventions || '') + ' Read ' + esc(shortDate(String(d.generated || '').slice(0, 10), true)) + '.</p>' + blocks + '</details>';
  }

  /* The whole section. '' when there is nothing real to show. */
  function farNote(d, coops) {
    var far = [];
    d.summary.forEach(function (p) {
      (p.far || []).forEach(function (id) {
        var c = coops[id];
        var r = c && c.rows.filter(function (x) { return x.product === p.key && x.far_from_others; })[0];
        if (c && r) far.push(esc(c.name) + '&rsquo;s ' + esc(p.name) + ' (' + money(r.cash) + ')');
      });
    });
    return far.length ? '<p class="fert-coop-note">Far from the other co-ops: ' + far.join('; ') +
      '. Counted, but the middle price is shown so one co-op does not pull the figure.</p>' : '';
  }

  /* the co-ops whose prices are on the cards (Dec 6, 2026: a co-op with no current price is in the table below, not here) */
  function credits(d) {
    var ids = {};
    d.summary.forEach(function (p) { (p.coops || []).forEach(function (id) { ids[id] = 1; }); });
    return list(d.coops.filter(function (c) { return ids[c.id]; }).map(function (c) {
      return esc(c.name);
    }));
  }

  /* The newest date any summarized co-op price shows, or null. */
  function newest(d) {
    var n = null;
    d.summary.forEach(function (p) { if (isDate(p.newest) && (!n || p.newest > n)) n = p.newest; });
    return n;
  }

  /* The line under the hero: newest posted date and the co-op count. */
  var STATE = { KS: 'Kansas', NE: 'Nebraska', OK: 'Oklahoma', IA: 'Iowa', MO: 'Missouri', IL: 'Illinois', CO: 'Colorado', TX: 'Texas', SD: 'South Dakota', ND: 'North Dakota', MN: 'Minnesota', WI: 'Wisconsin' };
  function regionOf(d) { return list(Object.keys(d.states || {}).sort().map(function (s) { return STATE[s] || s; })); }

  /* The line under the hero: which region each number is from, the newest
     posted date and the co-op count. */
  /* Dec 6, 2026 (answers first, no walls of text): one short line. The region is in the lede and the
     heading, so it is not said a third time here. With nothing current: empty().
     Dec 12, 2026: no "Read <date>" here any more. It printed the day the file was written, which moves on a
     run where a co-op page failed. The page says once, in its made-by line, the day every co-op page was last
     read with prices (checkedLine(), the file's checked date, baked by scripts/bake_fert_page.mjs). */
  function bar(data, today) {
    var d = valid(data, today);
    if (!d) return empty(data, today);
    var n = newest(d), ids = {};
    d.summary.forEach(function (p) { (p.coops || []).forEach(function (id) { ids[id] = 1; }); });
    /* the co-ops whose prices are on the cards (a co-op read with no price, or none current, is not counted) */
    return 'From ' + count(Object.keys(ids).length || d.coops_current, 'co-op', 'co-ops') + (n ? ', newest price posted <strong>' + esc(shortDate(n, true)) + '</strong>' : '') +
      staleNote(d, n) + '.';
  }

  /* The made-by line's first sentence: "Data: each co-op’s posted price, last checked Dec 11, 2026.", from the file's
     checked date (fetch_coop_fert.py: the last run that read every co-op page with prices). No checked date in the
     file: the schedule only, never a date it cannot back. */
  function checkedLine(data) {
    var c = String((data && data.checked) || '').slice(0, 10);
    return 'Data: each co-op’s posted price, ' + (isDate(c) ? 'last checked ' + shortDate(c, true) : 'read each weekday') + '.';
  }

  /* The newest date any co-op row shows with a real cash price and no flag, current or not. */
  function last(data) {
    var n = null;
    ((data && data.coops) || []).forEach(function (c) {
      (c.rows || []).forEach(function (r) { if (r && good(r.cash) && isDate(r.date) && !(r.flags && r.flags.length) && (!n || r.date > n)) n = r.date; });
    });
    return n;
  }
  /* The file read, but no co-op price is current (Dec 6, 2026: the Kansas sheets of Oct 6 and Oct 12 pass 60 days).
     Said plainly, with the last posting date and the way to the labelled USDA cross-check on the page. When the page
     draws the USDA lead box (Dec 6) it replaces this line with the last co-op date. '' for no file. */
  function empty(data, today) {
    if (!data || !Array.isArray(data.coops) || !Array.isArray(data.summary) || valid(data, today)) return '';
    var l = last(data);
    return 'No co-op has posted a price in the last ' + esc(data.stale_days || 60) + ' days.' + (l ? ' Last: ' + esc(shortDate(l, true)) + '.' : '') +
      ' To compare, see the <a href="#usda-check">dealer survey</a> below.';
  }

  /* Nov 12, 2026 (SEO audit, item 9): the co-ops are read every weekday, but a co-op changes its posted price only now and
     then, so the newest price can be weeks old while the read is today. Said plainly once it is over a week old, from the
     file's own read date (never the reader's clock), so "this week" is never implied for an older price. */
  function staleNote(d, n) {
    var g = String(d.generated || '').slice(0, 10);
    if (!isDate(g) || !n) return '';
    var t = isDate(d.today) && d.today > g ? d.today : g;
    var a = days(n, t);
    if (!(a > 7)) return '';
    return ', ' + a + ' days ago';
  }

  /* The top of the page: the co-op price cards. '' when there is nothing real. */
  function top(data, today) {
    var d = valid(data, today);
    if (!d) return '';
    var coops = byId(d), reg = regionOf(d), ids = {};
    /* Dec 15, 2026 (Sig): one co-op with prices on the cards is said in the singular, "What one Kansas co-op is posting" */
    d.summary.forEach(function (p) { (p.coops || []).forEach(function (id) { ids[id] = 1; }); });
    var one = Object.keys(ids).length === 1;
    return '<h2 class="fert-related-title" id="fert-coops-h">What ' + (one ? 'one ' : '') + esc(reg || '') + (reg ? ' ' : '') + (one ? 'co-op is' : 'co-ops are') + ' posting</h2>' +
      '<div class="fert-cards">' + d.summary.map(function (p) { return card(p, coops); }).join('') + '</div>' +
      farNote(d, coops) +
      '<p class="fert-coop-note">Prices from ' + credits(d) + '. <a href="#fert-coops-more-h">Every co-op and every posted price</a>.</p>';
  }

  /* Lower down: the co-op table and every posted price. */
  function more(data, today) {
    var d = valid(data, today);
    if (!d) return '';
    return '<h2 class="fert-related-title" id="fert-coops-more-h">Where the co-op prices come from</h2>' +
      coopTable(d) +
      '<p class="fert-coop-note">Rows over ' + esc(d.stale_days) + ' days old are listed below but not counted.</p>' +
      detail(d);
  }

  function section(data, today) {
    var t = top(data, today);
    return t ? t + more(data, today) : '';
  }

  var api = { valid: valid, reage: reage, section: section, top: top, more: more, bar: bar, checkedLine: checkedLine, empty: empty, last: last, newest: newest,
    card: card, posted: posted, shortDate: shortDate, days: days, ctToday: ctToday, STATE: STATE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FertCoops = api;
})(typeof window !== 'undefined' ? window : this);
