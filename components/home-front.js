/* components/home-front.js: the front page on /index1 (Nov 20, 2026; fx/index1-bold, owner: "go bold on index1, i want to
   be blown away"). One answer for the reader's place, then the world around it, one card per topic.

   THE ANSWER (#fp-hero), read at once.
   - Saved place (components/saved-place.js, with town and coordinates): the best corn and soybean bid within 50 miles from
     the elevator boards our network reads (dnilgis.github.io/bids data/merged-index.json, the file the home page and
     /cash-bids read). Only a current-delivery bid counts (spot, this month, this fall's new crop, or a range ending this
     month or next; never a later month or next year's new crop), only plain corn and soybeans (no Plenish, white, IP,
     organic or food grade), and only a board posted in the current or the previous trading session. n, low and high come
     from that same set. Each tile prints the cash price, the elevator on its own line, the distance and the basis with the
     board's own futures month (no month on file: no basis printed), when the board posted (components/bid-age.js
     ageLine, else "Posted 9:10 am") and the change against the same board's last bid on an earlier trading day
     (data/bids-prev/<ST>.json): "vs Thu's bid", or the date when that bid is older than the trading day before.
     Under them, one line: rain at the place in the 24 hours to the radar file's end (NOAA MRMS radar with gauges,
     data/radar-rain), left out when that end is more than 30 hours old.
   - No place: Iowa's median corn basis and its week's move (data/basis-states.json), and how many Corn Belt counties had
     0.10 in of rain in the 24 hours (data/radar-rain/county-<st>.json).
   - "Updated 9:16 am": when the file behind the two numbers was written, Central time, in grey; the dot beside it turns
     green only while that is under an hour old.

   THE WORLD (#fp-world), read when it comes near the screen. Every card: the topic and place, one number, one line on what it
   means, a dated source, a tap to the full tool. Feature cards carry a picture: bids (a map of the elevators around the reader,
   placed by distance and bearing, the best in gold; no place: soybean basis by state), rain, markets. Compact cards carry
   none: the county's middle farmland price with a recent sale under it, anhydrous from the co-op price sheets (the reader's state, else the middle of all) with the USDA average as a labelled cross-check, ARC/PLC, and the Rain Print through its order-by date (Dec 9, 2026; from data/rain-print.json, never typed). Funds is cut (Dec 1, 2026).
   Soil (NCCPI, CSR2) joins once a county soil file exists; there is none yet, so no soil card, never an empty one. The Friday
   Chart card shows only when /infographic/latest.json names a chart from the last 13 days and its spot is below the screen.

   RULES
   - Each box holds a fixed height (css/home-front.css) and the copy is written to fit it; nothing is clamped or cut.
   - A file that does not answer leaves that card's own "could not read" line, never an old number.
   - Motion: a number counts up once from 90% of itself when it first shows, a line draws once; none with reduced motion.
   - Colour carries meaning only: green up, red down (a basis that rises is stronger, so green); a cost that rises is not
     good news, so a fertilizer move stays neutral.
   - The place never leaves the browser: every file read is a whole state, county set or the whole country.
   window.AgHomeFront (node: module.exports, test/index1-front.test.mjs; test/home-front.test.mjs is the old home's). */
