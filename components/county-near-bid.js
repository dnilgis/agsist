/* components/county-near-bid.js -- the nearest posted bid on a county page. Dec 1, 2026.

   Decision of Dec 1, 2026: "the nearest posted bid with its time on ARC/PLC, Atlas and land-sales county pages, with the bid
   email ask." A county page carries one hidden marker:

     <section class="nbc" id="near-bid" data-nb-lat="42.04" data-nb-lon="-93.46" data-nb-family="arc-plc"
              data-nb-place="Story County" hidden></section>

   This file reads /cash-bids/near-bid.json (written with every bid run by scripts/build_cash_bid_pages.py: per elevator
   board with a pin, its plain current corn and soybean bid, the time it was read, the moment it stops counting, and
   the town's ZIP), takes the nearest elevator within MAX_MI that has a bid still counting on THIS reader's clock, and
   draws one card: elevator, town, miles from the county middle, price, basis and its futures month, delivery, and
   "read Tue 2:05 pm CT", then a link to the town page and the same bid email box the town pages use
   (components/cb-signup.js, source "near-bid:<family>"). With no bid that counts, or a file that will not load, the
   marker stays hidden: never an empty card, never an old price.

   The age rule runs here because a county page is built once a day (the Atlas, ARC/PLC and land sales rebuild on
   their own jobs) and the bids move all day. A bid is shown only before its own "until" time, never from the future,
   and never past MAX_AGE_H whatever the file says. A basis against a contract already in delivery is left off in the
   file, so none is drawn. A bid read before 8:30 am CT is labelled "before today's open" after 9:30 am CT.
   No elevator name is ever asked for money: the one ask on the card is the reader's own email box.

   window.CountyNearBid exposes pick(), readLabel() and miles() for test/county-near-bid.test.mjs. */
