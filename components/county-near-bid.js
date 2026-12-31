/* components/county-near-bid.js -- the nearest posted bid on a county page. Dec 1, 2026.

   A county page carries one hidden marker:

     <section class="nbc nbc-w" id="near-bid" data-nb-lat="42.04" data-nb-lon="-93.46" data-nb-family="arc-plc"
              data-nb-place="Story County"></section>

   The page sets the card's room (a min-height on .nbc-w) only where an elevator is in reach: drawing moves nothing.

   Once the page is idle this reads the squares of /cash-bids/near-bid/ its reach touches (the whole near-bid.json,
   719 KB, only when no square answers), takes the nearest elevator within MAX_MI with a bid still counting on THIS
   reader's clock, and draws one card: elevator, town, miles, price, basis and futures month, delivery, "read Tue
   2:05 pm CT", the town page link and the town pages' bid email box (cb-signup.js, source "near-bid:<family>").
   Several elevators at one spot: the best corn bid there. No bid that counts: one plain line, the nearest town pages
   and that town's email box, never an old price. A board's "e" (8 hex, the Daily's elevator id) goes on the box as
   data-elev. A file that will not load leaves one plain line; below the fold the room folds away. A quiet marker
   (data-nb-quiet, Dec 9, 2026: the Atlas land block has its own Nearest bid row) draws nothing and only hands the
   board to that row.

   A bid shows only before its own "until" time, never from the future. A basis against a contract already in
   delivery is not in the file. A bid read before 8:30 am CT is labelled "before today's open" after 9:30 am CT, on
   a day the exchange opens (the file lists the closed weekdays).

   window.CountyNearBid exposes pick(), readLabel() and miles() for the tests. */