(function (root) {
  'use strict';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var NET = 'https://dnilgis.github.io/bids/data/merged-index.json';
  var FUT_TOL = { corn: 0.08, soybeans: 0.2 };
  var RADIUS = 50, RAIN_MAX_H = 30, WOW_MAX = 50;  /* cents a state's middle basis can move in a week before it is withheld as a misread */
  var BELT = ['IA', 'IL', 'IN', 'OH', 'MN', 'NE', 'WI', 'MO', 'SD', 'KS', 'ND', 'MI'];
  var STN = { IA: 'Iowa', IL: 'Illinois', IN: 'Indiana', OH: 'Ohio', MN: 'Minnesota', NE: 'Nebraska', WI: 'Wisconsin', MO: 'Missouri',
    SD: 'South Dakota', KS: 'Kansas', ND: 'North Dakota', MI: 'Michigan', KY: 'Kentucky', TN: 'Tennessee', AR: 'Arkansas', OK: 'Oklahoma',
    TX: 'Texas', CO: 'Colorado', MT: 'Montana', PA: 'Pennsylvania', NY: 'New York', FL: 'Florida', NJ: 'New Jersey', VT: 'Vermont' };
  var MINUS = '−';
  /* plain corn and soybeans: a board's specialty rows never stand for the market */
  var SPECIAL = /plenish|white|\bip\b|identity|non.?gmo|organic|food|waxy|oleic|see.?mor|seed|blue|popcorn|canadian/i;

  /* ethanol plants post corn bids like an elevator; the card says how many of its count are plants it can tell by the operator's name, so "at least" */
  var ETH = /\b(poet|verbio|ethanol|lincolnway energy|green plains|big river|absolute energy|homeland energy|little sioux corn|siouxland energy|southwest iowa renewable|al-corn|granite falls energy|golden grain|cardinal|glacial lakes|heron lake|highwater|chippewa valley|lake area corn|dakota ethanol|western plains|husker ag|amaizing|iroquois bio|adkins energy|patriot renewable|illinois river energy|lincolnland agri-energy|east kansas agri-energy|red trail|ringneck energy|guardian energy|bushmills|show me ethanol|marquis|badger state|united wisconsin grain|ace ethanol|golden triangle energy|mid-missouri energy|nugen energy|one earth energy|red river energy|sandhills renewable energy)\b/i;
  /* "at least 1 is an ethanol plant", "at least 5 are ethanol plants" */
  function ethWords(n) { return 'at least ' + n + (n === 1 ? ' is an ethanol plant' : ' are ethanol plants'); }
  function PXs() { return root.AgPxStamp || (typeof require === 'function' ? require('./price-local.js') : null); }
  function AGE() { return root.AgBidAge || (typeof require === 'function' ? require('./bid-age.js') : null); }

  /* ------------------------------------------------------------------ pure helpers (tested in node) */
  function num(x) { return typeof x === 'number' && isFinite(x); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ct(t) {
    var d = new Date(t);
    if (!isFinite(d.getTime())) return null;
    try {
      var p = {};
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', weekday: 'short' })
        .formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
      return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour % 24, mm: +p.minute, wd: p.weekday };
    } catch (e) { return null; }
  }
  function isoOf(p) { return p.y + '-' + (p.m < 10 ? '0' : '') + p.m + '-' + (p.d < 10 ? '0' : '') + p.d; }
  function ctIso(t) { var p = ct(t); return p ? isoOf(p) : ''; }
  function hm(p) { var h = p.hh % 12 || 12; return h + ':' + (p.mm < 10 ? '0' : '') + p.mm + ' ' + (p.hh < 12 ? 'am' : 'pm'); }
  function dayNum(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : NaN; }
  function isoDay(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }
  /* a moment in Central, as short as the day allows: "6:42 am" today, "Thu 9:10 pm" this week, "Nov 12" before */
  function when(t, now) {
    var p = ct(t), n = ct(now == null ? Date.now() : now);
    if (!p || !n) return '';
    var days = dayNum(isoOf(n)) - dayNum(isoOf(p));
    if (days === 0) return hm(p);
    if (days > 0 && days < 6) return p.wd + ' ' + hm(p);
    return MON[p.m - 1] + ' ' + p.d;
  }
  function md(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? MON[+m[2] - 1] + ' ' + (+m[3]) : ''; }
  function dayName(iso) { var n = dayNum(iso); return isFinite(n) ? WD[new Date(n * 864e5).getUTCDay()] : ''; }
  function comma(n) { return Math.round(n).toLocaleString('en-US'); }
  function money(v, dp) { var s = Math.abs(v).toFixed(dp || 0).split('.'); return (v < 0 ? MINUS : '') + '$' + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (s[1] ? '.' + s[1] : ''); }
  /* cents like the pit: 3 -> "3¢", 1.25 -> "1¼¢", 0.5 -> "½¢" */
  function cents(c) { var q = Math.round(Math.abs(c) * 4), w = Math.floor(q / 4), f = q % 4; return (w || !f ? String(w) : '') + ['', '¼', '½', '¾'][f] + '¢'; }
  function fnv(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }
  function miles(a, b, c, d) {
    var R = 3958.8, r = Math.PI / 180, x = Math.sin((c - a) * r / 2), y = Math.sin((d - b) * r / 2);
    return R * 2 * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
  }
  /* trading days (components/price-local.js, the futures pages' calendar) */
  function prevTrading(iso) {
    var P = PXs(), n = dayNum(iso) - 1, k = 0;
    while (P && !P.isTradingDay(isoDay(n)) && k++ < 10) n--;
    return isoDay(n);
  }
  /* the first day a bid may be from: the session before the current (or last) one */
  function freshFrom(now) {
    var P = PXs(), today = ctIso(now == null ? Date.now() : now);
    var last = P && P.isTradingDay(today) ? today : prevTrading(today);
    return prevTrading(last);
  }
  /* a current-delivery period: spot, this month, this fall's new crop, or a range ending this month or next */
  function currentDelivery(period, now) {
    var p = String(period || ''), t = ct(now == null ? Date.now() : now);
    if (!t) return false;
    var ym = function (y, m) { return y + '-' + (m < 10 ? '0' : '') + m; };
    var cur = ym(t.y, t.m), next = t.m === 12 ? ym(t.y + 1, 1) : ym(t.y, t.m + 1), crop = t.m >= 9 ? t.y : t.y - 1;
    if (p === 'spot' || p === cur || p === 'newcrop-' + crop) return true;
    var r = /^(\d{4}-\d{2})\/(\d{4}-\d{2})$/.exec(p);
    return !!(r && r[1] <= cur && (r[2] === cur || r[2] === next));
  }
  function plain(crop, commodity) {
    var c = String(commodity || '');
    if (SPECIAL.test(c)) return false;
    return crop === 'corn' ? !/soy|bean|wheat|milo|sorghum/i.test(c) : !/corn|wheat|milo|sorghum/i.test(c);
  }
  /* the elevator as the network names it, written to fit one line: in full, else without the state, else the company */
  function placeName(p, max) {
    var city = String(p.town || p.city || '').trim(), st = String(p.state || '').trim(), op = String(p.operator || '').trim();
    if (city && op && city.toLowerCase() === op.toLowerCase()) city = '';
    city = city.replace(/,\s*[A-Za-z]{2}\s*$/, '');
    var c = [op && city ? op + ', ' + city + (st ? ', ' + st : '') : op || city, op && city ? op + ', ' + city : '', op];
    max = max || 38;
    for (var i = 0; i < c.length; i++) if (c[i] && c[i].length <= max) return c[i];
    return op || city;
  }
  /* the board's own futures month: "November '26 (2026-12)" -> "Dec"; none on file -> '' */
  function futMonth(delivery) { var m = /\((\d{4})-(\d{2})\)\s*$/.exec(String(delivery || '')); return m ? MON[+m[2] - 1] : ''; }
  /* basis with its month, or '' (never a basis without its month) */
  function basisWords(c, mon, inferred) {
    if (!num(c) || !mon) return '';
    var m = mon + (inferred ? ', front month' : '');
    if (Math.round(Math.abs(c) * 4) === 0) return 'even with ' + m;
    return cents(c) + (c < 0 ? ' under ' : ' over ') + m;
  }
  /* a board that names no futures month (139 of 154 rows in the feed on Nov 20) is read the way bid-age.js and the cash-bids
     pages read it: against the front month the price file names for the crop, and said so ("front month"). fut: {corn, soybeans}
     as {mon, px, ticker, all} from the price file (headlineMonths). A row's month is inferred only when the front month is strictly the
     nearest listed contract to the price its basis implies (cash minus basis), inside the outer bound FUT_TOL: a bid quoted against
     March is never called Jan, and a tie gives none. No month: no basis is printed. */
  function headlineMonths(P, now) {
    var PX = PXs(), out = {};
    if (!P || !P.quotes || !PX) return out;
    var Q = PX.roll(P.quotes, new Date(now == null ? Date.now() : now));
    [['corn', 'corn'], ['soybeans', 'beans']].forEach(function (c) {
      var h = PX.headline({ quotes: Q, nearby: P.nearby }, c[1]), m = h && h.q ? /^([A-Z][a-z]{2})/.exec(PX.label(h.q.ticker)) : null;
      if (!m || !h.q || !num(h.q.close)) return;
      /* every dated contract the file lists (corn-dec26, beans-mar27 ...), so a basis can be placed against the nearest one */
      var all = [];
      Object.keys(Q).forEach(function (k) {
        var q = Q[k], mm = new RegExp('^' + c[1] + '-[a-z]{3}\\d{2}$').test(k), lb = mm && q && num(q.close) ? PX.label(q.ticker) : '';
        if (lb && q.stale !== true) all.push({ key: k, mon: lb.slice(0, 3), px: q.close / 100, ticker: q.ticker });
      });
      out[c[0]] = { mon: m[1], px: h.q.close / 100, ticker: h.q.ticker, all: all };
    });
    return out;
  }
  /* the contract a basis is quoted against: the one whose price is nearest to cash minus basis. It is the front month only when that
     one is strictly nearest (a tie, or another month nearer, gives none) and inside the outer bound FUT_TOL. */
  function frontIfNearest(f, implied, crop) {
    if (!f || !f.all || !f.all.length || !num(implied)) return false;
    var best = null, second = Infinity;
    f.all.forEach(function (x) {
      var g = Math.abs(implied - x.px);
      if (!best || g < best.g - 1e-9) { if (best) second = Math.min(second, best.g); best = { x: x, g: g }; }
      else second = Math.min(second, g);
    });
    return !!best && best.x.ticker === f.ticker && best.g < second - 1e-9 && best.g <= FUT_TOL[crop];
  }
  /* the bids within RADIUS miles, per crop: {best, nearest, n, lo, hi, rows: [{cash, d, lat, lon, name}]}, from one set:
     a current-delivery, plain-commodity bid in dollars from a board posted in the current or previous session */
  /* Nov 20, 2026: the one rule for a best bid (components/bid-filter.js isPlainCurrent) has the last word too;
     this page's own current-delivery and plain tests are stricter and stay. No rule loaded: no bids, never
     unfiltered ones. */
  function bidRule() {
    var w = typeof window !== 'undefined' && window.AG && window.AG.bidFilter;
    if (w && w.isPlainCurrent) return w;
    try { if (typeof module === 'object' && module.exports) return require('./bid-filter.js'); } catch (e) { /* none */ }
    return null;
  }
  function nearBids(idx, lat, lon, now, fut) {
    var out = { corn: null, soybeans: null, generated: idx && idx.generated || '', rolled: {} }, BR = bidRule();
    if (!idx || !Array.isArray(idx.places) || !num(lat) || !num(lon) || !BR) return out;
    var t = now == null ? Date.now() : now, from = freshFrom(t);
    idx.places.forEach(function (p) {
      if (!p || !num(p.lat) || !num(p.lon) || (p.currency || 'USD') !== 'USD' || !p.now) return;
      var posted = p.pricedAt || p.checkedAt || '', pt = Date.parse(posted);
      if (!isFinite(pt) || pt - t > 36e5 || ctIso(pt) < from) return;
      var d = miles(lat, lon, p.lat, p.lon);
      if (d > RADIUS) return;
      ['corn', 'soybeans'].forEach(function (c) {
        var n = p.now[c];
        if (!n || !num(n.cash) || n.cash <= 0 || !plain(c, n.commodity)) return;
        /* a board still quoting last month's delivery after the month turned (every board near Ames on Nov 29 says 2026-11):
           counted, never headlined; the page says so instead of "no reading" */
        if (!currentDelivery(n.period, t)) {
          var pm = /^(\d{4})-(\d{2})$/.exec(String(n.period || '')), tc = ct(t);
          if (pm && tc && +pm[1] * 12 + +pm[2] === tc.y * 12 + tc.m - 1) { var ro = out.rolled[c] || (out.rolled[c] = { n: 0, mon: MON[+pm[2] - 1], next: MON[+pm[2] % 12] }); ro.n++; }
          return;
        }
        if (!BR.isPlainCurrent({ commodity: n.commodity || c, crop: c, cash: n.cash, period: n.period }, t)) return;
        var row = { cash: n.cash, basis: num(n.basisCents) ? n.basisCents : num(n.basis) ? n.basis * 100 : null, mon: futMonth(n.delivery), d: d,
          lat: p.lat, lon: p.lon, name: placeName(p), op: String(p.operator || ''), posted: posted, st: p.state, com: String(n.commodity || ''),
          key: p.place && n.period ? fnv(p.place + '|' + c + '|' + n.period) : '' };
        var f = fut && fut[c];
        if (!row.mon && f && num(row.basis) && frontIfNearest(f, n.cash - row.basis / 100, c)) { row.mon = f.mon; row.inferred = true; }
        row.eth = ETH.test(String(p.operator || ''));
        var o = out[c] || (out[c] = { best: null, nearest: null, n: 0, lo: Infinity, hi: -Infinity, rows: [], eth: 0 });
        if (row.eth) o.eth++;
        o.n++; o.rows.push(row);
        if (n.cash < o.lo) o.lo = n.cash;
        if (n.cash > o.hi) o.hi = n.cash;
        if (!o.best || n.cash > o.best.cash || (n.cash === o.best.cash && d < o.best.d)) o.best = row;
        if (!o.nearest || d < o.nearest.d) o.nearest = row;
      });
    });
    return out;
  }
  /* the change against the same board's last bid on an earlier trading day: {c (cents), since (ISO), gap (older than the
     trading day before)} or null */
  function moveSince(prev, row) {
    var hist = prev && prev.rows && row && row.key ? prev.rows[row.key] : null, on = row && row.posted ? ctIso(row.posted) : '';
    if (!Array.isArray(hist) || !on) return null;
    /* an entry of another commodity (bids-prev's 4th field, Nov 20, 2026) is never the day before */
    var p = null, tag = String(row.com || '').toLowerCase().split(/\s+/).filter(Boolean).join(' ');
    /* a board is recorded every weekday, a market holiday too (Thanksgiving's boards repeat Wednesday's), but a holiday is no day of
       bids: the change is against the last trading day's, and says that day */
    var PX = PXs();
    hist.forEach(function (h) { if (h && h[0] < on && num(h[1]) && (!PX || PX.isTradingDay(h[0])) && (h.length < 4 || row.com == null || h[3] === tag)) p = h; });
    if (!p) return null;
    return { c: Math.round((row.cash - p[1]) * 400) / 4, since: p[0], gap: p[0] < prevTrading(on) };
  }
  function moveText(m) {
    if (!m) return { t: '', c: 'nc' };
    var vs = m.gap ? 'vs ' + md(m.since) + ' bid' : 'vs ' + dayName(m.since) + '’s bid';
    if (Math.abs(m.c) < 0.125) return { t: 'Unchanged ' + vs, c: 'nc' };
    return { t: (m.c > 0 ? '▲ ' : '▼ ') + cents(m.c) + ' ' + vs, c: m.c > 0 ? 'up' : 'dn' };
  }
  /* when a board posted: bid-age.js's words between sessions, else "Posted 9:10 am" */
  function postedWords(posted, now) {
    var A = AGE(), a = null;
    try { a = A && A.ageLine ? A.ageLine(posted, new Date(now == null ? Date.now() : now)) : null; } catch (e) { a = null; }
    if (a && a.text) return a.text.replace(/\.$/, '');
    var w = when(posted, now);
    return w ? 'Posted ' + w : '';
  }
  /* a state's network basis for a crop: {cents, wow (cents), wowN (bids in both weeks), n, co, mon, lo, hi, name, gen} or null */
  function stateBasis(B, st, crop) {
    var s = B && B.states && B.states[st], c = s && s.crops && s.crops[crop];
    if (!c || !num(c.median) || !(c.n >= ((B && B.min_n) || 3))) return null;
    /* the file's week move is already in cents (scripts/basis_method.py rounds (basis - last week's) * 100), and the median, low and
       high are dollars. Printed only when the week matches at least min_n bids and stays inside what a basis can move in a week. */
    var wk = num(c.wow) && c.wow_n >= ((B && B.min_n) || 3) && Math.abs(c.wow) <= WOW_MAX;
    return { cents: Math.round(c.median * 100), wow: wk ? c.wow : null, wowN: wk ? c.wow_n : null, n: c.n, co: c.companies || null,
      mon: String(c.label || '').split(' ')[0], lo: num(c.lo) ? Math.round(c.lo * 100) : null, hi: num(c.hi) ? Math.round(c.hi * 100) : null,
      name: s.name || st, gen: B.generated || '' };
  }
  /* the hero's week line: {t, c, n}: "▲ 5¢ on the week" with the bids it is from; none when the file has no week or too few bids */
  function weekWords(s) {
    if (!s || s.wow == null) return { t: '', c: 'nc', n: null };
    if (Math.abs(s.wow) < 0.125) return { t: 'Flat on the week', c: 'nc', n: s.wowN };
    return { t: (s.wow > 0 ? '▲ ' : '▼ ') + cents(s.wow) + ' on the week', c: s.wow > 0 ? 'up' : 'dn', n: s.wowN };
  }
  /* Corn Belt county rain counts from the county files: window 0 = 24 hours, 1 = 7 days */
  function beltRain(files, w) {
    var out = { n: 0, of: 0, states: [], end: '' };
    (files || []).forEach(function (f) {
      if (!f || !f.counties) return;
      var n = 0, of = 0;
      Object.keys(f.counties).forEach(function (k) { var v = f.counties[k]; if (!v || !num(v[w])) return; of++; if (v[w] >= 10) n++; });
      if (!of) return;
      out.n += n; out.of += of; out.states.push({ st: f.st, share: n / of });
      if (!out.end || String(f.data_end) < out.end) out.end = String(f.data_end || '');
    });
    return out.of ? out : null;
  }
  /* the rain line under the bids: "Rain here: 0.00 in, the 24 h to 6 am", or '' when the file ends over 30 hours ago */
  /* a radar file whose window ended more than RAIN_MAX_H hours ago is never a headline: the page withholds it */
  function rainFresh(end, now) { var e = Date.parse(end || ''); return isFinite(e) && (now == null ? Date.now() : now) - e <= RAIN_MAX_H * 36e5; }
  function rainLine(r, now) {
    var t = now == null ? Date.now() : now, e = Date.parse(r && r.end || '');
    if (!r || !num(r.w && r.w[0]) || !isFinite(e) || t - e > RAIN_MAX_H * 36e5) return '';
    return 'Rain here: <b>' + (r.w[0] / 100).toFixed(2) + ' in</b>, the 24 h to ' + esc(when(r.end, t));
  }
  /* the price strip's file, read with price-local.js's rules: corn and soybeans, the overnight move in the overnight hours */
  function futItems(P, now) {
    var PX = PXs();
    if (!P || !P.quotes || !PX) return null;
    var t = now == null ? Date.now() : now, Q = PX.roll(P.quotes, new Date(t)), nb = P.nearby || {}, out = [], stamp = '', ovn = PX.ovnWindow(new Date(t));
    ['corn', 'beans'].forEach(function (k) {
      var key = nb[k] && nb[k].key, q = (key && Q[key]) || Q[k];
      if (!q || !num(q.close)) return;
      var name = (PX.label(q.ticker) || '').split(' ')[0] + ' ' + (k === 'corn' ? 'corn' : 'beans');
      var o = ovn ? PX.overnight(q) : null, net = null;
      if (o && num(o.net)) { net = o.net; if (!stamp) stamp = 'overnight, ' + when(o.at, t); }
      else { var ch = PX.change(q, key); net = ch ? ch.net : null; if (!stamp) stamp = PX.shortStamp(q, P.fetched, new Date(t)); }
      out.push({ name: name, px: q.close, net: net, ovn: !!(o && num(o.net)), day: String(q.close_date || '') });
    });
    return out.length ? { items: out, stamp: stamp } : null;
  }
  /* where a price sits in the 5 years of weekly closes, at the price shown: "Lower than 7 of every 10 weeks since 2021" */
  function rankWords(hist, px, since) {
    var h = (hist || []).filter(num);
    if (h.length < 52 || !num(px)) return '';
    var above = h.filter(function (v) { return v > px; }).length / h.length;
    return above >= 0.5 ? 'Lower than ' + Math.round(above * 10) + ' of every 10 weeks since ' + since :
      'Higher than ' + Math.round((1 - above) * 10) + ' of every 10 weeks since ' + since;
  }
  /* the Daily's date, written "Friday, November 20, 2026" (or ISO) -> "2026-11-20" */
  var MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function dailyIso(s) {
    var t = String(s || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
    var m = /([A-Za-z]+) (\d{1,2}), (\d{4})/.exec(t), i = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
    return i < 0 ? '' : m[3] + '-' + (i < 9 ? '0' : '') + (i + 1) + '-' + (+m[2] < 10 ? '0' : '') + (+m[2]);
  }
  /* a dry week at a place: the 24 h, 3 day and 7 day windows all zero -> the words the file supports (it carries windows,
     not days, so the last rain is said as "none since" the 7-day window's start), else '' */
  function dryWords(r) {
    var w = r && r.w;
    if (!w || w[0] !== 0 || w[1] !== 0 || w[2] !== 0 || !r.weekStart) return '';
    return 'No rain since <b>' + md(ctIso(r.weekStart)) + '</b>, the 7 days to ' + esc(when(r.end)) + '.';
  }
  /* the Daily band's line: a row-crop story for this page (the headline, else the first section that is not livestock), or '' */
  var STOCK = /\b(hogs?|cattle|cows?|pork|beef|milk|dairy|lambs?|feeders?|livestock|cutout|broilers?|eggs?)\b/i;
  function dailyLine(j) {
    if (!j) return '';
    if (j.headline && !STOCK.test(j.headline)) return String(j.headline);
    var s = (j.sections || []).filter(function (x) { return x && x.title && !STOCK.test(x.title); })[0];
    return s ? String(s.title) : '';
  }
  /* fertilizer: the co-op anhydrous price, read the way /fertilizer reads it (components/fert-pick.js over
     data/fertilizer-coops.json): the reader's own state's co-op sheets, else the middle of every current sheet, Iowa as
     the place when none is saved. doc is what AgFertPick.choose returns; st is the place's state ('' for none known). */
  /* how old a sheet is, in the words a farmer says: "5 days", "about 8 weeks" (days from the sheet's date to the doc's own day) */
  function sheetAge(asOf, today) {
    var d = dayNum(today) - dayNum(asOf);
    if (!isFinite(d) || d < 0) return '';
    if (d < 14) return d === 1 ? '1 day' : d + ' days';
    return 'about ' + Math.round(d / 7) + ' weeks';
  }
  /* Dec 1 and Dec 6 on the captured sheets: the older co-ops pass the file's 60 days and drop out, so the count, the
     average and the age are read from the doc each time, never written in. none: the words for no current sheet. */
  var FERT_NONE = { v: 'None posted', s: 'No co-op sheet under 60 days old has an anhydrous price.', src: 'Co-op price sheets' };
  function fertCopy(doc, st, now) {
    var p = (doc && doc.prices || []).filter(function (x) { return x.key === 'anhydrous' && num(x.price) && x.price > 0 && x.as_of; })[0];
    if (!p) return null;
    var FP = root.AgFertPick, names = (FP && FP.NAMES) || {}, own = p.scope === 'state', where = names[st] || STN[st] || '';
    var n = p.n || 1, region = p.region || '', sts = p.states || [];
    var today = doc && /^\d{4}-\d{2}-\d{2}$/.test(String(doc.today || '')) ? doc.today : ctIso(now == null ? Date.now() : now);
    var age = sheetAge(p.as_of, today), tail = age ? ', ' + age + ' old.' : '.';
    /* the word matches the math (fert-pick.js: two co-ops average, three or more take the middle) and the states are named
       as the sheets name them; a line too long for the box drops the "none in" lead, then names the count of states */
    var how = n === 1 ? 'One' : n === 2 ? 'Average of 2' : 'Middle of ' + n, co = n === 1 ? 'co-op' : 'co-ops', s;
    if (own) s = n === 1 ? 'One ' + region + ' co-op’s cash price' + tail : how + ' ' + region + ' co-ops’ cash prices' + tail;
    else {
      var one = sts.length === 1 && region;
      var core = one ? how + ' ' + region + ' ' + co + tail : how + ' ' + co + ' in ' + region + tail;
      var lead = where ? 'None in ' + where + '. ' : '';
      s = (lead + core).length <= 72 ? lead + core : core.length <= 72 ? core : how + ' ' + co + ' in ' + sts.length + ' state' + (sts.length === 1 ? '' : 's') + tail;
    }
    var lo = p.oldest && p.oldest < p.as_of ? p.oldest : p.as_of;
    return { v: p.price, u: 'a ton', s: s, src: 'Co-op sheets, ' + (lo < p.as_of ? md(lo) + ' to ' : '') + md(p.as_of), region: region, n: n, age: age };
  }
  /* the USDA cross-check under the co-op price (Dec 1, 2026, Sig: "the co-op price plus the USDA average as a labelled cross-check").
     The report is the one nearest the reader (data/fert-prices/index.json "nearest": the reader's own state's report when USDA has
     one, else the nearest state's, and the line names that state, so an Iowa reader sees Iowa's report and a Minnesota reader is
     told it is Iowa's). A state with no report nearby gets no line. The figure is the report's own anhydrous average; a report
     more than AMS_MAX_DAYS old, or dated after the page's day, or with no average, gives none. */
  var AMS_MAX_DAYS = 21;
  function usdaPick(idx, st) {
    var n = idx && idx.nearest && st ? idx.nearest[st] : null, rs = idx && Array.isArray(idx.reports) ? idx.reports : [];
    if (!n || !n.id) return null;
    var r = rs.filter(function (x) { return x && x.id === n.id; })[0];
    return r ? { id: r.id, own: n.own === true, region: String(r.region || ''), states: r.states || [] } : null;
  }
  function usdaCross(doc, pick, st, now) {
    var p = doc && Array.isArray(doc.products) ? doc.products.filter(function (x) { return x && x.key === 'anhydrous' && num(x.avg) && x.avg > 0; })[0] : null;
    var rd = doc && /^\d{4}-\d{2}-\d{2}$/.test(String(doc.published || '')) ? doc.published : '';
    if (!p || !rd || !pick || !pick.region) return null;
    var age = dayNum(ctIso(now == null ? Date.now() : now)) - dayNum(rd);
    if (!isFinite(age) || age < 0 || age > AMS_MAX_DAYS) return null;
    var price = money(Math.round(p.avg));
    return { v: Math.round(p.avg), date: md(rd), region: pick.region, own: pick.own,
      s: pick.own ? 'Cross-check: USDA ' + pick.region + ' report, ' + md(rd) + ': ' + price + ' average.'
        : 'Cross-check: nearest USDA report, ' + pick.region + ', ' + md(rd) + ': ' + price + ' average.' };
  }
  /* the Rain Print card (Dec 1, 2026, Sig): fixed prices from data/rain-print.json and the refund line, from the file's
     promote_from through its framed Christmas order-by date (Dec 9, 2026), Central time, inclusive; none outside it, so the
     card is gone on Dec 10 with no one editing the page. Prices are read, never typed; a price that is not a positive number
     leaves its word out, and no price at all leaves no card. The refund line is the order page's own promise, in the third person. */
  function rainPrintCopy(cfg, today) {
    var ISO = /^\d{4}-\d{2}-\d{2}$/;
    if (!cfg || cfg.promote !== true || !ISO.test(String(today || '')) || !ISO.test(String(cfg.promote_from || '')) || !ISO.test(String(cfg.framed_christmas_cutoff || ''))) return null;
    if (today < cfg.promote_from || today > cfg.framed_christmas_cutoff) return null;
    var ok = function (x) { return num(x) && x > 0; }, by = md(cfg.framed_christmas_cutoff);
    if (!ok(cfg.framed12x18)) return null;
    var parts = [];
    if (ok(cfg.digital)) parts.push(money(cfg.digital) + ' digital');
    if (ok(cfg.print12x18)) parts.push(money(cfg.print12x18) + ' print');
    parts.push(money(cfg.framed12x18) + ' framed');
    return { v: money(cfg.framed12x18), u: 'framed', n: cfg.framed12x18,
      s: 'A year of your farm’s rain, printed for the wall. ' + parts.join(', ') + '; shipping included. Order framed by ' + by + ' for Christmas.',
      src: 'A proof first, and a full refund any time before it is printed.', href: '/rain-print?from=home-card&src=home' };
  }
  /* land (Dec 1, 2026, Sig): the county's middle price is the headline and a recent recorded sale sits under it, with where it
     stands against that middle (the lead's own med, n24 and pct). A lead with no middle on file keeps the old shape: the sale first. */
  function landCopy(L, pick) {
    var r = pick && pick.lead;
    if (!r) return null;
    var a = r.acres >= 100 ? Math.round(r.acres) : Math.round(r.acres * 10) / 10;
    var name = STN[pick.st] || pick.st, mine = pick.mine && !pick.covered ? STN[pick.mine] || pick.mine : '';
    var src = mine ? 'No ' + mine + ' sale on file yet. ' + name + ' records.' : String(r.src || name + ' records');
    var hasMid = num(r.med) && r.med > 0 && num(r.n24) && r.n24 > 0;
    if (!hasMid) return { v: r.ppa, k: '', u: '', s: 'Per acre: ' + a + ' acres, ' + r.county + ' County, ' + pick.st + ', ' + md(r.when) + '.', ctx: '', src: src, href: r.url, st: pick.st, mid: false };
    /* another state's county is never shown without saying so: a placed reader with no sale in their state, and a reader with no place, are told it is Illinois */
    var lead0 = mine ? 'No ' + mine + ' data yet. ' + name + ': ' : pick.mine === '' ? name + ': ' : '';
    var s = lead0 + esc(r.county) + ' County’s middle per acre, ' + r.n24 + ' sales in 24 months. Recent sale: <b>' + money(r.ppa) + '</b>, ' + a + ' acres, ' + md(r.when) + (num(r.pct) ? ', ' + (r.pct === 0 ? 'at' : Math.abs(r.pct) + '% ' + (r.pct > 0 ? 'above' : 'under')) + ' it.' : '.');
    return { v: r.med, k: 'Farmland · <b>' + esc(pick.st) + '</b>', u: '', s: s, ctx: '', src: src, href: r.url, st: pick.st, mid: true, kind: 'lead' };
  }
  /* the reader's county middle (Dec 1, 2026, coordinator): from the state's land file (data/land-sales/<st>.json: counties by FIPS with
     name, centre ll and usual {med, n}) and the lead file's state middle. In order: the reader's own county when it has LAND_MIN_N sales in 24
     months; else the nearest county of the reader's state that does, named and with its distance; else the state's middle; else null, and
     the card shows the Illinois lead said plainly. A county is compared by name, never by guess. */
  var LAND_MIN_N = 5;
  function cty(n) { return String(n || '').toLowerCase().replace(/\s+(county|parish|borough)$/i, '').replace(/[^a-z]/g, ''); }
  function landNear(S, lead, st, county, lat, lon) {
    var cs = S && S.counties && S.state === st ? S.counties : null, name = STN[st] || st, good = [];
    if (cs) Object.keys(cs).forEach(function (k) { var c = cs[k]; if (c && c.usual && num(c.usual.med) && c.usual.med > 0 && c.usual.n >= LAND_MIN_N && c.name) good.push(c); });
    var own = county ? good.filter(function (c) { return cty(c.name) === cty(county); })[0] : null;
    if (own) return { kind: 'own', v: own.usual.med, n: own.usual.n, county: own.name, slug: own.slug || '', st: st, src: srcName(S, name) };
    if (good.length && num(lat) && num(lon)) {
      var best = null;
      good.forEach(function (c) { if (!c.ll) return; var d = miles(lat, lon, c.ll[0], c.ll[1]); if (!best || d < best.d) best = { c: c, d: d }; });
      if (best) return { kind: 'nearest', v: best.c.usual.med, n: best.c.usual.n, county: best.c.name, slug: best.c.slug || '', st: st, miles: Math.round(best.d), src: srcName(S, name) };
    }
    var f = lead && lead.farm_filter && lead.farm_filter[st];
    if (f && num(f.state_med) && f.state_med > 0) return { kind: 'state', v: f.state_med, st: st, src: name + ' records' };
    return null;
  }
  function srcName(S, name) { var t = String(S && S.source || '').split(',')[0].trim(); return t && t.length <= 48 ? t : name + ' records'; }
  /* the card for a landNear answer: {v, k, s, src, mid} in the shape landCopy gives */
  function landNearCopy(o) {
    var name = STN[o.st] || o.st, k = 'Farmland · <b>' + esc(o.st) + '</b>', s;
    if (o.kind === 'own') s = esc(o.county) + ' County, ' + esc(o.st) + ', your county: middle per acre of ' + o.n + ' sales in 24 months.';
    else if (o.kind === 'nearest') s = 'Nearest county with sales: ' + esc(o.county) + ' County, ' + esc(o.st) + ', ' + o.miles + ' mi away. Middle per acre of ' + o.n + ' sales in 24 months.';
    else s = esc(name) + ' middle per acre. No county near you has enough sales yet.';
    return { v: o.v, k: k, u: '', s: s, ctx: '', src: o.src, href: '/land-sales/' + name.toLowerCase().replace(/ /g, '-') + (o.slug ? '/' + o.slug : '/'), st: o.st, mid: true, kind: o.kind };
  }
  /* ARC/PLC: when enrollment closes, from the file's own year record, said "closes" until the day has passed and "closed" after */
  /* the estimate's source line: the price is the headline crop's own (from its county record); the USDA report date is corn's, so it
     goes only on corn. No price on the record: no price printed. */
  /* the crop as the page names it, without its irrigation tag ("Soybeans (non-irrigated)" -> "soybeans"; the county page keeps the tag) */
  function cropBase(n) { return String(n || '').replace(/\s*\(.*$/, '').trim(); }
  /* the saved-place ARC card's one sentence; the 2026 number is the headline above it */
  function arcSentence(r, nm, close) {
    var head = r.prog26 === 'none' ? '2026: neither program expected to pay.' : r.prog26 === 'both' ? '2026: both programs expected to pay the same.' : '2026 expected ' + r.prog26 + '.';
    return 'Typical farm, per base acre, ' + nm + ' ' + cropBase(r.crop).toLowerCase() + '. ' + head + ' 2025: ' + money(r.v, 2) + ' before the 5.7% cut.' + (close ? ' ' + close : '');
  }
  function arcSrc(r, nat) {
    var t = 'AGSIST estimate';
    if (r && num(r.price26)) t += ' at USDA’s ' + money(r.price26, 2) + (/^corn$/i.test(cropBase(r.crop)) && nat && nat.usdaDate ? ', ' + nat.usdaDate.replace(/, \d{4}$/, '') : '');
    return t;
  }
  function arcClose(close, now) {
    var c = dayNum(close), t = dayNum(ctIso(now == null ? Date.now() : now));
    if (!isFinite(c) || !isFinite(t)) return '';
    return 'Enrollment ' + (c < t ? 'closed ' : 'closes ') + md(close) + '.';
  }
  /* a board is old when it is from before the last session that has closed and more than a day behind: a Friday board on Sunday is
     the newest there is; a Thursday board on Sunday (Friday's boards are in) is not. Before 9 am the day's boards are not in yet. */
  function oldBoard(posted, now) {
    var t = now == null ? Date.now() : now, pt = Date.parse(posted || ''), P = PXs(), c = ct(t);
    if (!isFinite(pt) || !c || !P) return false;
    var today = isoOf(c), last = P.isTradingDay(today) && c.hh >= 9 ? today : prevTrading(today);
    return ctIso(pt) < last && t - pt > 864e5;
  }
  /* the strip's second corn and soybean items: the first dated December corn and November soybean contract that is not the front
     month (corn-dec27 and beans-nov27 in the file now), so "deferred" is never the front month printed twice. From the quotes the
     strip reads (price-local.js roll). {corn-dec: {key, label, q}, beans-nov: {...}} with only the ones the file can fill. */
  function deferredItems(P, now) {
    var PX = PXs(), out = {};
    if (!P || !P.quotes || !PX) return out;
    var Q = PX.roll(P.quotes, new Date(now == null ? Date.now() : now)), nb = P.nearby || {};
    [['corn-dec', 'corn', 'Z'], ['beans-nov', 'beans', 'X']].forEach(function (d) {
      var front = nb[d[1]] && Q[nb[d[1]].key], ft = front && front.ticker, best = null;
      Object.keys(Q).forEach(function (k) {
        var m = new RegExp('^' + d[1] + '-' + (d[1] === 'corn' ? 'dec' : 'nov') + '(\\d{2})$').exec(k), q = Q[k];
        if (!m || !q || !num(q.close) || !ft || q.ticker === ft || q.stale === true) return;
        if (!best || +m[1] < best.yy) best = { key: k, yy: +m[1], q: q };
      });
      if (best) out[d[0]] = { key: best.key, q: best.q, label: PX.label(best.q.ticker) };
    });
    return out;
  }
  /* the no-place hero's futures line: the two headline contracts, each with its price and its move, dated by the quote's own stamp */
  function futWords(F) {
    if (!F || !F.items || !F.items.length) return null;
    return { items: F.items.map(function (i) { return { name: i.name, px: i.px / 100, net: i.net, ovn: i.ovn }; }), stamp: F.stamp.replace(/^Read /, 'read ') };
  }

  /* ------------------------------------------------------------------ pictures (inline SVG, drawn at the box's own width) */
  var W = 320;
  function svgOpen(H, label) { return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(label) + '">'; }
  function spark(vals, opt) {
    opt = opt || {};
    var H = opt.H || 96, lo = Math.min.apply(null, vals.concat(opt.zero ? [0] : [])), hi = Math.max.apply(null, vals.concat(opt.zero ? [0] : [])), span = hi - lo || 1, n = vals.length;
    var top = 8, bot = opt.labels ? H - 18 : H - 4, y = function (v) { return bot - (v - lo) / span * (bot - top); };
    var pts = vals.map(function (v, i) { return [n > 1 ? 5 + i * (W - 10) / (n - 1) : W / 2, y(v)]; });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join('');
    var e = pts[n - 1], h = svgOpen(H, opt.label || '');
    if (opt.zero && lo < 0 && hi > 0) h += '<line class="fp-g-zero" x1="0" x2="' + W + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '"></line>';
    h += '<path class="fp-g-area" d="' + d + 'L' + e[0].toFixed(1) + ' ' + bot + 'L' + pts[0][0].toFixed(1) + ' ' + bot + 'Z"></path>';
    h += '<path class="fp-g-line" d="' + d + '"></path><circle class="fp-g-end" cx="' + e[0].toFixed(1) + '" cy="' + e[1].toFixed(1) + '" r="4"></circle>';
    if (opt.labels) h += '<text class="fp-g-t" x="1" y="' + (H - 2) + '">' + esc(opt.labels[0]) + '</text><text class="fp-g-t is-me" x="' + (W - 1) + '" y="' + (H - 2) + '" text-anchor="end">' + esc(opt.labels[1]) + '</text>';
    return h + '</svg>';
  }
  /* bars: [{k, v (0..1), me}], each label under its bar */
  function bars(items, label, H) {
    H = H || 140;
    var n = items.length, gap = n > 6 ? 5 : 12, bw = (W - gap * (n - 1)) / n, base = H - 18, h = svgOpen(H, label);
    items.forEach(function (it, i) {
      var x = i * (bw + gap), bh = Math.max(2, Math.round(it.v * (base - 6)));
      h += '<rect class="fp-g-bar' + (it.me ? ' is-me' : '') + '" x="' + x.toFixed(1) + '" y="' + (base - bh) + '" width="' + bw.toFixed(1) + '" height="' + bh + '" rx="2"></rect>' +
        '<text class="fp-g-t' + (it.me ? ' is-me' : '') + '" x="' + (x + bw / 2).toFixed(1) + '" y="' + (H - 2) + '" text-anchor="middle">' + esc(it.k) + '</text>';
    });
    return h + '</svg>';
  }
  /* ranges: [{k, lo, hi, med, me}] on one scale, a state's low to high with its middle as a dot */
  function ranges(items, label, H) {
    H = H || 140;
    var lo = Math.min.apply(null, items.map(function (r) { return r.lo; })), hi = Math.max.apply(null, items.map(function (r) { return r.hi; })), span = hi - lo || 1;
    var cw = W / items.length, base = H - 20, y = function (v) { return base - (v - lo) / span * (base - 8); }, h = svgOpen(H, label);
    items.forEach(function (r, i) {
      var cx = (i + 0.5) * cw;
      h += '<line class="fp-g-rng" x1="' + cx.toFixed(1) + '" x2="' + cx.toFixed(1) + '" y1="' + y(r.lo).toFixed(1) + '" y2="' + y(r.hi).toFixed(1) + '"></line>' +
        '<circle class="fp-g-med" cx="' + cx.toFixed(1) + '" cy="' + y(r.med).toFixed(1) + '" r="' + (r.me ? 5.5 : 4) + '"></circle>' +
        '<text class="fp-g-t' + (r.me ? ' is-me' : '') + '" x="' + cx.toFixed(1) + '" y="' + (H - 2) + '" text-anchor="middle">' + esc(r.k) + '</text>';
    });
    return h + '</svg>';
  }
  /* the bids around the reader: each elevator a dot at its distance and bearing (rings at 25 and 50 mi), shaded and sized by
     its cash bid, the best in gold, the nearest named */
  function bidsMap(o, lat, lon, H) {
    H = H || 140;
    var cx = W / 2, cy = H / 2, R = H / 2 - 8, k = R / RADIUS, cosl = Math.cos(lat * Math.PI / 180), span = (o.hi - o.lo) || 1;
    var pos = function (r) { return [cx + (r.lon - lon) * 69.17 * cosl * k, cy - (r.lat - lat) * 69.17 * k]; };
    var h = svgOpen(H, 'Each corn bid within 50 miles, placed by distance and direction from you, the best in gold');
    [25, 50].forEach(function (m) { h += '<circle class="fp-g-zero" cx="' + cx + '" cy="' + cy + '" r="' + (m * k).toFixed(1) + '"></circle>'; });
    h += '<text class="fp-g-t" x="' + (cx + 50 * k * 0.71 + 3).toFixed(1) + '" y="' + (cy - 50 * k * 0.71).toFixed(1) + '">50 mi</text>';
    o.rows.slice().sort(function (a, b) { return a.cash - b.cash; }).forEach(function (r) {
      if (r === o.best) return;
      var p = pos(r), t = (r.cash - o.lo) / span;
      h += '<circle class="fp-g-pt" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (3 + t * 2.5).toFixed(1) + '" style="opacity:' + (0.3 + t * 0.55).toFixed(2) + '"></circle>';
    });
    h += '<circle class="fp-g-you" cx="' + cx + '" cy="' + cy + '" r="4"></circle><text class="fp-g-t is-me" x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle">you</text>';
    var b = pos(o.best), bl = b[0] > cx;
    h += '<circle class="fp-g-pt is-me" cx="' + b[0].toFixed(1) + '" cy="' + b[1].toFixed(1) + '" r="7"></circle>';
    var short = function (r) { var s = r.op.split(/\s+/).slice(0, 2).join(' '); return (s.length > 16 ? r.op.split(/\s+/)[0] : s).replace(/[\s,.;:]+$/, ''); };
    /* the best's name goes on the side of its dot with room inside the picture; when neither side has it, above the dot, kept inside */
    var btxt = 'best, ' + short(o.best), bw = btxt.length * 5.6, bx = b[0] + (bl ? 11 : -11), ba = bl ? 'start' : 'end', by = b[1] + 4;
    var bx0 = ba === 'start' ? bx : bx - bw;
    if (bx0 < 2 || bx0 + bw > W - 2) {
      var fx = b[0] + (bl ? -11 : 11), fa = bl ? 'end' : 'start', fx0 = fa === 'start' ? fx : fx - bw;
      if (fx0 >= 2 && fx0 + bw <= W - 2) { bx = fx; ba = fa; }
      else { ba = 'middle'; bx = Math.min(W - 2 - bw / 2, Math.max(2 + bw / 2, b[0])); by = b[1] - 11; }
    }
    h += '<text class="fp-g-t is-me" x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" text-anchor="' + ba + '">' + esc(btxt) + '</text>';
    if (o.nearest && o.nearest !== o.best && o.nearest.op !== o.best.op) {
      /* the nearest's name goes beside its dot on the side with room, and never over the "you" dot or its word */
      var q = pos(o.nearest), txt = 'nearest, ' + short(o.nearest), tw = txt.length * 5.6;
      var hitYou = function (x0, x1, y) { return x1 > cx - 12 && x0 < cx + 12 && y > cy - 10 && y < cy + 22; };
      var best = null;
      [[9, 4, 'start'], [-9, 4, 'end'], [0, -10, 'middle'], [0, 18, 'middle']].some(function (c) {
        var x = q[0] + c[0], y = q[1] + c[1], x0 = c[2] === 'start' ? x : c[2] === 'end' ? x - tw : x - tw / 2;
        if (x0 < 0 || x0 + tw > W || y < 10 || y > H - 2) return false;
        var yy = Math.abs(y - b[1]) < 14 && x0 < b[0] + 60 && x0 + tw > b[0] - 60 ? y + 14 : y;
        if (hitYou(x0, x0 + tw, yy) || (c[2] !== 'middle' && hitYou(x0, x0 + tw, yy - 4))) return false;
        best = [x, yy, c[2]]; return true;
      });
      if (!best) best = [q[0] + (q[0] <= cx ? -9 : 9), q[1] + 18, q[0] <= cx ? 'end' : 'start'];
      h += '<text class="fp-g-t" x="' + best[0].toFixed(1) + '" y="' + best[1].toFixed(1) + '" text-anchor="' + best[2] + '">' + esc(txt) + '</text>';
    }
    return h + '</svg>';
  }
  function setW(w) { W = w > 120 ? Math.round(w) : 320; }

  var api = { ct: ct, ctIso: ctIso, when: when, md: md, dayName: dayName, fnv: fnv, miles: miles, placeName: placeName, futMonth: futMonth,
    basisWords: basisWords, currentDelivery: currentDelivery, plain: plain, freshFrom: freshFrom, prevTrading: prevTrading, nearBids: nearBids,
    moveSince: moveSince, moveText: moveText, postedWords: postedWords, stateBasis: stateBasis, beltRain: beltRain, rainLine: rainLine,
    futItems: futItems, rainFresh: rainFresh, noBid: noBid, headlineMonths: headlineMonths, ethWords: ethWords, frontIfNearest: frontIfNearest, rankWords: rankWords, dailyIso: dailyIso, dryWords: dryWords, dailyLine: dailyLine, fertCopy: fertCopy, usdaCross: usdaCross, usdaPick: usdaPick, landNear: landNear, landNearCopy: landNearCopy, rainPrintCopy: rainPrintCopy,
    landCopy: landCopy, weekWords: weekWords, sheetAge: sheetAge, FERT_NONE: FERT_NONE, arcClose: arcClose, arcSrc: arcSrc, arcSentence: arcSentence, cropBase: cropBase, oldBoard: oldBoard, deferredItems: deferredItems, futWords: futWords, spark: spark, bars: bars, ranges: ranges, bidsMap: bidsMap, setW: setW, BELT: BELT, RADIUS: RADIUS, cents: cents };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (!root || !root.document) return;
  root.AgHomeFront = api;

  /* ------------------------------------------------------------------ the page */
  var d = root.document, hero = d.getElementById('fp-hero');
  if (!hero) return;
  var still = false;
  try { still = root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  function $(id) { return d.getElementById(id); }
  function get(u) { return root.AG && root.AG.json ? root.AG.json(u) : root.fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function text(u) { return root.AG && root.AG.text ? root.AG.text(u) : root.fetch(u).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); }); }
  function px(dollars) { var P = root.AG && root.AG.px; return P ? P.priceDollars(dollars, { fracClass: 'fp-fr' }) : esc('$' + dollars.toFixed(2)); }
  function pxT(dollars) { return px(dollars).replace(/<[^>]+>/g, ''); }
  function mv(c) { var P = root.AG && root.AG.px; return P ? P.move(c, { sign: true }) : (c > 0 ? '+' : '') + cents(c); }
  function load(src, name) {
    if (root[name]) return Promise.resolve(root[name]);
    return new Promise(function (ok, no) {
      var s = d.createElement('script'); s.src = src; s.async = true;
      s.onload = function () { root[name] ? ok(root[name]) : no(new Error('no ' + name)); };
      s.onerror = function () { no(new Error('no ' + name)); };
      d.head.appendChild(s);
    });
  }
  var once = {};
  function memo(k, f) { return once[k] || (once[k] = f().catch(function (e) { delete once[k]; throw e; })); }
  /* the heading is one line of town and (on a wide screen) the date, sized down to fit; on a phone the town has its own line, so it is
     the town's width that is measured. A name that still does not fit at the smallest size is cut with an ellipsis and carries its
     full words as a title, never clipped without a sign. */
  /* the width the words need, whatever the box does with them (a Range measures the text itself, not the box's scroll width) */
  function textW(el) { try { var r = d.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width; } catch (e) { return el.scrollWidth; } }
  function fitH() {
    var e = $('fp-h'), w = $('fp-where'); if (!e || !w) return;
    var blk = root.getComputedStyle(w).display === 'block', t = blk ? w : e;
    e.style.fontSize = ''; w.classList.remove('is-cut'); w.removeAttribute('title');
    var f = parseFloat(root.getComputedStyle(e).fontSize), need = textW(t), room = t.clientWidth;
    if (need > room + 1) {
      f = Math.max(18, Math.floor(f * room / need * 10) / 10 - 0.1);
      e.style.fontSize = f + 'px';
      while (textW(t) > room + 1 && f > 18) { f = Math.max(18, f - 0.5); e.style.fontSize = f + 'px'; }
    }
    if (textW(t) > room + 1) { w.classList.add('is-cut'); w.title = w.textContent; }
  }

  /* the number counts up once from 90% of itself, the first time it is on screen; its width is held */
  var seen = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { seen.unobserve(e.target); if (e.target._fpRun) e.target._fpRun(); } });
  }, { threshold: 0.5 }) : null;
  function tick(node, n, fmt) {
    if (still || !seen || !node || !num(n) || n <= 0 || !root.requestAnimationFrame) return;
    var end = node.innerHTML;
    node.style.display = 'inline-block'; node.style.width = Math.ceil(node.getBoundingClientRect().width) + 'px';
    node._fpRun = function () {
      var t0 = 0;
      function step(t) {
        if (!t0) t0 = t;
        var q = Math.min(1, (t - t0) / 600), e = 1 - Math.pow(1 - q, 3);
        if (q < 1) { node.textContent = fmt(n * (0.9 + 0.1 * e)); root.requestAnimationFrame(step); } else node.innerHTML = end;
      }
      root.requestAnimationFrame(step);
    };
    seen.observe(node);
  }
  function draw(box) {
    if (still || !seen) return;
    var p = box.querySelector('.fp-g-line');
    if (!p || !p.getTotalLength) return;
    var svg = p.ownerSVGElement;
    svg.style.setProperty('--len', String(Math.ceil(p.getTotalLength())));
    svg._fpRun = function () { svg.classList.add('fp-draw'); };
    seen.observe(svg);
  }

  /* ---------------- the place */
  function place() {
    var A = root.AgSavedPlace;
    if (!A || !A.read || !A.read()) return Promise.resolve(null);
    return Promise.resolve(A.full ? A.full() : A.read()).then(function (p) {
      if (!p || !p.zip || p.lat == null || !p.town) return null;
      var raw = ''; try { raw = String((JSON.parse(root.localStorage.getItem('agsist-wx-loc') || 'null') || {}).county || ''); } catch (e) {}
      p.countyRaw = raw && A.county && A.county(raw) === p.county ? raw : p.county;
      return p;
    }).catch(function () { return null; });
  }

  /* ---------------- shared reads */
  function bidsAt(p) {
    return Promise.all([memo('net', function () { return get(NET); }), get('/data/prices.json').catch(function () { return null; })]).then(function (a) {
      var idx = a[0], b = nearBids(idx, p.lat, p.lon, Date.now(), headlineMonths(a[1], Date.now())), sts = {};
      ['corn', 'soybeans'].forEach(function (c) { if (b[c] && b[c].best && b[c].best.st) sts[b[c].best.st] = 1; });
      return Promise.all(Object.keys(sts).map(function (s) { return get('/data/bids-prev/' + s + '.json').then(function (j) { return [s, j]; }, function () { return [s, null]; }); }))
        .then(function (list) { var by = {}; list.forEach(function (x) { by[x[0]] = x[1]; }); b.prev = by; return b; });
    });
  }
  function rainAt(p) {
    return memo('rain:' + p.lat + ',' + p.lon, function () {
      return Promise.all([get('/data/radar-rain/index.json'), load('/components/radar-rain.js?v=1', 'AgRadarRain')]).then(function (a) {
        var idx = a[0], R = a[1], st = R.pickState(idx, p.lat, p.lon);
        if (!st) throw new Error('outside');
        return root.fetch('/data/radar-rain/' + st.toLowerCase() + '.bin').then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(R.parse).then(function (f) {
          var w = ['24h', '3d', '7d', 'month'].map(function (k) { return R.lookup(f.header, f.grids[k], p.lat, p.lon); });
          if (w[0] == null) throw new Error('no data');
          return { w: w, end: idx.data_end, monthStart: idx.windows && idx.windows.month && idx.windows.month.start, weekStart: idx.windows && idx.windows['7d'] && idx.windows['7d'].start };
        });
      });
    });
  }
  function belt() {
    return memo('belt', function () {
      return Promise.all(BELT.map(function (s) { return get('/data/radar-rain/county-' + s.toLowerCase() + '.json').catch(function () { return null; }); })).then(function (fs) {
        if (!fs.some(Boolean)) throw new Error('none');
        return fs;
      });
    });
  }

  /* ---------------- the answer */
  function tile(i, o) {
    var box = $('fp-t' + i); if (box) box.classList.remove('fp-baked');  /* the baked no-place words give way to the live ones */
    var v = $('fp-t' + i + '-v');
    v.innerHTML = '<span class="fp-n">' + o.v + '</span>' + (o.u ? '<span class="fp-u">' + esc(o.u) + '</span>' : '');
    var m = $('fp-t' + i + '-m'); m.textContent = o.m || ''; m.className = 'fp-m ' + (o.mc || '');
    $('fp-t' + i + '-w').innerHTML = o.w || '';
    $('fp-t' + i + '-w2').innerHTML = o.w2 || '';
    $('fp-t' + i + '-age').textContent = o.age || '';
    if (o.n != null) tick(v.firstChild, o.n, o.f);
  }
  function tileFail(i, a, b) { tile(i, { v: '<span class="fp-none">No reading</span>', w: esc(a), w2: esc(b || '') }); }
  function stamp(t) {
    var u = $('fp-upd'), l = $('fp-live'), ms = Date.parse(t || '');
    if (!isFinite(ms)) { u.textContent = 'Could not read this morning’s files'; l.classList.remove('is-fresh'); return; }
    u.textContent = 'Updated ' + when(ms);
    l.classList.toggle('is-fresh', Date.now() - ms < 60 * 6e4);
  }
  /* no bid to show: when the boards near the place still quote last month's delivery, say that (it is the month turning, not a
     failure); else no board near the place has a current bid */
  function noBid(c, crop, p) {
    var r = c && c.rolled && c.rolled[crop], nm = crop === 'corn' ? 'corn' : 'soybean';
    if (r) /* what our read shows, never a claim about the boards: the index carries each board's one current row, and these are last month's */
    return { a: 'Our last read lists ' + r.mon + ' delivery', b: 'It has no ' + r.next + ' price yet.', card: r.n + ' ' + nm + ' boards near ' + (p ? p.town : 'you') + ': our last read has ' + r.mon + ' delivery, no ' + r.next + ' price yet.' };
    return { a: 'No current ' + nm + ' bid within 50 mi', b: 'on our elevator network today.', card: 'No current ' + nm + ' bid within 50 mi of ' + (p ? p.town : 'you') + ' on our network today.' };
  }
  function bidTile(i, c, crop, p) {
    var o = c && c[crop], nm = crop === 'corn' ? 'corn' : 'soybean';
    if (!o || !o.best) { var nb = noBid(c, crop, p); tile(i, { v: '<span class="fp-none">No bid</span>', w: esc(nb.a), w2: esc(nb.b) }); return; }
    var b = o.best, m = moveText(moveSince(c.prev && c.prev[b.st], b)), bw = basisWords(b.basis, b.mon, b.inferred);
    tile(i, { v: px(b.cash), m: m.t, mc: m.c, n: b.cash, f: function (x) { return '$' + x.toFixed(2); },
      w: '<b>' + esc(b.name) + '</b>', w2: Math.round(b.d) + ' mi away' + (bw ? ' · ' + esc(bw) : ''),
      age: postedWords(b.posted) + (oldBoard(b.posted) ? ' · older board' : '') });
  }
  function freshLabels() {
    hero.classList.remove('fp-saved');
    $('fp-where').textContent = 'Farm country'; $('fp-set').textContent = 'Set your place'; form.hidden = false;
    $('fp-t1-k').textContent = 'Iowa corn basis'; $('fp-t2-k').textContent = 'Corn Belt rain, 24 hours';
    $('fp-t1').setAttribute('href', '/basis'); $('fp-t2').setAttribute('href', '/rain');
    fitH();
  }
  function savedLabels(p) {
    hero.classList.add('fp-saved');
    $('fp-where').textContent = 'Near ' + p.town + (p.state ? ', ' + p.state : ''); $('fp-set').textContent = 'Change place'; form.hidden = true; btn.setAttribute('aria-expanded', 'false');
    $('fp-t1-k').textContent = 'Best corn bid, 50 mi'; $('fp-t2-k').textContent = 'Best soybean bid, 50 mi';
    $('fp-t1').setAttribute('href', '/cash-bids'); $('fp-t2').setAttribute('href', '/cash-bids');
    fitH();
  }
  function answerSaved(p) {
    $('fp-line').innerHTML = '';
    $('fp-fut-k').textContent = ''; $('fp-fut-d').textContent = '';  /* the baked futures line is for a reader with no place; a saved place's room shows bids */
    bidsAt(p).then(function (b) { bidTile(1, b, 'corn', p); bidTile(2, b, 'soybeans', p); stamp(b.generated); })
      .catch(function () { tileFail(1, 'Could not read the elevator bids', 'just now. Try again in a minute.'); tileFail(2, 'Could not read the elevator bids', 'just now. Try again in a minute.'); stamp(null); });
    rainAt(p).then(function (x) { $('fp-line').innerHTML = rainLine(x); }, function () { $('fp-line').innerHTML = ''; });
  }
  /* no place: corn and soybean futures under the two tiles, the price file's own settle date after them */
  function futHero() {
    var e = $('fp-fut'), k = $('fp-fut-k'), d = $('fp-fut-d');
    if (!e) return;
    get('/data/prices.json').then(function (P) {
      var F = futWords(futItems(P));
      if (!F) throw new Error('none');
      k.innerHTML = F.items.map(function (i) {
        var mvh = i.net == null ? '' : ' <span class="' + (i.net > 0 ? 'up' : i.net < 0 ? 'dn' : 'nc') + '">' + (i.net === 0 ? 'unch' : (i.net > 0 ? '▲ ' : '▼ ') + cents(i.net)) + '</span>';
        return '<b>' + esc(i.name) + '</b> ' + px(i.px) + mvh;
      }).map(function (h) { return '<span class="fp-fut-i">' + h + '</span>'; }).join('');
      d.textContent = 'Futures, ' + F.stamp;
    }).catch(function () { k.textContent = ''; d.textContent = ''; });
  }
  function answerFresh() {
    $('fp-line').textContent = 'Type your ZIP for the best bids within 50 mi of you.';
    futHero();
    get('/data/basis-states.json').then(function (B) {
      var s = stateBasis(B, 'IA', 'corn');
      if (!s) throw new Error('none');
      var w = weekWords(s), cb = w.n ? comma(w.n) + ' bids both weeks, cash minus ' + s.mon : 'Cash minus ' + s.mon + ' futures';
      tile(1, { v: esc(String(Math.abs(s.cents))) + '¢', u: (s.cents < 0 ? 'under ' : 'over ') + s.mon, m: w.t, mc: w.c, n: Math.abs(s.cents), f: function (x) { return Math.round(x) + '¢'; },
        w: 'Middle of <b>' + comma(s.n) + '</b> Iowa elevators’ bids', w2: esc(cb), age: 'Boards read ' + when(s.gen) });
      stamp(s.gen);
    }).catch(function () { tileFail(1, 'Could not read the basis file', 'just now. Try again in a minute.'); stamp(null); });
    belt().then(function (fs) {
      var b = beltRain(fs, 0);
      if (!b) throw new Error('none');
      if (!rainFresh(b.end)) { tile(2, { v: '<span class="fp-none">Not current</span>', w: 'The radar files end ' + esc(when(b.end)) + ',', w2: 'more than a day ago.' }); return; }
      tile(2, { v: comma(b.n), u: b.n === 1 ? 'county' : 'counties', m: 'had 0.10 in or more', mc: 'nc', n: b.n, f: comma,
        w: 'Of <b>' + comma(b.of) + '</b> Corn Belt counties', w2: 'NOAA radar with rain gauges', age: 'The 24 h to ' + when(b.end) });
    }).catch(function () { tileFail(2, 'Could not read the radar file', 'just now. Try again in a minute.'); });
  }

  /* ---------------- the world */
  function card(id, o) {
    var box = $('fp-c-' + id);
    if (!box) return;
    var g = $('fp-c-' + id + '-g');
    $('fp-c-' + id + '-k').innerHTML = o.k || esc(box.getAttribute('data-k0') || '');
    var v = $('fp-c-' + id + '-v');
    v.innerHTML = '<span class="fp-n">' + o.v + '</span>' + (o.u ? '<span class="fp-u">' + esc(o.u) + '</span>' : '');
    $('fp-c-' + id + '-s').innerHTML = o.s || '';
    if (g) g.innerHTML = o.g || '';
    $('fp-c-' + id + '-src').textContent = o.src || '';
    if (o.href) box.setAttribute('href', o.href);
    box.classList.remove('is-off');
    if (o.n != null) tick(v.firstChild, o.n, o.f);
    draw(box);
  }
  function cardFail(id, words, head) {
    var box = $('fp-c-' + id);
    if (!box) return;
    box.classList.add('is-off');
    $('fp-c-' + id + '-k').textContent = box.getAttribute('data-k0') || '';
    $('fp-c-' + id + '-v').textContent = head || 'Could not read';
    $('fp-c-' + id + '-s').textContent = words;
    $('fp-c-' + id + '-src').textContent = '';
    var g = $('fp-c-' + id + '-g'); if (g) g.innerHTML = '';
  }
  function gw(id) { var g = $('fp-c-' + id + '-g'); setW(g ? g.getBoundingClientRect().width : 0); }
  var placeK = function (topic, p) { return esc(topic) + (p ? ' · <b>' + esc(p.town) + '</b>' : ''); };

  function bidsCard(p) {
    if (p) {
      return bidsAt(p).then(function (b) {
        var c = b.corn;
        if (!c || !c.best) { cardFail('bids', noBid(b, 'corn', p).card, 'No bids'); return; }
        gw('bids');
        card('bids', { k: placeK('Corn bids around', p), v: comma(c.n), u: c.n === 1 ? 'elevator' : 'elevators', n: c.n, f: comma,
          s: (c.eth ? 'Within 50 mi: <b>' + px(c.lo) + '</b> to <b>' + px(c.hi) + '</b>, ' + ethWords(c.eth) + '. Gold is best.' : 'Corn bids within 50 mi range <b>' + px(c.lo) + '</b> to <b>' + px(c.hi) + '</b>. Gold is the best bid.'),
          g: bidsMap(c, p.lat, p.lon, 140), src: 'Elevator boards, read ' + when(b.generated), href: '/cash-bids' });
      }).catch(function () { cardFail('bids', 'Could not read the elevator bids just now.'); });
    }
    return get('/data/basis-states.json').then(function (B) {
      var rs = [];
      ['IA', 'IL', 'IN', 'OH', 'MN', 'NE', 'SD', 'KS', 'MO', 'WI'].forEach(function (st) { var s = stateBasis(B, st, 'soybeans'); if (s && s.lo != null && s.hi != null) rs.push({ k: st, lo: s.lo, hi: s.hi, med: s.cents, me: st === 'IA', s: s }); });
      var ia = rs.filter(function (r) { return r.me; })[0];
      if (!ia) throw new Error('none');
      gw('bids');
      card('bids', { k: 'Soybean basis · <b>Corn Belt</b>', v: cents(ia.med), u: (ia.med < 0 ? 'under ' : 'over ') + ia.s.mon + ', Iowa', n: Math.abs(ia.med), f: function (x) { return Math.round(x) + '¢'; },
        s: 'Middle Iowa soybean bid of ' + comma(ia.s.n) + ' elevators. Each line: a state, low bid to high.',
        g: ranges(rs, 'Soybean basis by state, low to high, with the middle', 140), src: 'Elevator boards, read ' + md(ctIso(B.generated)), href: '/basis' });
    }).catch(function () { cardFail('bids', 'Could not read the basis file just now.'); });
  }
  function rainCard(p) {
    if (p) {
      return rainAt(p).then(function (x) {
        if (!rainFresh(x.end)) { cardFail('rain', 'The radar file ends ' + when(x.end) + ', more than a day ago. Not shown until it is current.', 'Not current'); return; }
        var w = x.w, top = Math.max.apply(null, w.slice(0, 3).map(function (v) { return v || 0; })) || 1, ms = x.monthStart ? ctIso(x.monthStart) : '';
        gw('rain');
        var dry = dryWords(x);
        card('rain', { k: placeK('Rain', p), v: w[3] == null ? '0.00' : (w[3] / 100).toFixed(2), u: 'in since ' + (ms ? md(ms) : 'the 1st'), n: w[3] != null ? w[3] / 100 : null, f: function (v) { return v.toFixed(2); },
          s: dry ? dry : '<b>' + (w[0] / 100).toFixed(2) + ' in</b> in the 24 h to ' + esc(when(x.end)) + ', <b>' + (w[2] == null ? 'no reading' : (w[2] / 100).toFixed(2) + ' in') + '</b> over 7 days.',
          g: dry ? bars([{ k: (ms ? md(ms) : 'The 1st') + ' to ' + md(ctIso(x.end)) + ': ' + (w[3] / 100).toFixed(2) + ' in, none in the last 7 days', v: w[3] > 0 ? 1 : 0, me: true }], 'Rain this month; none in the last 7 days', 140) : bars([{ k: '24 h, ' + ((w[0] || 0) / 100).toFixed(2), v: (w[0] || 0) / top }, { k: '3 days, ' + ((w[1] || 0) / 100).toFixed(2), v: (w[1] || 0) / top }, { k: '7 days, ' + ((w[2] || 0) / 100).toFixed(2), v: (w[2] || 0) / top, me: true }], 'Rain at this place in inches: the last 24 hours, 3 days and 7 days, on one scale', 140),
          src: 'NOAA radar, to ' + when(x.end), href: '/rain#fields' });
      }).catch(function () { cardFail('rain', 'Could not read the radar file just now.'); });
    }
    return belt().then(function (fs) {
      var b = beltRain(fs, 1);
      if (!b) throw new Error('none');
      if (!rainFresh(b.end)) { cardFail('rain', 'The radar files end ' + when(b.end) + ', more than a day ago. Not shown until they are current.', 'Not current'); return; }
      b.states.sort(function (x, y) { return BELT.indexOf(x.st) - BELT.indexOf(y.st); });
      var top = Math.max(0.25, Math.max.apply(null, b.states.map(function (x) { return x.share; })));
      gw('rain');
      card('rain', { k: 'Rain · <b>12 Corn Belt states</b>', v: comma(b.n), u: b.n === 1 ? 'county' : 'counties', n: b.n, f: comma,
        s: 'had 0.10 in or more in the 7 days to ' + esc(when(b.end)) + ', of ' + comma(b.of) + '. Bars: each state’s share.',
        g: bars(b.states.map(function (s) { return { k: s.st, v: s.share / top }; }), 'Share of each state’s counties with 0.10 in in 7 days', 140),
        src: 'NOAA radar, to ' + when(b.end), href: '/rain#radar' });
    }).catch(function () { cardFail('rain', 'Could not read the radar file just now.'); });
  }
  function mktCard() {
    return Promise.all([get('/data/prices.json'), get('/data/price-stats.json').catch(function () { return null; })]).then(function (a) {
      var F = futItems(a[0]), S = a[1], cs = S && S.corn;
      if (!F) throw new Error('none');
      var c = F.items[0], s = F.items[1], p = c.px / 100;
      var since = cs && num(cs.years) && S.updated ? (+S.updated.slice(0, 4) - cs.years) : '';
      var hist = cs && Array.isArray(cs.hist) ? cs.hist.filter(num) : [];
      var when0 = c.ovn ? ' overnight.' : c.day === ctIso(Date.now()) ? ' today.' : ' ' + dayName(c.day) + '.';
      var chg = num(c.net) ? '<span class="' + (c.net > 0 ? 'up' : c.net < 0 ? 'dn' : 'nc') + '">' + esc(c.net === 0 ? 'Unchanged' : mv(c.net)) + '</span>' + when0 + ' ' : '';
      var rank = since ? rankWords(hist, p, since) : '';
      var last = hist.slice(-52).concat([p]), startDay = S && S.updated ? isoDay(dayNum(S.updated) - 357) : '';
      gw('mkt');
      card('mkt', { k: esc(c.name.replace(' corn', '')) + ' corn · <b>CBOT</b>', v: px(p), n: p, f: function (x) { return '$' + x.toFixed(2); },
        s: chg + (rank ? rank + '.' : '') + (s ? ' ' + esc(s.name) + ' <b>' + px(s.px / 100) + '</b>.' : ''),
        g: last.length > 10 ? spark(last, { H: 96, label: 'Corn futures, weekly closes for a year and the price now', labels: [startDay ? MON[+startDay.slice(5, 7) - 1] + ' ' + startDay.slice(0, 4) : '', md(c.day)] }) : '',
        src: 'CBOT, ' + F.stamp.replace(/^Read /, 'read ').replace(/ CT\b/, '').replace(/,? delayed$/, ''), href: '/corn-futures-prices' });
    }).catch(function () { cardFail('mkt', 'Could not read the price file just now.'); });
  }
  function fcCard() {
    var F = root.AgHomeFridayChart, box = $('fp-c-fc');
    return get('/infographic/latest.json').then(function (lt) {
      var c = F && F.pick ? F.pick(lt, F.chicagoToday()) : null;
      if (!c || !box) return;
      var next = $('fp-c-mkt'), top = next ? next.getBoundingClientRect().bottom : 0;
      if (top < root.innerHeight) return;
      $('fp-c-fc-img').src = c.img; $('fp-c-fc-img').alt = c.alt;
      $('fp-c-fc-k').innerHTML = 'Friday Chart · <b>' + esc(c.shown.replace(/, \d{4}$/, '')) + '</b>';
      $('fp-c-fc-s').textContent = c.title; $('fp-c-fc-src').textContent = 'AGSIST, ' + c.shown;
      box.setAttribute('href', c.href); box.hidden = false; even();
    }).catch(function () {});
  }
  function landCard(p) {
    var L = root.AgHomeLand;
    var st = p && p.state || '';
    var sf = st ? get('/data/land-sales/' + st.toLowerCase() + '.json').catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([get('/data/land-sales/lead.json'), sf]).then(function (a) {
      var j = a[0], near = p ? landNear(a[1], j, st, p.county || '', p.lat, p.lon) : null;
      if (near) { var n = landNearCopy(near); card('land', { k: n.k, v: money(n.v), n: n.v, f: function (x) { return money(x); }, s: n.s, src: n.src, href: n.href }); return; }
      var o = landCopy(j, L && L.pick(j, st, new Date()));
      if (!o) throw new Error('none');
      card('land', { k: o.k || undefined, v: money(o.v), u: o.u, n: o.v, f: function (x) { return money(x); }, s: o.mid ? o.s : esc(o.s) + (o.ctx ? ' ' + esc(o.ctx) : ''), src: o.src, href: o.href });
    }).catch(function () { cardFail('land', 'Could not read the farm sales file just now.'); });
  }
  function fertCard(p) {
    var st = p ? p.state || '' : 'IA', FP = root.AgFertPick;
    if (!FP) { cardFail('fert', 'Could not read the co-op fertilizer prices just now.'); return Promise.resolve(); }
    var ams = get('/data/fert-prices/index.json').then(function (idx) {
      var pk = usdaPick(idx, st || 'IA');
      return pk ? get('/data/fert-prices/' + pk.id + '.json').then(function (doc) { return usdaCross(doc, pk, st || 'IA', Date.now()); }) : null;
    }).catch(function () { return null; });
    return Promise.all([FP.load(st || null), ams]).then(function (a) {
      var doc = a[0], x = a[1], line = x ? '<span class="fp-x">' + esc(x.s) + '</span>' : '';
      if (!doc || !doc.prices) throw new Error('none');
      var o = fertCopy(doc, st, Date.now());
      if (!o) { card('fert', { v: '<span class="fp-none">' + esc(FERT_NONE.v) + '</span>', s: esc(FERT_NONE.s) + ' ' + line, src: FERT_NONE.src, href: '/fertilizer' }); return; }
      card('fert', { k: 'Anhydrous · <b>' + esc(o.region) + '</b>', v: money(o.v, o.v % 1 ? 2 : 0), u: o.u, n: o.v, f: function (x) { return money(x); }, s: esc(o.s) + ' ' + line, src: o.src, href: '/fertilizer' });
    }).catch(function () { cardFail('fert', 'Could not read the co-op fertilizer prices just now.'); });
  }
  function arcCard(p) {
    var Wd = root.AgHomeWorld;
    if (!Wd) { cardFail('arc', 'Could not read the ARC/PLC file just now.'); return Promise.resolve(); }
    var file = memo('arcfile', function () { return get('/data/arc-plc.json'); });
    var href = p && p.state && p.countyRaw ? Wd.arcHref(p.state, p.countyRaw) : '';
    var county = href ? Promise.all([text(href), file.then(function (j) { return Wd.arcNational(j); }, function () { return null; })]).then(function (a) {
      var r = Wd.arcFromPage(a[0]);
      if (!r) throw new Error('none');
      var nm = Wd.countyName(p.state, p.countyRaw).replace(/ (County|Parish)$/, ''), cl = a[1] && a[1].close ? arcClose(a[1].close) : '';
      /* the headline is this year's expected payment, the one the enrollment deadline is about; last year's is labelled as paid */
      if (r.v26 != null) card('arc', { k: 'ARC/PLC · <b>' + esc(p.state) + '</b>', v: money(r.v26, 2), n: r.v26, f: function (x) { return money(x, 2); },
        s: esc(arcSentence(r, nm, cl)), src: arcSrc(r, a[1]), href: href + '#your-check' });
      else card('arc', { k: 'ARC/PLC · <b>' + esc(p.state) + '</b>', v: money(r.v, 2), n: r.v, f: function (x) { return money(x, 2); },
        s: '2025 paid, a base acre: ' + esc(nm) + ' ' + esc(r.crop.toLowerCase()) + ', ' + r.prog + ', before the 5.7% cut.' + (cl ? ' ' + esc(cl) : ''), src: 'FSA, ' + md(r.date), href: href + '#your-check' });
    }) : Promise.reject(new Error('no county'));
    return county.catch(function () {
      return file.then(function (j) {
        var r = Wd.arcNational(j);
        if (!r) throw new Error('none');
        var cl = r.close ? arcClose(r.close) : '';
        card('arc', { k: 'ARC/PLC · <b>corn</b>', v: money(r.v, 2), u: 'a bushel', n: r.v, f: function (x) { return money(x, 2); },
          s: 'The 2026/27 PLC price line.' + (r.usda != null ? ' USDA projects <b>' + money(r.usda, 2) + '</b>.' : '') + (cl ? ' ' + esc(cl) : ''),
          src: 'FSA ' + md(r.date) + (r.usdaDate ? ', USDA ' + r.usdaDate.replace(/, \d{4}$/, '') : ''), href: '/arc-plc' });
      });
    }).catch(function () { cardFail('arc', 'Could not read the ARC/PLC file just now.'); });
  }
  /* the Rain Print card: only inside its dates (rainPrintCopy), from the order page's own price file; outside them it stays hidden and
     the compact row is three cards wide */
  function printCard() {
    var box = $('fp-c-print');
    if (!box) return Promise.resolve();
    return get('/data/rain-print.json').then(function (cfg) {
      var o = rainPrintCopy(cfg, ctIso(Date.now()));
      if (!o) { box.hidden = true; row(); return; }
      box.hidden = false; row();
      card('print', { k: 'Rain Print · <b>for Christmas</b>', v: esc(o.v), u: o.u, n: o.n, f: function (x) { return money(x); }, s: esc(o.s), src: o.src, href: o.href });
    }).catch(function () { box.hidden = true; row(); });
  }
  function daily() {
    get('/data/daily.json').then(function (j) {
      var iso = dailyIso(j && j.date);
      if (!j || !iso) return;
      $('fp-dk').textContent = 'The AGSIST Daily · ' + dayName(iso) + ' ' + md(iso);
      $('fp-dt').textContent = dailyLine(j) || 'This morning’s markets, your top local bid';
    }).catch(function () {});
  }

  /* ---------------- the price strip
     components/geo.js fills each strip item from the price file's alias of the same name, and "corn-dec" there is Dec '26, the
     front month the first item already shows, so the strip printed one contract twice ("Corn front month" and "Corn deferred",
     both $4.46¾). The old home's home.js reads the next December and November instead and names every contract; this page does
     not load home.js, so it does the same from the file: each item gets its contract's month in its label, and the deferred
     items the first dated December corn and November soybean contract that is not the front month (deferredItems). An item the
     file cannot fill is hidden (t-noq), never left as the front month again. */
  var STRIP = { corn: 'Corn', beans: 'Soybeans', 'corn-dec': 'Corn', 'beans-nov': 'Soybeans', kcwheat: 'KC HRW wheat', mplswheat: 'MGEX HRS wheat', cotton: 'Cotton', rice: 'Rough rice' };
  /* items geo.js has no price map for (the old home's home.js fills them): read from the price file's own quote for the same
     name, grain-style, cents a pound, or dollars a cwt; a name the file has no quote for (MGEX wheat) is hidden, never left blank */
  var STRIP_OWN = { kcwheat: 'g', mplswheat: 'g', cotton: 'cl', rice: 'cwt' };
  function stripFix(P) {
    var PX = PXs(), G = root, Q = PX && P && P.quotes ? PX.roll(P.quotes, new Date()) : null, nb = P && P.nearby || {};
    if (!Q || typeof G.fmtTickerPrice !== 'function' || typeof G.fmtTickerChange !== 'function') return;
    var D = deferredItems(P, Date.now()), jobs = [];
    ['corn', 'beans'].forEach(function (k) { var fq = nb[k] && Q[nb[k].key]; if (fq && fq.ticker) jobs.push({ sym: k, q: fq, key: nb[k].key, label: true }); });
    ['corn-dec', 'beans-nov'].forEach(function (k) { jobs.push({ sym: k, q: D[k] ? D[k].q : null, key: D[k] ? D[k].key : '' }); });
    Object.keys(STRIP_OWN).forEach(function (k) {
      var q = (nb[k] && Q[nb[k].key]) || Q[k];
      jobs.push({ sym: k, q: q && num(q.close) && q.stale !== true ? q : null, key: k, own: STRIP_OWN[k] });
    });
    function paint() {
      var changed = false;
      {
        jobs.forEach(function (j) {
          [].forEach.call(d.querySelectorAll('.prices-strip .t-item[data-sym="' + j.sym + '"]'), function (it) {
            if (!j.q) { if (!it.classList.contains('t-noq')) { it.classList.add('t-noq'); changed = true; } return; }
            var lab = it.querySelector('.t-label'), pe = it.querySelector('.t-price'), ce = it.querySelector('.t-chg');
            var mo = PX.label(j.q.ticker), t = STRIP[j.sym] + ' ' + (mo || 'front month').replace("'", '’');
            if (j.own && !mo) t = STRIP[j.sym];
            if (lab && lab.textContent !== t) { lab.textContent = t; changed = true; }
            if (j.label) return;   /* the front month's price and move are geo.js's own */
            var held = !!(j.q.move_withheld || j.q.roll), g = !j.own || j.own === 'g';
            var ch = held ? { text: 'contract roll', cls: 'nc' } : G.fmtTickerChange(j.q.close, j.q.open, g, j.q.netChange, j.q.pctChange, j.own === 'cwt' ? '$' : '');
            var pt = g ? G.fmtTickerPrice(j.q.close, true, 2) : j.own === 'cl' ? j.q.close.toFixed(2) + '¢' : '$' + j.q.close.toFixed(2);
            if (pe && pe.textContent !== pt) { pe.textContent = pt; changed = true; }
            if (ce && ce.textContent !== ch.text) { ce.textContent = ch.text; ce.className = 't-chg ' + ch.cls; changed = true; }
          });
        });
      }
      return changed;
    }
    /* geo.js writes the same items again on every five-minute read: watch the row's own items, and only a change rebuilds the loop */
    /* the strip says which session it is: the corn quote's own stamp ("Nov 27 settle") beside the live dot */
    var age = d.getElementById('ticker-age'), cq = nb.corn && Q[nb.corn.key], ss = cq ? PX.shortStamp(cq, P.fetched, new Date()) : '';
    if (age && ss && age.textContent !== ss) age.textContent = ss;
    var one = d.getElementById('ticker-items-single');
    function again() { if (paint() && typeof root.rebuildTickerLoop === 'function') root.rebuildTickerLoop(); }
    if (one && root.MutationObserver) new MutationObserver(again).observe(one, { childList: true, characterData: true, subtree: true });
    again();
  }
  /* geo.js shows the row (tickerReady) once its prices are written; this page holds it until the strip is corrected, then lets go */
  function strip() {
    root.__tickerHold = true;
    var done = function () { root.__tickerHold = false; if (typeof root.tickerReady === 'function') root.tickerReady(); };
    get('/data/prices.json').then(function (P) { try { stripFix(P); } finally { done(); } }, done);
  }

  /* ---------------- set your place */
  var form = $('fp-zip'), btn = $('fp-set');
  btn.addEventListener('click', function () {
    var open = form.hidden;
    form.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    if (open) { try { $('fp-zip-in').focus(); } catch (e) {} }
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var z = String($('fp-zip-in').value || '').trim(), msg = $('fp-zip-msg'), A = root.AgSavedPlace;
    if (!/^\d{5}$/.test(z) || !A) { msg.textContent = 'Type a five-digit ZIP code.'; return; }
    A.save(z);
    msg.textContent = 'Looking up ' + z + '…';
    A.full().then(function (p) {
      if (!p || p.lat == null || !p.town) { msg.textContent = 'We could not find ZIP ' + z + ' in our table.'; return; }
      msg.textContent = '';
      form.hidden = true; btn.setAttribute('aria-expanded', 'false');
      try { root.dispatchEvent(new CustomEvent('agsist:bids')); } catch (er) {}
      start(true);
    });
  });

  /* ---------------- run */
  [].forEach.call(d.querySelectorAll('.fp-card'), function (c) { var k = c.querySelector('.fp-ck'); if (k) c.setAttribute('data-k0', k.textContent); });
  /* an odd number of first-row cards: the last runs the full width on a wide screen (css) */
  function even() {
    var cs = [].slice.call(d.querySelectorAll('#fp-cards .fp-card')).filter(function (c) { return !c.hidden; });
    cs.forEach(function (c, i) { c.classList.toggle('fp-wide', cs.length % 2 === 1 && i === cs.length - 1); });
  }
  even();
  /* the compact row: three cards wide when the Rain Print card is out of its dates, four when it is in */
  function row() {
    var g = d.getElementById('fp-cards2'), n = g ? [].filter.call(g.querySelectorAll('.fp-card'), function (c) { return !c.hidden; }).length : 4;
    if (g) g.classList.toggle('fp-n3', n === 3);
  }
  row();
  var worldDone = false;
  function world(p) {
    $('fp-wh').textContent = p ? 'Around ' + p.town : 'Around farm country';
    bidsCard(p); rainCard(p); mktCard(); fcCard(); landCard(p); fertCard(p); arcCard(p); printCard();
  }
  function start(changed) {
    place().then(function (p) {
      if (p) { savedLabels(p); answerSaved(p); } else { freshLabels(); answerFresh(); }
      if (changed || worldDone) { worldDone = true; world(p); return; }
      var near = typeof IntersectionObserver === 'function' ? new IntersectionObserver(function (es) {
        if (es.some(function (x) { return x.isIntersecting; })) { near.disconnect(); if (!worldDone) { worldDone = true; world(p); } }
      }, { rootMargin: '600px 0px' }) : null;
      if (near) near.observe($('fp-world')); else { worldDone = true; world(p); }
    });
    if (!changed) daily();
  }
  strip();
  start(false);
  /* the heading is fitted once at the fallback font; fitted again when the page's own font lands, so "Near Ames, IA · Sun Nov 29" is never cut */
  /* the page's font lands after the first fit and its metrics apply a frame later: fit again then, and once more a moment on */
  function fitSoon() { var r = root.requestAnimationFrame || function (f) { return setTimeout(f, 16); }; r(function () { r(fitH); }); }
  root.addEventListener('load', fitSoon); root.addEventListener('resize', fitH); setTimeout(fitH, 400); setTimeout(fitH, 1500);
  try { if (d.fonts) { if (d.fonts.ready) d.fonts.ready.then(fitSoon); if (d.fonts.addEventListener) d.fonts.addEventListener('loadingdone', fitSoon); } } catch (e) {}
})(typeof window !== 'undefined' ? window : this);