(function () {
  'use strict';
  if (window.CountyNearBid) return;
  var FILE = '/cash-bids/near-bid.json';
  var MAX_MI = 60;                      /* the same reach as the town links on the county pages (nearest_towns.MAX_MI) */
  var MAX_AGE_H = 96;                   /* belt: never older than four days, whatever the file's own window says */
  var CROPS = [['corn', 'Corn'], ['soybeans', 'Soybeans']];
  var SIGNUP_CSS = '/components/cb-signup.css?v=4';
  var SIGNUP_JS = '/components/cb-signup.js?v=2';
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
  function readLabel(iso, nowMs) {
    var t = Date.parse(iso);
    if (isNaN(t)) return '';
    var p = ct(t), n = ct(nowMs);
    var old = nowMs - t > 5 * 864e5;
    var s = 'read ' + (old ? MONS[p.m - 1] + ' ' + p.d : p.wd) + ' ' + clock(p.min) + ' CT';
    if (p.y === n.y && p.m === n.m && p.d === n.d && p.min < 8 * 60 + 30 && n.min >= 9 * 60 + 30) s += ', before today’s open';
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

  /* The nearest elevator within MAX_MI with at least one bid that counts now: {b, mi, rows: [[crop, label, row]]} or null. */
  function pick(doc, lat, lon, nowMs, maxMi) {
    var best = null, lim = maxMi || MAX_MI;
    if (!doc || !doc.b || isNaN(lat) || isNaN(lon)) return null;
    for (var i = 0; i < doc.b.length; i++) {
      var b = doc.b[i];
      if (!b || !b.p || !b.r) continue;
      var d = miles(lat, lon, b.p[0], b.p[1]);
      if (!(d <= lim)) continue;
      if (best && (d > best.mi || (d === best.mi && String(b.n) >= String(best.b.n)))) continue;
      var rows = [];
      for (var k = 0; k < CROPS.length; k++) {
        var r = b.r[CROPS[k][0]];
        if (r && counts(r, nowMs)) rows.push([CROPS[k][0], CROPS[k][1], r]);
      }
      if (rows.length) best = { b: b, mi: d, rows: rows };
    }
    return best;
  }

  function style() {
    if (document.getElementById('nbc-css')) return;
    var s = document.createElement('style');
    s.id = 'nbc-css';
    s.textContent = '.nbc{margin:18px 0;padding:14px 16px;border:1px solid rgba(128,128,128,.4);border-radius:8px}'
      + '.nbc h2{margin:0 0 6px;font-size:1.15rem}.nbc p{margin:6px 0}.nbc ul{list-style:none;margin:8px 0;padding:0}'
      + '.nbc li{margin:6px 0}.nbc .nbc-mut{opacity:.75;font-size:.9em}.nbc .nbc-fine{opacity:.75;font-size:.85em}'
      + '@media print{.nbc{display:none}}';
    document.head.appendChild(s);
  }

  function rowHtml(x, nowMs) {
    var r = x[2];
    var bits = [];
    if (r.b) bits.push('basis ' + esc(r.b) + (r.k ? ' vs ' + esc(r.k) : ''));
    if (r.d) bits.push(esc(r.d));
    return '<li><b>' + x[1] + '</b> ' + esc(r.c) + (bits.length ? ' <span class="nbc-mut">(' + bits.join(', ') + ')</span>' : '')
      + ' <span class="nbc-mut">' + esc(readLabel(r.t, nowMs)) + '</span></li>';
  }

  function cardHtml(hit, place, family, nowMs) {
    var b = hit.b, mi = Math.max(1, Math.round(hit.mi));
    var town = esc(b.t) + ', ' + esc(b.s);
    var h = '<h2>The nearest posted bid</h2>'
      + '<p><a href="' + esc(b.h) + '"><b>' + esc(b.n) + '</b>, ' + town + '</a> <span class="nbc-mut">' + mi + '&nbsp;mi from the middle of ' + esc(place) + '</span></p>'
      + '<ul>' + hit.rows.map(function (x) { return rowHtml(x, nowMs); }).join('') + '</ul>'
      + '<p class="nbc-fine">Straight-line miles. Call to confirm before you haul. <a href="' + esc(b.h) + '">Every bid in ' + esc(b.t) + '</a></p>';
    if (/^\d{5}$/.test(b.z || '')) {
      h += '<div data-bid-alerts data-compact data-place="' + esc(b.t) + '" data-zip="' + esc(b.z) + '" data-source="near-bid:'
        + esc(family) + '" data-crops="' + hit.rows.map(function (x) { return x[0]; }).join(' ') + '"></div>';
    }
    return h;
  }

  function loadSignup() {
    if (window.CBSignup) { window.CBSignup.scan(); return; }
    if (!document.querySelector('link[href^="/components/cb-signup.css"]')) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = SIGNUP_CSS; document.head.appendChild(l);
    }
    if (!document.querySelector('script[src^="/components/cb-signup.js"]')) {
      var s = document.createElement('script'); s.src = SIGNUP_JS; s.defer = true; document.head.appendChild(s);
    }
  }

  function ga(name, params) {
    try {
      if (typeof window.gaEvent === 'function') window.gaEvent(name, params);
      else if (typeof window.gtag === 'function') window.gtag('event', name, params);
    } catch (e) {}
  }

  function draw(el, doc) {
    var lat = parseFloat(el.getAttribute('data-nb-lat')), lon = parseFloat(el.getAttribute('data-nb-lon'));
    var family = (el.getAttribute('data-nb-family') || 'county').replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'county';
    var place = el.getAttribute('data-nb-place') || 'this county';
    var now = Date.now();
    var hit = pick(doc, lat, lon, now);
    if (!hit) return;                                      /* nothing that counts: the marker stays hidden */
    style();
    el.innerHTML = cardHtml(hit, place, family, now);
    el.removeAttribute('hidden');
    ga('near_bid_shown', { source: 'near-bid:' + family });
    if (el.querySelector('[data-bid-alerts]')) loadSignup();
  }

  var started = false;
  function start() {
    if (started) return;
    started = true;
    var els = document.querySelectorAll('section.nbc[data-nb-lat]');
    if (!els.length || typeof fetch !== 'function') return;
    fetch(FILE, { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (doc) {
      if (!doc || doc.v !== 1) return;
      Array.prototype.forEach.call(els, function (el) { draw(el, doc); });
    }).catch(function () {});
  }

  window.CountyNearBid = { pick: pick, readLabel: readLabel, miles: miles, cardHtml: cardHtml, MAX_MI: MAX_MI, FILE: FILE, _start: start };
  /* on demand: after the page has loaded and the browser is idle, never in the way of the answer */
  function later() { if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 4000 }); else setTimeout(start, 800); }
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later);
})();
