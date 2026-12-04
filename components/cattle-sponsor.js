/* THE CATTLE SPONSOR (Dec 3, 2026): one business on every cattle page.
 *
 * Sold on /sponsor like a state card ($29 a month, data/rate-card.json topics). The ad lives in
 * data/cattle-sponsor.json: scripts/sponsor_book.py writes it when a paid booking is approved. A covered page
 * carries one block (below), unsold by default and plain HTML, so the page never depends on this file:
 *
 *   <link rel="stylesheet" href="/components/cattle-sponsor.css?v=1"><aside class="cat-spon" data-cattle-spon aria-label="For businesses">
 *   <span class="cat-spon-tag">For businesses</span> <span class="cat-spon-t">Sponsor the cattle pages.<span class="cat-spon-x"> Sale barns,
 *   feed and mineral dealers and vets: your business here, on every AGSIST cattle page.</span></span>
 *   <a href="/sponsor?tier=cattle#cattle">See the spot and ask &rarr;</a></aside><script src="/components/cattle-sponsor.js?v=2" defer></script>
 *
 * Put it after the page's main content, before its Questions or Related heading: never inside a price table, never
 * above the numbers. test/cattle-sponsor.test.mjs holds every page of CATTLE_PAGES that exists to exactly one block,
 * and every other page to none.
 *
 * CATTLE_PAGES IS THE ONE LIST. A later barn page joins the slot by one line here and one block on the page; the
 * names are the words /sponsor and the rate card show for what the slot covers. An entry with under: true covers
 * every page below its path (the sale barn pages, /cattle-auction/<state>/ and /cattle-auction/<state>/<barn>,
 * which their builder writes with the block), not the path itself.
 *
 * When the slot is sold and live (active, inside its dates, Central time) the block becomes the Sponsor box: the
 * label, the name, the sponsor's own line, "A sponsor has no say over any figure here." and one counted link
 * (components/sponsor-metrics.js, slot geo-<id>, the id the sponsor's report reads). The page's figures never change.
 * Unsold, the block is the open-slot ask, with no price (Oct 19, Nov 19: reader figures and the price are on /sponsor).
 * If the file cannot be read the open ask stays. The block draws only on a page in CATTLE_PAGES, so a stray block
 * elsewhere stays the open ask and is never counted as an ad.
 *
 * A sponsor never changes a number, a ranking or a bid: this file draws one labelled box and touches nothing else.
 * Farmers First never appears in a slot (an entry naming it is dropped).
 *
 * Tested by test/cattle-sponsor.test.mjs (node loads the pure part below).
 */
