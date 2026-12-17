/* Support AGSIST: reader support through Stripe Payment Links.

   One config, data/support.json: a link per amount ($25, $50, $100 a year, one time), null when off. While no link is
   real, this file draws nothing at all: no box, no heading, no placeholder.
   Where it shows, and nowhere else: one line at the bottom of the tool pages listed in the config, and the full
   ask as a section on /about. The Daily's footer line reads the same file (scripts/support_ask.py).
   Never beside a sold sponsor: the tool page line is measured against every sold sponsor mark the site draws (the
   sitewide line #ag-sw.sw-line--sold, the state card .geo-spon, a sold page ribbon; the open strip does not count),
   above and below, and is taken off when one is within a screen. The check repeats as the sponsor code draws.
   Counts: GA4 support_click (amount: 25, 50, 100 or once; placement: tool or about) and support_landing, when a
   gift returns to /about?support=thanks while a link is live (each Payment Link's confirmation page). */
(function () {
  'use strict';
  if (window.AgsistSupport) return;
  var API = window.AgsistSupport = { _v: 3 };

  var doc = document;
  var path = location.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
  if (path.length > 1) path = path.replace(/\/$/, '');
  var ABOUT = path === '/about';
  var NEVER = /rain-print|rp-gift|rain-gauge|gift|sponsor/;
  API.never = function (p) { return NEVER.test(p); };
  if (NEVER.test(path)) { API.refused = true; return; }

  var AMOUNTS = [['25', '$25 a year'], ['50', '$50 a year'], ['100', '$100 a year'], ['once', 'Give once']];
  var STRIPE = /^(buy|donate|checkout)\.stripe\.com$/;
  /* every sold sponsor mark the site draws: loader.js #ag-sw.sw-line--sold, geo-sponsor.js .geo-spon, a sold page
     ribbon, the older geo spots. The open "Sponsor spot open" strip is not a sponsor and does not count. */
  var SPONSOR = '#ag-sw.sw-line--sold,.geo-spon,.ag-sponsor-ribbon--sold,[data-sponsor-slot],.geo-sponsor,.ag-geo-spot';

  function ga(name, params) {
    try { if (typeof window.gtag === 'function') window.gtag('event', name, params); } catch (e) { /* counting never breaks a page */ }
  }
  /* an https link on a Stripe host and nothing else; scripts/support_ask.py applies the same rule */
  function goodLink(s) {
    if (typeof s !== 'string' || /[\u0000- \u007f\\]/.test(s)) return null;
    if (/^https:\/\/[^\/?#]*[:@]/i.test(s)) return null;      /* a port (even :443) or user:pass@ in the raw text */
    try {
      var a = new URL(s);
      if (a.protocol !== 'https:' || !STRIPE.test(a.hostname) || a.username || a.password || a.port || /@|:/.test(a.host)) return null;
      return a;
    } catch (e) { return null; }
  }
  API.goodLink = function (s) { return !!goodLink(s); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var thanks = ABOUT && /[?&]support=thanks(&|$)/.test(location.search);

  var CSS = '.ag-support{box-sizing:border-box;max-width:1100px;margin:1.6rem auto 1rem;padding:0 12px;color:var(--text-muted,inherit);font-size:.9rem;line-height:1.6}' +
    '.ag-support a{color:var(--link,var(--gold,#8a5a0a));text-decoration:underline;text-underline-offset:2px}' +
    '.ag-support a[data-amount]{white-space:nowrap}' +
    '.ag-support a:focus-visible,.ag-support-btn:focus-visible{outline:2px solid var(--gold,#b8791b);outline-offset:2px}' +
    '.ag-support-about{max-width:none;margin:1.2rem 0;padding:1rem 1.1rem;border:1px solid var(--border,#d8d3c4);border-radius:4px;color:var(--text,inherit);font-size:.95rem}' +
    '.ag-support p{margin:0 0 .7rem}.ag-support p:last-child{margin-bottom:0}' +
    '.ag-support-row{display:flex;flex-wrap:wrap;gap:.5rem;margin:.2rem 0 .8rem}' +
    '.ag-support .ag-support-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:.4rem 1rem;border:1px solid var(--gold,#b8791b);border-radius:4px;color:var(--text,inherit);text-decoration:none;font-weight:600;background:transparent}' +
    '.ag-support .ag-support-btn.ag-support-main{background:var(--gold,#b8791b);color:var(--on-gold,#111)}' +
    '.ag-support small{display:block;color:var(--text-muted,inherit);font-size:.82rem;line-height:1.5}' +
    '@media print{.ag-support{display:none!important}}';

  function link(x, placement, cls) {
    var u = x[2];
    u.searchParams.set('client_reference_id', 'sup_' + placement);
    return '<a' + (cls ? ' class="' + cls + '"' : '') + ' data-amount="' + x[0] + '" href="' + esc(u.href) + '" rel="noopener">' + esc(x[1]) + '</a>';
  }
  function wire(root, placement) {
    root.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a[data-amount]') : null;
      if (a) ga('support_click', { amount: a.getAttribute('data-amount'), placement: placement, page: path });
    });
  }
  function addCss() {
    if (doc.getElementById('ag-support-css')) return;
    var st = doc.createElement('style'); st.id = 'ag-support-css'; st.textContent = CSS; doc.head.appendChild(st);
  }

  /* is a sponsor mark with something in it within a screen of the box, above or below? */
  function nearSponsor(box) {
    var b = box.getBoundingClientRect(), H = Math.max(window.innerHeight || 0, 700);
    var els = doc.querySelectorAll(SPONSOR);
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el === box || box.contains(el) || el.contains(box)) continue;
      var r = el.getBoundingClientRect();
      if (r.height < 2 || !(el.textContent || '').trim()) continue;       /* not drawn, or empty */
      var gap = r.top >= b.bottom ? r.top - b.bottom : b.top - r.bottom;
      if (gap < H) return true;
    }
    return false;
  }

  function tool(live, cfg) {
    if (cfg.tool_pages === false) return;
    var pages = Array.isArray(cfg.pages) ? cfg.pages : [];
    if (pages.indexOf(path) < 0) return;
    var main = doc.querySelector('main');
    if (!main || doc.getElementById('support')) return;
    addCss();
    var box = doc.createElement('aside');
    box.className = 'ag-support'; box.id = 'support'; box.setAttribute('aria-label', 'Support AGSIST');
    box.style.visibility = 'hidden';                       /* holds its room while the sponsor code draws */
    /* the yearly amounts, then the one-time gift named as what it is: any amount */
    var yrs = [], once = '';
    live.forEach(function (x) {
      if (x[0] === 'once') once = link(['once', 'give once, any amount', x[2]], 'tool');
      else yrs.push(link(x, 'tool'));
    });
    var list = once && yrs.length ? yrs.join(', ') + ', or ' + once
      : once || (yrs.length > 1 ? yrs.slice(0, -1).join(', ') + ' or ' + yrs[yrs.length - 1] : yrs[0]);
    box.innerHTML = 'AGSIST is free, with no ad networks. If this page saved you a phone call, you can help keep it that way: ' + list +
      '. It pays for price feeds, weather data and servers. AGSIST is a business, not a charity, so a gift is not tax deductible.';
    main.appendChild(box);
    wire(box, 'tool');
    var done = false, quiet = null, stop = null, mo = null;
    function check() {
      if (!box.isConnected) return finish();
      if (nearSponsor(box)) { box.remove(); return finish(); }
      if (!done) { done = true; box.style.visibility = ''; }
    }
    function finish() { if (mo) mo.disconnect(); mo = null; clearTimeout(quiet); clearTimeout(stop); }
    /* draw the line only once the sponsor code has been quiet for a moment, and keep watching for a late one */
    if (window.MutationObserver) {
      mo = new MutationObserver(function () { clearTimeout(quiet); quiet = setTimeout(check, 700); });
      mo.observe(doc.body, { childList: true, subtree: true, characterData: true });
      stop = setTimeout(function () { check(); finish(); }, 15000);   /* a page that never goes quiet still gets its answer */
    }
    quiet = setTimeout(check, 1200);
    API.recheck = check;
  }

  function about(live) {
    if (!ABOUT || doc.getElementById('support')) return;
    var hs = doc.querySelectorAll('main h2'), at = null;
    for (var i = 0; i < hs.length; i++) if (/^what.s new/i.test(hs[i].textContent.trim())) at = hs[i];
    if (!at) return;
    addCss();
    var main = live[0][0];
    var s = doc.createElement('section');
    s.id = 'support'; s.className = 'ag-support ag-support-about'; s.setAttribute('aria-labelledby', 'support-h');
    s.innerHTML = '<h2 id="support-h" style="margin-top:0">Support AGSIST</h2>' +
      (thanks ? '<p><b>Thank you for supporting AGSIST.</b></p>' : '') +
      '<p>AGSIST is free, with no ad networks. If AGSIST saved you a phone call, you can help keep it that way, once or every year. It pays for price feeds, weather data and servers. Supporters get the same site as everyone else.</p>' +
      '<div class="ag-support-row">' + live.map(function (x) { return link(x, 'about', 'ag-support-btn' + (x[0] === main ? ' ag-support-main' : '')); }).join('') + '</div>' +
      '<small>AGSIST is a business, not a charity, so a gift is not tax deductible. A yearly gift renews once a year. Stripe takes the payment, and AGSIST never sees your card.</small>';
    at.parentNode.insertBefore(s, at);
    wire(s, 'about');
    /* the "Support AGSIST directly" item in Who pays for it points here: it shows only once the box is drawn */
    var ask = doc.getElementById('support-ask');
    if (ask) ask.hidden = false;
    /* a visit to /about#support (the Daily's footer, the item above) lands on the box, which draws after the page */
    if (location.hash === '#support' && s.scrollIntoView) s.scrollIntoView();
  }

  function go(cfg) {
    if (!cfg || typeof cfg !== 'object' || !cfg.links) return;
    var live = [];
    AMOUNTS.forEach(function (a) { var u = goodLink(cfg.links[a[0]]); if (u) live.push([a[0], a[1], u]); });
    if (!live.length) return;          /* nothing set: nothing shows, nothing is counted */
    if (thanks) {                      /* a return from Stripe, counted once per visit */
      var seen = false;
      try { seen = sessionStorage.getItem('ag_support_landing') === '1'; sessionStorage.setItem('ag_support_landing', '1'); } catch (e) { /* none */ }
      if (!seen) ga('support_landing', { placement: 'about' });
    }
    if (ABOUT) about(live); else tool(live, cfg);
  }

  function start() {
    try {
      fetch('/data/support.json', { credentials: 'omit', cache: 'no-cache' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (c) { try { go(c); } catch (e) { /* a broken box is no box */ } })
        .catch(function () { /* offline or blocked: nothing shows */ });
    } catch (e) { /* no fetch: nothing shows */ }
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
})();