(function () {
  'use strict';
  if (window.CountyNearBid) return;
  var FILE = '/cash-bids/near-bid.json';
  var MAX_MI = 60;                      /* the same reach as the town links on the county pages */
  var TIE_MI = 0.5;                     /* elevators this close to the nearest are at one spot: the best corn bid there */
  var MAX_AGE_H = 240;                  /* belt only: the file's own window (two day sessions) is the rule, holidays included */
  var CROPS = [['corn', 'Corn'], ['soybeans', 'Soybeans']];
  var SIGNUP_CSS = '/components/cb-signup.css?v=4';
  var SIGNUP_JS = '/components/cb-signup.js?v=4';
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function miles(aLat, aLon, bLat, bLon) {
    var r = Math.PI / 180;
    var x = Math.pow(Math.sin((bLat - aLat) * r / 2), 2)
      + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.pow(Math.sin((bLon - aLon) * r / 2), 2);
    return 3958.8 * 2 * Math.asin(Math.sqrt(x));
  }

  /* Central time parts of a moment: {y, m, d, wd, min} (min = minutes after midnight). */
  function ct(ms) {
    var f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: 'numeric', day: 'numeric',
      weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
    var o = {};
    f.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day, wd: o.weekday, min: (+o.hour % 24) * 60 + (+o.minute) };
  }
  function clock(min) {
    var h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? 'pm' : 'am';
    h = h % 12; if (h === 0) h = 12;
    return h + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
  }

  /* "read Tue 2:05 pm CT"; a bid read before 8:30 am CT today, looked at after 9:30 am CT: "read Tue 7:10 am CT, before
     today's open". More than five days back the weekday is a date ("read Nov 24 2:05 pm CT"). */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function opens(p, hol) {                                 /* a weekday the exchange is not shut */
    if (p.wd === 'Sat' || p.wd === 'Sun') return false;
    return !(hol || []).some(function (h) { return h === p.y + '-' + pad(p.m) + '-' + pad(p.d); });
  }
  function readLabel(iso, nowMs, hol) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    var p = ct(t), n = ct(nowMs);
    var old = nowMs - t > 5 * 864e5;
    var s = 'read ' + (old ? MONS[p.m - 1] + ' ' + p.d : p.wd) + ' ' + clock(p.min) + ' CT';
    if (p.y === n.y && p.m === n.m && p.d === n.d && opens(n, hol) && p.min < 8 * 60 + 30 && n.min >= 9 * 60 + 30) s += ', before today’s open';
    return s;
  }

  function counts(r, nowMs) {
    var t = Date.parse(r && r.t), u = Date.parse(r && r.u);
    if (isNaN(t) || isNaN(u)) return false;
    if (t > nowMs + 5 * 6e4) return false;                 /* never from the future */
    if (nowMs >= u) return false;                          /* past its own window */
    if (nowMs - t > MAX_AGE_H * 36e5) return false;
    return typeof r.v === 'number' && r.v > 0 && !!r.c;
  }

  /* The nearest elevator within MAX_MI with at least one bid that counts now: {b, mi, rows: [[crop, label, row]]} or null.
     Elevators within TIE_MI of the nearest share one spot (boards in a town sit on one point): the best corn bid there
     is shown, else the best soybean bid, then the name. */
  function pick(doc, lat, lon, nowMs, maxMi) {
    var lim = maxMi || MAX_MI, hits = [];
    if (!doc || !doc.b || isNaN(lat) || isNaN(lon)) return null;
    for (var i = 0; i < doc.b.length; i++) {
      var b = doc.b[i];
      if (!b || !b.p || !b.r) continue;
      var d = miles(lat, lon, b.p[0], b.p[1]);
      if (!(d <= lim)) continue;
      var rows = [];
      for (var k = 0; k < CROPS.length; k++) {
        var r = b.r[CROPS[k][0]];
        if (r && counts(r, nowMs)) rows.push([CROPS[k][0], CROPS[k][1], r]);
      }
      if (rows.length) hits.push({ b: b, mi: d, rows: rows });
    }
    if (!hits.length) return null;
    var near = Math.min.apply(null, hits.map(function (h) { return h.mi; }));
    var spot = hits.filter(function (h) { return h.mi <= near + TIE_MI; });
    function v(h, c) { for (var j = 0; j < h.rows.length; j++) if (h.rows[j][0] === c) return h.rows[j][2].v; return -1; }
    spot.sort(function (a, b) {
      return (v(b, 'corn') - v(a, 'corn')) || (v(b, 'soybeans') - v(a, 'soybeans')) || String(a.b.n).localeCompare(String(b.b.n));
    });
    return spot[0];
  }

  /* Boards within MAX_MI whether or not their bid still counts, nearest first, one per town page: [{b, mi}]. */
  function towns(doc, lat, lon) {
    var seen = {}, out = [];
    if (!doc || !doc.b || isNaN(lat) || isNaN(lon)) return out;
    doc.b.forEach(function (b) {
      if (!b || !b.p || !b.h) return;
      var d = miles(lat, lon, b.p[0], b.p[1]);
      if (d <= MAX_MI) out.push({ b: b, mi: d });
    });
    out.sort(function (x, y) { return x.mi - y.mi || String(x.b.n).localeCompare(String(y.b.n)); });
    return out.filter(function (x) { if (seen[x.b.h]) return false; seen[x.b.h] = 1; return true; });
  }

  /* the Daily's elevator id (8 lowercase hex) as data-elev, else nothing; the box names "Nevada, IA", not a bare town */
  function elevAttr(b) {
    return b && typeof b.e === 'string' && /^[0-9a-f]{8}$/.test(b.e) ? ' data-elev="' + b.e + '"' : '';
  }

  function townSt(b) { return b.s ? b.t + ', ' + b.s : b.t; }

  function noneHtml(near, family) {
    var h = '<p class="nbc-none">No elevator within ' + MAX_MI + ' miles has posted a corn or soybean bid in the last two trading sessions. '
      + '<a href="/cash-bids">See cash bids</a></p>';
    if (!near.length) return h;
    h += '<p class="nbc-fine">Cash bids by town near here: ' + near.slice(0, 3).map(function (x) {
      return '<a href="' + esc(x.b.h) + '">' + esc(x.b.t) + ', ' + esc(x.b.s) + '</a> (' + Math.max(1, Math.round(x.mi)) + '&nbsp;mi)';
    }).join(', ') + '.</p>';
    var z = near[0].b.z;
    if (/^\d{5}$/.test(z || '')) {
      h += '<div data-bid-alerts data-place="' + esc(townSt(near[0].b)) + '" data-zip="' + esc(z) + '" data-source="near-bid:' + esc(family)
        + '"' + elevAttr(near[0].b) + ' data-crops="corn soybeans"></div>';
    }
    return h;
  }

  function style() {
    if (document.getElementById('nbc-css')) return;
    var s = document.createElement('style');
    s.id = 'nbc-css';
    s.textContent = '.nbc.nbc-on{padding:12px;border:1px solid rgba(128,128,128,.4);border-radius:4px}'
      + '.nbc h2{margin:0 0 6px;font-size:1.15rem;border:0;padding:0}.nbc p{margin:6px 0}.nbc ul{list-style:none;margin:8px 0;padding:0}'
      + '.nbc li{margin:6px 0}.nbc .nbc-mut{opacity:.75;font-size:.9em}.nbc .nbc-fine{opacity:.75;font-size:.85em}'
      + '.nbc details{border:0;margin:0;padding:0;background:none}'
      + '.nbc a{display:inline-block;min-height:24px;line-height:24px}'
      + '.nbc .nbc-none{margin:0}'
      + '.nbc .cbs{margin:8px 0 0;padding:0;border:0;border-radius:0;background:none}'
      + '.nbc [data-bid-alerts]:not([data-cbs-ready]){min-height:0}.nbc [data-bid-alerts]{margin:0}'
      + '@media print{.nbc{display:none}}';
    document.head.appendChild(s);
  }

  function rowHtml(x, nowMs, hol) {
    var r = x[2];
    var bits = [];
    if (r.b) bits.push('basis ' + esc(r.b) + (r.k ? ' vs ' + esc(r.k) : ''));
    if (r.d) bits.push(esc(r.d));
    return '<li><b>' + x[1] + '</b> ' + esc(r.c) + (bits.length ? ' <span class="nbc-mut">(' + bits.join(', ') + ')</span>' : '')
      + ' <span class="nbc-mut">' + esc(readLabel(r.t, nowMs, hol)) + '</span></li>';
  }

  function cardHtml(hit, place, family, nowMs, hol) {
    var b = hit.b, mi = Math.max(1, Math.round(hit.mi));
    var town = esc(b.t) + ', ' + esc(b.s);
    var h = '<h2>The nearest posted bid</h2>'
      + '<p><a href="' + esc(b.h) + '"><b>' + esc(b.n) + '</b>, ' + town + '</a> <span class="nbc-mut">' + mi + '&nbsp;mi from the middle of ' + esc(place) + '</span></p>'
      + '<ul>' + hit.rows.map(function (x) { return rowHtml(x, nowMs, hol); }).join('') + '</ul>'
      + '<p class="nbc-fine">Straight-line miles. Call to confirm before you haul. <a href="' + esc(b.h) + '">Every bid in ' + esc(b.t) + '</a></p>';
    if (/^\d{5}$/.test(b.z || '')) {
      h += '<div data-bid-alerts data-place="' + esc(townSt(b)) + '" data-zip="' + esc(b.z) + '" data-source="near-bid:'
        + esc(family) + '"' + elevAttr(b) + ' data-crops="' + hit.rows.map(function (x) { return x[0]; }).join(' ') + '"></div>';
    }
    return h;
  }

  /* The box's script only once its stylesheet is in (Dec 31, 2026): a script that drew the form before the styles
     arrived laid it out unstyled, and the styles then moved it (0.10 of the screen at 1280 on a slow stylesheet,
     test/atlas-cls.test.mjs). A stylesheet that never answers lets the script go after SIGNUP_WAIT_MS. */
  var SIGNUP_WAIT_MS = 4000;
  function loadSignup() {
    if (window.CBSignup) { window.CBSignup.scan(); return; }
    var done = false;
    function js() {
      if (done) return;
      done = true;
      if (window.CBSignup) { window.CBSignup.scan(); return; }
      if (!document.querySelector('script[src^="/components/cb-signup.js"]')) {
        var s = document.createElement('script'); s.src = SIGNUP_JS; s.defer = true; document.head.appendChild(s);
      }
    }
    var l = document.querySelector('link[href^="/components/cb-signup.css"]');
    if (l && l.sheet) { js(); return; }
    if (!l) { l = document.createElement('link'); l.rel = 'stylesheet'; l.href = SIGNUP_CSS; }
    l.addEventListener('load', js);
    l.addEventListener('error', js);
    if (!l.parentNode) document.head.appendChild(l);
    setTimeout(js, SIGNUP_WAIT_MS);
  }

  function ga(name, params) {
    try {
      if (typeof window.gaEvent === 'function') window.gaEvent(name, params);
      else if (typeof window.gtag === 'function') window.gtag('event', name, params);
    } catch (e) {}
  }

  /* for the land block's Nearest bid row when its own read fails (county-home.js) */
  function hand(hit, now, hol) {
    var top = hit.rows[0];
    var last = { crop: top[0], c: top[2].c, v: top[2].v, n: hit.b.n, town: hit.b.t, st: hit.b.s, mi: hit.mi, t: top[2].t,
      read: readLabel(top[2].t, now, hol), h: hit.b.h };
    window.CountyNearBid.last = last;
    try { document.dispatchEvent(new CustomEvent('county:nearbid', { detail: last })); } catch (e) {}
  }

  function draw(el, doc) {
    var hol = [];
    var lat = parseFloat(el.getAttribute('data-nb-lat')), lon = parseFloat(el.getAttribute('data-nb-lon'));
    var family = (el.getAttribute('data-nb-family') || 'county').replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'county';
    var place = el.getAttribute('data-nb-place') || 'this county';
    var now = Date.now();
    var hit = pick(doc, lat, lon, now);
    hol = doc.hol || [];
    if (el.getAttribute('data-nb-quiet') === '1') { if (hit) hand(hit, now, hol); return; }
    style();
    if (!hit) {                                            /* nothing counts: useful things in the room the page holds */
      el.innerHTML = noneHtml(towns(doc, lat, lon), family);
      if (el.querySelector('[data-bid-alerts]')) loadSignup();
      return;
    }
    el.innerHTML = cardHtml(hit, place, family, now, hol);
    el.className = 'nbc nbc-w nbc-on';
    hand(hit, now, hol);
    ga('near_bid_shown', { source: 'near-bid:' + family });
    if (el.querySelector('[data-bid-alerts]')) loadSignup();
  }

  /* the file did not load: one plain line in the room; below the fold the room folds away (Dec 9, 2026) */
  function failed(el) {
    if (el.getAttribute('data-nb-quiet') === '1') return;
    style();
    el.innerHTML = '<p class="nbc-none">The nearest bid did not load just now. <a href="/cash-bids">See cash bids</a></p>';
    if (el.getBoundingClientRect && el.getBoundingClientRect().top >= window.innerHeight) { el.className = 'nbc'; el.style.margin = '0'; }
  }

  /* the squares (build_cash_bid_pages.near_bid_cells) a reach of MAX_MI from (lat, lon) touches */
  var CELL = 2, CELL_DIR = '/cash-bids/near-bid/';
  function cellsFor(lat, lon) {
    var dl = MAX_MI / 69, dn = MAX_MI / (69 * Math.max(0.2, Math.cos((Math.abs(lat) + dl) * Math.PI / 180)));
    var out = [], seen = {};
    for (var a = Math.floor((lat - dl) / CELL) * CELL; a <= lat + dl; a += CELL) {
      for (var o = Math.floor((lon - dn) / CELL) * CELL; o <= lon + dn; o += CELL) {
        var k = a + '_' + o;
        if (!seen[k]) { seen[k] = 1; out.push(k); }
      }
    }
    return out;
  }
  function getDoc(u) {
    return fetch(u, { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : (r.status === 404 ? 404 : null); }, function () { return null; });
  }
  /* those squares as one doc (a 404 square is empty: no board there); a square that errors, or none answering: the
     whole file, so a lost square never hides a nearer board */
  function load(lat, lon) {
    var ks = cellsFor(lat, lon);
    return Promise.all(ks.map(function (k) { return getDoc(CELL_DIR + k + '.json'); })).then(function (docs) {
      var got = docs.filter(function (d) { return d && d !== 404 && d.v === 1 && d.b; });
      if (!got.length || got.length + docs.filter(function (d) { return d === 404; }).length < docs.length)
        return getDoc(FILE).then(function (d) { return d && d !== 404 ? d : null; });
      var b = [];
      got.forEach(function (d) { b = b.concat(d.b); });
      return { v: 1, generated: got[0].generated, hol: got[0].hol || [], b: b };
    });
  }

  var started = false;
  function start() {
    if (started) return;
    started = true;
    var els = document.querySelectorAll('section.nbc[data-nb-lat]');
    if (!els.length || typeof fetch !== 'function') return;
    Array.prototype.forEach.call(els, function (el) {
      var lat = parseFloat(el.getAttribute('data-nb-lat')), lon = parseFloat(el.getAttribute('data-nb-lon'));
      (isNaN(lat) || isNaN(lon) ? getDoc(FILE) : load(lat, lon)).then(function (doc) {
        if (!doc || doc === 404 || doc.v !== 1) failed(el); else draw(el, doc);
      }).catch(function () { failed(el); });
    });
  }

  window.CountyNearBid = { pick: pick, towns: towns, readLabel: readLabel, miles: miles, cardHtml: cardHtml, cellsFor: cellsFor, MAX_MI: MAX_MI, FILE: FILE, CELL_DIR: CELL_DIR, _start: start };
  /* on demand: after the page has loaded and the browser is idle, never in the way of the answer */
  function later() { if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 4000 }); else setTimeout(start, 800); }
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later);
})();