(function (root) {
  'use strict';
  var CATTLE_PAGES = [
    { p: '/cattle-auction-prices', n: 'sale barn prices' },
    { p: '/cattle-futures-prices', n: 'cattle futures' },
    { p: '/lrp', n: 'LRP' },
    { p: '/feeder-cattle-weight-slide', n: 'the feeder cattle weight slide' },
    { p: '/cattle-profit-calculator', n: 'the cattle profit calculator' },
    { p: '/cattle-auction', n: 'every sale barn page', under: true }
  ];
  var NAME_MAX = 80, HEAD_MAX = 90, BODY_MAX = 160;
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var URL_RE = /^https:\/\/[^\s"'<>\\`]+$/i;
  var LOGO_RE = /^\/img\/sponsors\/(?:[a-z0-9_-]+\/)?[a-z0-9._-]+\.(png|jpe?g|webp)$/i;
  var PHONE_RE = /^\+?[0-9][0-9 ().-]{6,18}$/;
  var NOT_IN_A_SLOT = /farmers\s*(1st|first)|farmers1st/i;

  function esc(x) {
    return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* /cattle-auction-prices, /cattle-auction-prices.html and /cattle-auction-prices/ are one page */
  function norm(path) {
    var p = String(path || '').split('#')[0].split('?')[0].replace(/\/index\.html$/, '/').replace(/\.html$/, '').replace(/\/+$/, '');
    return p || '/';
  }
  function covers(path) {
    var p = norm(path);
    for (var i = 0; i < CATTLE_PAGES.length; i++) {
      var c = CATTLE_PAGES[i];
      if (c.under ? p.indexOf(c.p + '/') === 0 && p.length > c.p.length + 1 : c.p === p) return true;
    }
    return false;
  }

  /* today in Central time, YYYY-MM-DD: the day an entry is checked against */
  function today(now) {
    var d = now || new Date();
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
    catch (e) { return d.toISOString().slice(0, 10); }
  }

  /* live: copy filled in, switched on, inside its dates (null = no limit). Anything else draws nothing. */
  function live(e, day) {
    if (!e || typeof e !== 'object' || e.topic !== 'cattle' || e.active !== true) return false;
    if (typeof e.id !== 'string' || !/^[a-z0-9-]+$/.test(e.id)) return false;
    var name = typeof e.name === 'string' ? e.name.trim() : '';
    var head = typeof e.headline === 'string' ? e.headline.trim() : '';
    var body = typeof e.body === 'string' ? e.body.trim() : '';
    if (!name || name.length > NAME_MAX || !head || head.length > HEAD_MAX || body.length > BODY_MAX) return false;
    if (!URL_RE.test(e.url || '') || NOT_IN_A_SLOT.test(name) || NOT_IN_A_SLOT.test(e.url)) return false;
    if (e.start != null && (!DATE_RE.test(e.start) || e.start > day)) return false;
    if (e.end != null && (!DATE_RE.test(e.end) || e.end < day)) return false;
    return true;
  }

  /* The entry to draw on this page today, or null: the page must be a cattle page, the entry live. */
  function pick(data, path, day) {
    if (!covers(path)) return null;
    var l = (data && data.sponsors) || [];
    for (var i = 0; i < l.length; i++) if (live(l[i], day)) return l[i];
    return null;
  }

  function withUtm(url, campaign, surface) {
    var s = String(url), h = '', i = s.indexOf('#');
    if (i >= 0) { h = s.slice(i); s = s.slice(0, i); }
    var q = 'utm_source=agsist&utm_medium=sponsor&utm_campaign=' + encodeURIComponent(campaign) +
      '&utm_content=' + encodeURIComponent(surface);
    var sep = s.indexOf('?') < 0 ? '?' : (/[?&]$/.test(s) ? '' : '&');
    return s + sep + q + h;
  }

  function slotOf(e) { return 'geo-' + e.id; }

  /* the sponsor's lines are sentences: a full stop is added when one is missing, so two lines never run together */
  function sentence(x) { x = String(x == null ? '' : x).trim(); return x && !/[.!?]$/.test(x) ? x + '.' : x; }

  function render(e) {
    var n = esc(e.name.trim());
    var logo = typeof e.logo === 'string' && LOGO_RE.test(e.logo) ? '<img class="cat-spon-logo" src="' + esc(e.logo) + '" alt="" loading="lazy">' : '';
    var phone = typeof e.phone === 'string' && PHONE_RE.test(e.phone.trim()) ? ' <span class="cat-spon-tel">' + esc(e.phone.trim()) + '</span>' : '';
    var url = withUtm(e.url, e.utm_campaign || ('cattle-' + e.id), 'cattle-page');
    return '<span class="cat-spon-tag">Sponsor</span>' + logo +
      '<span class="cat-spon-copy"><b>' + n + '</b> ' + esc(sentence(e.headline)) + (e.body && e.body.trim() ? ' ' + esc(sentence(e.body)) : '') + phone +
      '<span class="cat-spon-no">A sponsor has no say over any figure here.</span></span>' +
      '<a href="' + esc(url) + '" rel="sponsored noopener" target="_blank" data-sponsor-click="' + esc(slotOf(e)) + '">Visit ' + n + ' &rarr;</a>';
  }

  var api = { CATTLE_PAGES: CATTLE_PAGES, covers: covers, norm: norm, live: live, pick: pick, render: render, withUtm: withUtm,
    slotOf: slotOf, today: today, esc: esc };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.AgCattleSponsor = api;

  var doc = root.document;
  var els = doc.querySelectorAll('[data-cattle-spon]');
  if (!els.length || !covers(root.location.pathname)) return;
  root.fetch('/data/cattle-sponsor.json', { cache: 'no-cache' })
    .then(function (r) { if (!r.ok) throw new Error('cattle-sponsor'); return r.json(); })
    .then(function (d) {
      var e = pick(d, root.location.pathname, today());
      if (!e) return;
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        /* the slot name and the label go on before the words, so the counter sees a finished box */
        el.className = 'cat-spon cat-spon--sold';
        el.setAttribute('data-sponsor-slot', slotOf(e));
        el.setAttribute('aria-label', 'Sponsor: ' + e.name);
        el.innerHTML = render(e);
      }
    })
    .catch(function () { /* the open ask stays */ });
})(typeof window !== 'undefined' ? window : this);
